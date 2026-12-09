import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GUIA_PASSOS } from '../../services/guiaRecepcaoRecreacaoPdfService';
import { RecepcaoRecreacaoShareModal } from './RecepcaoRecreacaoShareModal';

const mocks = vi.hoisted(() => ({
  gerar: vi.fn(),
  download: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock('../../services/guiaRecepcaoRecreacaoPdfService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/guiaRecepcaoRecreacaoPdfService')>()),
  gerarGuiaRecepcaoRecreacaoPdf: mocks.gerar,
}));

vi.mock('../../utils/downloadFile', () => ({
  downloadFile: mocks.download,
}));

vi.mock('react-hot-toast', () => ({
  toast: { success: mocks.toastSuccess, error: vi.fn() },
}));

const link = `${window.location.origin}/formulario?encontro=encontro-52`;

function renderModal() {
  return render(
    <RecepcaoRecreacaoShareModal isOpen encontroId="encontro-52" encontroNome="52º EJC" onClose={vi.fn()} />
  );
}

describe('RecepcaoRecreacaoShareModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.gerar.mockResolvedValue(new Blob(['%PDF'], { type: 'application/pdf' }));
  });

  it('exibe a pré-visualização do guia fora do container da página', () => {
    const { container } = render(
      <div style={{ transform: 'translateY(0)' }}>
        <RecepcaoRecreacaoShareModal isOpen encontroId="encontro-52" encontroNome="52º EJC" onClose={vi.fn()} />
      </div>
    );

    const preview = screen.getByRole('article', { name: 'Pré-visualização do guia' });
    expect(container).not.toContainElement(preview);
    expect(preview).toHaveTextContent('52º EJC · Recepção e Recreação');
    GUIA_PASSOS.forEach((passo) => expect(preview).toHaveTextContent(passo.titulo));
  });

  it('exporta o guia em PDF', async () => {
    const user = userEvent.setup();
    renderModal();

    await user.click(screen.getByRole('button', { name: 'Exportar PDF' }));

    await waitFor(() => expect(mocks.download).toHaveBeenCalled());
    expect(mocks.gerar).toHaveBeenCalledWith(expect.objectContaining({ encontroNome: '52º EJC', link }));
    const file = mocks.download.mock.calls[0][0] as File;
    expect(file.name).toBe('guia-recepcao-recreacao-52-ejc.pdf');
    expect(file.type).toBe('application/pdf');
  });

  it('oferece apenas copiar link e exportar PDF', () => {
    renderModal();

    expect(screen.getByRole('button', { name: 'Copiar link' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Exportar PDF' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /whatsapp/i })).not.toBeInTheDocument();
  });
});
