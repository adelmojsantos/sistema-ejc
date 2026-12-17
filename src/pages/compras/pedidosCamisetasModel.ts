import type { comprasService } from '../../services/comprasService';
import type { CamisetaTamanho } from '../../types/camiseta';
import { ordemDoTamanho } from '../../utils/camisetaTamanhos';

export type PedidoDetalhado = Awaited<ReturnType<typeof comprasService.listarPedidosDetalhados>>[number];

export type PagamentoView = 'todos' | 'pendentes' | 'pagos';

export const PAGAMENTO_VIEWS: Array<{ id: PagamentoView; label: string }> = [
  { id: 'todos', label: 'Todos' },
  { id: 'pendentes', label: 'Pendentes' },
  { id: 'pagos', label: 'Pagos' },
];

export interface PedidosPessoa {
  participacaoId: string;
  pessoaNome: string;
  equipeNome: string;
  pago: boolean;
  itens: PedidoDetalhado[];
  totalCamisetas: number;
  totalValor: number;
}

export interface ResumoPedidos {
  pessoas: number;
  camisetas: number;
  valor: number;
  /** Valor das pessoas marcadas como pagas (o pago é por pessoa, não por camiseta). */
  valorPago: number;
}

export function parsePagamentoView(value: string | null): PagamentoView {
  return value === 'pendentes' || value === 'pagos' ? value : 'todos';
}

/** Filtra pelos critérios que valem para cada item: equipe e busca por pessoa ou modelo. */
export function filtrarPedidos(pedidos: PedidoDetalhado[], equipeId: string, busca: string): PedidoDetalhado[] {
  const termo = busca.trim().toLocaleLowerCase('pt-BR');
  return pedidos.filter(pedido => {
    const matchEquipe = equipeId === 'all' || pedido.equipe_id === equipeId;
    if (!matchEquipe) return false;
    if (!termo) return true;
    return (pedido.pessoa_nome || '').toLocaleLowerCase('pt-BR').includes(termo)
      || (pedido.camiseta_modelos?.nome || '').toLocaleLowerCase('pt-BR').includes(termo);
  });
}

function ordemTamanho(pedido: PedidoDetalhado, tamanhos: CamisetaTamanho[]): number {
  return ordemDoTamanho(tamanhos, pedido.tamanho, pedido.modelo_id);
}

/** Agrupa os pedidos por pessoa (participação), com itens ordenados por modelo e tamanho. */
export function agruparPorPessoa(pedidos: PedidoDetalhado[], tamanhos: CamisetaTamanho[]): PedidosPessoa[] {
  const porPessoa = new Map<string, PedidosPessoa>();

  pedidos.forEach(pedido => {
    const atual = porPessoa.get(pedido.participacao_id) ?? {
      participacaoId: pedido.participacao_id,
      pessoaNome: pedido.pessoa_nome,
      equipeNome: pedido.equipe_nome,
      pago: pedido.pago_camiseta,
      itens: [],
      totalCamisetas: 0,
      totalValor: 0,
    };
    atual.itens.push(pedido);
    atual.totalCamisetas += pedido.quantidade;
    atual.totalValor += pedido.valor_unitario * pedido.quantidade;
    porPessoa.set(pedido.participacao_id, atual);
  });

  return Array.from(porPessoa.values())
    .map(pessoa => ({
      ...pessoa,
      itens: [...pessoa.itens].sort((a, b) => (
        (a.camiseta_modelos?.nome || '').localeCompare(b.camiseta_modelos?.nome || '', 'pt-BR')
        || ordemTamanho(a, tamanhos) - ordemTamanho(b, tamanhos)
      )),
    }))
    .sort((a, b) => a.pessoaNome.localeCompare(b.pessoaNome, 'pt-BR'));
}

export function filtrarPorPagamento(pessoas: PedidosPessoa[], view: PagamentoView): PedidosPessoa[] {
  if (view === 'todos') return pessoas;
  return pessoas.filter(pessoa => (view === 'pagos' ? pessoa.pago : !pessoa.pago));
}

export function contarPorPagamento(pessoas: PedidosPessoa[]): Record<PagamentoView, number> {
  const pagos = pessoas.filter(pessoa => pessoa.pago).length;
  return { todos: pessoas.length, pagos, pendentes: pessoas.length - pagos };
}

export function resumirPessoas(pessoas: PedidosPessoa[]): ResumoPedidos {
  return pessoas.reduce<ResumoPedidos>((acc, pessoa) => ({
    pessoas: acc.pessoas + 1,
    camisetas: acc.camisetas + pessoa.totalCamisetas,
    valor: acc.valor + pessoa.totalValor,
    valorPago: acc.valorPago + (pessoa.pago ? pessoa.totalValor : 0),
  }), { pessoas: 0, camisetas: 0, valor: 0, valorPago: 0 });
}

/** Soma, por equipe, o valor dos pedidos de quem está marcado como pago. */
export function valorPagoPorEquipe(pedidos: PedidoDetalhado[]): Map<string, number> {
  const porEquipe = new Map<string, number>();
  pedidos.forEach(pedido => {
    if (!pedido.pago_camiseta || !pedido.equipe_id) return;
    porEquipe.set(pedido.equipe_id, (porEquipe.get(pedido.equipe_id) ?? 0) + pedido.valor_unitario * pedido.quantidade);
  });
  return porEquipe;
}

/** Percentual pago, de 0 a 100, arredondado. Sem valor pedido, retorna 0. */
export function percentualPago(valorPago: number, valorTotal: number): number {
  if (valorTotal <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((valorPago / valorTotal) * 100)));
}

/** Formata em reais sempre, inclusive zero (diferente de formatarValor, que trata zero como "a confirmar"). */
export function formatarReais(valor: number): string {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function formatarValor(valor: number): string {
  return valor > 0 ? valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : 'Valor a confirmar';
}

export function pluralizar(quantidade: number, singular: string, plural: string): string {
  return `${quantidade} ${quantidade === 1 ? singular : plural}`;
}
