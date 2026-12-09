export type ShareFileResult = 'shared' | 'cancelled' | 'downloaded';

export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = file.name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Compartilha um arquivo pelo menu nativo do aparelho (ex.: WhatsApp no celular).
 * Quando o navegador não permite compartilhar arquivos (ex.: computador),
 * baixa o arquivo e abre o WhatsApp com a mensagem para anexá-lo manualmente.
 */
export async function shareFileOnWhatsApp(file: File, message: string): Promise<ShareFileResult> {
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text: message });
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
      throw error;
    }
  }

  downloadFile(file);
  window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
  return 'downloaded';
}
