# Documentação do Projeto - Raízes do Nordeste

Neste documento reuni o levantamento de requisitos, os diagramas, os contratos da API, os cuidados com LGPD/segurança e o plano de testes do back-end da rede **Raízes do Nordeste**.

## 1. Requisitos e priorização

A ideia do sistema é unificar a operação das unidades da rede Raízes do Nordeste. Hoje os pedidos podem chegar de vários canais (aplicativo, totem de autoatendimento, balcão, retirada/pickup e site), então o back-end precisa centralizar isso sem perder o controle do estoque de cada loja.

Para organizar o desenvolvimento, priorizei primeiro o que é indispensável para a operação rodar: cadastro e login com perfis de acesso, consulta de cardápio por unidade, controle de estoque por loja, criação de pedidos exigindo o canal de origem, pagamento simulado (mock) mudando o status do pedido e um padrão único de erro. Depois fechei o programa de fidelidade com consentimento, os cupons de desconto, os logs de auditoria e a opção de anonimização de conta para a LGPD. Ficaram fora do escopo a integração real com operadora de cartão e a emissão de nota fiscal.

### Requisitos funcionais

1. Cadastro e autenticação de usuários com JWT e controle por perfil (`CLIENTE`, `ATENDENTE`, `COZINHA`, `GERENTE` e `ADMIN`).
2. Cadastro e consulta das unidades da rede.
3. Cadastro de produtos e consulta do cardápio por unidade (`/api/unidades/{id}/cardapio`), mostrando o preço local e se o item está disponível em estoque.
4. Controle de estoque por unidade, permitindo registrar entradas e saídas manuais e travando a venda (erro `409`) quando não há saldo suficiente.
5. Criação de pedidos com o campo obrigatório `canalPedido` (`APP`, `TOTEM`, `BALCAO`, `PICKUP` ou `WEB`) e consulta filtrando por canal (`/api/pedidos?canalPedido=TOTEM`).
6. Atualização de status do pedido durante o atendimento: começa em `AGUARDANDO_PAGAMENTO`, vai para `EM_PREPARO` quando o pagamento aprova, depois `PRONTO` e `ENTREGUE`, podendo também ir para `CANCELADO` ou `PAGAMENTO_RECUSADO`.
7. Integração simulada de pagamento (`/api/pagamentos`) que grava o envio e o retorno do gateway mock e já atualiza o status do pedido.
8. Programa de fidelidade simples, condicionado ao consentimento do cliente. A cada R$ 1,00 pago em pedido aprovado o cliente ganha 1 ponto, e pode resgatar pontos (10 pontos = R$ 1,00).
9. Promoções e campanhas por cupom (como `NORDESTE10` e `TOTEM15`), validando valor mínimo do pedido e se o cupom é exclusivo de algum canal.

### Requisitos não funcionais

Na parte de segurança e LGPD, todas as senhas passam por hash com `bcrypt` antes de ir para o banco, as rotas protegidas exigem token JWT e verificam o perfil do usuário, e nenhuma resposta devolve o hash da senha. Ações sensíveis (login, criação e mudança de status de pedido, pagamento, movimentação de estoque e fidelidade) são gravadas na tabela `audit_logs`.

Pensando em desempenho e consistência em horários de pico, adicionei índices nas colunas mais filtradas (`canal_pedido`, `unidade_id` e `acao`), paginação nas listagens e transações no SQLite para garantir que pedido e baixa de estoque aconteçam juntos ou sejam revertidos em caso de erro. Para tolerância a falhas na integração de pagamento, o mock aceita simular timeout: a API registra a falha, mantém o pedido em `AGUARDANDO_PAGAMENTO` para o cliente tentar de novo e responde `502`. Toda a API também fica documentada no Swagger em `/docs`.

## 2. Diagramas

### 2.1 Casos de uso

O sistema envolve cinco atores: Cliente (App, Web ou Totem), Atendente de balcão, Cozinha, Gerente/Admin e o Gateway externo de pagamento (simulado).

