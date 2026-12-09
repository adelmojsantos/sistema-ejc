import { afterEach, describe, expect, it, vi } from 'vitest';
import { shareFileOnWhatsApp } from './shareFile';

const file = new File(['%PDF'], 'guia.pdf', { type: 'application/pdf' });

function setNavigatorShare(canShare: boolean, share = vi.fn().mockResolvedValue(undefined)) {
  Object.defineProperty(navigator, 'canShare', { configurable: true, value: vi.fn(() => canShare) });
  Object.defineProperty(navigator, 'share', { configurable: true, value: share });
  return share;
}

describe('shareFileOnWhatsApp', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(navigator, 'canShare');
    Reflect.deleteProperty(navigator, 'share');
  });

  it('usa o compartilhamento nativo com o arquivo quando o aparelho permite', async () => {
    const share = setNavigatorShare(true);
    const open = vi.spyOn(window, 'open').mockReturnValue(null);

    await expect(shareFileOnWhatsApp(file, 'mensagem')).resolves.toBe('shared');

    expect(share).toHaveBeenCalledWith({ files: [file], text: 'mensagem' });
    expect(open).not.toHaveBeenCalled();
  });

  it('trata o cancelamento do compartilhamento sem erro', async () => {
    setNavigatorShare(true, vi.fn().mockRejectedValue(new DOMException('cancelado', 'AbortError')));

    await expect(shareFileOnWhatsApp(file, 'mensagem')).resolves.toBe('cancelled');
  });

  it('baixa o arquivo e abre o WhatsApp com a mensagem quando não é possível compartilhar arquivos', async () => {
    setNavigatorShare(false);
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:guia') });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });

    await expect(shareFileOnWhatsApp(file, 'olá equipe')).resolves.toBe('downloaded');

    expect(click).toHaveBeenCalled();
    expect(open).toHaveBeenCalledWith('https://wa.me/?text=ol%C3%A1%20equipe', '_blank', 'noopener,noreferrer');
  });
});
