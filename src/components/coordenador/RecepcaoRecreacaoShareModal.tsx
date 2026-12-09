import { useRef, useState } from 'react';
import { Copy, Download, Loader, MessageCircle } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { QRCodeCanvas } from 'qrcode.react';

import { Modal } from '../ui/Modal';
import {
  buildGuiaFileName,
  buildGuiaWhatsAppMessage,
  gerarGuiaRecepcaoRecreacaoPdf,
} from '../../services/guiaRecepcaoRecreacaoPdfService';
import { buildPublicFormUrl } from '../../utils/publicFormUrl';
import { downloadFile, shareFileOnWhatsApp } from '../../utils/shareFile';

interface RecepcaoRecreacaoShareModalProps {
  isOpen: boolean;
  encontroId: string;
  encontroNome: string;
  onClose: () => void;
}

type PendingAction = 'whatsapp' | 'download' | null;

export function RecepcaoRecreacaoShareModal({ isOpen, encontroId, encontroNome, onClose }: RecepcaoRecreacaoShareModalProps) {
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pending, setPending] = useState<PendingAction>(null);
  const link = buildPublicFormUrl(encontroId);

  const buildPdfFile = async () => {
    const blob = await gerarGuiaRecepcaoRecreacaoPdf({
      encontroNome,
      link,
      qrCodeDataUrl: qrCanvasRef.current?.toDataURL('image/png'),
    });
    return new File([blob], buildGuiaFileName(encontroNome), { type: 'application/pdf' });
  };

  const shareOnWhatsApp = async () => {
    setPending('whatsapp');
    try {
      const file = await buildPdfFile();
      const result = await shareFileOnWhatsApp(file, buildGuiaWhatsAppMessage(encontroNome, link));
      if (result === 'downloaded') {
        toast.success('PDF baixado. Anexe o arquivo na conversa do WhatsApp.');
      }
    } catch {
      toast.error('Não foi possível compartilhar o guia.');
    } finally {
      setPending(null);
    }
  };

  const downloadPdf = async () => {
    setPending('download');
    try {
      downloadFile(await buildPdfFile());
      toast.success('Guia em PDF baixado.');
    } catch {
      toast.error('Não foi possível gerar o guia em PDF.');
    } finally {
      setPending(null);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success('Link de Recepção e Recreação copiado!');
    } catch {
      toast.error('Não foi possível copiar o link.');
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Recepção e Recreação" maxWidth="600px">
      <div className="rr-share">
        <div className="rr-share__preview">
          <div className="rr-share__qr">
            <QRCodeCanvas ref={qrCanvasRef} value={link} size={512} level="M" marginSize={2} />
          </div>
          <div className="rr-share__info">
            <strong>Guia para a equipe</strong>
            <p>
              Envie para o grupo da equipe um PDF com o link, o QR Code e o passo a passo para cadastrar
              carros e crianças, sem precisar de login.
            </p>
            <code>{link}</code>
          </div>
        </div>

        <div className="rr-share__actions">
          <button type="button" className="btn-primary" onClick={() => void shareOnWhatsApp()} disabled={pending !== null}>
            {pending === 'whatsapp' ? <Loader size={16} className="animate-spin" /> : <MessageCircle size={16} />}
            Enviar guia no WhatsApp
          </button>
          <button type="button" className="btn-secondary" onClick={() => void downloadPdf()} disabled={pending !== null}>
            {pending === 'download' ? <Loader size={16} className="animate-spin" /> : <Download size={16} />}
            Baixar PDF
          </button>
          <button type="button" className="btn-secondary" onClick={() => void copyLink()}>
            <Copy size={16} />
            Copiar link
          </button>
        </div>
      </div>

      <style>{`
        .rr-share {
          display: grid;
          gap: 1rem;
        }

        .rr-share__preview {
          align-items: center;
          display: grid;
          gap: 1rem;
          grid-template-columns: 140px minmax(0, 1fr);
        }

        .rr-share__qr {
          align-items: center;
          background: #fff;
          border-radius: 10px;
          display: flex;
          height: 140px;
          justify-content: center;
          overflow: hidden;
          width: 140px;
        }

        .rr-share__qr canvas {
          height: 140px !important;
          width: 140px !important;
        }

        .rr-share__info {
          min-width: 0;
        }

        .rr-share__info > strong {
          color: var(--text-color);
          display: block;
          font-size: 1.05rem;
        }

        .rr-share__info p {
          color: var(--muted-text);
          line-height: 1.45;
          margin: 0.4rem 0 0.75rem;
        }

        .rr-share__info code {
          background: var(--secondary-bg);
          border: 1px solid var(--border-color);
          border-radius: 8px;
          color: var(--muted-text);
          display: block;
          font-size: 0.75rem;
          overflow-wrap: anywhere;
          padding: 0.55rem;
        }

        .rr-share__actions {
          border-top: 1px solid var(--border-color);
          display: flex;
          flex-wrap: wrap;
          gap: 0.5rem;
          justify-content: flex-end;
          padding-top: 1rem;
        }

        .rr-share__actions button {
          align-items: center;
          display: inline-flex;
          gap: 0.45rem;
          justify-content: center;
        }

        @media (max-width: 640px) {
          .rr-share__preview {
            grid-template-columns: 1fr;
          }

          .rr-share__qr {
            justify-self: center;
          }

          .rr-share__actions {
            flex-direction: column;
          }

          .rr-share__actions button {
            width: 100%;
          }
        }
      `}</style>
    </Modal>
  );
}
