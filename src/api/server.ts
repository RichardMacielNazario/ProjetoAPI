import 'dotenv/config';
import { criarApp } from './app';

const porta = Number(process.env.PORT || 3000);
const { app } = criarApp();

app.listen(porta, () => {
  console.log(`Servidor rodando em http://localhost:${porta}`);
  console.log(`Swagger disponivel em http://localhost:${porta}/docs`);
});
