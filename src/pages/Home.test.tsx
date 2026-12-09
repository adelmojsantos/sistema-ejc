import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Home } from './Home';

const mocks = vi.hoisted(() => ({
  encontroSelecionado: null as null | { id: string; nome: string; ativo: boolean; formulario_publico_ativo: boolean },
  obterResumo: vi.fn(),
}));

vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({
    hasPermission: () => false,
    hasExactPermission: () => false,
    userParticipacao: null,
  }),
}));

vi.mock('../hooks/useSharedLibraryAccess', () => ({
  useSharedLibraryAccess: () => ({ hasSharedItems: false }),
}));

vi.mock('../contexts/EncontroContext', () => ({
  useEncontros: () => ({ encontroSelecionado: mocks.encontroSelecionado, isLoading: false }),
}));

vi.mock('../services/dashboardService', () => ({
  dashboardService: { obterResumo: mocks.obterResumo },
}));

vi.mock('react-hot-toast', () => ({
  default: { success: vi.fn(), error: vi.fn() },
}));

function renderHome() {
  return render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>
  );
}

describe('Home - link de Recepção e Recreação', () => {
  beforeEach(() => {
    mocks.obterResumo.mockReset();
    mocks.obterResumo.mockResolvedValue({ metrics: {} });
  });

  it('exibe e copia o link quando os formulários estão liberados', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    mocks.encontroSelecionado = { id: 'encontro-52', nome: '52º EJC', ativo: true, formulario_publico_ativo: true };

    renderHome();

    await user.click(screen.getByRole('button', { name: 'Copiar link Recepção e Recreação' }));

    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/formulario?encontro=encontro-52`);
    expect(await screen.findByRole('button', { name: 'Link copiado' })).toBeInTheDocument();
  });

  it('oculta o link quando os formulários não estão liberados', () => {
    mocks.encontroSelecionado = { id: 'encontro-52', nome: '52º EJC', ativo: true, formulario_publico_ativo: false };

    renderHome();

    expect(screen.getByRole('heading', { name: 'Meu trabalho' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copiar link Recepção e Recreação' })).not.toBeInTheDocument();
  });
});
