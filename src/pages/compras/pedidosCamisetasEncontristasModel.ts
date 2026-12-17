import type { IntencaoCamisetaDetalhe } from '../../services/comprasService';
import type { CamisetaModelo, CamisetaTamanho } from '../../types/camiseta';
import { ordemDoTamanho } from '../../utils/camisetaTamanhos';
import type { PagamentoView } from './pedidosCamisetasModel';

/** Público exibido abaixo do painel de separação. */
export type PublicoCamisetas = 'equipes' | 'encontristas';

export function parsePublico(value: string | null): PublicoCamisetas {
  return value === 'encontristas' ? 'encontristas' : 'equipes';
}

/** No encontrista o pago é marcado por camiseta, então a pessoa pode ter só parte paga. */
export type SituacaoEncontrista = 'pago' | 'parcial' | 'pendente';

export const SEM_DUPLA = 'sem-dupla';

export interface EncontristaPedidos {
  visitaId: string;
  nome: string;
  duplaKey: string;
  duplaNome: string;
  itens: IntencaoCamisetaDetalhe[];
  totalCamisetas: number;
  totalValor: number;
  valorPago: number;
  situacao: SituacaoEncontrista;
}

export interface ResumoDupla {
  key: string;
  nome: string;
  encontristas: number;
  camisetas: number;
  valor: number;
  valorPago: number;
}

/** Preço de cada modelo no encontro (a lista de modelos já traz o valor configurado no encontro). */
export function precosPorModelo(modelos: CamisetaModelo[]): Map<string, number> {
  return new Map(modelos.map(modelo => [modelo.id, modelo.valor || 0]));
}

function situacaoDe(itens: IntencaoCamisetaDetalhe[]): SituacaoEncontrista {
  const pagos = itens.filter(item => item.pago).length;
  if (pagos === 0) return 'pendente';
  return pagos === itens.length ? 'pago' : 'parcial';
}

/** Agrupa as intenções por encontrista (visita), com itens ordenados por modelo e tamanho. */
export function agruparEncontristas(
  intencoes: IntencaoCamisetaDetalhe[],
  precos: Map<string, number>,
  tamanhos: CamisetaTamanho[],
): EncontristaPedidos[] {
  const porVisita = new Map<string, IntencaoCamisetaDetalhe[]>();
  intencoes.forEach(item => porVisita.set(item.visita_id, [...(porVisita.get(item.visita_id) ?? []), item]));

  return Array.from(porVisita.entries())
    .map(([visitaId, itens]) => {
      const primeiro = itens[0];
      const valorDe = (item: IntencaoCamisetaDetalhe) => (precos.get(item.modelo_id) ?? 0) * item.quantidade;
      return {
        visitaId,
        nome: primeiro.encontrista_nome,
        duplaKey: primeiro.dupla_nome || SEM_DUPLA,
        duplaNome: primeiro.dupla_nome || 'Sem dupla de visitação',
        itens: [...itens].sort((a, b) => (
          a.modelo_nome.localeCompare(b.modelo_nome, 'pt-BR')
          || ordemDoTamanho(tamanhos, a.tamanho, a.modelo_id) - ordemDoTamanho(tamanhos, b.tamanho, b.modelo_id)
        )),
        totalCamisetas: itens.reduce((soma, item) => soma + item.quantidade, 0),
        totalValor: itens.reduce((soma, item) => soma + valorDe(item), 0),
        valorPago: itens.filter(item => item.pago).reduce((soma, item) => soma + valorDe(item), 0),
        situacao: situacaoDe(itens),
      };
    })
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

/** Filtra por dupla e busca (nome do encontrista ou modelo). */
export function filtrarEncontristas(lista: EncontristaPedidos[], duplaKey: string, busca: string): EncontristaPedidos[] {
  const termo = busca.trim().toLocaleLowerCase('pt-BR');
  return lista.filter(encontrista => {
    if (duplaKey !== 'all' && encontrista.duplaKey !== duplaKey) return false;
    if (!termo) return true;
    return encontrista.nome.toLocaleLowerCase('pt-BR').includes(termo)
      || encontrista.itens.some(item => item.modelo_nome.toLocaleLowerCase('pt-BR').includes(termo));
  });
}

/** "Pendentes" inclui quem pagou só parte das camisetas. */
export function filtrarEncontristasPorPagamento(lista: EncontristaPedidos[], view: PagamentoView): EncontristaPedidos[] {
  if (view === 'todos') return lista;
  return lista.filter(encontrista => (view === 'pagos') === (encontrista.situacao === 'pago'));
}

export function contarEncontristasPorPagamento(lista: EncontristaPedidos[]): Record<PagamentoView, number> {
  const pagos = lista.filter(encontrista => encontrista.situacao === 'pago').length;
  return { todos: lista.length, pagos, pendentes: lista.length - pagos };
}

/** Totais por dupla de visitação; "sem dupla" fica no fim. */
export function resumirDuplas(lista: EncontristaPedidos[]): ResumoDupla[] {
  const porDupla = new Map<string, ResumoDupla>();
  lista.forEach(encontrista => {
    const atual = porDupla.get(encontrista.duplaKey) ?? {
      key: encontrista.duplaKey,
      nome: encontrista.duplaNome,
      encontristas: 0,
      camisetas: 0,
      valor: 0,
      valorPago: 0,
    };
    atual.encontristas += 1;
    atual.camisetas += encontrista.totalCamisetas;
    atual.valor += encontrista.totalValor;
    atual.valorPago += encontrista.valorPago;
    porDupla.set(encontrista.duplaKey, atual);
  });
  return Array.from(porDupla.values()).sort((a, b) => (
    Number(a.key === SEM_DUPLA) - Number(b.key === SEM_DUPLA) || a.nome.localeCompare(b.nome, 'pt-BR')
  ));
}
