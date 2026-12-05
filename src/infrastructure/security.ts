import bcrypt from 'bcryptjs';
import jwt, { SignOptions } from 'jsonwebtoken';
import { AppError } from '../domain/errors';
import { PerfilUsuario } from '../domain/types';

export interface TokenPayload {
  sub: string;
  email: string;
  perfil: PerfilUsuario;
  unidadeId: string | null;
}

function getSecret(): string {
  return process.env.JWT_SECRET || 'segredo-jwt-raizes-do-nordeste';
}

export function hashSenha(senha: string): string {
  return bcrypt.hashSync(senha, 10);
}

export function compararSenha(senha: string, hash: string): boolean {
  return bcrypt.compareSync(senha, hash);
}

export function gerarToken(payload: TokenPayload): string {
  const expiresIn = (process.env.JWT_EXPIRES_IN || '2h') as SignOptions['expiresIn'];
  return jwt.sign(payload, getSecret(), { expiresIn });
}

export function verificarToken(token: string): TokenPayload {
  try {
    return jwt.verify(token, getSecret()) as TokenPayload;
  } catch {
    throw new AppError('Token invalido ou expirado.', 401, 'TOKEN_INVALIDO');
  }
}
