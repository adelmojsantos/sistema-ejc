import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Copy, Download, Loader, MessageCircle } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { QRCodeCanvas } from 'qrcode.react';

import { Modal } from '../ui/Modal';
import {
  buildGuiaFileName,
  buildGuiaWhatsAppMessage,
  gerarGuiaRecepcaoRecreacaoPdf,
  GUIA_AVISO,
  GUIA_PASSOS,
  GUIA_RODAPE,
  GUIA_TITULO,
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

  // Portal: ancestrais com transform (ex.: animação de entrada do Dashboard)
  // fariam o overlay fixo ser posicionado em relação a eles, e não à tela.
  return createPortal(
    <Modal isOpen={isOpen} onClose={onClose} title="Recepção e Recreação" maxWidth="680px">
      <div className="rr-share">
        <p className="rr-share__intro">
          Guia para a equipe cadastrar carros e crianças sem precisar de login. Confira abaixo e envie para o grupo.
        </p>

        <article className="rr-guia" aria-label="Pré-visualização do guia">
          <header className="rr-guia__header">
            <strong>{GUIA_TITULO}</strong>
            <span>{encontroNome} · Recepção e Recreação</span>
          </header>

          <div className="rr-guia__body">
            <div className="rr-guia__access">
              <div className="rr-guia__qr">
                <QRCodeCanvas ref={qrCanvasRef} value={link} size={512} level="M" marginSize={2} />
              </div>
              <div className="rr-guia__link">
                <strong>Acesse o formulário</strong>
                <span>Toque no link ou aponte a câmera do celular para o QR Code.</span>
                <code>{link}</code>
              </div>
            </div>

            <ol className="rr-guia__steps">
              {GUIA_PASSOS.map((passo) => (
                <li key={passo.titulo}>
                  <strong>{passo.titulo}</strong>
                  <p>{passo.texto}</p>
                </li>
              ))}
            </ol>

            <p className="rr-guia__aviso">{GUIA_AVISO}</p>
            <p className="rr-guia__rodape">{GUIA_RODAPE}</p>
          </div>
        </article>

        <div className="rr-share__actions">
          <button type="button" className="btn-secondary" onClick={() => void copyLink()}>
            <Copy size={16} />
            Copiar link
          </button>
          <button type="button" className="btn-secondary" onClick={() => void downloadPdf()} disabled={pending !== null}>
            {pending === 'download' ? <Loader size={16} className="animate-spin" /> : <Download size={16} />}
            Exportar PDF
          </button>
          <button type="button" className="btn-primary" onClick={() => void shareOnWhatsApp()} disabled={pending !== null}>
            {pending === 'whatsapp' ? <Loader size={16} className="animate-spin" /> : <MessageCircle size={16} />}
            Enviar guia no WhatsApp
          </button>
        </div>
      </div>

      <style>{`
        .modal-body:has(> .rr-share) {
          opacity: 1;
          padding-bottom: 0;
        }

        .rr-share {
          display: grid;
          gap: 1rem;
        }

        .rr-share__intro {
          color: var(--muted-text);
          line-height: 1.45;
          margin: 0;
        }

        .rr-guia {
          background: #fff;
          border: 1px solid var(--border-color);
          border-radius: 12px;
          color: #1e293b;
          overflow: hidden;
        }

        .rr-guia__header {
          background: #2563eb;
          color: #fff;
          display: grid;
          gap: 0.25rem;
          padding: 1rem 1.25rem;
        }

        .rr-guia__header strong {
          font-size: 1.15rem;
          line-height: 1.25;
        }

        .rr-guia__header span {
          font-size: 0.85rem;
          opacity: 0.9;
        }

        .rr-guia__body {
          display: grid;
          gap: 1rem;
          padding: 1rem 1.25rem 1.25rem;
        }

        .rr-guia__access {
          align-items: center;
          background: #f1f5f9;
          border: 1px solid #cbd5e1;
          border-radius: 10px;
          display: grid;
          gap: 1rem;
          grid-template-columns: 110px minmax(0, 1fr);
          padding: 0.75rem;
        }

        .rr-guia__qr canvas {
          display: block;
          height: 110px !important;
          width: 110px !important;
        }

        .rr-guia__link {
          display: grid;
          gap: 0.3rem;
          min-width: 0;
        }

        .rr-guia__link strong {
          font-size: 0.95rem;
        }

        .rr-guia__link span {
          color: #64748b;
          font-size: 0.82rem;
        }

        .rr-guia__link code {
          color: #2563eb;
          font-size: 0.72rem;
          overflow-wrap: anywhere;
        }

        .rr-guia__steps {
          counter-reset: rr-step;
          display: grid;
          gap: 0.85rem;
          list-style: none;
          margin: 0;
          padding: 0;
        }

        .rr-guia__steps li {
          counter-increment: rr-step;
          padding-left: 2.4rem;
          position: relative;
        }

        .rr-guia__steps li::before {
          align-items: center;
          background: #2563eb;
          border-radius: 999px;
          color: #fff;
          content: counter(rr-step);
          display: flex;
          font-size: 0.85rem;
          font-weight: 700;
          height: 1.7rem;
          justify-content: center;
          left: 0;
          position: absolute;
          top: -0.1rem;
          width: 1.7rem;
        }

        .rr-guia__steps strong {
          font-size: 0.95rem;
        }

        .rr-guia__steps p {
          color: #334155;
          font-size: 0.86rem;
          line-height: 1.45;
          margin: 0.2rem 0 0;
        }

        .rr-guia__aviso {
          background: #fffbeb;
          border: 1px solid #f59e0b;
          border-radius: 10px;
          color: #78350f;
          font-size: 0.84rem;
          line-height: 1.45;
          margin: 0;
          padding: 0.75rem 0.9rem;
        }

        .rr-guia__rodape {
          color: #64748b;
          font-size: 0.8rem;
          margin: 0;
          text-align: center;
        }

        .rr-share__actions {
          background: var(--card-bg);
          border-top: 1px solid var(--border-color);
          bottom: 0;
          display: flex;
          flex-wrap: wrap;
          gap: 0.5rem;
          justify-content: flex-end;
          padding: 1rem 0 1.25rem;
          position: sticky;
        }

        .rr-share__actions button {
          align-items: center;
          display: inline-flex;
          gap: 0.45rem;
          justify-content: center;
        }

        @media (max-width: 640px) {
          .rr-guia__access {
            grid-template-columns: 1fr;
            justify-items: center;
            text-align: center;
          }

          .rr-share__actions {
            flex-direction: column-reverse;
          }

          .rr-share__actions button {
            width: 100%;
          }
        }
      `}</style>
    </Modal>,
    document.body,
  );
}