```mermaid
flowchart LR
    Cliente[Cliente App/Web/Totem]
    Atendente[Atendente Balcao]
    Cozinha[Cozinha]
    Admin[Gerente / Admin]
    Gateway[Gateway Pagamento Mock]

    subgraph API[Sistema Raizes do Nordeste]
        UC1([Cadastro e Login JWT])
        UC2([Consultar Unidades e Cardapio])
        UC3([Criar Pedido Multicanal])
        UC4([Solicitar Pagamento Mock])
        UC5([Atualizar Status do Pedido])
        UC6([Cancelar Pedido])
        UC7([Movimentar Estoque por Unidade])
        UC8([Gerenciar Produtos e Unidades])
        UC9([Fidelidade com Consentimento])
        UC10([Consultar Logs de Auditoria])
    end

    Cliente --> UC1
    Cliente --> UC2
    Cliente --> UC3
    Cliente --> UC4
    Cliente --> UC6
    Cliente --> UC9

    Atendente --> UC1
    Atendente --> UC3
    Atendente --> UC5
    Atendente --> UC7

    Cozinha --> UC1
    Cozinha --> UC5

    Admin --> UC1
    Admin --> UC5
    Admin --> UC6
    Admin --> UC7
    Admin --> UC8
    Admin --> UC10

    UC4 --> Gateway
```

### Descrição da feature crítica: criar pedido e pagar via mock

Essa é a funcionalidade principal da API, porque conecta cliente, estoque por unidade, canal de venda, pagamento externo e cozinha.

Para começar (pré-condições), o usuário precisa estar autenticado com um token JWT válido, a unidade escolhida precisa estar ativa e os produtos pedidos precisam existir e ter saldo em estoque naquela loja.

No fluxo normal, o cliente envia um `POST /api/pedidos` informando `unidadeId`, `canalPedido`, os `itens` e, se quiser, um `codigoPromocao`. Primeiro a API valida os dados de entrada. Se `canalPedido` estiver faltando ou com valor inválido, já devolve `422`. Estando tudo certo, abre uma transação no banco, checa produto por produto, dá baixa no estoque da unidade, registra a movimentação de saída, aplica o desconto do cupom (se houver) e cria o pedido como `AGUARDANDO_PAGAMENTO` retornando `201`. Em seguida, o cliente chama `POST /api/pagamentos` passando o `pedidoId` e o método escolhido. O serviço envia os dados para o `paymentMock`, que simula o retorno do gateway. Se vier aprovado, o pagamento é gravado, o pedido muda automaticamente para `EM_PREPARO`, o cliente recebe os pontos de fidelidade (caso tenha aceitado participar) e a auditoria registra a operação.

Como pós-condições, o pedido já aparece para a cozinha preparar, o estoque da unidade fica atualizado, o histórico do pagamento fica salvo e o log de auditoria é gravado.

Nos casos de exceção:
- Se algum produto ou unidade não existir, retorna `404`.
- Se não houver estoque suficiente na unidade, a transação sofre rollback e a API retorna `409` (`ESTOQUE_INSUFICIENTE`).
- Se o pagamento for recusado pelo mock, o pedido vai para `PAGAMENTO_RECUSADO` e os itens voltam automaticamente para o estoque da unidade.
- Se houver timeout no gateway, a tentativa fica registrada como `FALHA_GATEWAY`, o pedido continua em `AGUARDANDO_PAGAMENTO` e a API devolve `502`.

### 2.2 Modelo de dados (DER)

O diagrama visual do banco também foi salvo em [docs/der.svg](./der.svg).

![DER Raízes do Nordeste](./der.svg)

```mermaid
erDiagram
    UNIDADES ||--o{ USUARIOS : vincula
    UNIDADES ||--o{ ESTOQUE : controla
    PRODUTOS ||--o{ ESTOQUE : compoe
    UNIDADES ||--o{ MOVIMENTACOES_ESTOQUE : registra
    PRODUTOS ||--o{ MOVIMENTACOES_ESTOQUE : movimenta
    USUARIOS ||--o{ PEDIDOS : realiza
    UNIDADES ||--o{ PEDIDOS : atende
    PEDIDOS ||--|{ ITENS_PEDIDO : possui
    PRODUTOS ||--o{ ITENS_PEDIDO : referencia
    PEDIDOS ||--o{ PAGAMENTOS : cobra
    USUARIOS ||--o{ MOVIMENTACOES_FIDELIDADE : movimenta
    PEDIDOS ||--o{ MOVIMENTACOES_FIDELIDADE : gera
    USUARIOS ||--o{ AUDIT_LOGS : registra
```

