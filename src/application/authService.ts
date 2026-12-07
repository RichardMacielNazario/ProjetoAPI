import { v4 as uuidv4 } from 'uuid';
import { AppError } from '../domain/errors';
import { paraUsuarioDTO } from '../domain/rules';
import { PerfilUsuario, Usuario, UsuarioDTO } from '../domain/types';
import { registrarAuditoria } from '../infrastructure/audit';
import { Banco } from '../infrastructure/db';
import { compararSenha, gerarToken, hashSenha } from '../infrastructure/security';

interface UsuarioRow {
  id: string;
  nome: string;
  email: string;
  telefone: string | null;
  senha_hash: string;
  perfil: string;
  unidade_id: string | null;
  consentimento_lgpd: number;
  consentimento_lgpd_em: string | null;
  consentimento_fidelidade: number;
  consentimento_fidelidade_em: string | null;
  pontos_fidelidade: number;
  ativo: number;
  criado_em: string;
}

function mapUsuario(row: UsuarioRow): Usuario {
  return {
    id: row.id,
    nome: row.nome,
    email: row.email,
    telefone: row.telefone,
    senhaHash: row.senha_hash,
    perfil: row.perfil as PerfilUsuario,
    unidadeId: row.unidade_id,
    consentimentoLgpd: row.consentimento_lgpd === 1,
    consentimentoLgpdEm: row.consentimento_lgpd_em,
    consentimentoFidelidade: row.consentimento_fidelidade === 1,
    consentimentoFidelidadeEm: row.consentimento_fidelidade_em,
    pontosFidelidade: row.pontos_fidelidade,
    ativo: row.ativo === 1,
    criadoEm: row.criado_em
  };
}

export class AuthService {
  constructor(private readonly banco: Banco) {}

  public cadastrar(dados: {
    nome: string;
    email: string;
    senha: string;
    telefone?: string;
    consentimentoLgpd: boolean;
    consentimentoFidelidade?: boolean;
  }): { accessToken: string; usuario: UsuarioDTO } {
    if (!dados.consentimentoLgpd) {
      throw new AppError(
        'E obrigatorio aceitar o termo de consentimento LGPD.',
        422,
        'ERRO_VALIDACAO',
        [{ campo: 'consentimentoLgpd', mensagem: 'Deve ser verdadeiro.' }]
      );
    }

    const email = dados.email.trim().toLowerCase();
    const existente = this.banco.db
      .prepare('SELECT id FROM usuarios WHERE LOWER(email) = ?')
      .get(email);

    if (existente) {
      throw new AppError('Ja existe um usuario com este e-mail.', 409, 'EMAIL_DUPLICADO');
    }

    const agora = new Date().toISOString();
    const fid = Boolean(dados.consentimentoFidelidade);
    const usuario: Usuario = {
      id: uuidv4(),
      nome: dados.nome.trim(),
      email,
      telefone: dados.telefone?.trim() ?? null,
      senhaHash: hashSenha(dados.senha),
      perfil: 'CLIENTE',
      unidadeId: null,
      consentimentoLgpd: true,
      consentimentoLgpdEm: agora,
      consentimentoFidelidade: fid,
      consentimentoFidelidadeEm: fid ? agora : null,
      pontosFidelidade: 0,
      ativo: true,
      criadoEm: agora
    };

    this.banco.db
      .prepare(
        `INSERT INTO usuarios (
          id, nome, email, telefone, senha_hash, perfil, unidade_id,
          consentimento_lgpd, consentimento_lgpd_em, consentimento_fidelidade,
          consentimento_fidelidade_em, pontos_fidelidade, ativo, criado_em
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 0, 1, ?)`
      )
      .run(
        usuario.id,
        usuario.nome,
        usuario.email,
        usuario.telefone,
        usuario.senhaHash,
        usuario.perfil,
        usuario.unidadeId,
        agora,
        fid ? 1 : 0,
        fid ? agora : null,
        agora
      );

    registrarAuditoria(this.banco, {
      usuarioId: usuario.id,
      perfil: usuario.perfil,
      acao: 'USUARIO_CADASTRADO',
      entidade: 'USUARIO',
      entidadeId: usuario.id,
      detalhes: { consentimentoLgpd: true, consentimentoFidelidade: fid }
    });

    const accessToken = gerarToken({
      sub: usuario.id,
      email: usuario.email,
      perfil: usuario.perfil,
      unidadeId: usuario.unidadeId
    });

    return { accessToken, usuario: paraUsuarioDTO(usuario) };
  }

