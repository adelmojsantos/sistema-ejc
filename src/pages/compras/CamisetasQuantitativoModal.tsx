import { X } from 'lucide-react';
import { useEffect } from 'react';
import type { CamisetaTamanho } from '../../types/camiseta';
import { filtrarPorPublico, montarQuantitativo, type CamisetaPessoa, type QuantitativoLinha } from './camisetasHomologacaoModel';

interface CamisetasQuantitativoModalProps {
  titulo: string;
  pessoas: CamisetaPessoa[];
  tamanhos: CamisetaTamanho[];
  /** No total, cada tamanho mostra também quanto veio de equipes e de encontristas. */
  mostrarOrigem?: boolean;
  onClose: () => void;
}

interface Bloco {
  key: string;
  nome: string;
  total: number;
  porTamanho: Array<{ tamanho: string; qtd: number; equipes: number; encontristas: number }>;
  equipes: number;
  encontristas: number;
}

function plural(qtd: number) {
  return `${qtd} ${qtd === 1 ? 'camiseta' : 'camisetas'}`;
}

/** Quantitativo só do que foi pedido: um bloco por modelo, um quadro por tamanho. */
export function CamisetasQuantitativoModal({ titulo, pessoas, tamanhos, mostrarOrigem = false, onClose }: CamisetasQuantitativoModalProps) {
  const total = montarQuantitativo(pessoas, tamanhos);
  const equipes = montarQuantitativo(filtrarPorPublico(pessoas, 'equipes'), tamanhos);
  const encontristas = montarQuantitativo(filtrarPorPublico(pessoas, 'encontristas'), tamanhos);

  const doModelo = (linhas: QuantitativoLinha[], modeloId: string) => linhas.find(linha => linha.modeloId === modeloId);

  const blocos: Bloco[] = total.linhas.map(linha => {
    const eq = doModelo(equipes.linhas, linha.modeloId);
    const en = doModelo(encontristas.linhas, linha.modeloId);
    return {
      key: linha.modeloId,
      nome: linha.modeloNome,
      total: linha.pedido,
      equipes: eq?.pedido ?? 0,
      encontristas: en?.pedido ?? 0,
      porTamanho: total.tamanhos
        .filter(tamanho => (linha.celulas[tamanho]?.pedido ?? 0) > 0)
        .map(tamanho => ({
          tamanho,
          qtd: linha.celulas[tamanho].pedido,
          equipes: eq?.celulas[tamanho]?.pedido ?? 0,
          encontristas: en?.celulas[tamanho]?.pedido ?? 0,
        })),
    };
  });

  const somaPorTamanho = total.tamanhos.map(tamanho => ({
    tamanho,
    qtd: total.linhas.reduce((acc, linha) => acc + (linha.celulas[tamanho]?.pedido ?? 0), 0),
    equipes: equipes.linhas.reduce((acc, linha) => acc + (linha.celulas[tamanho]?.pedido ?? 0), 0),
    encontristas: encontristas.linhas.reduce((acc, linha) => acc + (linha.celulas[tamanho]?.pedido ?? 0), 0),
  })).filter(item => item.qtd > 0);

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

  const renderTamanhos = (itens: Bloco['porTamanho']) => (
    <ul className="camisetas-qtd__sizes">
      {itens.map(item => (
        <li key={item.tamanho} className="camisetas-qtd__size">
          <span className="camisetas-qtd__size-label">{item.tamanho}</span>
          <strong>{item.qtd}</strong>
          {mostrarOrigem && (
            <>
              <span className="camisetas-qtd__split" aria-hidden="true">
                <span className="is-equipes" style={{ flexGrow: item.equipes }} />
                <span className="is-encontristas" style={{ flexGrow: item.encontristas }} />
              </span>
              <small className="camisetas-qtd__split-text" aria-label={`${item.equipes} de equipes e ${item.encontristas} de encontristas`}>
                <span className="is-equipes">{item.equipes}</span> · <span className="is-encontristas">{item.encontristas}</span>
              </small>
            </>
          )}
        </li>
      ))}
    </ul>
  );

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
            <p>
              {plural(total.pedido)} pedidas
              {mostrarOrigem && (
                <> · <span className="camisetas-qtd__legend is-equipes">Equipes {equipes.pedido}</span> · <span className="camisetas-qtd__legend is-encontristas">Encontristas {encontristas.pedido}</span></>
              )}
            </p>
          </div>
          <button type="button" className="camisetas-qtd__close" onClick={onClose} aria-label="Fechar">
            <X size={18} />
          </button>
        </div>

        <div className="camisetas-qtd__body">
          {blocos.length === 0 ? (
            <div className="empty-state camisetas-qtd__none">Nenhuma camiseta pedida.</div>
          ) : (
            <>
              {blocos.map(bloco => (
                <section key={bloco.key} className="camisetas-qtd__model">
                  <header>
                    <h3>{bloco.nome}</h3>
                    <span>
                      {plural(bloco.total)}
                      {mostrarOrigem && <small> · Eq. {bloco.equipes} · Enc. {bloco.encontristas}</small>}
                    </span>
                  </header>
                  {renderTamanhos(bloco.porTamanho)}
                </section>
              ))}
              {blocos.length > 1 && (
                <section className="camisetas-qtd__model is-sum">
                  <header>
                    <h3>Todos os modelos</h3>
                    <span>{plural(total.pedido)}</span>
                  </header>
                  {renderTamanhos(somaPorTamanho)}
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
