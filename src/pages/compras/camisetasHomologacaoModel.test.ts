import { describe, expect, it } from 'vitest';
import type { IntencaoCamisetaDetalhe, PedidoDetalhadoCamiseta } from '../../services/comprasService';
import type { CamisetaModelo, CamisetaTamanho } from '../../types/camiseta';
import {
  agruparPorGrupo,
  calcularSituacao,
  contarPorSituacao,
  filtrarPorBusca,
  filtrarPorPublico,
  montarQuantitativo,
  paraItensSeparacao,
  parsePublicoView,
  prazoVencido,
  prazosDoEncontro,
  resumir,
  unificarPessoas,
} from './camisetasHomologacaoModel';

function pedido(overrides: Partial<PedidoDetalhadoCamiseta>): PedidoDetalhadoCamiseta {
  return {
    id: 'p1',
    participacao_id: 'pa1',
    modelo_id: 'm1',
    tamanho: 'M',
    quantidade: 1,
    created_at: '',
    updated_at: '',
    camiseta_modelos: { id: 'm1', nome: 'Tradicional', valor: 35 },
    pessoa_nome: 'Ana',
    equipe_id: 'eq1',
    equipe_nome: 'Cozinha',
    participante: false,
    pago_camiseta: false,
    valor_unitario: 35,
    dupla_visitante_nome: null,
    ...overrides,
  } as PedidoDetalhadoCamiseta;
}

function intencao(overrides: Partial<IntencaoCamisetaDetalhe>): IntencaoCamisetaDetalhe {
  return {
    id: 'i1',
    visita_id: 'v1',
    modelo_id: 'm1',
    modelo_nome: 'Tradicional',
    tamanho: 'G',
    quantidade: 1,
    encontrista_nome: 'Bruno',
    dupla_nome: 'Dupla 1',
    pago: false,
    comprovante_url: null,
    pago_em: null,
    ...overrides,
  };
}

const modelos = [{ id: 'm1', nome: 'Tradicional', valor: 40, ativo: true, created_at: '' }] as CamisetaModelo[];
const prazos = { equipe: null, encontrista: '2026-12-20' };

function unificar(pedidos: PedidoDetalhadoCamiseta[], intencoes: IntencaoCamisetaDetalhe[], hoje = '2026-12-11') {
  return unificarPessoas({ pedidos, intencoes, modelos, comprovantesPorEquipe: new Map([['eq1', ['c1']]]), prazos, hoje });
}

