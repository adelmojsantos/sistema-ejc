import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RecepcaoRecreacaoShareModal } from './RecepcaoRecreacaoShareModal';

const mocks = vi.hoisted(() => ({
  gerar: vi.fn(),
  share: vi.fn(),
  download: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock('../../services/guiaRecepcaoRecreacaoPdfService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/guiaRecepcaoRecreacaoPdfService')>()),
  gerarGuiaRecepcaoRecreacaoPdf: mocks.gerar,
}));

vi.mock('../../utils/shareFile', () => ({
  shareFileOnWhatsApp: mocks.share,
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
    mocks.share.mockResolvedValue('shared');
  });

  it('gera o guia e compartilha o PDF com a mensagem do encontro', async () => {
    const user = userEvent.setup();
    renderModal();

    expect(screen.getByText(link)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Enviar guia no WhatsApp' }));

    await waitFor(() => expect(mocks.share).toHaveBeenCalled());
    expect(mocks.gerar).toHaveBeenCalledWith(expect.objectContaining({ encontroNome: '52º EJC', link }));
    const [file, message] = mocks.share.mock.calls[0] as [File, string];
    expect(file.name).toBe('guia-recepcao-recreacao-52-ejc.pdf');
    expect(file.type).toBe('application/pdf');
    expect(message).toContain(link);
  });

  it('orienta a anexar o arquivo quando o PDF foi baixado em vez de compartilhado', async () => {
    const user = userEvent.setup();
    mocks.share.mockResolvedValue('downloaded');
    renderModal();

    await user.click(screen.getByRole('button', { name: 'Enviar guia no WhatsApp' }));

    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith('PDF baixado. Anexe o arquivo na conversa do WhatsApp.'));
  });

  it('baixa o guia em PDF', async () => {
    const user = userEvent.setup();
    renderModal();

    await user.click(screen.getByRole('button', { name: 'Baixar PDF' }));

    await waitFor(() => expect(mocks.download).toHaveBeenCalled());
    expect((mocks.download.mock.calls[0][0] as File).name).toBe('guia-recepcao-recreacao-52-ejc.pdf');
  });
});
