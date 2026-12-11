import { X } from 'lucide-react';
import { useEffect } from 'react';
import type { CamisetaTamanho } from '../../types/camiseta';
import { filtrarPorPublico, montarQuantitativo, type CamisetaPessoa, type QuantitativoLinha } from './camisetasHomologacaoModel';

interface CamisetasQuantitativoModalProps {
  titulo: string;
  pessoas: CamisetaPessoa[];
  tamanhos: CamisetaTamanho[];
  /** No total, mostra também as colunas Equipes e Encontristas. */
  mostrarOrigem?: boolean;
  onClose: () => void;
}

interface LinhaTamanho {
  tamanho: string;
  equipes: number;
  encontristas: number;
  total: number;
  pagas: number;
  pendentes: number;
}

interface Bloco {
  key: string;
  nome: string;
  linhas: LinhaTamanho[];
  soma: LinhaTamanho;
}

function plural(qtd: number) {
  return `${qtd} ${qtd === 1 ? 'camiseta' : 'camisetas'}`;
}

function somar(linhas: LinhaTamanho[]): LinhaTamanho {
  return linhas.reduce<LinhaTamanho>((acc, linha) => ({
    tamanho: 'Total',
    equipes: acc.equipes + linha.equipes,
    encontristas: acc.encontristas + linha.encontristas,
    total: acc.total + linha.total,
    pagas: acc.pagas + linha.pagas,
    pendentes: acc.pendentes + linha.pendentes,
  }), { tamanho: 'Total', equipes: 0, encontristas: 0, total: 0, pagas: 0, pendentes: 0 });
}

/** Uma tabela por modelo (no celular, um quadro por tamanho), com tamanhos na ordem cadastrada. */
export function CamisetasQuantitativoModal({ titulo, pessoas, tamanhos, mostrarOrigem = false, onClose }: CamisetasQuantitativoModalProps) {
  const total = montarQuantitativo(pessoas, tamanhos);
  const equipes = montarQuantitativo(filtrarPorPublico(pessoas, 'equipes'), tamanhos);
  const encontristas = montarQuantitativo(filtrarPorPublico(pessoas, 'encontristas'), tamanhos);

  const linhasDe = (modelos: QuantitativoLinha[]): LinhaTamanho[] => total.tamanhos
    .map(tamanho => {
      const somaCampo = (lista: QuantitativoLinha[], campo: 'pedido' | 'pago') => lista
        .filter(linha => modelos.some(m => m.modeloId === linha.modeloId))
        .reduce((acc, linha) => acc + (linha.celulas[tamanho]?.[campo] ?? 0), 0);
      const pedido = somaCampo(total.linhas, 'pedido');
      const pagas = somaCampo(total.linhas, 'pago');
      return {
        tamanho,
        equipes: somaCampo(equipes.linhas, 'pedido'),
        encontristas: somaCampo(encontristas.linhas, 'pedido'),
        total: pedido,
        pagas,
        pendentes: pedido - pagas,
      };
    })
    .filter(linha => linha.total > 0);

  const blocos: Bloco[] = total.linhas.map(modelo => {
    const linhas = linhasDe([modelo]);
    return { key: modelo.modeloId, nome: modelo.modeloNome, linhas, soma: somar(linhas) };
  });
  if (blocos.length > 1) {
    const linhas = linhasDe(total.linhas);
    blocos.push({ key: 'todos', nome: 'Todos os modelos', linhas, soma: somar(linhas) });
  }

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

  const renderCelulas = (linha: LinhaTamanho) => (
    <>
      {mostrarOrigem && <td className="is-equipes">{linha.equipes}</td>}
      {mostrarOrigem && <td className="is-encontristas">{linha.encontristas}</td>}
      <td className="is-total">{linha.total}</td>
      <td className="is-pagas">{linha.pagas}</td>
      <td className="is-pendentes">{linha.pendentes}</td>
    </>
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
                <> · <span className="camisetas-qtd__legend is-equipes">Equipes: {equipes.pedido}</span> · <span className="camisetas-qtd__legend is-encontristas">Encontristas: {encontristas.pedido}</span></>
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
          ) : blocos.map(bloco => (
            <section key={bloco.key} className={`camisetas-qtd__model${bloco.key === 'todos' ? ' is-sum' : ''}`}>
              <header>
                <h3>{bloco.nome}</h3>
                <span>{plural(bloco.soma.total)}</span>
              </header>

              <table className="camisetas-qtd__table">
                <thead>
                  <tr>
                    <th scope="col">Tamanho</th>
                    {mostrarOrigem && <th scope="col">Equipes</th>}
                    {mostrarOrigem && <th scope="col">Encontristas</th>}
                    <th scope="col">Total</th>
                    <th scope="col">Pagas</th>
                    <th scope="col">Pendentes</th>
                  </tr>
                </thead>
                <tbody>
                  {bloco.linhas.map(linha => (
                    <tr key={linha.tamanho}>
                      <th scope="row">{linha.tamanho}</th>
                      {renderCelulas(linha)}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row">Total</th>
                    {renderCelulas(bloco.soma)}
                  </tr>
                </tfoot>
              </table>

              <ul className="camisetas-qtd__tiles">
                {[...bloco.linhas, bloco.soma].map(linha => (
                  <li key={linha.tamanho} className={linha.tamanho === 'Total' ? 'is-sum' : ''}>
                    <span className="camisetas-qtd__tile-head">
                      <b>{linha.tamanho}</b>
                      <strong>{linha.total}</strong>
                    </span>
                    {mostrarOrigem && <small>Equipes: <b className="is-equipes">{linha.equipes}</b></small>}
                    {mostrarOrigem && <small>Encontristas: <b className="is-encontristas">{linha.encontristas}</b></small>}
                    <small>Pagas: <b className="is-pagas">{linha.pagas}</b></small>
                    <small>Pendentes: <b className="is-pendentes">{linha.pendentes}</b></small>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