No banco SQLite (`src/infrastructure/schema.sql`), todas as chaves estrangeiras ficam ativas (`PRAGMA foreign_keys = ON`). A tabela `estoque` tem chave única composta por `(unidade_id, produto_id)` e restrição `quantidade >= 0`, garantindo que cada loja tenha seu próprio saldo e nunca fique negativo. Já `pedidos` valida `canal_pedido` com `CHECK`, e `pagamentos` fica em uma tabela separada ligada ao pedido em `1:N` para permitir mais de uma tentativa caso ocorra falha de comunicação.

### 2.3 Arquitetura do projeto

Organizei o código em quatro pastas principais para separar bem o papel de cada parte:

```mermaid
flowchart TB
    API["src/api (rotas, middlewares, validacoes, swagger)"] --> APP["src/application (servicos de negocio)"]
    APP --> DOM["src/domain (tipos, regras e erros)"]
    APP --> INFRA["src/infrastructure (sqlite, seed, jwt/bcrypt, mock, auditoria)"]
```

- `src/domain`: tipos das entidades, classe de erro (`AppError`) e regras puras como validação de transição de status, cálculo de desconto e remoção da senha no retorno do usuário.
- `src/application`: serviços que concentram os fluxos do sistema (`authService`, `catalogoService`, `estoqueService`, `pedidoService`, `pagamentoService` e `fidelidadeService`).
- `src/infrastructure`: conexão com o SQLite, script SQL das tabelas, seed inicial, hash de senha/JWT, gravação de auditoria e o mock de pagamento.
- `src/api`: definição das rotas Express, middlewares de autenticação/perfil, validação com Zod, tratamento de erros e configuração do Swagger.

### 2.4 Diagrama de classes e sequência

```mermaid
classDiagram
    class Usuario {
        id: string
        nome: string
        email: string
        perfil: PerfilUsuario
        consentimentoLgpd: boolean
        consentimentoFidelidade: boolean
        pontosFidelidade: number
    }
    class Unidade {
        id: string
        nome: string
        codigo: string
        cidade: string
    }
    class Produto {
        id: string
        nome: string
        categoria: string
        precoBase: number
    }
    class EstoqueItem {
        unidadeId: string
        produtoId: string
        quantidade: number
        precoLocal: number
    }
    class Pedido {
        id: string
        codigo: string
        canalPedido: CanalPedido
        status: StatusPedido
        subtotal: number
        desconto: number
        valorTotal: number
    }
    class ItemPedido {
        produtoId: string
        quantidade: number
        precoUnitario: number
        subtotal: number
    }
    class Pagamento {
        id: string
        pedidoId: string
        metodo: MetodoPagamento
        status: StatusPagamento
        codigoExterno: string
    }

    Usuario "1" --> "0..*" Pedido
    Unidade "1" --> "0..*" Pedido
    Unidade "1" --> "0..*" EstoqueItem
    Produto "1" --> "0..*" EstoqueItem
    Pedido "1" *-- "1..*" ItemPedido
    Pedido "1" --> "0..*" Pagamento
```

Fluxo crítico de um pedido desde a criação até a entrega pela cozinha:

```mermaid
sequenceDiagram
    actor Cliente
    participant API
    participant PedidoService
    participant SQLite
    participant PagamentoService
    participant PaymentMock
    actor Cozinha

    Cliente->>API: POST /api/pedidos (canalPedido: TOTEM, itens)
    API->>PedidoService: criar()
    PedidoService->>SQLite: valida estoque, debita itens e salva pedido
    API-->>Cliente: 201 Created

    Cliente->>API: POST /api/pagamentos (pedidoId, metodo: PIX)
    API->>PagamentoService: processar()
    PagamentoService->>PaymentMock: enviarPagamentoMock()
    PaymentMock-->>PagamentoService: APROVADO + codigoExterno
    PagamentoService->>SQLite: salva pagamento, muda pedido para EM_PREPARO e credita pontos
    API-->>Cliente: 201 Created

    Cozinha->>API: PATCH /api/pedidos/{id}/status (PRONTO -> ENTREGUE)
    API->>PedidoService: atualizarStatus()
    PedidoService->>SQLite: atualiza status e grava auditoria
    API-->>Cozinha: 200 OK
```

## 3. Contratos da API

