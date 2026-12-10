import { describe, expect, it } from 'vitest';
import type { InscricaoEnriched } from '../../types/inscricao';
import {
  agruparPendentes,
  contarPorSituacao,
  correspondeBusca,
  filtrarParticipantes,
  filtrarPorSituacao,
  montarListaPendentes,
  parseTaxaTab,
  parseTaxaView,
  percentual,
} from './taxasModel';

function participante(overrides: Partial<InscricaoEnriched> & { nome: string; cpf?: string; dupla?: string; equipe?: string }): InscricaoEnriched {
  const { nome, cpf, dupla, equipe, ...rest } = overrides;
  return {
    id: nome,
    pessoa_id: `pessoa-${nome}`,
    encontro_id: 'enc-1',
    participante: false,
    equipe_id: equipe ? `eq-${equipe}` : null,
    pago_taxa: false,
    pessoas: { nome_completo: nome, cpf: cpf ?? null },
    equipes: equipe ? { nome: equipe } : undefined,
    visita_participacao: dupla
      ? [{ id: 'v1', visitante: false, visita_grupos: { nome: dupla } }]
      : [],
    ...rest,
  } as InscricaoEnriched;
}

const ana = participante({ nome: 'Ana Souza', participante: true, cpf: '123.456.789-00', dupla: 'Dupla 1 – João e Maria', pago_taxa: true });
const bruno = participante({ nome: 'Bruno Lima', participante: true });
const carla = participante({ nome: 'Carla Dias', equipe: 'Cozinha', pago_taxa: true });
const davi = participante({ nome: 'Davi Rocha', equipe: 'Liturgia' });
const elisa = participante({ nome: 'Élisa Prado', equipe: 'Cozinha' });
const todos = [elisa, davi, carla, bruno, ana];

describe('taxasModel', () => {
  it('interpreta aba e situação da URL, aceitando o legado tipo=encontreiro', () => {
    expect(parseTaxaTab('equipes', null)).toBe('equipes');
    expect(parseTaxaTab(null, 'encontreiro')).toBe('equipes');
    expect(parseTaxaTab(null, null)).toBe('encontristas');
    expect(parseTaxaView('pagos')).toBe('pagos');
    expect(parseTaxaView('qualquer')).toBe('todos');
  });

  it('separa encontristas e equipes, filtra por equipe e ordena por nome', () => {
    expect(filtrarParticipantes(todos, { tab: 'encontristas', equipeId: 'all', busca: '' }).map(p => p.id))
      .toEqual(['Ana Souza', 'Bruno Lima']);
    expect(filtrarParticipantes(todos, { tab: 'equipes', equipeId: 'all', busca: '' }).map(p => p.id))
      .toEqual(['Carla Dias', 'Davi Rocha', 'Élisa Prado']);
    expect(filtrarParticipantes(todos, { tab: 'equipes', equipeId: 'eq-Cozinha', busca: '' }).map(p => p.id))
      .toEqual(['Carla Dias', 'Élisa Prado']);
  });

  it('busca por nome sem acento, CPF e dupla', () => {
    expect(correspondeBusca(elisa, 'elisa')).toBe(true);
    expect(correspondeBusca(ana, '45678')).toBe(true);
    expect(correspondeBusca(ana, '456.789')).toBe(true);
    expect(correspondeBusca(ana, 'dupla 1')).toBe(true);
    expect(correspondeBusca(bruno, '12')).toBe(false);
    expect(correspondeBusca(bruno, '')).toBe(true);
  });

  it('conta e filtra por situação de pagamento', () => {
    expect(contarPorSituacao(todos)).toEqual({ todos: 5, pagos: 2, pendentes: 3 });
    expect(filtrarPorSituacao(todos, 'pagos').map(p => p.id)).toEqual(['Carla Dias', 'Ana Souza']);
    expect(filtrarPorSituacao(todos, 'pendentes')).toHaveLength(3);
    expect(filtrarPorSituacao(todos, 'todos')).toHaveLength(5);
  });

  it('calcula percentual sem dividir por zero', () => {
    expect(percentual(3, 4)).toBe(75);
    expect(percentual(0, 0)).toBe(0);
  });

  it('agrupa pendentes por equipe ou dupla e monta o texto', () => {
    expect(agruparPendentes(todos.filter(p => !p.participante), 'equipes')).toEqual([
      { grupo: 'Cozinha', nomes: ['Élisa Prado'] },
      { grupo: 'Liturgia', nomes: ['Davi Rocha'] },
    ]);
    expect(agruparPendentes([ana, bruno], 'encontristas')).toEqual([
      { grupo: 'Sem dupla definida', nomes: ['Bruno Lima'] },
    ]);

    const texto = montarListaPendentes([carla, davi, elisa], 'equipes', 'EJC 50', 30);
    expect(texto).toContain('EQUIPES');
    expect(texto).toContain('Encontro: EJC 50');
    expect(texto).toContain('2 pendentes');
    expect(texto).toContain('*Cozinha* (1)\n• Élisa Prado');
    expect(texto).not.toContain('Carla');
    expect(montarListaPendentes([carla], 'equipes', 'EJC 50', 30)).toBeNull();
  });
});
