import { v4 as uuidv4 } from 'uuid';
import { AppError } from '../domain/errors';
import { CanalPedido, PerfilUsuario, Produto, Promocao, Unidade } from '../domain/types';
import { registrarAuditoria } from '../infrastructure/audit';
import { Banco } from '../infrastructure/db';

interface UnidadeRow {
  id: string;
  nome: string;
  codigo: string;
  cidade: string;
  estado: string;
  endereco: string;
  ativa: number;
  criado_em: string;
}

interface ProdutoRow {
  id: string;
  nome: string;
  descricao: string;
  categoria: string;
  preco_base: number;
  ativo: number;
  criado_em: string;
}

interface CardapioRow {
  produto_id: string;
  nome: string;
  descricao: string;
  categoria: string;
  preco_base: number;
  preco_local: number | null;
  quantidade: number;
  disponivel: number;
}

interface PromocaoRow {
  id: string;
  codigo: string;
  descricao: string;
  tipo_desconto: string;
  valor_desconto: number;
  valor_minimo: number;
  canal_permitido: string | null;
  ativa: number;
}

export class CatalogoService {
  constructor(private readonly banco: Banco) {}

  public listarUnidades(page: number, limit: number): {
    data: Unidade[];
    total: number;
    page: number;
    limit: number;
  } {
    const offset = (page - 1) * limit;
    const totalRow = this.banco.db
      .prepare('SELECT COUNT(*) as total FROM unidades')
      .get() as { total: number };
    const rows = this.banco.db
      .prepare('SELECT * FROM unidades ORDER BY nome ASC LIMIT ? OFFSET ?')
      .all(limit, offset) as unknown as UnidadeRow[];

    return {
      data: rows.map((r) => ({
        id: r.id,
        nome: r.nome,
        codigo: r.codigo,
        cidade: r.cidade,
        estado: r.estado,
        endereco: r.endereco,
        ativa: r.ativa === 1,
        criadoEm: r.criado_em
      })),
      total: totalRow.total,
      page,
      limit
    };
  }

  public criarUnidade(
    dados: { nome: string; codigo: string; cidade: string; estado: string; endereco: string },
    atorId: string,
    atorPerfil: PerfilUsuario
  ): Unidade {
    const codigo = dados.codigo.trim().toUpperCase();
    const jaExiste = this.banco.db
      .prepare('SELECT id FROM unidades WHERE UPPER(codigo) = ?')
      .get(codigo);
    if (jaExiste) {
      throw new AppError('Ja existe unidade com este codigo.', 409, 'CODIGO_DUPLICADO');
    }

    const unidade: Unidade = {
      id: uuidv4(),
      nome: dados.nome.trim(),
      codigo,
      cidade: dados.cidade.trim(),
      estado: dados.estado.trim().toUpperCase(),
      endereco: dados.endereco.trim(),
      ativa: true,
      criadoEm: new Date().toISOString()
    };

    this.banco.db
      .prepare(
        `INSERT INTO unidades (id, nome, codigo, cidade, estado, endereco, ativa, criado_em)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
      )
      .run(
        unidade.id,
        unidade.nome,
        unidade.codigo,
        unidade.cidade,
        unidade.estado,
        unidade.endereco,
        unidade.criadoEm
      );

    registrarAuditoria(this.banco, {
      usuarioId: atorId,
      perfil: atorPerfil,
      acao: 'UNIDADE_CRIADA',
      entidade: 'UNIDADE',
      entidadeId: unidade.id
    });

    return unidade;
  }

  public consultarCardapio(unidadeId: string, categoria?: string) {
    const unidade = this.banco.db
      .prepare('SELECT * FROM unidades WHERE id = ?')
      .get(unidadeId) as UnidadeRow | undefined;

    if (!unidade) {
      throw new AppError('Unidade nao encontrada.', 404, 'UNIDADE_NAO_ENCONTRADA');
    }

    const params: string[] = [unidadeId];
    let filtroCat = '';
    if (categoria) {
      filtroCat = 'AND LOWER(p.categoria) = LOWER(?)';
      params.push(categoria);
    }

    const rows = this.banco.db
      .prepare(
        `SELECT p.id as produto_id, p.nome, p.descricao, p.categoria, p.preco_base,
                e.preco_local, e.quantidade, e.disponivel
         FROM estoque e
         INNER JOIN produtos p ON p.id = e.produto_id
         WHERE e.unidade_id = ? AND p.ativo = 1 ${filtroCat}
         ORDER BY p.categoria ASC, p.nome ASC`
      )
      .all(...params) as unknown as CardapioRow[];

    return {
      unidade: {
        id: unidade.id,
        nome: unidade.nome,
        codigo: unidade.codigo,
        cidade: unidade.cidade,
        estado: unidade.estado
      },
      itens: rows.map((r) => ({
        produtoId: r.produto_id,
        nome: r.nome,
        descricao: r.descricao,
        categoria: r.categoria,
        preco: r.preco_local !== null ? r.preco_local : r.preco_base,
        quantidadeEstoque: r.quantidade,
        disponivel: r.disponivel === 1 && r.quantidade > 0
      }))
    };
  }

  public listarProdutos(page: number, limit: number, categoria?: string): {
    data: Produto[];
    total: number;
    page: number;
    limit: number;
  } {
    const offset = (page - 1) * limit;
    const where = categoria ? 'WHERE LOWER(categoria) = LOWER(?)' : '';
    const params = categoria ? [categoria] : [];

    const totalRow = this.banco.db
      .prepare(`SELECT COUNT(*) as total FROM produtos ${where}`)
      .get(...params) as { total: number };
    const rows = this.banco.db
      .prepare(`SELECT * FROM produtos ${where} ORDER BY nome ASC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset) as unknown as ProdutoRow[];

    return {
      data: rows.map((r) => ({
        id: r.id,
        nome: r.nome,
        descricao: r.descricao,
        categoria: r.categoria,
        precoBase: r.preco_base,
        ativo: r.ativo === 1,
        criadoEm: r.criado_em
      })),
      total: totalRow.total,
      page,
      limit
    };
  }