A API responde localmente em `http://localhost:3000/api` e a interface do Swagger fica em `http://localhost:3000/docs`.

Todas as respostas de erro seguem sempre o mesmo formato JSON:

```json
{
  "erro": {
    "codigo": "ERRO_VALIDACAO",
    "mensagem": "Dados invalidos na requisicao.",
    "status": 422,
    "caminho": "/api/pedidos",
    "timestamp": "2026-12-10T20:00:00.000Z",
    "detalhes": [
      {
        "campo": "canalPedido",
        "mensagem": "canalPedido e obrigatorio (APP, TOTEM, BALCAO, PICKUP ou WEB)."
      }
    ]
  }
}
```

### Autenticação e usuários (`/auth` e `/usuarios`)

- `POST /api/auth/register` (público): cadastra um novo cliente exigindo `consentimentoLgpd: true`. Recebe `nome`, `email`, `senha`, `telefone` (opcional), `consentimentoLgpd` e `consentimentoFidelidade`. Retorna `201` com `accessToken` e `usuario`, ou `409` se o e-mail já existir e `422` em erro de validação.
- `POST /api/auth/login` (público): autentica com `email` e `senha`. Retorna `200` com `accessToken` e `usuario` (sem `senhaHash`), ou `401` se as credenciais estiverem incorretas.
- `GET /api/usuarios/me` (JWT): devolve os dados do usuário autenticado (`200` ou `401`).
- `DELETE /api/usuarios/me/anonimizar` (JWT): anonimiza os dados pessoais da própria conta conforme a LGPD (`200` ou `401`).
- `GET /api/usuarios?page=1&limit=10` e `POST /api/usuarios` (JWT: `ADMIN` ou `GERENTE`): lista usuários paginados e permite cadastrar contas internas (`ATENDENTE`, `COZINHA`, `GERENTE`, `ADMIN`). Retorna `200`/`201`, `403` para outros perfis e `409` em e-mail duplicado.

### Unidades, produtos e estoque (`/unidades`, `/produtos`, `/estoque`)

- `GET /api/unidades?page=1&limit=10` (público) e `POST /api/unidades` (JWT: `ADMIN`): lista e cadastra unidades da rede (`200`, `201`, `403`, `409`).
- `GET /api/unidades/{id}/cardapio?categoria=...` (público): retorna o cardápio da unidade com o preço aplicado na loja, quantidade em estoque e se está disponível para venda (`200` ou `404`).
- `GET /api/produtos?page=1&limit=10` e `GET /api/produtos/{id}` (público): consulta o catálogo de produtos (`200` ou `404`).
- `POST /api/produtos` e `PUT /api/produtos/{id}` (JWT: `ADMIN` ou `GERENTE`): cria ou atualiza um produto (`201`, `200`, `403`, `404`, `422`).
- `GET /api/estoque?unidadeId=unid-recife` (JWT): mostra o saldo atual de cada item na unidade (`200`, `404`, `422`).
- `POST /api/estoque/movimentacoes` (JWT: `ADMIN`, `GERENTE` ou `ATENDENTE`): registra entrada ou saída manual (`unidadeId`, `produtoId`, `tipo`, `quantidade`, `motivo`). Retorna `201`, `403`, `404` ou `409` se a saída exceder o saldo.

### Pedidos (`/pedidos`)

Nos pedidos, o campo `canalPedido` é obrigatório e aceita apenas `APP`, `TOTEM`, `BALCAO`, `PICKUP` ou `WEB`. Caso venha vazio ou fora dessa lista, a API devolve `422` no formato de erro padrão.

- `POST /api/pedidos` (JWT): cria um pedido e já reserva os itens do estoque da unidade.
  Exemplo de envio:
  ```json
  {
    "unidadeId": "unid-recife",
    "canalPedido": "TOTEM",
    "codigoPromocao": "NORDESTE10",
    "itens": [
      { "produtoId": "prod-baiao", "quantidade": 1 },
      { "produtoId": "prod-caju", "quantidade": 1 }
    ]
  }
  ```
  Exemplo de retorno (`201 Created`):
  ```json
  {
    "id": "b2f8d4e1-...",
    "codigo": "PED-123456",
    "clienteId": "usr-cliente",
    "unidadeId": "unid-recife",
    "canalPedido": "TOTEM",
    "status": "AGUARDANDO_PAGAMENTO",
    "subtotal": 54,
    "desconto": 5.4,
    "valorTotal": 48.6,
    "codigoPromocao": "NORDESTE10",
    "itens": [
      {
        "produtoId": "prod-baiao",
        "nomeProduto": "Baiao de Dois",
        "quantidade": 1,
        "precoUnitario": 42,
        "subtotal": 42
      }
    ]
  }
  ```
  Códigos esperados: `201`, `401`, `404` (unidade/produto/cupom inexistente), `409` (estoque insuficiente ou regra de cupom) e `422`.

