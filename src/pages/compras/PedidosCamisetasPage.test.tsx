import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { IntencaoCamisetaDetalhe } from '../../services/comprasService';
import { PedidosCamisetasPage } from './PedidosCamisetasPage';

const intencoes: IntencaoCamisetaDetalhe[] = [
  {
    id: 'int-1', visita_id: 'visita-1', modelo_id: 'm1', modelo_nome: 'Oficial', tamanho: 'M', quantidade: 2,
    encontrista_nome: 'Ana Encontrista', dupla_nome: 'Dupla 1', pago: true, comprovante_url: null, pago_em: null,
  },
  {
    id: 'int-2', visita_id: 'visita-2', modelo_id: 'm1', modelo_nome: 'Oficial', tamanho: 'G', quantidade: 1,
    encontrista_nome: 'Bruno Encontrista', dupla_nome: 'Dupla 2', pago: false, comprovante_url: null, pago_em: null,
  },
];

vi.mock('../../lib/supabase', () => ({ supabase: {} }));

vi.mock('./pedidosCamisetasExport', () => ({ exportarSeparacaoExcel: vi.fn(), montarResumoCamisetas: vi.fn() }));

vi.mock('../../contexts/EncontroContext', () => ({
  useEncontros: () => ({ encontros: [{ id: 'enc-1', nome: '52º EJC' }], encontroSelecionadoId: 'enc-1' }),
}));

vi.mock('../../services/comprasService', () => ({
  comprasService: {
    listarPedidosDetalhados: vi.fn().mockResolvedValue([]),
    listarRelatorioCamisetasPorEquipe: vi.fn().mockResolvedValue([]),
    listarDetalhesIntencoes: vi.fn().mockImplementation(() => Promise.resolve(intencoes)),
  },
}));

vi.mock('../../services/equipeService', () => ({
  equipeService: { listar: vi.fn().mockResolvedValue([]), listarIntegrantesNoEncontro: vi.fn() },
}));

vi.mock('../../services/camisetaService', () => ({
  camisetaService: {
    listarModelos: vi.fn().mockResolvedValue([]),
    listarTamanhos: vi.fn().mockResolvedValue([]),
  },
}));

describe('PedidosCamisetasPage - intenções dos encontristas', () => {
  beforeAll(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('mostra o cartão Encontristas e abre o painel na aba Encontristas', async () => {
    render(
      <MemoryRouter>
        <PedidosCamisetasPage />
      </MemoryRouter>,
    );

    const cartao = await screen.findByRole('button', { name: /^Encontristas/ });
    expect(within(cartao).getByText('3')).toBeInTheDocument();
    expect(cartao).toHaveTextContent('2 pessoas');
    expect(cartao).toHaveTextContent('2 pagas · 1 pendente');

    fireEvent.click(cartao);

    expect(await screen.findByRole('tab', { name: /Encontristas/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Dupla 1')).toBeInTheDocument();
    expect(screen.getByText('Dupla 2')).toBeInTheDocument();
  });
});
