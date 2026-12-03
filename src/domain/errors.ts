export interface ErroCampo {
  campo?: string;
  mensagem: string;
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details: ErroCampo[];

  constructor(message: string, statusCode = 400, code = 'BAD_REQUEST', details: ErroCampo[] = []) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}
