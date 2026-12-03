export type PerfilUsuario = 'CLIENTE' | 'ATENDENTE' | 'COZINHA' | 'GERENTE' | 'ADMIN';

export type CanalPedido = 'APP' | 'TOTEM' | 'BALCAO' | 'PICKUP' | 'WEB';

export type StatusPedido =
  | 'AGUARDANDO_PAGAMENTO'
  | 'EM_PREPARO'
  | 'PRONTO'
  | 'ENTREGUE'
  | 'CANCELADO'
  | 'PAGAMENTO_RECUSADO';

export type StatusPagamento = 'PENDENTE' | 'APROVADO' | 'RECUSADO' | 'FALHA_GATEWAY';

export type MetodoPagamento = 'PIX' | 'CARTAO_CREDITO' | 'CARTAO_DEBITO' | 'VALE_REFEICAO';

export type TipoMovimentacao = 'ENTRADA' | 'SAIDA';

export interface Usuario {
  id: string;
  nome: string;
  email: string;
  telefone: string | null;
  senhaHash: string;
  perfil: PerfilUsuario;
  unidadeId: string | null;
  consentimentoLgpd: boolean;
  consentimentoLgpdEm: string | null;
  consentimentoFidelidade: boolean;
  consentimentoFidelidadeEm: string | null;
  pontosFidelidade: number;
  ativo: boolean;
  criadoEm: string;
}

export interface UsuarioDTO {
  id: string;
  nome: string;
  email: string;
  telefone: string | null;
  perfil: PerfilUsuario;
  unidadeId: string | null;
  consentimentoLgpd: boolean;
  consentimentoFidelidade: boolean;
  pontosFidelidade: number;
  ativo: boolean;
  criadoEm: string;
}

export interface Unidade {
  id: string;
  nome: string;
  codigo: string;
  cidade: string;
  estado: string;
  endereco: string;
  ativa: boolean;
  criadoEm: string;
}

export interface Produto {
  id: string;
  nome: string;
  descricao: string;
  categoria: string;
  precoBase: number;
  ativo: boolean;
  criadoEm: string;
}

export interface EstoqueItem {
  id: string;
  unidadeId: string;
  produtoId: string;
  quantidade: number;
  precoLocal: number | null;
  disponivel: boolean;
  atualizadoEm: string;
}

export interface ItemPedido {
  id: string;
  pedidoId: string;
  produtoId: string;
  nomeProduto: string;
  quantidade: number;
  precoUnitario: number;
  subtotal: number;
}

export interface Pedido {
  id: string;
  codigo: string;
  clienteId: string;
  unidadeId: string;
  canalPedido: CanalPedido;
  status: StatusPedido;
  subtotal: number;
  desconto: number;
  valorTotal: number;
  codigoPromocao: string | null;
  observacoes: string | null;
  criadoEm: string;
  atualizadoEm: string;
  itens: ItemPedido[];
}

export interface Pagamento {
  id: string;
  pedidoId: string;
  metodo: MetodoPagamento;
  valor: number;
  status: StatusPagamento;
  codigoExterno: string | null;
  mensagem: string;
  payloadEnvio: Record<string, unknown>;
  payloadRetorno: Record<string, unknown>;
  criadoEm: string;
}

export interface Promocao {
  id: string;
  codigo: string;
  descricao: string;
  tipoDesconto: 'PERCENTUAL' | 'VALOR_FIXO';
  valorDesconto: number;
  valorMinimo: number;
  canalPermitido: CanalPedido | null;
  ativa: boolean;
}

export interface AuditLog {
  id: string;
  usuarioId: string | null;
  perfil: string | null;
  acao: string;
  entidade: string;
  entidadeId: string | null;
  detalhes: Record<string, unknown>;
  criadoEm: string;
}
