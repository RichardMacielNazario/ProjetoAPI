import { v4 as uuidv4 } from 'uuid';
import { MetodoPagamento, StatusPagamento } from '../domain/types';

export interface DadosPagamentoMock {
  pedidoId: string;
  codigoPedido: string;
  valor: number;
  metodo: MetodoPagamento;
  finalCartao?: string;
  simular?: 'APROVADO' | 'RECUSADO' | 'TIMEOUT';
}

export interface RetornoPagamentoMock {
  status: StatusPagamento;
  codigoExterno: string | null;
  mensagem: string;
  payloadEnvio: Record<string, unknown>;
  payloadRetorno: Record<string, unknown>;
}

export async function enviarPagamentoMock(dados: DadosPagamentoMock): Promise<RetornoPagamentoMock> {
  const payloadEnvio = {
    estabelecimento: 'Raizes do Nordeste',
    pedidoId: dados.pedidoId,
    codigoPedido: dados.codigoPedido,
    valor: dados.valor,
    metodo: dados.metodo,
    finalCartao: dados.finalCartao ?? null,
    enviadoEm: new Date().toISOString()
  };

  if (dados.simular === 'TIMEOUT' || dados.finalCartao === '9999') {
    return {
      status: 'FALHA_GATEWAY',
      codigoExterno: null,
      mensagem: 'Gateway de pagamento indisponivel no momento.',
      payloadEnvio,
      payloadRetorno: {
        status: 'TIMEOUT',
        recebidoEm: new Date().toISOString()
      }
    };
  }

  if (dados.simular === 'RECUSADO' || dados.finalCartao === '0000') {
    const codigo = `PAY-REC-${uuidv4().slice(0, 6).toUpperCase()}`;
    return {
      status: 'RECUSADO',
      codigoExterno: codigo,
      mensagem: 'Pagamento recusado pela operadora.',
      payloadEnvio,
      payloadRetorno: {
        status: 'DECLINED',
        transacaoId: codigo,
        motivo: 'SALDO_INSUFICIENTE',
        recebidoEm: new Date().toISOString()
      }
    };
  }

  const codigo = `PAY-OK-${uuidv4().slice(0, 6).toUpperCase()}`;
  return {
    status: 'APROVADO',
    codigoExterno: codigo,
    mensagem: 'Pagamento aprovado com sucesso.',
    payloadEnvio,
    payloadRetorno: {
      status: 'APPROVED',
      transacaoId: codigo,
      recebidoEm: new Date().toISOString()
    }
  };
}