- `GET /api/pedidos?canalPedido=TOTEM&status=EM_PREPARO&page=1&limit=10` (JWT): lista pedidos paginados. Clientes enxergam somente os próprios pedidos; a equipe consegue consultar os pedidos da rede filtrando por canal, status ou unidade (`200`, `401`, `422`).
- `GET /api/pedidos/{id}` (JWT): retorna os detalhes de um pedido (`200`, `403`, `404`).
- `PATCH /api/pedidos/{id}/status` (JWT: `COZINHA`, `ATENDENTE`, `GERENTE` ou `ADMIN`): atualiza o andamento enviando `{ "status": "PRONTO" }` (`200`, `403`, `404`, `409`).
- `POST /api/pedidos/{id}/cancelar` (JWT): cancela o pedido e devolve os itens ao estoque (`200`, `403`, `404`, `409`).

### Pagamentos, fidelidade, promoções e auditoria

- `POST /api/pagamentos` (JWT): solicita o pagamento ao mock enviando `{ "pedidoId": "...", "metodo": "PIX", "simular": "APROVADO" }`. O campo `simular` aceita `APROVADO`, `RECUSADO` ou `TIMEOUT` (também é possível usar `finalCartao: "0000"` para recusa e `"9999"` para timeout). Retorna `201` com `pagamento`, `pedido` atualizado e `pontosCreditados`, ou `409`/`502`.
- `GET /api/pagamentos/pedido/{pedidoId}` (JWT): lista as tentativas de pagamento de um pedido (`200`, `404`).
- `POST /api/fidelidade/adesao` (JWT): registra ou revoga `consentimentoFidelidade` (`200`).
- `GET /api/fidelidade/saldo` e `GET /api/fidelidade/historico` (JWT): consulta pontos acumulados e movimentações (`200`).
- `POST /api/fidelidade/resgatar` (JWT): resgata pontos (`{ "pontos": 20, "descricao": "Desconto" }`), retornando `201` ou `409` se não houver consentimento ou saldo.
- `GET /api/promocoes` (público): lista os cupons ativos (`200`).
- `GET /api/auditoria?acao=PEDIDO_CRIADO&page=1&limit=20` (JWT: `ADMIN` ou `GERENTE`): consulta os registros de auditoria (`200`, `403`).

## 4. LGPD, privacidade e segurança

Os dados pessoais coletados foram mantidos no mínimo necessário para o funcionamento da rede:

| Dado coletado | Para que é usado | Base legal (LGPD) | Como é protegido |
| :--- | :--- | :--- | :--- |
| Nome e e-mail | Identificação do cliente e acesso à conta | Execução de contrato (Art. 7º, V) | Acesso via JWT e anonimização a pedido do titular |
| Telefone (opcional) | Contato sobre pedidos | Execução de contrato (Art. 7º, V) | Campo opcional, apagado na anonimização |
| Senha | Autenticação | Segurança / Contrato | Armazenada apenas como hash `bcrypt`, nunca exibida na API |
| Consentimento LGPD e fidelidade | Comprovar aceite dos termos e entrada no clube de pontos | Consentimento (Art. 7º, I) | Salvo no banco com data e hora do aceite |

Além disso, o acesso às rotas administrativas é bloqueado pelo middleware `exigirPerfil`, as respostas de usuário passam pela função `paraUsuarioDTO` para nunca expor `senhaHash`, e todas as ações sensíveis ficam salvas em `audit_logs`. Caso o cliente queira encerrar a conta e remover seus dados pessoais, a rota `DELETE /api/usuarios/me/anonimizar` substitui nome, e-mail, telefone e senha por dados anônimos, desativa o login e mantém o histórico de pedidos apenas para integridade operacional/fiscal, sem identificar o titular.

