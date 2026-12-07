import { v4 as uuidv4 } from 'uuid';
import { AppError } from '../domain/errors';
import { calcularDesconto, validarTransicaoStatus } from '../domain/rules';
import {
  CanalPedido,
  ItemPedido,
  Pedido,
  PerfilUsuario,
  Promocao,
  StatusPedido
} from '../domain/types';
import { registrarAuditoria } from '../infrastructure/audit';
import { Banco } from '../infrastructure/db';

interface PedidoRow {
  id: string;
  codigo: string;
  cliente_id: string;
  unidade_id: string;
  canal_pedido: string;
  status: string;
  subtotal: number;
  desconto: number;
  valor_total: number;
  codigo_promocao: string | null;
  observacoes: string | null;
  criado_em: string;
  atualizado_em: string;
}

interface ItemRow {
  id: string;
  pedido_id: string;
  produto_id: string;
  nome_produto: string;
  quantidade: number;
  preco_unitario: number;
  subtotal: number;
}

interface ProdutoEstoqueRow {
  id: string;
  nome: string;
  preco_base: number;
  ativo: number;
  estoque_id: string | null;
  quantidade: number | null;
  preco_local: number | null;
  disponivel: number | null;
}

interface PromocaoRow {
  id: string;
  codigo: string;
  descricao: string;
  tipo_desconto: string;
  valor_desconto: number;
  valor_minimo: number;
  canal_permitido: string | null;
  ativa: number;
}

export class PedidoService {
  constructor(private readonly banco: Banco) {}

  private carregarPedido(id: string): Pedido | null {
    const row = this.banco.db
      .prepare('SELECT * FROM pedidos WHERE id = ?')
      .get(id) as PedidoRow | undefined;
    if (!row) {
      return null;
    }

    const itensRows = this.banco.db
      .prepare('SELECT * FROM itens_pedido WHERE pedido_id = ?')
      .all(id) as unknown as ItemRow[];

    return {
      id: row.id,
      codigo: row.codigo,
      clienteId: row.cliente_id,
      unidadeId: row.unidade_id,
      canalPedido: row.canal_pedido as CanalPedido,
      status: row.status as StatusPedido,
      subtotal: row.subtotal,
      desconto: row.desconto,
      valorTotal: row.valor_total,
      codigoPromocao: row.codigo_promocao,
      observacoes: row.observacoes,
      criadoEm: row.criado_em,
      atualizadoEm: row.atualizado_em,
      itens: itensRows.map((i) => ({
        id: i.id,
        pedidoId: i.pedido_id,
        produtoId: i.produto_id,
        nomeProduto: i.nome_produto,
        quantidade: i.quantidade,
        precoUnitario: i.preco_unitario,
        subtotal: i.subtotal
      }))
    };
  }

