import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export interface Banco {
  db: DatabaseSync;
  transacao: <T>(fn: () => T) => T;
  fechar: () => void;
}

export function criarConexao(caminhoBanco?: string): Banco {
  const arquivo = caminhoBanco || process.env.DATABASE_PATH || './data/banco.sqlite';
  if (arquivo !== ':memory:') {
    const pasta = path.dirname(path.resolve(arquivo));
    if (!fs.existsSync(pasta)) {
      fs.mkdirSync(pasta, { recursive: true });
    }
  }

  const db = new DatabaseSync(arquivo);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');

  const transacao = <T>(fn: () => T): T => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const resultado = fn();
      db.exec('COMMIT');
      return resultado;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  };

  return {
    db,
    transacao,
    fechar: () => db.close()
  };
}

export function aplicarMigrations(banco: Banco): void {
  const caminhoLocal = path.join(__dirname, 'schema.sql');
  const caminhoFallback = path.resolve(process.cwd(), 'src', 'infrastructure', 'schema.sql');
  const arquivoSql = fs.existsSync(caminhoLocal) ? caminhoLocal : caminhoFallback;
  const sql = fs.readFileSync(arquivoSql, 'utf-8');
  banco.db.exec(sql);
}
