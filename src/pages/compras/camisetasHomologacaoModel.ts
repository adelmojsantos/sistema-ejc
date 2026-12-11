import type { CamisetaSeparationItem } from '../../components/compras/CamisetaSeparationPanel';
import type { CamisetaModelo, CamisetaTamanho } from '../../types/camiseta';
import type { IntencaoCamisetaDetalhe, PedidoDetalhadoCamiseta } from '../../services/comprasService';

/**
 * Modelo da tela nova de camisetas (em homologação).
 *
 * Junta, só na leitura, as duas origens de pedido que existem hoje:
 * - equipes: `camiseta_pedidos` + `participacoes.pago_camiseta` (pago por pessoa);
 * - encontristas: `visita_intencao_camiseta` (pago por item).
 * Nada aqui grava dados; a tela atual continua sendo a fonte das ações.
 */

export type Publico = 'equipe' | 'encontrista';
export type PublicoView = 'equipes' | 'encontristas' | 'todos';
export type Situacao = 'a_pagar' | 'atrasado' | 'parcial' | 'pago';
export type SituacaoView = 'todas' | Situacao;

export const PUBLICO_VIEWS: Array<{ id: PublicoView; label: string }> = [
  { id: 'todos', label: 'Total' },
  { id: 'equipes', label: 'Equipes' },
  { id: 'encontristas', label: 'Encontristas' },
];

export const SITUACAO_VIEWS: Array<{ id: SituacaoView; label: string }> = [
  { id: 'todas', label: 'Todas' },
  { id: 'a_pagar', label: 'A pagar' },
  { id: 'atrasado', label: 'Atrasado' },
  { id: 'parcial', label: 'Parcial' },
  { id: 'pago', label: 'Pago' },
];

export const SITUACAO_LABEL: Record<Situacao, string> = {
  a_pagar: 'A pagar',
  atrasado: 'Atrasado',
  parcial: 'Parcial',
  pago: 'Pago',
};

export interface CamisetaItem {
  id: string;
  /** pedido = camiseta_pedidos (pode ser removido aqui); intencao = visita_intencao_camiseta. */
  origem: 'pedido' | 'intencao';
  modeloId: string;
  modeloNome: string;
  tamanho: string;
  quantidade: number;
  valorUnitario: number;
  pago: boolean;
}

export interface CamisetaPessoa {
  key: string;
  publico: Publico;
  pessoaNome: string;
  grupoKey: string;
  grupoNome: string;
  itens: CamisetaItem[];
  camisetas: number;
  camisetasPagas: number;
  valorPedido: number;
  valorPago: number;
  saldo: number;
  situacao: Situacao;
  comprovantes: string[];
}

export interface CamisetaGrupo {
  key: string;
  publico: Publico;
  nome: string;
  pessoas: CamisetaPessoa[];
  camisetas: number;
  camisetasPagas: number;
  valorPedido: number;
  valorPago: number;
  saldo: number;
  situacao: Situacao;
  comprovantes: string[];
}

export interface ResumoPublico {
  pessoas: number;
  camisetas: number;
  camisetasPagas: number;
  valorPedido: number;
  valorPago: number;
  saldo: number;
  pessoasComSaldo: number;
  pessoasAtrasadas: number;
}

export interface QuantitativoLinha {
  modeloId: string;
  modeloNome: string;
  celulas: Record<string, { pedido: number; pago: number }>;
  pedido: number;
  pago: number;
}

export interface Quantitativo {
  tamanhos: string[];
  linhas: QuantitativoLinha[];
  pedido: number;
  pago: number;
}

export interface PrazosPagamento {
  /** Data limite das equipes. Ainda não existe no cadastro do encontro: `null` = sem prazo. */
  equipe: string | null;
  /** Para encontristas o prazo é o próprio encontro. */
  encontrista: string | null;
}

export function parsePublicoView(value: string | null): PublicoView {
  return value === 'equipes' || value === 'encontristas' ? value : 'todos';
}

export function parseSituacaoView(value: string | null): SituacaoView {
  return SITUACAO_VIEWS.some(option => option.id === value) ? value as SituacaoView : 'todas';
}

export function prazosDoEncontro(encontro: { data_inicio?: string | null; data_fim?: string | null } | undefined): PrazosPagamento {
  return {
    equipe: null,
    encontrista: encontro?.data_fim || encontro?.data_inicio || null,
  };
}

