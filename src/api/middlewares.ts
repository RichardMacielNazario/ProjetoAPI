import { NextFunction, Request, Response } from 'express';
import { ZodSchema } from 'zod';
import { AppError } from '../domain/errors';
import { PerfilUsuario } from '../domain/types';
import { TokenPayload, verificarToken } from '../infrastructure/security';

declare global {
  namespace Express {
    interface Request {
      usuario?: TokenPayload;
    }
  }
}

export function autenticar(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    next(new AppError('Token nao informado.', 401, 'NAO_AUTENTICADO'));
    return;
  }

  try {
    req.usuario = verificarToken(header.slice(7).trim());
    next();
  } catch (err) {
    next(err);
  }
}

export function exigirPerfil(...perfis: PerfilUsuario[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.usuario) {
      next(new AppError('Usuario nao autenticado.', 401, 'NAO_AUTENTICADO'));
      return;
    }
    if (!perfis.includes(req.usuario.perfil)) {
      next(new AppError('Perfil sem permissao para esta acao.', 403, 'SEM_PERMISSAO'));
      return;
    }
    next();
  };
}

export function validarBody<T>(schema: ZodSchema<T>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const details = parsed.error.issues.map((i) => ({
        campo: i.path.join('.') || undefined,
        mensagem: i.message
      }));
      next(new AppError('Dados invalidos na requisicao.', 422, 'ERRO_VALIDACAO', details));
      return;
    }
    req.body = parsed.data;
    next();
  };
}

export function tratarErros(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      erro: {
        codigo: err.code,
        mensagem: err.message,
        status: err.statusCode,
        caminho: req.originalUrl,
        timestamp: new Date().toISOString(),
        detalhes: err.details
      }
    });
    return;
  }

  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({
      erro: {
        codigo: 'JSON_INVALIDO',
        mensagem: 'Corpo da requisicao com JSON invalido.',
        status: 400,
        caminho: req.originalUrl,
        timestamp: new Date().toISOString(),
        detalhes: []
      }
    });
    return;
  }

  res.status(500).json({
    erro: {
      codigo: 'ERRO_INTERNO',
      mensagem: 'Erro interno no servidor.',
      status: 500,
      caminho: req.originalUrl,
      timestamp: new Date().toISOString(),
      detalhes: []
    }
  });
}