  public criar(dados: {
    clienteId: string;
    perfil: PerfilUsuario;
    unidadeId: string;
    canalPedido: CanalPedido;
    itens: Array<{ produtoId: string; quantidade: number }>;
    codigoPromocao?: string;
    observacoes?: string;
  }): Pedido {
    const unidade = this.banco.db
      .prepare('SELECT id FROM unidades WHERE id = ? AND ativa = 1')
      .get(dados.unidadeId);
    if (!unidade) {
      throw new AppError('Unidade nao encontrada ou inativa.', 404, 'UNIDADE_NAO_ENCONTRADA');
    }

    return this.banco.transacao(() => {
      const agora = new Date().toISOString();
      const pedidoId = uuidv4();
      const codigo = `PED-${Date.now().toString().slice(-6)}`;
      const itens: ItemPedido[] = [];
      let subtotal = 0;

      for (const item of dados.itens) {
        const prod = this.banco.db
          .prepare(
            `SELECT p.id, p.nome, p.preco_base, p.ativo,
                    e.id as estoque_id, e.quantidade, e.preco_local, e.disponivel
             FROM produtos p
             LEFT JOIN estoque e ON e.produto_id = p.id AND e.unidade_id = ?
             WHERE p.id = ?`
          )
          .get(dados.unidadeId, item.produtoId) as ProdutoEstoqueRow | undefined;

        if (!prod || prod.ativo !== 1) {
          throw new AppError(
            `Produto ${item.produtoId} nao encontrado.`,
            404,
            'PRODUTO_NAO_ENCONTRADO'
          );
        }

        if (!prod.estoque_id || prod.disponivel !== 1 || (prod.quantidade ?? 0) < item.quantidade) {
          throw new AppError(
            `Estoque insuficiente para ${prod.nome}. Disponivel: ${prod.quantidade ?? 0}.`,
            409,
            'ESTOQUE_INSUFICIENTE'
          );
        }

        const precoUnit = prod.preco_local !== null ? prod.preco_local : prod.preco_base;
        const subItem = Number((precoUnit * item.quantidade).toFixed(2));
        subtotal = Number((subtotal + subItem).toFixed(2));

        const saldoAnterior = prod.quantidade ?? 0;
        const saldoPosterior = saldoAnterior - item.quantidade;

        this.banco.db
          .prepare('UPDATE estoque SET quantidade = ?, atualizado_em = ? WHERE id = ?')
          .run(saldoPosterior, agora, prod.estoque_id);

        this.banco.db
          .prepare(
            `INSERT INTO movimentacoes_estoque (
              id, unidade_id, produto_id, tipo, quantidade, saldo_anterior, saldo_posterior,
              motivo, pedido_id, usuario_id, criado_em
            ) VALUES (?, ?, ?, 'SAIDA', ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            uuidv4(),
            dados.unidadeId,
            prod.id,
            item.quantidade,
            saldoAnterior,
            saldoPosterior,
            `Saida referente ao pedido ${codigo}`,
            pedidoId,
            dados.clienteId,
            agora
          );

        itens.push({
          id: uuidv4(),
          pedidoId,
          produtoId: prod.id,
          nomeProduto: prod.nome,
          quantidade: item.quantidade,
          precoUnitario: precoUnit,
          subtotal: subItem
        });
      }

      let desconto = 0;
      let cupomAplicado: string | null = null;

      if (dados.codigoPromocao) {
        const promoRow = this.banco.db
          .prepare('SELECT * FROM promocoes WHERE UPPER(codigo) = UPPER(?) AND ativa = 1')
          .get(dados.codigoPromocao) as PromocaoRow | undefined;

        if (!promoRow) {
          throw new AppError('Promocao nao encontrada ou inativa.', 404, 'PROMOCAO_NAO_ENCONTRADA');
        }

        const promocao: Promocao = {
          id: promoRow.id,
          codigo: promoRow.codigo,
          descricao: promoRow.descricao,
          tipoDesconto: promoRow.tipo_desconto as 'PERCENTUAL' | 'VALOR_FIXO',
          valorDesconto: promoRow.valor_desconto,
          valorMinimo: promoRow.valor_minimo,
          canalPermitido: promoRow.canal_permitido
            ? (promoRow.canal_permitido as CanalPedido)
            : null,
          ativa: promoRow.ativa === 1
        };

        if (promocao.canalPermitido && promocao.canalPermitido !== dados.canalPedido) {
          throw new AppError(
            `Cupom ${promocao.codigo} valido apenas para o canal ${promocao.canalPermitido}.`,
            409,
            'CUPOM_CANAL_INVALIDO'
          );
        }

        desconto = calcularDesconto(promocao, subtotal);
        cupomAplicado = promocao.codigo;
      }

      const valorTotal = Math.max(0, Number((subtotal - desconto).toFixed(2)));

      this.banco.db
        .prepare(
          `INSERT INTO pedidos (
            id, codigo, cliente_id, unidade_id, canal_pedido, status,
            subtotal, desconto, valor_total, codigo_promocao, observacoes, criado_em, atualizado_em
          ) VALUES (?, ?, ?, ?, ?, 'AGUARDANDO_PAGAMENTO', ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          pedidoId,
          codigo,
          dados.clienteId,
          dados.unidadeId,
          dados.canalPedido,
          subtotal,
          desconto,
          valorTotal,
          cupomAplicado,
          dados.observacoes?.trim() ?? null,
          agora,
          agora
        );

      const insertItem = this.banco.db.prepare(
        `INSERT INTO itens_pedido (id, pedido_id, produto_id, nome_produto, quantidade, preco_unitario, subtotal)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      );

      for (const item of itens) {
        insertItem.run(
          item.id,
          item.pedidoId,
          item.produtoId,
          item.nomeProduto,
          item.quantidade,
          item.precoUnitario,
          item.subtotal
        );
      }

      registrarAuditoria(this.banco, {
        usuarioId: dados.clienteId,
        perfil: dados.perfil,
        acao: 'PEDIDO_CRIADO',
        entidade: 'PEDIDO',
        entidadeId: pedidoId,
        detalhes: { codigo, canalPedido: dados.canalPedido, valorTotal }
      });

      return this.carregarPedido(pedidoId)!;
    });
  }

  public listar(
    filtros: {
      canalPedido?: CanalPedido;
      status?: StatusPedido;
      unidadeId?: string;
      page: number;
      limit: number;
    },
    usuarioId: string,
    perfil: PerfilUsuario
  ) {
    const condicoes: string[] = [];
    const params: Array<string | number> = [];

    if (perfil === 'CLIENTE') {
      condicoes.push('cliente_id = ?');
      params.push(usuarioId);
    }
    if (filtros.canalPedido) {
      condicoes.push('canal_pedido = ?');
      params.push(filtros.canalPedido);
    }
    if (filtros.status) {
      condicoes.push('status = ?');
      params.push(filtros.status);
    }
    if (filtros.unidadeId) {
      condicoes.push('unidade_id = ?');
      params.push(filtros.unidadeId);
    }

    const where = condicoes.length > 0 ? `WHERE ${condicoes.join(' AND ')}` : '';
    const offset = (filtros.page - 1) * filtros.limit;

    const totalRow = this.banco.db
      .prepare(`SELECT COUNT(*) as total FROM pedidos ${where}`)
      .get(...params) as { total: number };

    const rows = this.banco.db
      .prepare(`SELECT id FROM pedidos ${where} ORDER BY criado_em DESC LIMIT ? OFFSET ?`)
      .all(...params, filtros.limit, offset) as Array<{ id: string }>;

    return {
      data: rows.map((r) => this.carregarPedido(r.id)!),
      total: totalRow.total,
      page: filtros.page,
      limit: filtros.limit
    };
  }

  public buscarPorId(id: string, usuarioId: string, perfil: PerfilUsuario): Pedido {
    const pedido = this.carregarPedido(id);
    if (!pedido) {
      throw new AppError('Pedido nao encontrado.', 404, 'PEDIDO_NAO_ENCONTRADO');
    }
    if (perfil === 'CLIENTE' && pedido.clienteId !== usuarioId) {
      throw new AppError('Sem permissao para visualizar este pedido.', 403, 'SEM_PERMISSAO');
    }
    return pedido;
  }

  public estornarEstoque(pedido: Pedido, usuarioId: string, motivo: string): void {
    const agora = new Date().toISOString();
    for (const item of pedido.itens) {
      const est = this.banco.db
        .prepare('SELECT id, quantidade FROM estoque WHERE unidade_id = ? AND produto_id = ?')
        .get(pedido.unidadeId, item.produtoId) as { id: string; quantidade: number } | undefined;

      if (est) {
        const novoSaldo = est.quantidade + item.quantidade;
        this.banco.db
          .prepare('UPDATE estoque SET quantidade = ?, atualizado_em = ? WHERE id = ?')
          .run(novoSaldo, agora, est.id);

        this.banco.db
          .prepare(
            `INSERT INTO movimentacoes_estoque (
              id, unidade_id, produto_id, tipo, quantidade, saldo_anterior, saldo_posterior,
              motivo, pedido_id, usuario_id, criado_em
            ) VALUES (?, ?, ?, 'ENTRADA', ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            uuidv4(),
            pedido.unidadeId,
            item.produtoId,
            item.quantidade,
            est.quantidade,
            novoSaldo,
            motivo,
            pedido.id,
            usuarioId,
            agora
          );
      }
    }
  }

  public atualizarStatus(
    id: string,
    novoStatus: StatusPedido,
    usuarioId: string,
    perfil: PerfilUsuario
  ): Pedido {
    return this.banco.transacao(() => {
      const pedido = this.carregarPedido(id);
      if (!pedido) {
        throw new AppError('Pedido nao encontrado.', 404, 'PEDIDO_NAO_ENCONTRADO');
      }

      validarTransicaoStatus(pedido.status, novoStatus);
      const statusAnterior = pedido.status;

      if (novoStatus === 'CANCELADO') {
        this.estornarEstoque(pedido, usuarioId, `Cancelamento do pedido ${pedido.codigo}`);
      }

      this.banco.db
        .prepare('UPDATE pedidos SET status = ?, atualizado_em = ? WHERE id = ?')
        .run(novoStatus, new Date().toISOString(), id);

      registrarAuditoria(this.banco, {
        usuarioId,
        perfil,
        acao: 'PEDIDO_STATUS_ATUALIZADO',
        entidade: 'PEDIDO',
        entidadeId: id,
        detalhes: { statusAnterior, statusNovo: novoStatus }
      });

      return this.carregarPedido(id)!;
    });
  }

  public cancelar(id: string, usuarioId: string, perfil: PerfilUsuario): Pedido {
    const pedido = this.carregarPedido(id);
    if (!pedido) {
      throw new AppError('Pedido nao encontrado.', 404, 'PEDIDO_NAO_ENCONTRADO');
    }
    if (perfil === 'CLIENTE' && pedido.clienteId !== usuarioId) {
      throw new AppError('Sem permissao para cancelar este pedido.', 403, 'SEM_PERMISSAO');
    }
    return this.atualizarStatus(id, 'CANCELADO', usuarioId, perfil);
  }
}
