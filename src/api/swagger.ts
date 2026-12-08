export const swaggerDoc = {
  openapi: '3.0.3',
  info: {
    title: 'API Raizes do Nordeste',
    version: '1.0.0',
    description:
      'API Back-end da rede de restaurantes Raizes do Nordeste com suporte a pedidos multicanal, estoque por unidade, fidelizacao com consentimento LGPD, pagamento mock e auditoria.'
  },
  servers: [{ url: 'http://localhost:3000' }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT'
      }
    },
    schemas: {
      ErroPadrao: {
        type: 'object',
        properties: {
          erro: {
            type: 'object',
            properties: {
              codigo: { type: 'string', example: 'ERRO_VALIDACAO' },
              mensagem: { type: 'string', example: 'Dados invalidos na requisicao.' },
              status: { type: 'integer', example: 422 },
              caminho: { type: 'string', example: '/api/pedidos' },
              timestamp: { type: 'string' },
              detalhes: { type: 'array', items: { type: 'object' } }
            }
          }
        }
      },
      CanalPedido: {
        type: 'string',
        enum: ['APP', 'TOTEM', 'BALCAO', 'PICKUP', 'WEB']
      }
    }
  },
  paths: {
    '/api/health': {
      get: {
        tags: ['Health'],
        summary: 'Status da API',
        responses: { '200': { description: 'API ativa' } }
      }
    },
    '/api/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Cadastro de cliente com consentimento LGPD',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              example: {
                nome: 'Joao Pedro',
                email: 'joao@email.com',
                senha: '123456',
                telefone: '81988887777',
                consentimentoLgpd: true,
                consentimentoFidelidade: true
              }
            }
          }
        },
        responses: {
          '201': { description: 'Usuario criado' },
          '409': { description: 'E-mail duplicado' },
          '422': { description: 'Erro de validacao' }
        }
      }
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Login com retorno de token JWT',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              example: { email: 'cliente@raizes.com', senha: '123456' }
            }
          }
        },
        responses: {
          '200': { description: 'Token JWT retornado' },
          '401': { description: 'Credenciais invalidas' }
        }
      }
    },
    '/api/usuarios/me': {
      get: {
        tags: ['Usuarios'],
        summary: 'Retorna perfil do usuario logado',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Dados do usuario' }, '401': { description: 'Sem token' } }
      }
    },
    '/api/usuarios/me/anonimizar': {
      delete: {
        tags: ['Usuarios'],
        summary: 'Anonimiza dados pessoais da conta (LGPD)',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Conta anonimizada' } }
      }
    },
    '/api/usuarios': {
      get: {
        tags: ['Usuarios'],
        summary: 'Lista usuarios (ADMIN/GERENTE)',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Lista paginada' }, '403': { description: 'Sem permissao' } }
      },
      post: {
        tags: ['Usuarios'],
        summary: 'Cria usuario interno (ADMIN/GERENTE)',
        security: [{ bearerAuth: [] }],
        responses: { '201': { description: 'Criado' }, '403': { description: 'Sem permissao' } }
      }
    },
    '/api/unidades': {
      get: {
        tags: ['Unidades'],
        summary: 'Lista unidades da rede',
        responses: { '200': { description: 'Lista de unidades' } }
      },
      post: {
        tags: ['Unidades'],
        summary: 'Cadastra unidade (ADMIN)',
        security: [{ bearerAuth: [] }],
        responses: { '201': { description: 'Unidade criada' }, '403': { description: 'Sem permissao' } }
      }
    },
    '/api/unidades/{id}/cardapio': {
      get: {
        tags: ['Unidades'],
        summary: 'Cardapio da unidade com estoque e disponibilidade',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', example: 'unid-recife' } }],
        responses: { '200': { description: 'Cardapio retornado' }, '404': { description: 'Unidade nao encontrada' } }
      }
    },
    '/api/produtos': {
      get: {
        tags: ['Produtos'],
        summary: 'Lista produtos paginados',
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 10 } }
        ],
        responses: { '200': { description: 'Lista de produtos' } }
      },
      post: {
        tags: ['Produtos'],
        summary: 'Cria produto (ADMIN/GERENTE)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              example: {
                nome: 'Escondidinho de Carne Seca',
                descricao: 'Pure de macaxeira gratinado com queijo coalho',
                categoria: 'PRATOS',
                precoBase: 39.0
              }
            }
          }
        },
        responses: { '201': { description: 'Criado' }, '403': { description: 'Sem permissao' } }
      }
    },
    '/api/produtos/{id}': {
      get: {
        tags: ['Produtos'],
        summary: 'Busca produto por id',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Produto' }, '404': { description: 'Nao encontrado' } }
      },
      put: {
        tags: ['Produtos'],
        summary: 'Atualiza produto (ADMIN/GERENTE)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Atualizado' }, '403': { description: 'Sem permissao' } }
      }
    },
    '/api/estoque': {
      get: {
        tags: ['Estoque'],
        summary: 'Consulta saldo por unidade',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'unidadeId', in: 'query', required: true, schema: { type: 'string', example: 'unid-recife' } }],
        responses: { '200': { description: 'Saldos da unidade' }, '404': { description: 'Unidade nao encontrada' } }
      }
    },
    '/api/estoque/movimentacoes': {
      post: {
        tags: ['Estoque'],
        summary: 'Registra entrada ou saida de estoque (ADMIN/GERENTE/ATENDENTE)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              example: {
                unidadeId: 'unid-recife',
                produtoId: 'prod-bolo-rolo',
                tipo: 'ENTRADA',
                quantidade: 10,
                motivo: 'Reposicao da cozinha'
              }
            }
          }
        },
        responses: { '201': { description: 'Movimentacao registrada' }, '409': { description: 'Saldo insuficiente' } }
      }
    },
    '/api/pedidos': {
      get: {
        tags: ['Pedidos'],
        summary: 'Lista pedidos com filtro por canalPedido, status e unidadeId',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'canalPedido', in: 'query', schema: { $ref: '#/components/schemas/CanalPedido' } },
          { name: 'status', in: 'query', schema: { type: 'string' } },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 10 } }
        ],
        responses: { '200': { description: 'Lista paginada de pedidos' }, '401': { description: 'Sem token' } }
      },
      post: {
        tags: ['Pedidos'],
        summary: 'Cria pedido exigindo canalPedido e validando estoque',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              example: {
                unidadeId: 'unid-recife',
                canalPedido: 'TOTEM',
                codigoPromocao: 'NORDESTE10',
                itens: [{ produtoId: 'prod-baiao', quantidade: 1 }]
              }
            }
          }
        },
        responses: {
          '201': { description: 'Pedido criado' },
          '404': { description: 'Unidade ou produto nao encontrado' },
          '409': { description: 'Estoque insuficiente' },
          '422': { description: 'canalPedido ausente ou invalido' }
        }
      }
    },
    '/api/pedidos/{id}': {
      get: {
        tags: ['Pedidos'],
        summary: 'Busca detalhes do pedido',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Pedido' }, '404': { description: 'Nao encontrado' } }
      }
    },
    '/api/pedidos/{id}/status': {
      patch: {
        tags: ['Pedidos'],
        summary: 'Atualiza status (EM_PREPARO -> PRONTO -> ENTREGUE / CANCELADO)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: { 'application/json': { example: { status: 'PRONTO' } } }
        },
        responses: { '200': { description: 'Status atualizado' }, '403': { description: 'Sem permissao' } }
      }
    },
    '/api/pedidos/{id}/cancelar': {
      post: {
        tags: ['Pedidos'],
        summary: 'Cancela pedido e devolve estoque',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Cancelado' }, '409': { description: 'Nao pode cancelar neste status' } }
      }
    },
    '/api/pagamentos': {
      post: {
        tags: ['Pagamentos'],
        summary: 'Envia pagamento ao gateway mock e atualiza status do pedido',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              example: { pedidoId: 'id-do-pedido', metodo: 'PIX', simular: 'APROVADO' }
            }
          }
        },
        responses: {
          '201': { description: 'Pagamento processado (APROVADO ou RECUSADO)' },
          '502': { description: 'Timeout simulado no gateway' }
        }
      }
    },
    '/api/pagamentos/pedido/{pedidoId}': {
      get: {
        tags: ['Pagamentos'],
        summary: 'Lista pagamentos de um pedido',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'pedidoId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Lista de pagamentos' } }
      }
    },
    '/api/fidelidade/adesao': {
      post: {
        tags: ['Fidelidade'],
        summary: 'Registra ou revoga consentimento de fidelidade',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Atualizado' } }
      }
    },
    '/api/fidelidade/saldo': {
      get: {
        tags: ['Fidelidade'],
        summary: 'Consulta pontos acumulados',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Saldo atual' } }
      }
    },
    '/api/fidelidade/historico': {
      get: {
        tags: ['Fidelidade'],
        summary: 'Historico de pontos',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Historico' } }
      }
    },
    '/api/fidelidade/resgatar': {
      post: {
        tags: ['Fidelidade'],
        summary: 'Resgata pontos acumulados',
        security: [{ bearerAuth: [] }],
        responses: { '201': { description: 'Resgate feito' }, '409': { description: 'Pontos insuficientes' } }
      }
    },
    '/api/promocoes': {
      get: {
        tags: ['Promocoes'],
        summary: 'Lista promocoes ativas',
        responses: { '200': { description: 'Lista de cupons' } }
      }
    },
    '/api/auditoria': {
      get: {
        tags: ['Auditoria'],
        summary: 'Consulta logs de auditoria (ADMIN/GERENTE)',
        security: [{ bearerAuth: [] }],
        responses: { '200': { description: 'Logs' }, '403': { description: 'Sem permissao' } }
      }
    }
  }
};