## 5. Plano de testes

Foram montados 12 cenários de teste (7 positivos e 5 negativos), todos automatizados em `tests/api.test.ts` e espelhados na coleção `postman/raizes-do-nordeste.postman_collection.json`.

| ID | Cenário | Endpoint | Pré-condição | Entrada | Esperado (status + response) | Evidência (nome na coleção) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| T01 | Login válido | `POST /api/auth/login` | Seed aplicado | `{ email: "cliente@raizes.com", senha: "123456" }` | `200` + `accessToken` e `usuario` sem `senhaHash` | Auth / T01 - Login valido (Cliente) |
| T02 | Acesso sem token | `GET /api/pedidos` | — | — | `401` + erro padrão (`NAO_AUTENTICADO`) | Erros / T02 - Listar pedidos sem token (401) |
| T03 | Perfil sem permissão | `POST /api/produtos` | Logado como `CLIENTE` | JSON de produto | `403` + erro padrão (`SEM_PERMISSAO`) | Erros / T03 - Criar produto sem permissao (403) |
| T04 | Campo obrigatório ausente (`canalPedido`) | `POST /api/pedidos` | Logado como `CLIENTE` | `{ unidadeId, itens }` sem `canalPedido` | `422` + erro padrão (`ERRO_VALIDACAO`) | Erros / T04 - Pedido sem canalPedido (422) |
| T05 | Dados em formato inválido | `POST /api/pedidos` e `/auth/register` | Logado como `CLIENTE` | `quantidade: -2` / e-mail inválido | `422` + erro padrão (`ERRO_VALIDACAO`) | Erros / T05 - Pedido com quantidade negativa (422) |
| T06 | Consultar cardápio da unidade | `GET /api/unidades/unid-recife/cardapio` | Seed aplicado | Path `unid-recife` | `200` + itens com preço e estoque | Unidades e Estoque / T06 - Cardapio da unidade Recife |
| T07 | Criar pedido válido no canal `TOTEM` | `POST /api/pedidos` | Logado como `CLIENTE` | `unidadeId: "unid-recife"`, `canalPedido: "TOTEM"`, `codigoPromocao: "NORDESTE10"`, 2 itens | `201` + `status: AGUARDANDO_PAGAMENTO`, `desconto: 5.4`, `valorTotal: 48.6` | Pedidos / T07 - Criar pedido no canal TOTEM |
| T08 | Pedido com produto inexistente | `POST /api/pedidos` | Logado como `CLIENTE` | `produtoId: "produto-inexistente"` | `404` + erro padrão (`PRODUTO_NAO_ENCONTRADO`) | Erros / T08 - Pedido com produto inexistente (404) |
| T09 | Pedido com estoque insuficiente | `POST /api/pedidos` | `prod-bolo-rolo` com saldo 2 | `quantidade: 50` | `409` + erro padrão (`ESTOQUE_INSUFICIENTE`) | Erros / T09 - Pedido com estoque insuficiente (409) |
| T10 | Pagamento mock aprovado | `POST /api/pagamentos` | Pedido do T07 criado | `{ pedidoId, metodo: "PIX", simular: "APROVADO" }` | `201` + `pagamento.status: APROVADO`, `pedido.status: EM_PREPARO`, `pontosCreditados: 48` | Pagamentos / T10 - Pagamento mock aprovado |
| T11 | Pagamento mock recusado e timeout | `POST /api/pagamentos` | Novo pedido criado | `{ pedidoId, metodo: "CARTAO_CREDITO", finalCartao: "0000", simular: "RECUSADO" }` | `201` + `RECUSADO`, pedido em `PAGAMENTO_RECUSADO` e estoque devolvido (`502` em `TIMEOUT`) | Pagamentos / T11b - Pagamento mock recusado |
| T12 | Status da cozinha, filtro por canal e auditoria | `PATCH /api/pedidos/{id}/status`, `GET /api/pedidos?canalPedido=TOTEM`, `GET /api/auditoria` | Pedido pago (`EM_PREPARO`) | `{ status: "PRONTO" }` -> `{ status: "ENTREGUE" }` | `200` nas atualizações, filtro trazendo apenas `TOTEM` e registro `PEDIDO_CRIADO` na auditoria | Pedidos / T12a, T12b, T12c e Fidelidade e Auditoria / T12d |
