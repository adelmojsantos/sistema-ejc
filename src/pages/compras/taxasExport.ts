import * as XLSX from 'xlsx';
import type { TaxaReport } from '../../services/comprasService';
import type { InscricaoEnriched } from '../../types/inscricao';
import { duplaDoEncontrista } from './taxasModel';

const porNome = (a: InscricaoEnriched, b: InscricaoEnriched) =>
  (a.pessoas?.nome_completo || '').localeCompare(b.pessoas?.nome_completo || '', 'pt-BR');

/**
 * Gera a planilha de taxas com abas de encontristas, equipes e resumo por equipe.
 * Retorna false quando não há linhas para exportar.
 */
export function exportarTaxasExcel(
  participantes: InscricaoEnriched[],
  relatorio: TaxaReport[],
  valorTaxa: number,
  somentePendentes: boolean,
): boolean {
  const selecionados = participantes
    .filter(p => !somentePendentes || !p.pago_taxa)
    .sort(porNome);
  if (selecionados.length === 0) return false;

  const situacao = (p: InscricaoEnriched) => (p.pago_taxa ? 'Pago' : 'Pendente');

  const encontristas = selecionados.filter(p => p.participante).map(p => ({
    Nome: p.pessoas?.nome_completo || '',
    'Dupla de visitação': duplaDoEncontrista(p) || 'Não definida',
    Situação: situacao(p),
    Valor: valorTaxa,
  }));

  const equipes = selecionados
    .filter(p => !p.participante)
    .sort((a, b) => (a.equipes?.nome || '').localeCompare(b.equipes?.nome || '', 'pt-BR') || porNome(a, b))
    .map(p => ({
      Equipe: p.equipes?.nome || 'Sem equipe',
      Nome: p.pessoas?.nome_completo || '',
      Situação: situacao(p),
      Valor: valorTaxa,
    }));

  const resumo = relatorio
    .filter(r => r.total_membros > 0)
    .map(r => ({
      Equipe: r.equipe_nome,
      Integrantes: r.total_membros,
      Pagos: r.pagos,
      Pendentes: r.pendentes,
      'Valor pago': r.pagos * valorTaxa,
      'Valor pendente': r.pendentes * valorTaxa,
    }));

  const workbook = XLSX.utils.book_new();
  const addSheet = (rows: object[], nome: string, larguras: number[]) => {
    if (rows.length === 0) return;
    const sheet = XLSX.utils.json_to_sheet(rows);
    sheet['!cols'] = larguras.map(wch => ({ wch }));
    XLSX.utils.book_append_sheet(workbook, sheet, nome);
  };
  addSheet(encontristas, 'Encontristas', [36, 32, 12, 10]);
  addSheet(equipes, 'Equipes', [22, 36, 12, 10]);
  if (!somentePendentes) addSheet(resumo, 'Resumo por equipe', [22, 12, 10, 10, 12, 14]);

  const sufixo = somentePendentes ? 'pendentes' : 'todos';
  XLSX.writeFile(workbook, `taxas_${sufixo}_${new Date().getTime()}.xlsx`);
  return true;
}
