CREATE TABLE IF NOT EXISTS unidades (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  codigo TEXT NOT NULL UNIQUE,
  cidade TEXT NOT NULL,
  estado TEXT NOT NULL,
  endereco TEXT NOT NULL,
  ativa INTEGER NOT NULL DEFAULT 1,
  criado_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS usuarios (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  telefone TEXT,
  senha_hash TEXT NOT NULL,
  perfil TEXT NOT NULL CHECK (perfil IN ('CLIENTE', 'ATENDENTE', 'COZINHA', 'GERENTE', 'ADMIN')),
  unidade_id TEXT,
  consentimento_lgpd INTEGER NOT NULL DEFAULT 0,
  consentimento_lgpd_em TEXT,
  consentimento_fidelidade INTEGER NOT NULL DEFAULT 0,
  consentimento_fidelidade_em TEXT,
  pontos_fidelidade INTEGER NOT NULL DEFAULT 0 CHECK (pontos_fidelidade >= 0),
  ativo INTEGER NOT NULL DEFAULT 1,
  criado_em TEXT NOT NULL,
  FOREIGN KEY (unidade_id) REFERENCES unidades(id)
);

CREATE TABLE IF NOT EXISTS produtos (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  descricao TEXT NOT NULL,
  categoria TEXT NOT NULL,
  preco_base REAL NOT NULL CHECK (preco_base >= 0),
  ativo INTEGER NOT NULL DEFAULT 1,
  criado_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS estoque (
  id TEXT PRIMARY KEY,
  unidade_id TEXT NOT NULL,
  produto_id TEXT NOT NULL,
  quantidade INTEGER NOT NULL DEFAULT 0 CHECK (quantidade >= 0),
  preco_local REAL,
  disponivel INTEGER NOT NULL DEFAULT 1,
  atualizado_em TEXT NOT NULL,
  UNIQUE (unidade_id, produto_id),
  FOREIGN KEY (unidade_id) REFERENCES unidades(id),
  FOREIGN KEY (produto_id) REFERENCES produtos(id)
);

CREATE TABLE IF NOT EXISTS movimentacoes_estoque (
  id TEXT PRIMARY KEY,
  unidade_id TEXT NOT NULL,
  produto_id TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('ENTRADA', 'SAIDA')),
  quantidade INTEGER NOT NULL CHECK (quantidade > 0),
  saldo_anterior INTEGER NOT NULL,
  saldo_posterior INTEGER NOT NULL,
  motivo TEXT NOT NULL,
  pedido_id TEXT,
  usuario_id TEXT,
  criado_em TEXT NOT NULL,
  FOREIGN KEY (unidade_id) REFERENCES unidades(id),
  FOREIGN KEY (produto_id) REFERENCES produtos(id),
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
);

CREATE TABLE IF NOT EXISTS promocoes (
  id TEXT PRIMARY KEY,
  codigo TEXT NOT NULL UNIQUE,
  descricao TEXT NOT NULL,
  tipo_desconto TEXT NOT NULL CHECK (tipo_desconto IN ('PERCENTUAL', 'VALOR_FIXO')),
  valor_desconto REAL NOT NULL CHECK (valor_desconto > 0),
  valor_minimo REAL NOT NULL DEFAULT 0,
  canal_permitido TEXT CHECK (canal_permitido IS NULL OR canal_permitido IN ('APP', 'TOTEM', 'BALCAO', 'PICKUP', 'WEB')),
  ativa INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS pedidos (
  id TEXT PRIMARY KEY,
  codigo TEXT NOT NULL UNIQUE,
  cliente_id TEXT NOT NULL,
  unidade_id TEXT NOT NULL,
  canal_pedido TEXT NOT NULL CHECK (canal_pedido IN ('APP', 'TOTEM', 'BALCAO', 'PICKUP', 'WEB')),
  status TEXT NOT NULL CHECK (status IN ('AGUARDANDO_PAGAMENTO', 'EM_PREPARO', 'PRONTO', 'ENTREGUE', 'CANCELADO', 'PAGAMENTO_RECUSADO')),
  subtotal REAL NOT NULL,
  desconto REAL NOT NULL DEFAULT 0,
  valor_total REAL NOT NULL,
  codigo_promocao TEXT,
  observacoes TEXT,
  criado_em TEXT NOT NULL,
  atualizado_em TEXT NOT NULL,
  FOREIGN KEY (cliente_id) REFERENCES usuarios(id),
  FOREIGN KEY (unidade_id) REFERENCES unidades(id)
);

CREATE TABLE IF NOT EXISTS itens_pedido (
  id TEXT PRIMARY KEY,
  pedido_id TEXT NOT NULL,
  produto_id TEXT NOT NULL,
  nome_produto TEXT NOT NULL,
  quantidade INTEGER NOT NULL CHECK (quantidade > 0),
  preco_unitario REAL NOT NULL,
  subtotal REAL NOT NULL,
  FOREIGN KEY (pedido_id) REFERENCES pedidos(id) ON DELETE CASCADE,
  FOREIGN KEY (produto_id) REFERENCES produtos(id)
);

CREATE TABLE IF NOT EXISTS pagamentos (
  id TEXT PRIMARY KEY,
  pedido_id TEXT NOT NULL,
  metodo TEXT NOT NULL CHECK (metodo IN ('PIX', 'CARTAO_CREDITO', 'CARTAO_DEBITO', 'VALE_REFEICAO')),
  valor REAL NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDENTE', 'APROVADO', 'RECUSADO', 'FALHA_GATEWAY')),
  codigo_externo TEXT,
  mensagem TEXT NOT NULL,
  payload_envio TEXT NOT NULL,
  payload_retorno TEXT NOT NULL,
  criado_em TEXT NOT NULL,
  FOREIGN KEY (pedido_id) REFERENCES pedidos(id)
);

CREATE TABLE IF NOT EXISTS movimentacoes_fidelidade (
  id TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL,
  pedido_id TEXT,
  tipo TEXT NOT NULL CHECK (tipo IN ('ACUMULO', 'RESGATE')),
  pontos INTEGER NOT NULL CHECK (pontos > 0),
  saldo_posterior INTEGER NOT NULL,
  descricao TEXT NOT NULL,
  criado_em TEXT NOT NULL,
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id),
  FOREIGN KEY (pedido_id) REFERENCES pedidos(id)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  usuario_id TEXT,
  perfil TEXT,
  acao TEXT NOT NULL,
  entidade TEXT NOT NULL,
  entidade_id TEXT,
  detalhes TEXT NOT NULL,
  criado_em TEXT NOT NULL,
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
);

CREATE INDEX IF NOT EXISTS idx_pedidos_canal ON pedidos(canal_pedido);
CREATE INDEX IF NOT EXISTS idx_pedidos_unidade ON pedidos(unidade_id, status);
CREATE INDEX IF NOT EXISTS idx_estoque_unidade ON estoque(unidade_id);
CREATE INDEX IF NOT EXISTS idx_audit_acao ON audit_logs(acao);
