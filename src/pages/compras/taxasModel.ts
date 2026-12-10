import type { TaxaReport } from '../../services/comprasService';
import type { TaxaTab } from '../../hooks/useTaxas';
import type { InscricaoEnriched } from '../../types/inscricao';

export type TaxaView = 'todos' | 'pendentes' | 'pagos';

export const TAXA_VIEWS: Array<{ id: TaxaView; label: string }> = [
  { id: 'todos', label: 'Todos' },
  { id: 'pendentes', label: 'Pendentes' },
  { id: 'pagos', label: 'Pagos' },
];

export function parseTaxaView(value: string | null): TaxaView {
  return value === 'pendentes' || value === 'pagos' ? value : 'todos';
}

/** Aceita `aba=equipes|encontristas` e o legado `tipo=encontreiro` usado por links de outras telas. */
export function parseTaxaTab(aba: string | null, tipo: string | null): TaxaTab {
  if (aba === 'equipes' || aba === 'encontristas') return aba;
  return tipo === 'encontreiro' ? 'equipes' : 'encontristas';
}

export function formatarValor(valor: number): string {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function pluralizar(quantidade: number, singular: string, plural: string): string {
  return `${quantidade} ${quantidade === 1 ? singular : plural}`;
}

export function percentual(parte: number, total: number): number {
  return total > 0 ? Math.round((parte / total) * 100) : 0;
}

/** Dupla de visitação responsável pelo encontrista (registro em que ele não é o visitante). */
export function duplaDoEncontrista(participante: InscricaoEnriched): string | null {
  return participante.visita_participacao?.find(visita => !visita.visitante)?.visita_grupos?.nome || null;
}

function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR');
}

/** Busca por nome, CPF (com ou sem pontuação), dupla de visitação ou equipe. */
export function correspondeBusca(participante: InscricaoEnriched, busca: string): boolean {
  const termo = normalizar(busca.trim());
  if (!termo) return true;

  const textos = [
    participante.pessoas?.nome_completo,
    duplaDoEncontrista(participante),
    participante.equipes?.nome,
  ];
  if (textos.some(texto => texto && normalizar(texto).includes(termo))) return true;

  const digitosBusca = termo.replace(/\D/g, '');
  const cpf = (participante.pessoas?.cpf || '').replace(/\D/g, '');
  return digitosBusca.length >= 3 && cpf.includes(digitosBusca);
}

/** Filtra pela aba (encontristas x equipes), equipe e busca; ordena por nome. */
export function filtrarParticipantes(
  participantes: InscricaoEnriched[],
  { tab, equipeId, busca }: { tab: TaxaTab; equipeId: string; busca: string },
): InscricaoEnriched[] {
  return participantes
    .filter(p => (tab === 'encontristas' ? !!p.participante : !p.participante))
    .filter(p => tab === 'encontristas' || equipeId === 'all' || p.equipe_id === equipeId)
    .filter(p => correspondeBusca(p, busca))
    .sort((a, b) => (a.pessoas?.nome_completo || '').localeCompare(b.pessoas?.nome_completo || '', 'pt-BR'));
}

export function contarPorSituacao(participantes: InscricaoEnriched[]): Record<TaxaView, number> {
  const pagos = participantes.filter(p => !!p.pago_taxa).length;
  return { todos: participantes.length, pagos, pendentes: participantes.length - pagos };
}

export function filtrarPorSituacao(participantes: InscricaoEnriched[], view: TaxaView): InscricaoEnriched[] {
  if (view === 'todos') return participantes;
  return participantes.filter(p => (view === 'pagos') === !!p.pago_taxa);
}

export function comprovantesDaEquipe(relatorio: TaxaReport): string[] {
  if (relatorio.comprovantes_taxas_urls?.length) return relatorio.comprovantes_taxas_urls;
  return relatorio.comprovante_taxas_url ? [relatorio.comprovante_taxas_url] : [];
}

/** Agrupa os pendentes por equipe (aba Equipes) ou por dupla (aba Encontristas), em ordem alfabética. */
export function agruparPendentes(participantes: InscricaoEnriched[], tab: TaxaTab): Array<{ grupo: string; nomes: string[] }> {
  const grupos = new Map<string, string[]>();
  participantes
    .filter(p => !p.pago_taxa)
    .forEach(p => {
      const grupo = tab === 'equipes'
        ? p.equipes?.nome || 'Sem equipe'
        : duplaDoEncontrista(p) || 'Sem dupla definida';
      grupos.set(grupo, [...(grupos.get(grupo) ?? []), p.pessoas?.nome_completo || 'Sem nome']);
    });

  return Array.from(grupos.entries())
    .map(([grupo, nomes]) => ({ grupo, nomes: nomes.sort((a, b) => a.localeCompare(b, 'pt-BR')) }))
    .sort((a, b) => a.grupo.localeCompare(b.grupo, 'pt-BR'));
}

/** Texto para WhatsApp com os pendentes da lista atual. Retorna null quando não há pendentes. */
export function montarListaPendentes(
  participantes: InscricaoEnriched[],
  tab: TaxaTab,
  encontroNome: string | undefined,
  valorTaxa: number,
): string | null {
  const grupos = agruparPendentes(participantes, tab);
  const total = grupos.reduce((acc, grupo) => acc + grupo.nomes.length, 0);
  if (total === 0) return null;

  let texto = `💰 *TAXAS PENDENTES – ${tab === 'equipes' ? 'EQUIPES' : 'ENCONTRISTAS'}*\n`;
  if (encontroNome) texto += `Encontro: ${encontroNome}\n`;
  texto += `${pluralizar(total, 'pendente', 'pendentes')}`;
  if (valorTaxa > 0) texto += ` · ${formatarValor(total * valorTaxa)}`;
  texto += '\n';

  grupos.forEach(({ grupo, nomes }) => {
    texto += `\n*${grupo}* (${nomes.length})\n`;
    nomes.forEach(nome => {
      texto += `• ${nome}\n`;
    });
  });
  return texto.trimEnd();
}
