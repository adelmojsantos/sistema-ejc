import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Encontro } from '../../types/encontro';
import { EncontrosPage } from './EncontrosPage';

const encontro: Encontro = {
  id: 'encontro-52',
  nome: '52º EJC',
  data_inicio: '2027-01-29',
  data_fim: '2027-01-31',
  local: 'Salão Nossa Senhora Aparecida',
  descricao: null,
  ativo: true,
  formulario_publico_ativo: true,
  created_at: '2026-08-11T00:00:00Z',
  edicao: 52,
  tema: 'Tema do encontro',
  musica: 'Música-tema',
  link_musica: null,
  link_youtube: null,
  limite_vagas_online: 100,
  valor_taxa: 100,
  pix_taxa_chave: 'pix@example.test',
  pix_taxa_tipo: 'email',
};

const listar = vi.fn();

vi.mock('../../components/encontro/EncontroForm', () => ({
  EncontroForm: ({ title, initialData }: { title: string; initialData?: Encontro }) => (
    <div>
      <h2>{title}</h2>
      <input aria-label="Tema" value={initialData?.tema ?? ''} readOnly />
    </div>
  ),
}));

vi.mock('../../components/encontro/EncontroRow', () => ({
  EncontroRow: ({ encontro: item }: { encontro: Encontro }) => <div data-testid="encontro-row">{item.nome}</div>,
}));

vi.mock('../../services/encontroService', () => ({
  encontroService: {
    listar: (...args: unknown[]) => listar(...args),
    criar: vi.fn(),
    atualizar: vi.fn(),
    excluir: vi.fn(),
  },
}));

describe('EncontrosPage deep link', () => {
  beforeEach(() => {
    listar.mockReset();
    listar.mockResolvedValue([encontro]);
  });

  it('abre diretamente a edição do encontro informado na rota', async () => {
    render(
      <MemoryRouter initialEntries={['/cadastros/encontros/encontro-52/editar']}>
        <Routes>
          <Route path="/cadastros/encontros/:id/editar" element={<EncontrosPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByRole('heading', { name: 'Editando: 52º EJC' })).toBeInTheDocument();
    expect(screen.getByDisplayValue('Tema do encontro')).toBeInTheDocument();
  });
});

describe('EncontrosPage listagem', () => {
  beforeEach(() => {
    listar.mockReset();
  });

  it('exibe os encontros em ordem histórica decrescente', async () => {
    listar.mockResolvedValue([
      { ...encontro, id: 'sem-edicao', nome: 'Rascunho', edicao: null },
      { ...encontro, id: 'encontro-50', nome: '50º EJC', edicao: 50 },
      encontro,
      { ...encontro, id: 'encontro-51', nome: '51º EJC', edicao: 51 },
    ]);

    render(
      <MemoryRouter initialEntries={['/cadastros/encontros']}>
        <Routes>
          <Route path="/cadastros/encontros" element={<EncontrosPage />} />
        </Routes>
      </MemoryRouter>
    );

    const rows = await screen.findAllByTestId('encontro-row');
    expect(rows.map((row) => row.textContent)).toEqual(['52º EJC', '51º EJC', '50º EJC', 'Rascunho']);
  });
});
