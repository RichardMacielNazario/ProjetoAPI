import { NextFunction, Request, Response, Router } from 'express';
import { AuthService } from '../application/authService';
import { CatalogoService } from '../application/catalogoService';
import { EstoqueService } from '../application/estoqueService';
import { FidelidadeService } from '../application/fidelidadeService';
import { PagamentoService } from '../application/pagamentoService';
import { PedidoService } from '../application/pedidoService';
import { AppError } from '../domain/errors';
import { CanalPedido, StatusPedido } from '../domain/types';
import { listarAuditoria } from '../infrastructure/audit';
import { Banco } from '../infrastructure/db';
import { autenticar, exigirPerfil, validarBody } from './middlewares';
import {
  adesaoFidelidadeSchema,
  atualizarProdutoSchema,
  atualizarStatusSchema,
  cadastroSchema,
  canaisValidos,
  criarPedidoSchema,
  loginSchema,
  movimentarEstoqueSchema,
  pagamentoSchema,
  produtoSchema,
  resgateFidelidadeSchema,
  statusValidos,
  unidadeSchema,
  usuarioInternoSchema
} from './validators';

function param(v: string | string[] | undefined): string {
  return Array.isArray(v) ? v[0] : (v ?? '');
}

function wrap(fn: (req: Request, res: Response) => Promise<void> | void) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res)).catch(next);
  };
}

