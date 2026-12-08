import cors from 'cors';
import express, { Express } from 'express';
import swaggerUi from 'swagger-ui-express';
import { aplicarMigrations, Banco, criarConexao } from '../infrastructure/db';
import { tratarErros } from './middlewares';
import { criarRotas } from './routes';
import { swaggerDoc } from './swagger';

export function criarApp(caminhoBanco?: string): { app: Express; banco: Banco } {
  const banco = criarConexao(caminhoBanco);
  aplicarMigrations(banco);

  const app = express();
  app.use(cors());
  app.use(express.json());

  app.get('/docs.json', (_req, res) => {
    res.json(swaggerDoc);
  });
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerDoc));

  app.use('/api', criarRotas(banco));

  app.use((req, res) => {
    res.status(404).json({
      erro: {
        codigo: 'ROTA_NAO_ENCONTRADA',
        mensagem: `Rota ${req.method} ${req.originalUrl} nao encontrada.`,
        status: 404,
        caminho: req.originalUrl,
        timestamp: new Date().toISOString(),
        detalhes: []
      }
    });
  });

  app.use(tratarErros);

  return { app, banco };
}
