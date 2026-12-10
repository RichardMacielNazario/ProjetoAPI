import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { criarApp } from '../src/api/app';
import { Banco } from '../src/infrastructure/db';
import { popularBanco } from '../src/infrastructure/seed';
import { Express } from 'express';

describe('API Raizes do Nordeste', () => {
  let app: Express;
  let banco: Banco;
  let tokenCliente = '';
  let tokenAdmin = '';
  let tokenGerente = '';
  let tokenCozinha = '';
  let pedidoId = '';

  beforeAll(async () => {
    const instancia = criarApp(':memory:');
    app = instancia.app;
    banco = instancia.banco;
    popularBanco(banco);

    const admin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@raizes.com', senha: '123456' });
    tokenAdmin = admin.body.accessToken;

    const gerente = await request(app)
      .post('/api/auth/login')
      .send({ email: 'gerente@raizes.com', senha: '123456' });
    tokenGerente = gerente.body.accessToken;

    const cozinha = await request(app)
      .post('/api/auth/login')
      .send({ email: 'cozinha@raizes.com', senha: '123456' });
    tokenCozinha = cozinha.body.accessToken;
  });

  afterAll(() => {
    banco.fechar();
  });

  it('T01 - login valido retorna token sem expor senha', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'cliente@raizes.com', senha: '123456' });

    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.usuario.senhaHash).toBeUndefined();
    tokenCliente = res.body.accessToken;
  });

  it('T02 - acesso sem token retorna 401', async () => {
    const res = await request(app).get('/api/pedidos');
    expect(res.status).toBe(401);
    expect(res.body.erro.codigo).toBe('NAO_AUTENTICADO');
  });

  it('T03 - cliente tentando criar produto retorna 403', async () => {
    const res = await request(app)
      .post('/api/produtos')
      .set('Authorization', `Bearer ${tokenCliente}`)
      .send({
        nome: 'Mungunza',
        descricao: 'Doce de milho',
        categoria: 'SOBREMESAS',
        precoBase: 14
      });
    expect(res.status).toBe(403);
    expect(res.body.erro.codigo).toBe('SEM_PERMISSAO');
  });

  it('T04 - pedido sem canalPedido retorna 422', async () => {
    const res = await request(app)
      .post('/api/pedidos')
      .set('Authorization', `Bearer ${tokenCliente}`)
      .send({
        unidadeId: 'unid-recife',
        itens: [{ produtoId: 'prod-baiao', quantidade: 1 }]
      });
    expect(res.status).toBe(422);
    expect(res.body.erro.codigo).toBe('ERRO_VALIDACAO');
  });

  it('T05 - e-mail invalido e quantidade negativa retornam 422', async () => {
    const cad = await request(app).post('/api/auth/register').send({
      nome: 'Teste',
      email: 'invalido',
      senha: '123456',
      consentimentoLgpd: true
    });
    expect(cad.status).toBe(422);

    const ped = await request(app)
      .post('/api/pedidos')
      .set('Authorization', `Bearer ${tokenCliente}`)
      .send({
        unidadeId: 'unid-recife',
        canalPedido: 'APP',
        itens: [{ produtoId: 'prod-baiao', quantidade: -1 }]
      });
    expect(ped.status).toBe(422);
  });

  it('T06 - consulta cardapio da unidade Recife', async () => {
    const res = await request(app).get('/api/unidades/unid-recife/cardapio');
    expect(res.status).toBe(200);
    expect(res.body.itens.length).toBeGreaterThanOrEqual(6);
  });

  it('T07 - cria pedido valido no canal TOTEM com promocao', async () => {
    const res = await request(app)
      .post('/api/pedidos')
      .set('Authorization', `Bearer ${tokenCliente}`)
      .send({
        unidadeId: 'unid-recife',
        canalPedido: 'TOTEM',
        codigoPromocao: 'NORDESTE10',
        itens: [
          { produtoId: 'prod-baiao', quantidade: 1 },
          { produtoId: 'prod-caju', quantidade: 1 }
        ]
      });

    expect(res.status).toBe(201);
    expect(res.body.canalPedido).toBe('TOTEM');
    expect(res.body.status).toBe('AGUARDANDO_PAGAMENTO');
    expect(res.body.desconto).toBe(5.4);
    expect(res.body.valorTotal).toBe(48.6);
    pedidoId = res.body.id;
  });

  it('T08 - pedido com produto inexistente retorna 404', async () => {
    const res = await request(app)
      .post('/api/pedidos')
      .set('Authorization', `Bearer ${tokenCliente}`)
      .send({
        unidadeId: 'unid-recife',
        canalPedido: 'WEB',
        itens: [{ produtoId: 'nao-existe', quantidade: 1 }]
      });
    expect(res.status).toBe(404);
    expect(res.body.erro.codigo).toBe('PRODUTO_NAO_ENCONTRADO');
  });

  it('T09 - pedido com estoque insuficiente retorna 409', async () => {
    const res = await request(app)
      .post('/api/pedidos')
      .set('Authorization', `Bearer ${tokenCliente}`)
      .send({
        unidadeId: 'unid-recife',
        canalPedido: 'APP',
        itens: [{ produtoId: 'prod-bolo-rolo', quantidade: 10 }]
      });
    expect(res.status).toBe(409);
    expect(res.body.erro.codigo).toBe('ESTOQUE_INSUFICIENTE');
  });

  it('T10 - pagamento mock aprovado move pedido para EM_PREPARO e credita pontos', async () => {
    const res = await request(app)
      .post('/api/pagamentos')
      .set('Authorization', `Bearer ${tokenCliente}`)
      .send({ pedidoId, metodo: 'PIX', simular: 'APROVADO' });

    expect(res.status).toBe(201);
    expect(res.body.pagamento.status).toBe('APROVADO');
    expect(res.body.pedido.status).toBe('EM_PREPARO');
    expect(res.body.pontosCreditados).toBe(48);
  });

  it('T11 - pagamento mock recusado altera status e devolve estoque', async () => {
    const novoPedido = await request(app)
      .post('/api/pedidos')
      .set('Authorization', `Bearer ${tokenCliente}`)
      .send({
        unidadeId: 'unid-recife',
        canalPedido: 'APP',
        itens: [{ produtoId: 'prod-bolo-rolo', quantidade: 2 }]
      });
    expect(novoPedido.status).toBe(201);

    const timeout = await request(app)
      .post('/api/pagamentos')
      .set('Authorization', `Bearer ${tokenCliente}`)
      .send({ pedidoId: novoPedido.body.id, metodo: 'CARTAO_CREDITO', simular: 'TIMEOUT' });
    expect(timeout.status).toBe(502);

    const recusado = await request(app)
      .post('/api/pagamentos')
      .set('Authorization', `Bearer ${tokenCliente}`)
      .send({
        pedidoId: novoPedido.body.id,
        metodo: 'CARTAO_CREDITO',
        finalCartao: '0000',
        simular: 'RECUSADO'
      });

    expect(recusado.status).toBe(201);
    expect(recusado.body.pagamento.status).toBe('RECUSADO');
    expect(recusado.body.pedido.status).toBe('PAGAMENTO_RECUSADO');

    const cardapio = await request(app).get('/api/unidades/unid-recife/cardapio');
    const bolo = cardapio.body.itens.find((i: { produtoId: string }) => i.produtoId === 'prod-bolo-rolo');
    expect(bolo.quantidadeEstoque).toBe(2);
  });

  it('T12 - cozinha atualiza status, filtro por canal funciona, estoque e auditoria registram acoes', async () => {
    const pronto = await request(app)
      .patch(`/api/pedidos/${pedidoId}/status`)
      .set('Authorization', `Bearer ${tokenCozinha}`)
      .send({ status: 'PRONTO' });
    expect(pronto.status).toBe(200);
    expect(pronto.body.status).toBe('PRONTO');

    const entregue = await request(app)
      .patch(`/api/pedidos/${pedidoId}/status`)
      .set('Authorization', `Bearer ${tokenCozinha}`)
      .send({ status: 'ENTREGUE' });
    expect(entregue.status).toBe(200);
    expect(entregue.body.status).toBe('ENTREGUE');

    const porCanal = await request(app)
      .get('/api/pedidos?canalPedido=TOTEM')
      .set('Authorization', `Bearer ${tokenAdmin}`);
    expect(porCanal.status).toBe(200);
    expect(porCanal.body.data.length).toBeGreaterThanOrEqual(1);

    const entrada = await request(app)
      .post('/api/estoque/movimentacoes')
      .set('Authorization', `Bearer ${tokenGerente}`)
      .send({
        unidadeId: 'unid-recife',
        produtoId: 'prod-bolo-rolo',
        tipo: 'ENTRADA',
        quantidade: 5,
        motivo: 'Reposicao'
      });
    expect(entrada.status).toBe(201);
    expect(entrada.body.saldoAtual).toBe(7);

    const audit = await request(app)
      .get('/api/auditoria?acao=PEDIDO_CRIADO')
      .set('Authorization', `Bearer ${tokenAdmin}`);
    expect(audit.status).toBe(200);
    expect(audit.body.data.length).toBeGreaterThanOrEqual(2);
  });
});
