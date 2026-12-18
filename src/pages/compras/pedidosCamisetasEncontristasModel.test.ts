import { describe, expect, it } from 'vitest';
import type { IntencaoCamisetaDetalhe } from '../../services/comprasService';
import type { CamisetaTamanho } from '../../types/camiseta';
import {
  agruparEncontristas,
  contarEncontristasPorPagamento,
  filtrarEncontristas,
  filtrarEncontristasPorPagamento,
  parsePublico,
  resumirDuplas,
  SEM_DUPLA,
} from './pedidosCamisetasEncontristasModel';

function intencao(overrides: Partial<IntencaoCamisetaDetalhe>): IntencaoCamisetaDetalhe {
  return {
    id: 'i',
    visita_id: 'v1',
    modelo_id: 'm1',
    modelo_nome: 'Camiseta Encontrista',
    tamanho: 'M',
    quantidade: 1,
    encontrista_nome: 'Pedro',
    dupla_nome: 'Dupla 1',
    pago: false,
    comprovante_url: null,
    pago_em: null,
    ...overrides,
  };
}

const tamanhos = [
  { id: 't1', sigla: 'P', modelo_id: null, ordem: 1 },
  { id: 't2', sigla: 'M', modelo_id: null, ordem: 2 },
  { id: 't3', sigla: 'G', modelo_id: null, ordem: 3 },
] as CamisetaTamanho[];

const precos = new Map([['m1', 40], ['m2', 30]]);

const intencoes = [
  intencao({ id: '1', visita_id: 'v1', encontrista_nome: 'Pedro', tamanho: 'G', pago: true }),
  intencao({ id: '2', visita_id: 'v1', encontrista_nome: 'Pedro', tamanho: 'P', modelo_id: 'm2', modelo_nome: 'Baby look', quantidade: 2 }),
  intencao({ id: '3', visita_id: 'v2', encontrista_nome: 'Ana', dupla_nome: 'Dupla 2', pago: true }),
  intencao({ id: '4', visita_id: 'v3', encontrista_nome: 'Caio', dupla_nome: null }),
];

describe('visão por encontristas', () => {
  const lista = agruparEncontristas(intencoes, precos, tamanhos);
  const pedro = lista.find(e => e.nome === 'Pedro')!;

  it('agrupa por encontrista, soma valores e marca quem pagou só parte como parcial', () => {
    expect(lista.map(e => e.nome)).toEqual(['Ana', 'Caio', 'Pedro']);
    expect(pedro.itens.map(i => i.id)).toEqual(['2', '1']);
    expect(pedro.totalCamisetas).toBe(3);
    expect(pedro.totalValor).toBe(40 + 60);
    expect(pedro.valorPago).toBe(40);
    expect(pedro.situacao).toBe('parcial');
    expect(lista.find(e => e.nome === 'Ana')!.situacao).toBe('pago');
    expect(lista.find(e => e.nome === 'Caio')!.situacao).toBe('pendente');
  });

  it('conta parcial como pendente nas abas', () => {
    expect(contarEncontristasPorPagamento(lista)).toEqual({ todos: 3, pagos: 1, pendentes: 2 });
    expect(filtrarEncontristasPorPagamento(lista, 'pendentes').map(e => e.nome)).toEqual(['Caio', 'Pedro']);
    expect(filtrarEncontristasPorPagamento(lista, 'pagos').map(e => e.nome)).toEqual(['Ana']);
  });

  it('filtra por dupla e por nome ou modelo', () => {
    expect(filtrarEncontristas(lista, 'Dupla 2', '').map(e => e.nome)).toEqual(['Ana']);
    expect(filtrarEncontristas(lista, SEM_DUPLA, '').map(e => e.nome)).toEqual(['Caio']);
    expect(filtrarEncontristas(lista, 'all', 'baby').map(e => e.nome)).toEqual(['Pedro']);
  });

  it('resume por dupla deixando quem está sem dupla no fim', () => {
    const duplas = resumirDuplas(lista);
    expect(duplas.map(d => d.key)).toEqual(['Dupla 1', 'Dupla 2', SEM_DUPLA]);
    expect(duplas[0]).toMatchObject({ encontristas: 1, camisetas: 3, valor: 100, valorPago: 40 });
  });

  it('aceita apenas públicos conhecidos na URL', () => {
    expect(parsePublico('encontristas')).toBe('encontristas');
    expect(parsePublico('outro')).toBe('equipes');
    expect(parsePublico(null)).toBe('equipes');
  });
});
