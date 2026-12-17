import { describe, expect, it } from 'vitest';
import type { CamisetaTamanho } from '../types/camiseta';
import { compararTamanhos, ordemDoTamanho, ORDEM_TAMANHO_DESCONHECIDO } from './camisetaTamanhos';

const tamanhos = [
  { id: 't1', sigla: 'P', modelo_id: null, ordem: 1 },
  { id: 't2', sigla: 'M', modelo_id: null, ordem: 2 },
  { id: 't3', sigla: 'G', modelo_id: null, ordem: 3 },
  { id: 't4', sigla: 'GG', modelo_id: null, ordem: 4 },
  { id: 't5', sigla: 'XG', modelo_id: null, ordem: 5 },
  { id: 't6', sigla: 'G', modelo_id: 'baby', ordem: 10 },
] as CamisetaTamanho[];

describe('ordemDoTamanho', () => {
  it('usa a ordem do cadastro geral', () => {
    expect(ordemDoTamanho(tamanhos, 'GG')).toBe(4);
  });

  it('prefere o tamanho cadastrado para o modelo', () => {
    expect(ordemDoTamanho(tamanhos, 'G', 'baby')).toBe(10);
    expect(ordemDoTamanho(tamanhos, 'G', 'outro')).toBe(3);
  });

  it('manda para o fim o tamanho que não está no cadastro', () => {
    expect(ordemDoTamanho(tamanhos, '14 anos')).toBe(ORDEM_TAMANHO_DESCONHECIDO);
    expect(ordemDoTamanho(tamanhos, null)).toBe(ORDEM_TAMANHO_DESCONHECIDO);
  });
});

describe('compararTamanhos', () => {
  it('ordena P, M, G, GG, XG em vez da ordem alfabética', () => {
    const itens = ['G', 'GG', 'M', 'P', 'XG'].map(size => ({ size, sizeOrder: ordemDoTamanho(tamanhos, size) }));
    expect([...itens].sort(compararTamanhos).map(item => item.size)).toEqual(['P', 'M', 'G', 'GG', 'XG']);
  });

  it('deixa os tamanhos sem cadastro no fim, em ordem natural', () => {
    const itens = [
      { size: '12 anos' },
      { size: 'M', sizeOrder: 2 },
      { size: '2 anos' },
      { size: 'P', sizeOrder: 1 },
    ];
    expect([...itens].sort(compararTamanhos).map(item => item.size)).toEqual(['P', 'M', '2 anos', '12 anos']);
  });
});
