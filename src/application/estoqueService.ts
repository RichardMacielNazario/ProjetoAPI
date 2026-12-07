import { v4 as uuidv4 } from 'uuid';
import { AppError } from '../domain/errors';
import { PerfilUsuario, TipoMovimentacao } from '../domain/types';
import { registrarAuditoria } from '../infrastructure/audit';
import { Banco } from '../infrastructure/db';

interface SaldoRow {
  id: string;
  unidade_id: string;
  produto_id: string;
  nome_produto: string;
  quantidade: number;
  preco_local: number | null;
  preco_base: number;
  disponivel: number;
  atualizado_em: string;
}

interface EstoqueRow {
  id: string;
  quantidade: number;
  preco_local: number | null;
  disponivel: number;
}

export class EstoqueService {
  constructor(private readonly banco: Banco) {}

  public consultarPorUnidade(unidadeId: string) {
    const unidade = this.banco.db
      .prepare('SELECT id FROM unidades WHERE id = ?')
      .get(unidadeId);
    if (!unidade) {
      throw new AppError('Unidade nao encontrada.', 404, 'UNIDADE_NAO_ENCONTRADA');
    }

    const rows = this.banco.db
      .prepare(
        `SELECT e.id, e.unidade_id, e.produto_id, p.nome as nome_produto,
                e.quantidade, e.preco_local, p.preco_base, e.disponivel, e.atualizado_em
         FROM estoque e
         INNER JOIN produtos p ON p.id = e.produto_id
         WHERE e.unidade_id = ?
         ORDER BY p.nome ASC`
      )
      .all(unidadeId) as unknown as SaldoRow[];

    return rows.map((r) => ({
      id: r.id,
      unidadeId: r.unidade_id,
      produtoId: r.produto_id,
      nomeProduto: r.nome_produto,
      quantidade: r.quantidade,
      preco: r.preco_local !== null ? r.preco_local : r.preco_base,
      disponivel: r.disponivel === 1,
      atualizadoEm: r.atualizado_em
    }));
  }

  public movimentar(
    dados: {
      unidadeId: string;
      produtoId: string;
      tipo: TipoMovimentacao;
      quantidade: number;
      motivo: string;
      precoLocal?: number | null;
    },
    atorId: string,
    atorPerfil: PerfilUsuario
  ) {
    const unidade = this.banco.db
      .prepare('SELECT id FROM unidades WHERE id = ?')
      .get(dados.unidadeId);
    if (!unidade) {
      throw new AppError('Unidade nao encontrada.', 404, 'UNIDADE_NAO_ENCONTRADA');
    }

    const produto = this.banco.db
      .prepare('SELECT id FROM produtos WHERE id = ?')
      .get(dados.produtoId);
    if (!produto) {
      throw new AppError('Produto nao encontrado.', 404, 'PRODUTO_NAO_ENCONTRADO');
    }

    return this.banco.transacao(() => {
      const atual = this.banco.db
        .prepare('SELECT * FROM estoque WHERE unidade_id = ? AND produto_id = ?')
        .get(dados.unidadeId, dados.produtoId) as EstoqueRow | undefined;

      const saldoAnterior = atual ? atual.quantidade : 0;
      const saldoPosterior =
        dados.tipo === 'ENTRADA'
          ? saldoAnterior + dados.quantidade
          : saldoAnterior - dados.quantidade;

      if (saldoPosterior < 0) {
        throw new AppError(
          `Saldo insuficiente para saida. Disponivel: ${saldoAnterior}.`,
          409,
          'ESTOQUE_INSUFICIENTE'
        );
      }

      const agora = new Date().toISOString();
      const estoqueId = atual ? atual.id : uuidv4();
      const precoLocal = dados.precoLocal !== undefined ? dados.precoLocal : atual?.preco_local ?? null;

      this.banco.db
        .prepare(
          `INSERT INTO estoque (id, unidade_id, produto_id, quantidade, preco_local, disponivel, atualizado_em)
           VALUES (?, ?, ?, ?, ?, 1, ?)
           ON CONFLICT(unidade_id, produto_id) DO UPDATE SET
             quantidade = excluded.quantidade,
             preco_local = excluded.preco_local,
             atualizado_em = excluded.atualizado_em`
        )
        .run(estoqueId, dados.unidadeId, dados.produtoId, saldoPosterior, precoLocal, agora);

      const movId = uuidv4();
      this.banco.db
        .prepare(
          `INSERT INTO movimentacoes_estoque (
            id, unidade_id, produto_id, tipo, quantidade, saldo_anterior, saldo_posterior,
            motivo, pedido_id, usuario_id, criado_em
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`
        )
        .run(
          movId,
          dados.unidadeId,
          dados.produtoId,
          dados.tipo,
          dados.quantidade,
          saldoAnterior,
          saldoPosterior,
          dados.motivo.trim(),
          atorId,
          agora
        );

      registrarAuditoria(this.banco, {
        usuarioId: atorId,
        perfil: atorPerfil,
        acao: 'ESTOQUE_MOVIMENTADO',
        entidade: 'ESTOQUE',
        entidadeId: estoqueId,
        detalhes: {
          unidadeId: dados.unidadeId,
          produtoId: dados.produtoId,
          tipo: dados.tipo,
          quantidade: dados.quantidade,
          saldoAnterior,
          saldoPosterior
        }
      });

      return {
        estoqueId,
        unidadeId: dados.unidadeId,
        produtoId: dados.produtoId,
        saldoAnterior,
        saldoAtual: saldoPosterior,
        tipo: dados.tipo,
        motivo: dados.motivo.trim()
      };
    });
  }
}