describe('camisetasHomologacaoModel', () => {
  it('separa equipes e encontristas e usa o preço do encontro nas intenções', () => {
    const pessoas = unificar(
      [pedido({}), pedido({ id: 'p2', participacao_id: 'pa2', pessoa_nome: 'Carla', participante: true, dupla_visitante_nome: 'Dupla 2' })],
      [intencao({ quantidade: 2 })],
    );

    expect(filtrarPorPublico(pessoas, 'equipes').map(p => p.pessoaNome)).toEqual(['Ana']);
    expect(filtrarPorPublico(pessoas, 'encontristas').map(p => p.pessoaNome)).toEqual(['Bruno', 'Carla']);
    const bruno = pessoas.find(p => p.pessoaNome === 'Bruno');
    expect(bruno?.valorPedido).toBe(80);
    expect(bruno?.grupoNome).toBe('Dupla 1');
    expect(pessoas.find(p => p.pessoaNome === 'Ana')?.comprovantes).toEqual(['c1']);
  });

  it('calcula pago, parcial e saldo por item das intenções', () => {
    const pessoas = unificar([], [
      intencao({ id: 'i1', pago: true }),
      intencao({ id: 'i2', pago: false }),
    ]);
    expect(pessoas[0].situacao).toBe('parcial');
    expect(pessoas[0].valorPago).toBe(40);
    expect(pessoas[0].saldo).toBe(40);
  });

  it('o pago da equipe vale para todos os itens da pessoa', () => {
    const [ana] = unificar([pedido({ pago_camiseta: true }), pedido({ id: 'p2', tamanho: 'G', pago_camiseta: true })], []);
    expect(ana.situacao).toBe('pago');
    expect(ana.saldo).toBe(0);
  });

  it('encontrista fica atrasado só depois do encontro; equipe sem prazo nunca atrasa', () => {
    const antes = unificar([pedido({})], [intencao({})], '2026-12-20');
    expect(antes.every(p => p.situacao === 'a_pagar')).toBe(true);

    const depois = unificar([pedido({})], [intencao({})], '2026-12-21');
    expect(depois.find(p => p.publico === 'encontrista')?.situacao).toBe('atrasado');
    expect(depois.find(p => p.publico === 'equipe')?.situacao).toBe('a_pagar');
  });

  it('prazo dos encontristas é o fim do encontro', () => {
    expect(prazosDoEncontro({ data_inicio: '2026-12-18', data_fim: '2026-12-20' })).toEqual({ equipe: null, encontrista: '2026-12-20' });
    expect(prazoVencido(null, '2030-01-01')).toBe(false);
    expect(calcularSituacao(0, 0, false)).toBe('a_pagar');
  });

  it('resume, conta e agrupa com equipes antes das duplas', () => {
    const pessoas = unificar([pedido({ pago_camiseta: true })], [intencao({})]);
    expect(resumir(pessoas)).toMatchObject({ pessoas: 2, camisetas: 2, camisetasPagas: 1, valorPedido: 75, valorPago: 35, saldo: 40, pessoasComSaldo: 1 });
    expect(contarPorSituacao(pessoas)).toMatchObject({ todas: 2, pago: 1, a_pagar: 1 });
    expect(agruparPorGrupo(pessoas).map(g => g.nome)).toEqual(['Cozinha', 'Dupla 1']);
  });

  it('busca por pessoa, grupo ou modelo', () => {
    const pessoas = unificar([pedido({})], [intencao({})]);
    expect(filtrarPorBusca(pessoas, 'dupla').map(p => p.pessoaNome)).toEqual(['Bruno']);
    expect(filtrarPorBusca(pessoas, 'tradic')).toHaveLength(2);
  });

  it('monta o quantitativo pedido x pago na ordem dos tamanhos', () => {
    const tamanhos = [
      { id: 't1', sigla: 'G', modelo_id: null, ordem: 3, ativo: true, created_at: '' },
      { id: 't2', sigla: 'M', modelo_id: null, ordem: 2, ativo: true, created_at: '' },
    ] as CamisetaTamanho[];
    const quantitativo = montarQuantitativo(unificar([pedido({ pago_camiseta: true })], [intencao({ quantidade: 3 })]), tamanhos);
    expect(quantitativo.tamanhos).toEqual(['M', 'G']);
    expect(quantitativo.linhas[0].celulas).toEqual({ M: { pedido: 1, pago: 1 }, G: { pedido: 3, pago: 0 } });
    expect(quantitativo).toMatchObject({ pedido: 4, pago: 1 });
  });

  it('público padrão é o Total (todos)', () => {
    expect(parsePublicoView(null)).toBe('todos');
    expect(parsePublicoView('equipes')).toBe('equipes');
  });

  it('converte para o formato do resumo e da exportação, separando os públicos', () => {
    const { equipes, encontristas } = paraItensSeparacao(unificar([pedido({ pago_camiseta: true })], [intencao({})]));
    expect(equipes).toMatchObject([{ personName: 'Ana', groupName: 'Cozinha', paid: true, quantity: 1 }]);
    expect(encontristas).toMatchObject([{ personName: 'Bruno', groupName: 'Dupla 1', paid: false }]);
    expect(unificar([pedido({})], [intencao({})]).flatMap(p => p.itens.map(i => i.origem)).sort()).toEqual(['intencao', 'pedido']);
  });
});