/** Compara datas no formato AAAA-MM-DD: o prazo vence depois do dia informado. */
export function prazoVencido(prazo: string | null, hoje: string): boolean {
  if (!prazo) return false;
  return hoje > prazo.slice(0, 10);
}

export function hojeISO(now: Date = new Date()): string {
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

export function calcularSituacao(camisetas: number, camisetasPagas: number, vencido: boolean): Situacao {
  if (camisetas > 0 && camisetasPagas >= camisetas) return 'pago';
  if (camisetasPagas > 0) return 'parcial';
  return vencido ? 'atrasado' : 'a_pagar';
}

function precoPorModelo(modelos: CamisetaModelo[]): Map<string, number> {
  return new Map(modelos.map(modelo => [modelo.id, modelo.valor || 0]));
}

function montarPessoa(
  base: Omit<CamisetaPessoa, 'camisetas' | 'camisetasPagas' | 'valorPedido' | 'valorPago' | 'saldo' | 'situacao'>,
  vencido: boolean,
): CamisetaPessoa {
  const camisetas = base.itens.reduce((acc, item) => acc + item.quantidade, 0);
  const camisetasPagas = base.itens.reduce((acc, item) => acc + (item.pago ? item.quantidade : 0), 0);
  const valorPedido = base.itens.reduce((acc, item) => acc + item.quantidade * item.valorUnitario, 0);
  const valorPago = base.itens.reduce((acc, item) => acc + (item.pago ? item.quantidade * item.valorUnitario : 0), 0);
  return {
    ...base,
    camisetas,
    camisetasPagas,
    valorPedido,
    valorPago,
    saldo: valorPedido - valorPago,
    situacao: calcularSituacao(camisetas, camisetasPagas, vencido),
  };
}

/**
 * Une pedidos de equipe e intenções de encontristas numa lista única de pessoas.
 * Pedidos formais de quem é encontrista (participante) contam como encontrista.
 */
export function unificarPessoas(params: {
  pedidos: PedidoDetalhadoCamiseta[];
  intencoes: IntencaoCamisetaDetalhe[];
  modelos: CamisetaModelo[];
  comprovantesPorEquipe: Map<string, string[]>;
  prazos: PrazosPagamento;
  hoje: string;
}): CamisetaPessoa[] {
  const { pedidos, intencoes, modelos, comprovantesPorEquipe, prazos, hoje } = params;
  const precos = precoPorModelo(modelos);
  const brutas = new Map<string, Omit<CamisetaPessoa, 'camisetas' | 'camisetasPagas' | 'valorPedido' | 'valorPago' | 'saldo' | 'situacao'>>();

  pedidos.forEach(pedido => {
    const publico: Publico = pedido.participante ? 'encontrista' : 'equipe';
    const key = `participacao-${pedido.participacao_id}`;
    const grupoKey = publico === 'equipe'
      ? `equipe-${pedido.equipe_id || 'sem-equipe'}`
      : `dupla-${pedido.dupla_visitante_nome || 'sem-dupla'}`;
    const grupoNome = publico === 'equipe'
      ? (pedido.equipe_id ? pedido.equipe_nome : 'Sem equipe de trabalho')
      : (pedido.dupla_visitante_nome || 'Sem dupla de visitação');
    const atual = brutas.get(key) ?? {
      key,
      publico,
      pessoaNome: pedido.pessoa_nome,
      grupoKey,
      grupoNome,
      itens: [],
      comprovantes: publico === 'equipe' && pedido.equipe_id ? comprovantesPorEquipe.get(pedido.equipe_id) ?? [] : [],
    };
    atual.itens.push({
      id: pedido.id,
      origem: 'pedido',
      modeloId: pedido.modelo_id,
      modeloNome: pedido.camiseta_modelos?.nome || 'Modelo não identificado',
      tamanho: pedido.tamanho || 'Não informado',
      quantidade: pedido.quantidade,
      valorUnitario: pedido.valor_unitario || 0,
      pago: pedido.pago_camiseta,
    });
    brutas.set(key, atual);
  });

  intencoes.forEach(intencao => {
    const key = `visita-${intencao.visita_id}`;
    const atual = brutas.get(key) ?? {
      key,
      publico: 'encontrista' as const,
      pessoaNome: intencao.encontrista_nome,
      grupoKey: `dupla-${intencao.dupla_nome || 'sem-dupla'}`,
      grupoNome: intencao.dupla_nome || 'Sem dupla de visitação',
      itens: [],
      comprovantes: [],
    };
    atual.itens.push({
      id: intencao.id,
      origem: 'intencao',
      modeloId: intencao.modelo_id,
      modeloNome: intencao.modelo_nome || 'Modelo não identificado',
      tamanho: intencao.tamanho || 'Não informado',
      quantidade: intencao.quantidade,
      valorUnitario: precos.get(intencao.modelo_id) ?? 0,
      pago: intencao.pago,
    });
    if (intencao.comprovante_url && !atual.comprovantes.includes(intencao.comprovante_url)) {
      atual.comprovantes.push(intencao.comprovante_url);
    }
    brutas.set(key, atual);
  });

  return Array.from(brutas.values())
    .map(pessoa => montarPessoa(pessoa, prazoVencido(prazos[pessoa.publico], hoje)))
    .sort((a, b) => a.pessoaNome.localeCompare(b.pessoaNome, 'pt-BR'));
}

export function filtrarPorPublico(pessoas: CamisetaPessoa[], view: PublicoView): CamisetaPessoa[] {
  if (view === 'todos') return pessoas;
  const publico: Publico = view === 'equipes' ? 'equipe' : 'encontrista';
  return pessoas.filter(pessoa => pessoa.publico === publico);
}

export function filtrarPorBusca(pessoas: CamisetaPessoa[], busca: string): CamisetaPessoa[] {
  const termo = busca.trim().toLocaleLowerCase('pt-BR');
  if (!termo) return pessoas;
  return pessoas.filter(pessoa => (
    pessoa.pessoaNome.toLocaleLowerCase('pt-BR').includes(termo)
    || pessoa.grupoNome.toLocaleLowerCase('pt-BR').includes(termo)
    || pessoa.itens.some(item => item.modeloNome.toLocaleLowerCase('pt-BR').includes(termo))
  ));
}

export function filtrarPorSituacao(pessoas: CamisetaPessoa[], view: SituacaoView): CamisetaPessoa[] {
  if (view === 'todas') return pessoas;
  return pessoas.filter(pessoa => pessoa.situacao === view);
}

export function contarPorSituacao(pessoas: CamisetaPessoa[]): Record<SituacaoView, number> {
  const contagem: Record<SituacaoView, number> = { todas: pessoas.length, a_pagar: 0, atrasado: 0, parcial: 0, pago: 0 };
  pessoas.forEach(pessoa => { contagem[pessoa.situacao] += 1; });
  return contagem;
}

export function resumir(pessoas: CamisetaPessoa[]): ResumoPublico {
  return pessoas.reduce<ResumoPublico>((acc, pessoa) => ({
    pessoas: acc.pessoas + 1,
    camisetas: acc.camisetas + pessoa.camisetas,
    camisetasPagas: acc.camisetasPagas + pessoa.camisetasPagas,
    valorPedido: acc.valorPedido + pessoa.valorPedido,
    valorPago: acc.valorPago + pessoa.valorPago,
    saldo: acc.saldo + pessoa.saldo,
    pessoasComSaldo: acc.pessoasComSaldo + (pessoa.situacao === 'pago' ? 0 : 1),
    pessoasAtrasadas: acc.pessoasAtrasadas + (pessoa.situacao === 'atrasado' ? 1 : 0),
  }), {
    pessoas: 0, camisetas: 0, camisetasPagas: 0, valorPedido: 0, valorPago: 0, saldo: 0, pessoasComSaldo: 0, pessoasAtrasadas: 0,
  });
}

/** Agrupa por equipe (equipes) ou dupla de visitação (encontristas); equipes vêm antes. */
export function agruparPorGrupo(pessoas: CamisetaPessoa[]): CamisetaGrupo[] {
  const grupos = new Map<string, CamisetaGrupo>();
  pessoas.forEach(pessoa => {
    const atual = grupos.get(pessoa.grupoKey) ?? {
      key: pessoa.grupoKey,
      publico: pessoa.publico,
      nome: pessoa.grupoNome,
      pessoas: [],
      camisetas: 0,
      camisetasPagas: 0,
      valorPedido: 0,
      valorPago: 0,
      saldo: 0,
      situacao: 'pago' as Situacao,
      comprovantes: [],
    };
    atual.pessoas.push(pessoa);
    atual.camisetas += pessoa.camisetas;
    atual.camisetasPagas += pessoa.camisetasPagas;
    atual.valorPedido += pessoa.valorPedido;
    atual.valorPago += pessoa.valorPago;
    atual.saldo += pessoa.saldo;
    pessoa.comprovantes.forEach(url => {
      if (!atual.comprovantes.includes(url)) atual.comprovantes.push(url);
    });
    grupos.set(pessoa.grupoKey, atual);
  });

  return Array.from(grupos.values())
    .map(grupo => ({
      ...grupo,
      situacao: grupo.pessoas.some(p => p.situacao === 'atrasado')
        ? 'atrasado' as const
        : calcularSituacao(grupo.camisetas, grupo.camisetasPagas, false),
    }))
    .sort((a, b) => (
      (a.publico === b.publico ? 0 : a.publico === 'equipe' ? -1 : 1)
      || a.nome.localeCompare(b.nome, 'pt-BR')
    ));
}

function ordemTamanho(sigla: string, tamanhos: CamisetaTamanho[]): number {
  return tamanhos.find(t => t.sigla === sigla)?.ordem ?? 999;
}

/** Matriz modelo × tamanho com o que foi pedido e o que já foi pago. */
export function montarQuantitativo(pessoas: CamisetaPessoa[], tamanhos: CamisetaTamanho[]): Quantitativo {
  const linhas = new Map<string, QuantitativoLinha>();
  const siglas = new Set<string>();

  pessoas.forEach(pessoa => pessoa.itens.forEach(item => {
    siglas.add(item.tamanho);
    const linha = linhas.get(item.modeloId) ?? { modeloId: item.modeloId, modeloNome: item.modeloNome, celulas: {}, pedido: 0, pago: 0 };
    const celula = linha.celulas[item.tamanho] ?? { pedido: 0, pago: 0 };
    celula.pedido += item.quantidade;
    if (item.pago) celula.pago += item.quantidade;
    linha.celulas[item.tamanho] = celula;
    linha.pedido += item.quantidade;
    if (item.pago) linha.pago += item.quantidade;
    linhas.set(item.modeloId, linha);
  }));

  const listaLinhas = Array.from(linhas.values()).sort((a, b) => a.modeloNome.localeCompare(b.modeloNome, 'pt-BR'));
  return {
    tamanhos: Array.from(siglas).sort((a, b) => ordemTamanho(a, tamanhos) - ordemTamanho(b, tamanhos) || a.localeCompare(b, 'pt-BR')),
    linhas: listaLinhas,
    pedido: listaLinhas.reduce((acc, linha) => acc + linha.pedido, 0),
    pago: listaLinhas.reduce((acc, linha) => acc + linha.pago, 0),
  };
}

export function percentual(parte: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((parte / total) * 100);
}

export function formatarMoeda(valor: number): string {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function formatarData(iso: string | null): string {
  if (!iso) return '';
  const [ano, mes, dia] = iso.slice(0, 10).split('-');
  return `${dia}/${mes}/${ano}`;
}

/** Itens no formato usado pelo resumo e pela exportação da tela atual (reaproveitados aqui). */
export function paraItensSeparacao(pessoas: CamisetaPessoa[]): { equipes: CamisetaSeparationItem[]; encontristas: CamisetaSeparationItem[] } {
  const converter = (pessoa: CamisetaPessoa) => pessoa.itens.map<CamisetaSeparationItem>(item => ({
    id: `${pessoa.publico}-${item.id}`,
    groupKey: pessoa.grupoKey,
    groupName: pessoa.grupoNome,
    personName: pessoa.pessoaNome,
    modelName: item.modeloNome,
    size: item.tamanho,
    quantity: item.quantidade,
    paid: item.pago,
    missingGroup: pessoa.grupoKey.endsWith('sem-equipe') || pessoa.grupoKey.endsWith('sem-dupla'),
    proofReference: pessoa.publico === 'encontrista' ? pessoa.comprovantes[0] ?? null : null,
  }));
  return {
    equipes: filtrarPorPublico(pessoas, 'equipes').flatMap(converter),
    encontristas: filtrarPorPublico(pessoas, 'encontristas').flatMap(converter),
  };
}