  public login(email: string, senha: string): { accessToken: string; usuario: UsuarioDTO } {
    const row = this.banco.db
      .prepare('SELECT * FROM usuarios WHERE LOWER(email) = LOWER(?)')
      .get(email.trim()) as UsuarioRow | undefined;

    if (!row || row.ativo !== 1 || !compararSenha(senha, row.senha_hash)) {
      registrarAuditoria(this.banco, {
        usuarioId: row?.id ?? null,
        perfil: row?.perfil ?? null,
        acao: 'LOGIN_FALHA',
        entidade: 'AUTH',
        detalhes: { email: email.toLowerCase() }
      });
      throw new AppError('E-mail ou senha invalidos.', 401, 'CREDENCIAIS_INVALIDAS');
    }

    const usuario = mapUsuario(row);
    registrarAuditoria(this.banco, {
      usuarioId: usuario.id,
      perfil: usuario.perfil,
      acao: 'LOGIN_SUCESSO',
      entidade: 'AUTH',
      entidadeId: usuario.id
    });

    const accessToken = gerarToken({
      sub: usuario.id,
      email: usuario.email,
      perfil: usuario.perfil,
      unidadeId: usuario.unidadeId
    });

    return { accessToken, usuario: paraUsuarioDTO(usuario) };
  }

  public buscarPerfil(usuarioId: string): UsuarioDTO {
    const row = this.banco.db
      .prepare('SELECT * FROM usuarios WHERE id = ?')
      .get(usuarioId) as UsuarioRow | undefined;

    if (!row) {
      throw new AppError('Usuario nao encontrado.', 404, 'NAO_ENCONTRADO');
    }
    return paraUsuarioDTO(mapUsuario(row));
  }

  public listarUsuarios(page: number, limit: number): {
    data: UsuarioDTO[];
    total: number;
    page: number;
    limit: number;
  } {
    const offset = (page - 1) * limit;
    const totalRow = this.banco.db
      .prepare('SELECT COUNT(*) as total FROM usuarios')
      .get() as { total: number };
    const rows = this.banco.db
      .prepare('SELECT * FROM usuarios ORDER BY criado_em DESC LIMIT ? OFFSET ?')
      .all(limit, offset) as unknown as UsuarioRow[];

    return {
      data: rows.map((r) => paraUsuarioDTO(mapUsuario(r))),
      total: totalRow.total,
      page,
      limit
    };
  }

  public criarUsuarioInterno(
    dados: {
      nome: string;
      email: string;
      senha: string;
      telefone?: string;
      perfil: PerfilUsuario;
      unidadeId?: string | null;
    },
    atorId: string,
    atorPerfil: PerfilUsuario
  ): UsuarioDTO {
    const email = dados.email.trim().toLowerCase();
    const existente = this.banco.db
      .prepare('SELECT id FROM usuarios WHERE LOWER(email) = ?')
      .get(email);
    if (existente) {
      throw new AppError('E-mail ja cadastrado.', 409, 'EMAIL_DUPLICADO');
    }

    const agora = new Date().toISOString();
    const id = uuidv4();
    this.banco.db
      .prepare(
        `INSERT INTO usuarios (
          id, nome, email, telefone, senha_hash, perfil, unidade_id,
          consentimento_lgpd, consentimento_lgpd_em, consentimento_fidelidade,
          pontos_fidelidade, ativo, criado_em
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, 0, 0, 1, ?)`
      )
      .run(
        id,
        dados.nome.trim(),
        email,
        dados.telefone?.trim() ?? null,
        hashSenha(dados.senha),
        dados.perfil,
        dados.unidadeId ?? null,
        agora,
        agora
      );

    registrarAuditoria(this.banco, {
      usuarioId: atorId,
      perfil: atorPerfil,
      acao: 'USUARIO_INTERNO_CRIADO',
      entidade: 'USUARIO',
      entidadeId: id,
      detalhes: { perfilCriado: dados.perfil }
    });

    return this.buscarPerfil(id);
  }

  public anonimizarConta(usuarioId: string): { mensagem: string } {
    const row = this.banco.db
      .prepare('SELECT * FROM usuarios WHERE id = ?')
      .get(usuarioId) as UsuarioRow | undefined;

    if (!row) {
      throw new AppError('Usuario nao encontrado.', 404, 'NAO_ENCONTRADO');
    }

    const emailAnonimo = `anonimo-${usuarioId.slice(0, 8)}@anon.local`;
    this.banco.db
      .prepare(
        `UPDATE usuarios
         SET nome = 'Usuario Anonimizado', email = ?, telefone = NULL,
             senha_hash = ?, consentimento_fidelidade = 0, pontos_fidelidade = 0, ativo = 0
         WHERE id = ?`
      )
      .run(emailAnonimo, hashSenha(uuidv4()), usuarioId);

    registrarAuditoria(this.banco, {
      usuarioId,
      perfil: row.perfil,
      acao: 'CONTA_ANONIMIZADA_LGPD',
      entidade: 'USUARIO',
      entidadeId: usuarioId
    });

    return { mensagem: 'Dados pessoais anonimizados com sucesso conforme LGPD.' };
  }
}