  public buscarProduto(id: string): Produto {
    const row = this.banco.db
      .prepare('SELECT * FROM produtos WHERE id = ?')
      .get(id) as ProdutoRow | undefined;
    if (!row) {
      throw new AppError('Produto nao encontrado.', 404, 'PRODUTO_NAO_ENCONTRADO');
    }
    return {
      id: row.id,
      nome: row.nome,
      descricao: row.descricao,
      categoria: row.categoria,
      precoBase: row.preco_base,
      ativo: row.ativo === 1,
      criadoEm: row.criado_em
    };
  }

  public criarProduto(
    dados: { nome: string; descricao: string; categoria: string; precoBase: number },
    atorId: string,
    atorPerfil: PerfilUsuario
  ): Produto {
    const produto: Produto = {
      id: uuidv4(),
      nome: dados.nome.trim(),
      descricao: dados.descricao.trim(),
      categoria: dados.categoria.trim().toUpperCase(),
      precoBase: dados.precoBase,
      ativo: true,
      criadoEm: new Date().toISOString()
    };

    this.banco.db
      .prepare(
        `INSERT INTO produtos (id, nome, descricao, categoria, preco_base, ativo, criado_em)
         VALUES (?, ?, ?, ?, ?, 1, ?)`
      )
      .run(
        produto.id,
        produto.nome,
        produto.descricao,
        produto.categoria,
        produto.precoBase,
        produto.criadoEm
      );

    registrarAuditoria(this.banco, {
      usuarioId: atorId,
      perfil: atorPerfil,
      acao: 'PRODUTO_CRIADO',
      entidade: 'PRODUTO',
      entidadeId: produto.id
    });

    return produto;
  }

  public atualizarProduto(
    id: string,
    dados: { nome?: string; descricao?: string; categoria?: string; precoBase?: number; ativo?: boolean },
    atorId: string,
    atorPerfil: PerfilUsuario
  ): Produto {
    const atual = this.buscarProduto(id);
    const atualizado: Produto = {
      ...atual,
      nome: dados.nome?.trim() ?? atual.nome,
      descricao: dados.descricao?.trim() ?? atual.descricao,
      categoria: dados.categoria?.trim().toUpperCase() ?? atual.categoria,
      precoBase: dados.precoBase ?? atual.precoBase,
      ativo: dados.ativo !== undefined ? dados.ativo : atual.ativo
    };

    this.banco.db
      .prepare(
        `UPDATE produtos SET nome = ?, descricao = ?, categoria = ?, preco_base = ?, ativo = ? WHERE id = ?`
      )
      .run(
        atualizado.nome,
        atualizado.descricao,
        atualizado.categoria,
        atualizado.precoBase,
        atualizado.ativo ? 1 : 0,
        id
      );

    registrarAuditoria(this.banco, {
      usuarioId: atorId,
      perfil: atorPerfil,
      acao: 'PRODUTO_ATUALIZADO',
      entidade: 'PRODUTO',
      entidadeId: id
    });

    return atualizado;
  }

  public listarPromocoes(): Promocao[] {
    const rows = this.banco.db
      .prepare('SELECT * FROM promocoes WHERE ativa = 1')
      .all() as unknown as PromocaoRow[];

    return rows.map((r) => ({
      id: r.id,
      codigo: r.codigo,
      descricao: r.descricao,
      tipoDesconto: r.tipo_desconto as 'PERCENTUAL' | 'VALOR_FIXO',
      valorDesconto: r.valor_desconto,
      valorMinimo: r.valor_minimo,
      canalPermitido: r.canal_permitido ? (r.canal_permitido as CanalPedido) : null,
      ativa: r.ativa === 1
    }));
  }
}
