import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadFile } from './downloadFile';

describe('downloadFile', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('baixa o arquivo com o nome informado e libera a URL temporária', () => {
    vi.useFakeTimers();
    const file = new File(['%PDF'], 'guia.pdf', { type: 'application/pdf' });
    const createObjectURL = vi.fn(() => 'blob:guia');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    downloadFile(file);

    expect(createObjectURL).toHaveBeenCalledWith(file);
    expect(click).toHaveBeenCalledTimes(1);
    const anchor = click.mock.contexts[0] as HTMLAnchorElement;
    expect(anchor.download).toBe('guia.pdf');
    expect(anchor.href).toBe('blob:guia');
    vi.runAllTimers();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:guia');
  });
});
