import 'dotenv/config';
import { aplicarMigrations, criarConexao } from './db';

const banco = criarConexao();
aplicarMigrations(banco);
banco.fechar();
console.log('Migrations aplicadas com sucesso.');
