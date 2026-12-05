import 'dotenv/config';
import { aplicarMigrations, Banco, criarConexao } from './db';
import { hashSenha } from './security';

export function popularBanco(banco: Banco): void {
  aplicarMigrations(banco);
  const agora = new Date().toISOString();

  banco.transacao(() => {
    const insertUnidade = banco.db.prepare(
      `INSERT OR IGNORE INTO unidades (id, nome, codigo, cidade, estado, endereco, ativa, criado_em)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
    );

    insertUnidade.run(
      'unid-recife',
      'Raizes do Nordeste - Recife Boa Viagem',
      'REC-01',
      'Recife',
      'PE',
      'Av. Boa Viagem, 1450',
      agora
    );
    insertUnidade.run(
      'unid-fortaleza',
      'Raizes do Nordeste - Fortaleza Meireles',
      'FOR-02',
      'Fortaleza',
      'CE',
      'Av. Beira Mar, 2890',
      agora
    );

    const insertUsuario = banco.db.prepare(
      `INSERT OR IGNORE INTO usuarios (
        id, nome, email, telefone, senha_hash, perfil, unidade_id,
        consentimento_lgpd, consentimento_lgpd_em, consentimento_fidelidade,
        consentimento_fidelidade_em, pontos_fidelidade, ativo, criado_em
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, 1, ?)`
    );

    const usuarios = [
      { id: 'usr-admin', nome: 'Carlos Silva', email: 'admin@raizes.com', tel: '81999990001', perfil: 'ADMIN', unid: null, fid: 0, pts: 0 },
      { id: 'usr-gerente', nome: 'Mariana Costa', email: 'gerente@raizes.com', tel: '81999990002', perfil: 'GERENTE', unid: 'unid-recife', fid: 0, pts: 0 },
      { id: 'usr-cozinha', nome: 'Rafael Oliveira', email: 'cozinha@raizes.com', tel: '81999990003', perfil: 'COZINHA', unid: 'unid-recife', fid: 0, pts: 0 },
      { id: 'usr-atendente', nome: 'Juliana Alves', email: 'atendente@raizes.com', tel: '81999990004', perfil: 'ATENDENTE', unid: 'unid-recife', fid: 0, pts: 0 },
      { id: 'usr-cliente', nome: 'Lucas Ferreira', email: 'cliente@raizes.com', tel: '81999990005', perfil: 'CLIENTE', unid: null, fid: 1, pts: 100 }
    ];

    for (const u of usuarios) {
      insertUsuario.run(
        u.id,
        u.nome,
        u.email,
        u.tel,
        hashSenha('123456'),
        u.perfil,
        u.unid,
        agora,
        u.fid,
        u.fid ? agora : null,
        u.pts,
        agora
      );
    }

    const insertProduto = banco.db.prepare(
      `INSERT OR IGNORE INTO produtos (id, nome, descricao, categoria, preco_base, ativo, criado_em)
       VALUES (?, ?, ?, ?, ?, 1, ?)`
    );

    const produtos = [
      { id: 'prod-baiao', nome: 'Baiao de Dois', desc: 'Arroz, feijao verde, queijo coalho e carne seca.', cat: 'PRATOS', preco: 42.0 },
      { id: 'prod-carne-sol', nome: 'Carne de Sol com Macaxeira', desc: 'Carne de sol na manteiga de garrafa com macaxeira frita.', cat: 'PRATOS', preco: 54.0 },
      { id: 'prod-tapioca', nome: 'Tapioca de Queijo Coalho', desc: 'Tapioca recheada com queijo coalho e carne seca.', cat: 'LANCHES', preco: 22.0 },
      { id: 'prod-cuscuz', nome: 'Cuscuz Recheado', desc: 'Cuscuz de milho com carne de sol e requeijao.', cat: 'LANCHES', preco: 25.0 },
      { id: 'prod-caju', nome: 'Suco de Caju 500ml', desc: 'Suco natural da fruta.', cat: 'BEBIDAS', preco: 12.0 },
      { id: 'prod-bolo-rolo', nome: 'Bolo de Rolo', desc: 'Fatia de bolo de rolo com goiabada.', cat: 'SOBREMESAS', preco: 15.0 }
    ];

    for (const p of produtos) {
      insertProduto.run(p.id, p.nome, p.desc, p.cat, p.preco, agora);
    }

    const insertEstoque = banco.db.prepare(
      `INSERT OR IGNORE INTO estoque (id, unidade_id, produto_id, quantidade, preco_local, disponivel, atualizado_em)
       VALUES (?, ?, ?, ?, ?, 1, ?)`
    );

    const estoques = [
      { id: 'est-rec-1', unid: 'unid-recife', prod: 'prod-baiao', qtd: 25, preco: null },
      { id: 'est-rec-2', unid: 'unid-recife', prod: 'prod-carne-sol', qtd: 15, preco: null },
      { id: 'est-rec-3', unid: 'unid-recife', prod: 'prod-tapioca', qtd: 30, preco: null },
      { id: 'est-rec-4', unid: 'unid-recife', prod: 'prod-cuscuz', qtd: 20, preco: null },
      { id: 'est-rec-5', unid: 'unid-recife', prod: 'prod-caju', qtd: 40, preco: null },
      { id: 'est-rec-6', unid: 'unid-recife', prod: 'prod-bolo-rolo', qtd: 2, preco: 14.5 },
      { id: 'est-for-1', unid: 'unid-fortaleza', prod: 'prod-baiao', qtd: 20, preco: 40.0 },
      { id: 'est-for-2', unid: 'unid-fortaleza', prod: 'prod-tapioca', qtd: 25, preco: null },
      { id: 'est-for-3', unid: 'unid-fortaleza', prod: 'prod-caju', qtd: 35, preco: null }
    ];

    for (const e of estoques) {
      insertEstoque.run(e.id, e.unid, e.prod, e.qtd, e.preco, agora);
    }

    const insertPromo = banco.db.prepare(
      `INSERT OR IGNORE INTO promocoes (id, codigo, descricao, tipo_desconto, valor_desconto, valor_minimo, canal_permitido, ativa)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
    );

    insertPromo.run('promo-1', 'NORDESTE10', '10% de desconto em pedidos acima de R$ 40', 'PERCENTUAL', 10, 40, null);
    insertPromo.run('promo-2', 'TOTEM15', 'R$ 15 de desconto em pedidos acima de R$ 60 no Totem', 'VALOR_FIXO', 15, 60, 'TOTEM');
  });
}

if (require.main === module) {
  const banco = criarConexao();
  popularBanco(banco);
  banco.fechar();
  console.log('Seed executado com sucesso.');
}