export function criarRotas(banco: Banco): Router {
  const router = Router();
  const authService = new AuthService(banco);
  const catalogoService = new CatalogoService(banco);
  const estoqueService = new EstoqueService(banco);
  const pedidoService = new PedidoService(banco);
  const pagamentoService = new PagamentoService(banco, pedidoService);
  const fidelidadeService = new FidelidadeService(banco);

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  router.post(
    '/auth/register',
    validarBody(cadastroSchema),
    wrap((req, res) => {
      res.status(201).json(authService.cadastrar(req.body));
    })
  );

  router.post(
    '/auth/login',
    validarBody(loginSchema),
    wrap((req, res) => {
      res.json(authService.login(req.body.email, req.body.senha));
    })
  );

  router.get(
    '/usuarios/me',
    autenticar,
    wrap((req, res) => {
      res.json(authService.buscarPerfil(req.usuario!.sub));
    })
  );

  router.delete(
    '/usuarios/me/anonimizar',
    autenticar,
    wrap((req, res) => {
      res.json(authService.anonimizarConta(req.usuario!.sub));
    })
  );

  router.get(
    '/usuarios',
    autenticar,
    exigirPerfil('ADMIN', 'GERENTE'),
    wrap((req, res) => {
      const page = Number(req.query.page || 1);
      const limit = Number(req.query.limit || 10);
      res.json(authService.listarUsuarios(page, limit));
    })
  );

  router.post(
    '/usuarios',
    autenticar,
    exigirPerfil('ADMIN', 'GERENTE'),
    validarBody(usuarioInternoSchema),
    wrap((req, res) => {
      const criado = authService.criarUsuarioInterno(req.body, req.usuario!.sub, req.usuario!.perfil);
      res.status(201).json(criado);
    })
  );

  router.get(
    '/unidades',
    wrap((req, res) => {
      const page = Number(req.query.page || 1);
      const limit = Number(req.query.limit || 10);
      res.json(catalogoService.listarUnidades(page, limit));
    })
  );

  router.post(
    '/unidades',
    autenticar,
    exigirPerfil('ADMIN'),
    validarBody(unidadeSchema),
    wrap((req, res) => {
      const unidade = catalogoService.criarUnidade(req.body, req.usuario!.sub, req.usuario!.perfil);
      res.status(201).json(unidade);
    })
  );

  router.get(
    '/unidades/:id/cardapio',
    wrap((req, res) => {
      const categoria = typeof req.query.categoria === 'string' ? req.query.categoria : undefined;
      res.json(catalogoService.consultarCardapio(param(req.params.id), categoria));
    })
  );

  router.get(
    '/produtos',
    wrap((req, res) => {
      const page = Number(req.query.page || 1);
      const limit = Number(req.query.limit || 10);
      const categoria = typeof req.query.categoria === 'string' ? req.query.categoria : undefined;
      res.json(catalogoService.listarProdutos(page, limit, categoria));
    })
  );

  router.get(
    '/produtos/:id',
    wrap((req, res) => {
      res.json(catalogoService.buscarProduto(param(req.params.id)));
    })
  );

  router.post(
    '/produtos',
    autenticar,
    exigirPerfil('ADMIN', 'GERENTE'),
    validarBody(produtoSchema),
    wrap((req, res) => {
      const prod = catalogoService.criarProduto(req.body, req.usuario!.sub, req.usuario!.perfil);
      res.status(201).json(prod);
    })
  );

  router.put(
    '/produtos/:id',
    autenticar,
    exigirPerfil('ADMIN', 'GERENTE'),
    validarBody(atualizarProdutoSchema),
    wrap((req, res) => {
      const prod = catalogoService.atualizarProduto(
        param(req.params.id),
        req.body,
        req.usuario!.sub,
        req.usuario!.perfil
      );
      res.json(prod);
    })
  );

  router.get(
    '/estoque',
    autenticar,
    wrap((req, res) => {
      const unidadeId = typeof req.query.unidadeId === 'string' ? req.query.unidadeId : '';
      if (!unidadeId) {
        throw new AppError('Informe o parametro unidadeId.', 422, 'ERRO_VALIDACAO');
      }
      res.json({ data: estoqueService.consultarPorUnidade(unidadeId) });
    })
  );

  router.post(
    '/estoque/movimentacoes',
    autenticar,
    exigirPerfil('ADMIN', 'GERENTE', 'ATENDENTE'),
    validarBody(movimentarEstoqueSchema),
    wrap((req, res) => {
      const mov = estoqueService.movimentar(req.body, req.usuario!.sub, req.usuario!.perfil);
      res.status(201).json(mov);
    })
  );

  router.post(
    '/pedidos',
    autenticar,
    validarBody(criarPedidoSchema),
    wrap((req, res) => {
      const pedido = pedidoService.criar({
        ...req.body,
        clienteId: req.usuario!.sub,
        perfil: req.usuario!.perfil
      });
      res.status(201).json(pedido);
    })
  );

  router.get(
    '/pedidos',
    autenticar,
    wrap((req, res) => {
      const page = Number(req.query.page || 1);
      const limit = Number(req.query.limit || 10);
      const canal = typeof req.query.canalPedido === 'string' ? req.query.canalPedido : undefined;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const unidadeId = typeof req.query.unidadeId === 'string' ? req.query.unidadeId : undefined;

      if (canal && !canaisValidos.includes(canal as CanalPedido)) {
        throw new AppError('canalPedido invalido no filtro.', 422, 'ERRO_VALIDACAO');
      }
      if (status && !statusValidos.includes(status as StatusPedido)) {
        throw new AppError('status invalido no filtro.', 422, 'ERRO_VALIDACAO');
      }

      const lista = pedidoService.listar(
        {
          canalPedido: canal as CanalPedido | undefined,
          status: status as StatusPedido | undefined,
          unidadeId,
          page,
          limit
        },
        req.usuario!.sub,
        req.usuario!.perfil
      );
      res.json(lista);
    })
  );

  router.get(
    '/pedidos/:id',
    autenticar,
    wrap((req, res) => {
      res.json(pedidoService.buscarPorId(param(req.params.id), req.usuario!.sub, req.usuario!.perfil));
    })
  );

  router.patch(
    '/pedidos/:id/status',
    autenticar,
    exigirPerfil('COZINHA', 'ATENDENTE', 'GERENTE', 'ADMIN'),
    validarBody(atualizarStatusSchema),
    wrap((req, res) => {
      const pedido = pedidoService.atualizarStatus(
        param(req.params.id),
        req.body.status,
        req.usuario!.sub,
        req.usuario!.perfil
      );
      res.json(pedido);
    })
  );

  router.post(
    '/pedidos/:id/cancelar',
    autenticar,
    wrap((req, res) => {
      const pedido = pedidoService.cancelar(
        param(req.params.id),
        req.usuario!.sub,
        req.usuario!.perfil
      );
      res.json(pedido);
    })
  );

  router.post(
    '/pagamentos',
    autenticar,
    validarBody(pagamentoSchema),
    wrap(async (req, res) => {
      const resultado = await pagamentoService.processar(
        req.body,
        req.usuario!.sub,
        req.usuario!.perfil
      );
      res.status(201).json(resultado);
    })
  );

  router.get(
    '/pagamentos/pedido/:pedidoId',
    autenticar,
    wrap((req, res) => {
      const lista = pagamentoService.listarPorPedido(
        param(req.params.pedidoId),
        req.usuario!.sub,
        req.usuario!.perfil
      );
      res.json({ data: lista });
    })
  );

  router.post(
    '/fidelidade/adesao',
    autenticar,
    validarBody(adesaoFidelidadeSchema),
    wrap((req, res) => {
      res.json(fidelidadeService.atualizarAdesao(req.usuario!.sub, req.body.consentimentoFidelidade));
    })
  );

  router.get(
    '/fidelidade/saldo',
    autenticar,
    wrap((req, res) => {
      res.json(fidelidadeService.consultarSaldo(req.usuario!.sub));
    })
  );

  router.get(
    '/fidelidade/historico',
    autenticar,
    wrap((req, res) => {
      res.json({ data: fidelidadeService.listarHistorico(req.usuario!.sub) });
    })
  );

  router.post(
    '/fidelidade/resgatar',
    autenticar,
    validarBody(resgateFidelidadeSchema),
    wrap((req, res) => {
      const resgate = fidelidadeService.resgatar(
        req.usuario!.sub,
        req.body.pontos,
        req.body.descricao
      );
      res.status(201).json(resgate);
    })
  );

  router.get(
    '/promocoes',
    wrap((_req, res) => {
      res.json({ data: catalogoService.listarPromocoes() });
    })
  );

  router.get(
    '/auditoria',
    autenticar,
    exigirPerfil('ADMIN', 'GERENTE'),
    wrap((req, res) => {
      const page = Number(req.query.page || 1);
      const limit = Number(req.query.limit || 20);
      const acao = typeof req.query.acao === 'string' ? req.query.acao : undefined;
      const entidade = typeof req.query.entidade === 'string' ? req.query.entidade : undefined;
      res.json(listarAuditoria(banco, { acao, entidade, page, limit }));
    })
  );

  return router;
}
