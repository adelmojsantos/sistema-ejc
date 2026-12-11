import { X } from 'lucide-react';
import { useEffect } from 'react';
import type { CamisetaTamanho } from '../../types/camiseta';
import { filtrarPorPublico, montarQuantitativo, type CamisetaPessoa, type QuantitativoLinha } from './camisetasHomologacaoModel';

interface CamisetasQuantitativoModalProps {
  titulo: string;
  pessoas: CamisetaPessoa[];
  tamanhos: CamisetaTamanho[];
  /** No total, cada modelo mostra também as linhas de Equipes e Encontristas. */
  mostrarOrigem?: boolean;
  onClose: () => void;
}

function Celula({ valor }: { valor?: { pedido: number; pago: number } }) {
  if (!valor) return <span className="camisetas-qtd__empty">–</span>;
  return <><strong>{valor.pedido}</strong> <span className="camisetas-qtd__slash">/</span> <span className="camisetas-qtd__paid">{valor.pago}</span></>;
}

export function CamisetasQuantitativoModal({ titulo, pessoas, tamanhos, mostrarOrigem = false, onClose }: CamisetasQuantitativoModalProps) {
  const quantitativo = montarQuantitativo(pessoas, tamanhos);
  const porOrigem = mostrarOrigem
    ? [
      { id: 'equipes', label: 'Equipes', q: montarQuantitativo(filtrarPorPublico(pessoas, 'equipes'), tamanhos) },
      { id: 'encontristas', label: 'Encontristas', q: montarQuantitativo(filtrarPorPublico(pessoas, 'encontristas'), tamanhos) },
    ]
    : [];

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKey);
    };
  }, [onClose]);

  const linhaDeOrigem = (linhas: QuantitativoLinha[], modeloId: string) => linhas.find(linha => linha.modeloId === modeloId);

  return (
    <div
      className="modal-overlay camisetas-qtd__overlay"
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal-content animate-fade-in camisetas-qtd" role="dialog" aria-modal="true" aria-labelledby="camisetas-qtd-title">
        <div className="camisetas-qtd__header">
          <div>
            <h2 id="camisetas-qtd-title">Quantitativo · {titulo}</h2>
            <p>Cada célula mostra <strong>pedido</strong> / <span className="camisetas-qtd__paid">pago</span>.</p>
          </div>
          <button type="button" className="camisetas-qtd__close" onClick={onClose} aria-label="Fechar">
            <X size={18} />
          </button>
        </div>

        {quantitativo.linhas.length === 0 ? (
          <div className="empty-state camisetas-qtd__none">Nenhuma camiseta pedida.</div>
        ) : (
          <div className="camisetas-qtd__scroll">
            <table className="camisetas-qtd__table">
              <thead>
                <tr>
                  <th scope="col">Modelo</th>
                  {quantitativo.tamanhos.map(tamanho => <th key={tamanho} scope="col">{tamanho}</th>)}
                  <th scope="col">Total</th>
                </tr>
              </thead>
              {quantitativo.linhas.map(linha => (
                <tbody key={linha.modeloId} className={mostrarOrigem ? 'has-origin' : ''}>
                  <tr className="camisetas-qtd__model">
                    <th scope="row">{linha.modeloNome}</th>
                    {quantitativo.tamanhos.map(tamanho => <td key={tamanho}><Celula valor={linha.celulas[tamanho]} /></td>)}
                    <td className="camisetas-qtd__sum"><Celula valor={{ pedido: linha.pedido, pago: linha.pago }} /></td>
                  </tr>
                  {porOrigem.map(origem => {
                    const sub = linhaDeOrigem(origem.q.linhas, linha.modeloId);
                    return (
                      <tr key={origem.id} className={`camisetas-qtd__origin is-${origem.id}`}>
                        <th scope="row">{origem.label}</th>
                        {quantitativo.tamanhos.map(tamanho => <td key={tamanho}><Celula valor={sub?.celulas[tamanho]} /></td>)}
                        <td className="camisetas-qtd__sum"><Celula valor={sub ? { pedido: sub.pedido, pago: sub.pago } : undefined} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              ))}
              <tfoot>
                <tr>
                  <th scope="row">Total</th>
                  {quantitativo.tamanhos.map(tamanho => {
                    const pedido = quantitativo.linhas.reduce((acc, linha) => acc + (linha.celulas[tamanho]?.pedido ?? 0), 0);
                    const pago = quantitativo.linhas.reduce((acc, linha) => acc + (linha.celulas[tamanho]?.pago ?? 0), 0);
                    return <td key={tamanho}><Celula valor={{ pedido, pago }} /></td>;
                  })}
                  <td className="camisetas-qtd__sum"><Celula valor={{ pedido: quantitativo.pedido, pago: quantitativo.pago }} /></td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
