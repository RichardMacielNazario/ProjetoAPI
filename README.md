# Raízes do Nordeste - Back-end API

API REST feita em Node.js, TypeScript, Express e SQLite para o estudo de caso da rede de restaurantes **Raízes do Nordeste**.

## Funcionalidades principais
- Cadastro e login com JWT e controle por perfil (`CLIENTE`, `ATENDENTE`, `COZINHA`, `GERENTE`, `ADMIN`).
- Gestão de unidades e consulta de cardápio por unidade com preço local e disponibilidade em estoque.
- Controle de estoque por unidade (entrada/saída manual e bloqueio automático quando faltar saldo no pedido).
- Pedidos multicanal exigindo o campo `canalPedido` (`APP`, `TOTEM`, `BALCAO`, `PICKUP`, `WEB`) e consulta com filtro `?canalPedido=TOTEM`.
- Atualização de status do pedido (`AGUARDANDO_PAGAMENTO` -> `EM_PREPARO` -> `PRONTO` -> `ENTREGUE` / `CANCELADO` / `PAGAMENTO_RECUSADO`).
- Pagamento simulado (mock) cobrindo aprovação, recusa com estorno de estoque e timeout (`502`).
- Programa de fidelidade com consentimento LGPD, cupons promocionais, logs de auditoria e anonimização de conta.
- Documentação Swagger/OpenAPI, testes automatizados e coleção Postman.

## Organização das pastas

```text
src/
  domain/          tipos, regras de negócio e erros
  application/     serviços (auth, catálogo, estoque, pedido, pagamento, fidelidade)
  infrastructure/  sqlite, schema.sql, migrate, seed, jwt/bcrypt, auditoria, paymentMock
  api/             rotas, middlewares, validações com zod, swagger e server
tests/             testes de integração (vitest + supertest)
postman/           coleção json para Postman / Insomnia
docs/              documentação completa e imagem do DER
```

## Pré-requisitos
- Node.js 22.5 ou superior (o projeto usa `node:sqlite` nativo, então não precisa instalar banco separado)
- npm

## Como rodar o projeto

1. Crie o arquivo `.env` a partir do exemplo:
```bash
cp .env.example .env
```
No PowerShell (Windows):
```powershell
Copy-Item .env.example .env
```

2. Instale as dependências:
```bash
npm install
```

3. Crie as tabelas do banco e rode o seed inicial:
```bash
npm run migrate
npm run seed
```

4. Suba o servidor:
```bash
npm run dev
```
Se preferir rodar compilado:
```bash
npm run build
npm start
```

A API inicia em `http://localhost:3000` (health check em `http://localhost:3000/api/health`).

## Swagger / OpenAPI
Com o servidor rodando, acesse:
- Swagger UI: `http://localhost:3000/docs` (rota `/docs`)
- OpenAPI JSON: `http://localhost:3000/docs.json` (rota `/docs.json`)

## Contas criadas pelo seed (senha padrão: `123456`)

| Perfil | E-mail | Senha |
| :--- | :--- | :--- |
| `ADMIN` | `admin@raizes.com` | `123456` |
| `GERENTE` | `gerente@raizes.com` | `123456` |
| `COZINHA` | `cozinha@raizes.com` | `123456` |
| `ATENDENTE` | `atendente@raizes.com` | `123456` |
| `CLIENTE` | `cliente@raizes.com` | `123456` |

IDs úteis do seed para testar:
- Unidades: `unid-recife`, `unid-fortaleza`
- Produtos: `prod-baiao`, `prod-carne-sol`, `prod-tapioca`, `prod-cuscuz`, `prod-caju`, `prod-bolo-rolo` (começa com saldo `2` em Recife para facilitar o teste de estoque insuficiente)
- Cupons: `NORDESTE10` (10% acima de R$ 40) e `TOTEM15` (R$ 15 acima de R$ 60 no canal `TOTEM`)

## Como rodar os testes

### Testes automatizados
```bash
npm test
```
Roda os 12 cenários (`T01` a `T12`) em um banco SQLite em memória.

### Coleção Postman / Insomnia
1. Rode `npm run seed` e deixe a API rodando (`npm run dev`).
2. Importe [postman/raizes-do-nordeste.postman_collection.json](./postman/raizes-do-nordeste.postman_collection.json).
3. Sugestão de ordem para executar:
   - Na pasta **Auth**, rode `T01 - Login valido (Cliente)` e os logins de apoio (`Admin`, `Gerente`, `Cozinha`) para preencher os tokens automaticamente.
   - Em **Unidades e Estoque**, rode `T06`.
   - Em **Pedidos**, rode `T07` (salva o `pedidoId` nas variáveis da coleção).
   - Em **Pagamentos**, rode `T10` (aprovado) e depois `T11a` e `T11b` (recusado).
   - Volte em **Pedidos** e rode `T12a`, `T12b` e `T12c`.
   - Em **Fidelidade e Auditoria**, teste o saldo, resgate e `T12d`.
   - Por fim, rode a pasta **Erros** (`T02`, `T03`, `T04`, `T05`, `T08` e `T09`).

## Links da documentação
- [Documentação completa (requisitos, diagramas, contratos, LGPD e testes)](./docs/documentacao.md)
- [DER do banco de dados (SVG)](./docs/der.svg)
- [Coleção Postman / Insomnia](./postman/raizes-do-nordeste.postman_collection.json)
