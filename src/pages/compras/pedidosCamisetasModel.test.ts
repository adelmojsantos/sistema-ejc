import { describe, expect, it } from 'vitest';
import type { CamisetaTamanho } from '../../types/camiseta';
import {
  agruparPorPessoa,
  contarPorPagamento,
  filtrarPedidos,
  filtrarPorPagamento,
  parsePagamentoView,
  percentualPago,
  resumirPessoas,
  valorPagoPorEquipe,
  type PedidoDetalhado,
} from './pedidosCamisetasModel';

function pedido(overrides: Partial<PedidoDetalhado>): PedidoDetalhado {
  return {
    id: 'p',
    participacao_id: 'pa1',
    modelo_id: 'm1',
    tamanho: 'M',
    quantidade: 1,
    camiseta_modelos: { id: 'm1', nome: 'Tradicional', valor: 35 },
    pessoa_nome: 'Ana',
    equipe_id: 'eq1',
    equipe_nome: 'Cozinha',
    participante: false,
    pago_camiseta: false,
    valor_unitario: 35,
    dupla_visitante_nome: null,
    ...overrides,
  } as PedidoDetalhado;
}

const tamanhos = [
  { id: 't1', sigla: 'P', modelo_id: null, ordem: 1 },
  { id: 't2', sigla: 'M', modelo_id: null, ordem: 2 },
  { id: 't3', sigla: 'G', modelo_id: null, ordem: 3 },
] as CamisetaTamanho[];

const pedidos = [
  pedido({ id: '1', participacao_id: 'pa2', pessoa_nome: 'Bruno', equipe_id: 'eq2', equipe_nome: 'Liturgia', tamanho: 'G', pago_camiseta: true }),
  pedido({ id: '2', participacao_id: 'pa1', pessoa_nome: 'Ana', tamanho: 'G', quantidade: 2 }),
  pedido({ id: '3', participacao_id: 'pa1', pessoa_nome: 'Ana', tamanho: 'P' }),
  pedido({
    id: '4', participacao_id: 'pa1', pessoa_nome: 'Ana', modelo_id: 'm2', tamanho: 'M',
    camiseta_modelos: { id: 'm2', nome: 'Manga longa', valor: 45 }, valor_unitario: 45,
  }),
];

describe('pedidosCamisetasModel', () => {
  it('agrupa por pessoa com totais e itens ordenados por modelo e tamanho', () => {
    const pessoas = agruparPorPessoa(pedidos, tamanhos);

    expect(pessoas.map(p => p.pessoaNome)).toEqual(['Ana', 'Bruno']);
    expect(pessoas[0].itens.map(i => i.id)).toEqual(['4', '3', '2']);
    expect(pessoas[0].totalCamisetas).toBe(4);
    expect(pessoas[0].totalValor).toBe(45 + 35 + 70);
  });

  it('filtra por equipe e por busca no nome da pessoa ou do modelo', () => {
    expect(filtrarPedidos(pedidos, 'eq2', '').map(p => p.id)).toEqual(['1']);
    expect(filtrarPedidos(pedidos, 'all', 'manga').map(p => p.id)).toEqual(['4']);
    expect(filtrarPedidos(pedidos, 'all', 'BRU').map(p => p.id)).toEqual(['1']);
  });

  it('conta e filtra por situação do pagamento', () => {
    const pessoas = agruparPorPessoa(pedidos, tamanhos);

    expect(contarPorPagamento(pessoas)).toEqual({ todos: 2, pagos: 1, pendentes: 1 });
    expect(filtrarPorPagamento(pessoas, 'pagos').map(p => p.pessoaNome)).toEqual(['Bruno']);
    expect(filtrarPorPagamento(pessoas, 'pendentes').map(p => p.pessoaNome)).toEqual(['Ana']);
    expect(resumirPessoas(pessoas)).toEqual({ pessoas: 2, camisetas: 5, valor: 185, valorPago: 35 });
  });

  it('soma o valor pago por equipe só de quem está marcado como pago', () => {
    const porEquipe = valorPagoPorEquipe([
      pedido({ id: 'a', equipe_id: 'eq1', pago_camiseta: true, quantidade: 2, valor_unitario: 40 }),
      pedido({ id: 'b', equipe_id: 'eq1', pago_camiseta: false, valor_unitario: 40 }),
      pedido({ id: 'c', equipe_id: 'eq2', pago_camiseta: true, valor_unitario: 30 }),
      pedido({ id: 'd', equipe_id: null, pago_camiseta: true, valor_unitario: 30 }),
    ]);
    expect(porEquipe.get('eq1')).toBe(80);
    expect(porEquipe.get('eq2')).toBe(30);
    expect(porEquipe.size).toBe(2);
  });

  it('calcula o percentual pago sem passar de 100 nem dividir por zero', () => {
    expect(percentualPago(900, 2290)).toBe(39);
    expect(percentualPago(0, 0)).toBe(0);
    expect(percentualPago(500, 400)).toBe(100);
  });

  it('aceita apenas valores conhecidos para a aba de pagamento da URL', () => {
    expect(parsePagamentoView('pagos')).toBe('pagos');
    expect(parsePagamentoView('pendentes')).toBe('pendentes');
    expect(parsePagamentoView('qualquer')).toBe('todos');
    expect(parsePagamentoView(null)).toBe('todos');
  });
});
