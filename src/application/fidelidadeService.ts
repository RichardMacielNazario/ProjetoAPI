import { v4 as uuidv4 } from 'uuid';
import { AppError } from '../domain/errors';
import { registrarAuditoria } from '../infrastructure/audit';
import { Banco } from '../infrastructure/db';

interface FidelidadeUsuarioRow {
  id: string;
  perfil: string;
  consentimento_fidelidade: number;
  consentimento_fidelidade_em: string | null;
  pontos_fidelidade: number;
}

interface MovFidelidadeRow {
  id: string;
  pedido_id: string | null;
  tipo: string;
  pontos: number;
  saldo_posterior: number;
  descricao: string;
  criado_em: string;
}

export class FidelidadeService {
  constructor(private readonly banco: Banco) {}

  public atualizarAdesao(usuarioId: string, consentimento: boolean) {
    const user = this.banco.db
      .prepare('SELECT id, perfil, pontos_fidelidade FROM usuarios WHERE id = ?')
      .get(usuarioId) as FidelidadeUsuarioRow | undefined;

    if (!user) {
      throw new AppError('Usuario nao encontrado.', 404, 'NAO_ENCONTRADO');
    }

    const agora = new Date().toISOString();
    this.banco.db
      .prepare(
        'UPDATE usuarios SET consentimento_fidelidade = ?, consentimento_fidelidade_em = ? WHERE id = ?'
      )
      .run(consentimento ? 1 : 0, consentimento ? agora : null, usuarioId);

    registrarAuditoria(this.banco, {
      usuarioId,
      perfil: user.perfil,
      acao: consentimento ? 'FIDELIDADE_ADESAO' : 'FIDELIDADE_CANCELADA',
      entidade: 'FIDELIDADE',
      entidadeId: usuarioId
    });

    return this.consultarSaldo(usuarioId);
  }

  public consultarSaldo(usuarioId: string) {
    const user = this.banco.db
      .prepare(
        'SELECT id, consentimento_fidelidade, consentimento_fidelidade_em, pontos_fidelidade FROM usuarios WHERE id = ?'
      )
      .get(usuarioId) as FidelidadeUsuarioRow | undefined;

    if (!user) {
      throw new AppError('Usuario nao encontrado.', 404, 'NAO_ENCONTRADO');
    }

    return {
      usuarioId: user.id,
      consentimentoFidelidade: user.consentimento_fidelidade === 1,
      consentimentoEm: user.consentimento_fidelidade_em,
      pontos: user.pontos_fidelidade,
      valorDescontoReais: Number((user.pontos_fidelidade / 10).toFixed(2))
    };
  }

  public listarHistorico(usuarioId: string) {
    const rows = this.banco.db
      .prepare('SELECT * FROM movimentacoes_fidelidade WHERE usuario_id = ? ORDER BY criado_em DESC')
      .all(usuarioId) as unknown as MovFidelidadeRow[];

    return rows.map((r) => ({
      id: r.id,
      pedidoId: r.pedido_id,
      tipo: r.tipo,
      pontos: r.pontos,
      saldoPosterior: r.saldo_posterior,
      descricao: r.descricao,
      criadoEm: r.criado_em
    }));
  }

  public resgatar(usuarioId: string, pontos: number, descricao?: string) {
    return this.banco.transacao(() => {
      const user = this.banco.db
        .prepare(
          'SELECT id, perfil, consentimento_fidelidade, pontos_fidelidade FROM usuarios WHERE id = ?'
        )
        .get(usuarioId) as FidelidadeUsuarioRow | undefined;

      if (!user) {
        throw new AppError('Usuario nao encontrado.', 404, 'NAO_ENCONTRADO');
      }
      if (user.consentimento_fidelidade !== 1) {
        throw new AppError(
          'E necessario aceitar o programa de fidelidade antes de resgatar pontos.',
          409,
          'CONSENTIMENTO_PENDENTE'
        );
      }
      if (user.pontos_fidelidade < pontos) {
        throw new AppError(
          `Saldo insuficiente. Voce possui ${user.pontos_fidelidade} pontos.`,
          409,
          'PONTOS_INSUFICIENTES'
        );
      }

      const novoSaldo = user.pontos_fidelidade - pontos;
      const agora = new Date().toISOString();
      const movId = uuidv4();

      this.banco.db
        .prepare('UPDATE usuarios SET pontos_fidelidade = ? WHERE id = ?')
        .run(novoSaldo, usuarioId);

      this.banco.db
        .prepare(
          `INSERT INTO movimentacoes_fidelidade (id, usuario_id, pedido_id, tipo, pontos, saldo_posterior, descricao, criado_em)
           VALUES (?, ?, NULL, 'RESGATE', ?, ?, ?, ?)`
        )
        .run(movId, usuarioId, pontos, novoSaldo, descricao || 'Resgate de pontos', agora);

      registrarAuditoria(this.banco, {
        usuarioId,
        perfil: user.perfil,
        acao: 'FIDELIDADE_RESGATE',
        entidade: 'FIDELIDADE',
        entidadeId: movId,
        detalhes: { pontos, novoSaldo }
      });

      return {
        pontosResgatados: pontos,
        descontoGeradoReais: Number((pontos / 10).toFixed(2)),
        saldoAtual: novoSaldo
      };
    });
  }
}
