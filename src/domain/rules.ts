import { AppError } from './errors';
import { Promocao, StatusPedido, Usuario, UsuarioDTO } from './types';

const transicoesPermitidas: Record<StatusPedido, StatusPedido[]> = {
  AGUARDANDO_PAGAMENTO: ['EM_PREPARO', 'PAGAMENTO_RECUSADO', 'CANCELADO'],
  EM_PREPARO: ['PRONTO', 'CANCELADO'],
  PRONTO: ['ENTREGUE', 'CANCELADO'],
  ENTREGUE: [],
  CANCELADO: [],
  PAGAMENTO_RECUSADO: []
};

export function validarTransicaoStatus(atual: StatusPedido, proximo: StatusPedido): void {
  if (!transicoesPermitidas[atual].includes(proximo)) {
    throw new AppError(
      `Nao e possivel alterar o status de ${atual} para ${proximo}.`,
      409,
      'STATUS_INVALIDO'
    );
  }
}

export function paraUsuarioDTO(usuario: Usuario): UsuarioDTO {
  return {
    id: usuario.id,
    nome: usuario.nome,
    email: usuario.email,
    telefone: usuario.telefone,
    perfil: usuario.perfil,
    unidadeId: usuario.unidadeId,
    consentimentoLgpd: usuario.consentimentoLgpd,
    consentimentoFidelidade: usuario.consentimentoFidelidade,
    pontosFidelidade: usuario.pontosFidelidade,
    ativo: usuario.ativo,
    criadoEm: usuario.criadoEm
  };
}

export function calcularDesconto(promocao: Promocao, subtotal: number): number {
  if (subtotal < promocao.valorMinimo) {
    throw new AppError(
      `Valor minimo de R$ ${promocao.valorMinimo.toFixed(2)} para aplicar o cupom ${promocao.codigo}.`,
      409,
      'CUPOM_VALOR_MINIMO'
    );
  }
  if (promocao.tipoDesconto === 'PERCENTUAL') {
    return Number(((subtotal * promocao.valorDesconto) / 100).toFixed(2));
  }
  return Number(Math.min(promocao.valorDesconto, subtotal).toFixed(2));
}
