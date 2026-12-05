import { v4 as uuidv4 } from 'uuid';
import { AuditLog } from '../domain/types';
import { Banco } from './db';

interface AuditRow {
  id: string;
  usuario_id: string | null;
  perfil: string | null;
  acao: string;
  entidade: string;
  entidade_id: string | null;
  detalhes: string;
  criado_em: string;
}

export function registrarAuditoria(
  banco: Banco,
  dados: {
    usuarioId?: string | null;
    perfil?: string | null;
    acao: string;
    entidade: string;
    entidadeId?: string | null;
    detalhes?: Record<string, unknown>;
  }
): void {
  banco.db
    .prepare(
      `INSERT INTO audit_logs (id, usuario_id, perfil, acao, entidade, entidade_id, detalhes, criado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      uuidv4(),
      dados.usuarioId ?? null,
      dados.perfil ?? null,
      dados.acao,
      dados.entidade,
      dados.entidadeId ?? null,
      JSON.stringify(dados.detalhes ?? {}),
      new Date().toISOString()
    );
}

export function listarAuditoria(
  banco: Banco,
  filtros: { acao?: string; entidade?: string; page: number; limit: number }
): { data: AuditLog[]; total: number; page: number; limit: number } {
  const condicoes: string[] = [];
  const params: Array<string | number> = [];

  if (filtros.acao) {
    condicoes.push('acao = ?');
    params.push(filtros.acao);
  }
  if (filtros.entidade) {
    condicoes.push('entidade = ?');
    params.push(filtros.entidade);
  }

  const where = condicoes.length > 0 ? `WHERE ${condicoes.join(' AND ')}` : '';
  const offset = (filtros.page - 1) * filtros.limit;

  const totalRow = banco.db
    .prepare(`SELECT COUNT(*) as total FROM audit_logs ${where}`)
    .get(...params) as { total: number };

  const rows = banco.db
    .prepare(`SELECT * FROM audit_logs ${where} ORDER BY criado_em DESC LIMIT ? OFFSET ?`)
    .all(...params, filtros.limit, offset) as unknown as AuditRow[];

  return {
    data: rows.map((r) => ({
      id: r.id,
      usuarioId: r.usuario_id,
      perfil: r.perfil,
      acao: r.acao,
      entidade: r.entidade,
      entidadeId: r.entidade_id,
      detalhes: JSON.parse(r.detalhes) as Record<string, unknown>,
      criadoEm: r.criado_em
    })),
    total: totalRow.total,
    page: filtros.page,
    limit: filtros.limit
  };
}
