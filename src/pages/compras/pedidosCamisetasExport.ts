import * as XLSX from 'xlsx';
import type { CamisetaSeparationItem } from '../../components/compras/CamisetaSeparationPanel';
import { compararTamanhos } from '../../utils/camisetaTamanhos';

/** Texto para WhatsApp com o total por modelo e tamanho. Retorna null quando não há dados. */
export function montarResumoCamisetas(
  teamItems: CamisetaSeparationItem[],
  encounteredItems: CamisetaSeparationItem[],
  encontroNome: string | undefined,
): string | null {
  if (teamItems.length + encounteredItems.length === 0) return null;

  const summary = new Map<string, {
    modelName: string;
    size: string;
    sizeOrder?: number;
    team: number;
    encountered: number;
    paid: number;
  }>();
  const addItem = (item: CamisetaSeparationItem, source: 'team' | 'encountered') => {
    const key = `${item.modelName}__${item.size}`;
    const current = summary.get(key) ?? {
      modelName: item.modelName,
      size: item.size,
      sizeOrder: item.sizeOrder,
      team: 0,
      encountered: 0,
      paid: 0,
    };
    current[source] += item.quantity;
    if (item.paid) current.paid += item.quantity;
    summary.set(key, current);
  };
  teamItems.forEach(item => addItem(item, 'team'));
  encounteredItems.forEach(item => addItem(item, 'encountered'));

  let text = `👕 *PEDIDOS E INTENÇÕES DE CAMISETAS*\n`;
  text += `Encontro: ${encontroNome}\n\n`;
  Array.from(summary.values())
    .sort((a, b) => a.modelName.localeCompare(b.modelName, 'pt-BR') || compararTamanhos(a, b))
    .forEach(item => {
      const total = item.team + item.encountered;
      text += `• *${item.modelName} · ${item.size}*: ${total} `;
      text += `(pedidos das equipes ${item.team}, intenções dos encontristas ${item.encountered}, pagas ${item.paid})\n`;
    });

  return text;
}

/** Gera a planilha de separação. Retorna false quando não há itens para exportar. */
export function exportarSeparacaoExcel(
  allTeamItems: CamisetaSeparationItem[],
  allEncounteredItems: CamisetaSeparationItem[],
  onlyPaid: boolean,
): boolean {
  const filterItems = (items: CamisetaSeparationItem[]) => onlyPaid
    ? items.filter(item => item.paid)
    : items;
  const teamItems = filterItems(allTeamItems);
  const encounteredItems = filterItems(allEncounteredItems);

  if (teamItems.length + encounteredItems.length === 0) return false;

  const totalsMap = new Map<string, {
    modelName: string;
    size: string;
    sizeOrder?: number;
    teamTotal: number;
    encounteredTotal: number;
    paidTotal: number;
    pendingTotal: number;
  }>();

  const addToTotals = (item: CamisetaSeparationItem, source: 'team' | 'encountered') => {
    const key = `${item.modelName}__${item.size}`;
    const current = totalsMap.get(key) ?? {
      modelName: item.modelName,
      size: item.size,
      sizeOrder: item.sizeOrder,
      teamTotal: 0,
      encounteredTotal: 0,
      paidTotal: 0,
      pendingTotal: 0,
    };
    if (source === 'team') current.teamTotal += item.quantity;
    else current.encounteredTotal += item.quantity;
    if (item.paid) current.paidTotal += item.quantity;
    else current.pendingTotal += item.quantity;
    totalsMap.set(key, current);
  };

  teamItems.forEach(item => addToTotals(item, 'team'));
  encounteredItems.forEach(item => addToTotals(item, 'encountered'));

  const summaryRows = Array.from(totalsMap.values())
    .sort((a, b) => a.modelName.localeCompare(b.modelName, 'pt-BR') || compararTamanhos(a, b))
    .map(item => ({
      'Modelo': item.modelName,
      'Tamanho': item.size,
      'Equipes': item.teamTotal,
      'Encontristas': item.encounteredTotal,
      'Total de camisetas': item.teamTotal + item.encounteredTotal,
      'Pago': item.paidTotal,
      'Pendente': item.pendingTotal,
    }));

  const sortItems = (a: CamisetaSeparationItem, b: CamisetaSeparationItem) => (
    a.groupName.localeCompare(b.groupName, 'pt-BR')
    || a.personName.localeCompare(b.personName, 'pt-BR')
    || a.modelName.localeCompare(b.modelName, 'pt-BR')
    || compararTamanhos(a, b)
  );
  const toRows = (items: CamisetaSeparationItem[], groupLabel: 'Equipe' | 'Dupla de visitação') => (
    [...items].sort(sortItems).map(item => ({
      [groupLabel]: item.groupName,
      'Pessoa': item.personName,
      'Modelo': item.modelName,
      'Tamanho': item.size,
      'Quantidade': item.quantity,
      'Pagamento': item.paid ? 'Pago' : 'Pendente',
    }))
  );

  const workbook = XLSX.utils.book_new();
  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  summarySheet['!cols'] = [
    { wch: 22 }, { wch: 12 }, { wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Resumo geral');

  const teamRows = toRows(teamItems, 'Equipe');
  const teamSheet = XLSX.utils.json_to_sheet(teamRows);
  teamSheet['!cols'] = [
    { wch: 26 }, { wch: 34 }, { wch: 22 }, { wch: 12 }, { wch: 12 }, { wch: 14 },
  ];
  if (teamRows.length > 0) teamSheet['!autofilter'] = { ref: `A1:F${teamRows.length + 1}` };
  XLSX.utils.book_append_sheet(workbook, teamSheet, 'Pedidos das equipes');

  const encounteredRows = toRows(encounteredItems, 'Dupla de visitação');
  const encounteredSheet = XLSX.utils.json_to_sheet(encounteredRows);
  encounteredSheet['!cols'] = [
    { wch: 28 }, { wch: 34 }, { wch: 22 }, { wch: 12 }, { wch: 12 }, { wch: 14 },
  ];
  if (encounteredRows.length > 0) encounteredSheet['!autofilter'] = { ref: `A1:F${encounteredRows.length + 1}` };
  XLSX.utils.book_append_sheet(workbook, encounteredSheet, 'Encontristas por dupla');

  const suffix = onlyPaid ? 'somente_pagos' : 'pedidos_e_intencoes';
  XLSX.writeFile(workbook, `camisetas_separacao_${suffix}_${new Date().getTime()}.xlsx`);
  return true;
}
