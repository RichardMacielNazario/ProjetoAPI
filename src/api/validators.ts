import { z } from 'zod';

export const canaisValidos = ['APP', 'TOTEM', 'BALCAO', 'PICKUP', 'WEB'] as const;
export const statusValidos = [
  'AGUARDANDO_PAGAMENTO',
  'EM_PREPARO',
  'PRONTO',
  'ENTREGUE',
  'CANCELADO',
  'PAGAMENTO_RECUSADO'
] as const;
export const perfisValidos = ['CLIENTE', 'ATENDENTE', 'COZINHA', 'GERENTE', 'ADMIN'] as const;
export const metodosPagamento = ['PIX', 'CARTAO_CREDITO', 'CARTAO_DEBITO', 'VALE_REFEICAO'] as const;

export const cadastroSchema = z.object({
  nome: z.string().min(2, 'Nome obrigatorio.'),
  email: z.string().email('E-mail invalido.'),
  senha: z.string().min(6, 'Senha deve ter pelo menos 6 caracteres.'),
  telefone: z.string().optional(),
  consentimentoLgpd: z.boolean({ required_error: 'consentimentoLgpd e obrigatorio.' }),
  consentimentoFidelidade: z.boolean().optional().default(false)
});

export const loginSchema = z.object({
  email: z.string().email('E-mail invalido.'),
  senha: z.string().min(1, 'Senha obrigatoria.')
});

export const usuarioInternoSchema = z.object({
  nome: z.string().min(2),
  email: z.string().email(),
  senha: z.string().min(6),
  telefone: z.string().optional(),
  perfil: z.enum(perfisValidos),
  unidadeId: z.string().nullable().optional()
});

export const unidadeSchema = z.object({
  nome: z.string().min(3),
  codigo: z.string().min(2),
  cidade: z.string().min(2),
  estado: z.string().length(2),
  endereco: z.string().min(5)
});

export const produtoSchema = z.object({
  nome: z.string().min(2),
  descricao: z.string().min(3),
  categoria: z.string().min(2),
  precoBase: z.number().positive('Preco deve ser maior que zero.')
});

export const atualizarProdutoSchema = produtoSchema.partial().extend({
  ativo: z.boolean().optional()
});

export const movimentarEstoqueSchema = z.object({
  unidadeId: z.string().min(1),
  produtoId: z.string().min(1),
  tipo: z.enum(['ENTRADA', 'SAIDA']),
  quantidade: z.number().int().positive('Quantidade deve ser positiva.'),
  motivo: z.string().min(3),
  precoLocal: z.number().positive().nullable().optional()
});

export const criarPedidoSchema = z.object({
  unidadeId: z.string().min(1, 'unidadeId e obrigatorio.'),
  canalPedido: z.enum(canaisValidos, {
    required_error: 'canalPedido e obrigatorio (APP, TOTEM, BALCAO, PICKUP ou WEB).',
    invalid_type_error: 'canalPedido invalido.'
  }),
  itens: z
    .array(
      z.object({
        produtoId: z.string().min(1),
        quantidade: z.number().int().positive('Quantidade deve ser maior que zero.')
      })
    )
    .min(1, 'Informe pelo menos um item.'),
  codigoPromocao: z.string().optional(),
  observacoes: z.string().optional()
});

export const atualizarStatusSchema = z.object({
  status: z.enum(statusValidos)
});

export const pagamentoSchema = z.object({
  pedidoId: z.string().min(1),
  metodo: z.enum(metodosPagamento),
  finalCartao: z.string().length(4).optional(),
  simular: z.enum(['APROVADO', 'RECUSADO', 'TIMEOUT']).optional()
});

export const adesaoFidelidadeSchema = z.object({
  consentimentoFidelidade: z.boolean()
});

export const resgateFidelidadeSchema = z.object({
  pontos: z.number().int().min(10, 'Minimo de 10 pontos para resgate.'),
  descricao: z.string().optional()
});
