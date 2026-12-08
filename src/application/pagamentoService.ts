import { v4 as uuidv4 } from 'uuid';
import { AppError } from '../domain/errors';
import { MetodoPagamento, Pagamento, PerfilUsuario } from '../domain/types';
import { registrarAuditoria } from '../infrastructure/audit';
import { Banco } from '../infrastructure/db';
import { enviarPagamentoMock } from '../infrastructure/paymentMock';
import { PedidoService } from './pedidoService';

interface PagamentoRow {
  id: string;
  pedido_id: string;
  metodo: string;
  valor: number;
  status: string;
  codigo_externo: string | null;
  mensagem: string;
  payload_envio: string;
  payload_retorno: string;
  criado_em: string;
}

export class PagamentoService {
  constructor(
    private readonly banco: Banco,
    private readonly pedidoService: PedidoService
  ) {}

  private mapRow(r: PagamentoRow): Pagamento {
    return {
      id: r.id,
      pedidoId: r.pedido_id,
      metodo: r.metodo as MetodoPagamento,
      valor: r.valor,
      status: r.status as Pagamento['status'],
      codigoExterno: r.codigo_externo,
      mensagem: r.mensagem,
      payloadEnvio: JSON.parse(r.payload_envio) as Record<string, unknown>,
      payloadRetorno: JSON.parse(r.payload_retorno) as Record<string, unknown>,
      criadoEm: r.criado_em
    };
  }

  public async processar(
    dados: {
      pedidoId: string;
      metodo: MetodoPagamento;
      finalCartao?: string;
      simular?: 'APROVADO' | 'RECUSADO' | 'TIMEOUT';
    },
    usuarioId: string,
    perfil: PerfilUsuario
  ) {
    const pedido = this.pedidoService.buscarPorId(dados.pedidoId, usuarioId, perfil);

    if (pedido.status !== 'AGUARDANDO_PAGAMENTO') {
      throw new AppError(
        `Pedido ${pedido.codigo} nao esta aguardando pagamento (status atual: ${pedido.status}).`,
        409,
        'PEDIDO_STATUS_INVALIDO'
      );
    }

    const retorno = await enviarPagamentoMock({
      pedidoId: pedido.id,
      codigoPedido: pedido.codigo,
      valor: pedido.valorTotal,
      metodo: dados.metodo,
      finalCartao: dados.finalCartao,
      simular: dados.simular
    });

    const pagamentoId = uuidv4();
    const agora = new Date().toISOString();

    if (retorno.status === 'FALHA_GATEWAY') {
      this.banco.transacao(() => {
        this.banco.db
          .prepare(
            `INSERT INTO pagamentos (id, pedido_id, metodo, valor, status, codigo_externo, mensagem, payload_envio, payload_retorno, criado_em)
             VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`
          )
          .run(
            pagamentoId,
            pedido.id,
            dados.metodo,
            pedido.valorTotal,
            retorno.status,
            retorno.mensagem,
            JSON.stringify(retorno.payloadEnvio),
            JSON.stringify(retorno.payloadRetorno),
            agora
          );

        registrarAuditoria(this.banco, {
          usuarioId,
          perfil,
          acao: 'PAGAMENTO_FALHA_GATEWAY',
          entidade: 'PAGAMENTO',
          entidadeId: pagamentoId,
          detalhes: { pedidoId: pedido.id }
        });
      });

      throw new AppError(
        'Gateway de pagamento indisponivel. Tente novamente em instantes.',
        502,
        'GATEWAY_INDISPONIVEL'
      );
    }

    return this.banco.transacao(() => {
      this.banco.db
        .prepare(
          `INSERT INTO pagamentos (id, pedido_id, metodo, valor, status, codigo_externo, mensagem, payload_envio, payload_retorno, criado_em)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          pagamentoId,
          pedido.id,
          dados.metodo,
          pedido.valorTotal,
          retorno.status,
          retorno.codigoExterno,
          retorno.mensagem,
          JSON.stringify(retorno.payloadEnvio),
          JSON.stringify(retorno.payloadRetorno),
          agora
        );

      let pontosCreditados = 0;

      if (retorno.status === 'APROVADO') {
        this.banco.db
          .prepare('UPDATE pedidos SET status = ?, atualizado_em = ? WHERE id = ?')
          .run('EM_PREPARO', agora, pedido.id);

        const cliente = this.banco.db
          .prepare('SELECT consentimento_fidelidade, pontos_fidelidade FROM usuarios WHERE id = ?')
          .get(pedido.clienteId) as { consentimento_fidelidade: number; pontos_fidelidade: number } | undefined;

        if (cliente && cliente.consentimento_fidelidade === 1 && pedido.valorTotal >= 1) {
          pontosCreditados = Math.floor(pedido.valorTotal);
          const novoSaldo = cliente.pontos_fidelidade + pontosCreditados;
          this.banco.db
            .prepare('UPDATE usuarios SET pontos_fidelidade = ? WHERE id = ?')
            .run(novoSaldo, pedido.clienteId);

          this.banco.db
            .prepare(
              `INSERT INTO movimentacoes_fidelidade (id, usuario_id, pedido_id, tipo, pontos, saldo_posterior, descricao, criado_em)
               VALUES (?, ?, ?, 'ACUMULO', ?, ?, ?, ?)`
            )
            .run(
              uuidv4(),
              pedido.clienteId,
              pedido.id,
              pontosCreditados,
              novoSaldo,
              `Pontos do pedido ${pedido.codigo}`,
              agora
            );
        }

        registrarAuditoria(this.banco, {
          usuarioId,
          perfil,
          acao: 'PAGAMENTO_APROVADO',
          entidade: 'PAGAMENTO',
          entidadeId: pagamentoId,
          detalhes: { pedidoId: pedido.id, valor: pedido.valorTotal, pontosCreditados }
        });
      } else {
        this.pedidoService.estornarEstoque(
          pedido,
          usuarioId,
          `Estorno por pagamento recusado do pedido ${pedido.codigo}`
        );
        this.banco.db
          .prepare('UPDATE pedidos SET status = ?, atualizado_em = ? WHERE id = ?')
          .run('PAGAMENTO_RECUSADO', agora, pedido.id);

        registrarAuditoria(this.banco, {
          usuarioId,
          perfil,
          acao: 'PAGAMENTO_RECUSADO',
          entidade: 'PAGAMENTO',
          entidadeId: pagamentoId,
          detalhes: { pedidoId: pedido.id, mensagem: retorno.mensagem }
        });
      }

      const pagRow = this.banco.db
        .prepare('SELECT * FROM pagamentos WHERE id = ?')
        .get(pagamentoId) as unknown as PagamentoRow;

      return {
        pagamento: this.mapRow(pagRow),
        pedido: this.pedidoService.buscarPorId(pedido.id, usuarioId, perfil),
        pontosCreditados
      };
    });
  }

  public listarPorPedido(pedidoId: string, usuarioId: string, perfil: PerfilUsuario): Pagamento[] {
    this.pedidoService.buscarPorId(pedidoId, usuarioId, perfil);
    const rows = this.banco.db
      .prepare('SELECT * FROM pagamentos WHERE pedido_id = ? ORDER BY criado_em DESC')
      .all(pedidoId) as unknown as PagamentoRow[];
    return rows.map((r) => this.mapRow(r));
  }
}
