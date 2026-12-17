import { Trash2, X } from 'lucide-react';
import { useState } from 'react';
import type { CamisetaTamanho } from '../../types/camiseta';
import { formatarValor, type PedidoDetalhado, type PedidosPessoa } from './pedidosCamisetasModel';

interface Rascunho {
  tamanho: string;
  quantidade: number;
}

export interface AlteracaoPedidoCamiseta {
  id: string;
  tamanho: string;
  quantidade: number;
}

interface EditarCamisetasPessoaModalProps {
  pessoa: PedidosPessoa;
  tamanhos: CamisetaTamanho[];
  isSaving: boolean;
  onClose: () => void;
  onSave: (alteracoes: AlteracaoPedidoCamiseta[]) => void;
  onRemove: (pedido: PedidoDetalhado) => void;
}

function opcoesDeTamanho(tamanhos: CamisetaTamanho[], pedido: PedidoDetalhado): string[] {
  const siglas = tamanhos
    .filter(t => !t.modelo_id || t.modelo_id === pedido.modelo_id)
    .sort((a, b) => a.ordem - b.ordem)
    .map(t => t.sigla);
  const unicas = Array.from(new Set(siglas));
  // Mantém o tamanho atual mesmo que ele não esteja mais no cadastro.
  return pedido.tamanho && !unicas.includes(pedido.tamanho) ? [...unicas, pedido.tamanho] : unicas;
}

/** Edita tamanho e quantidade das camisetas de uma pessoa e permite remover cada uma. */
export function EditarCamisetasPessoaModal({
  pessoa,
  tamanhos,
  isSaving,
  onClose,
  onSave,
  onRemove,
}: EditarCamisetasPessoaModalProps) {
  const [rascunhos, setRascunhos] = useState<Record<string, Rascunho>>({});

  const valorDe = (pedido: PedidoDetalhado): Rascunho => rascunhos[pedido.id] ?? {
    tamanho: pedido.tamanho,
    quantidade: pedido.quantidade,
  };

  const atualizar = (pedido: PedidoDetalhado, mudanca: Partial<Rascunho>) => {
    setRascunhos(atual => ({ ...atual, [pedido.id]: { ...valorDe(pedido), ...mudanca } }));
  };

  const alteracoes: AlteracaoPedidoCamiseta[] = pessoa.itens
    .map(pedido => ({ id: pedido.id, original: pedido, ...valorDe(pedido) }))
    .filter(item => item.tamanho !== item.original.tamanho || item.quantidade !== item.original.quantidade)
    .map(({ id, tamanho, quantidade }) => ({ id, tamanho, quantidade }));
  const quantidadeInvalida = pessoa.itens.some(pedido => !(valorDe(pedido).quantidade >= 1));

  return (
    <div className="modal-overlay pedidos-camisetas__modal-overlay">
      <div className="modal-content animate-fade-in pedidos-camisetas__modal" role="dialog" aria-modal="true" aria-labelledby="pedidos-camisetas-editar-title">
        <div className="modal-header pedidos-camisetas__modal-header">
          <div>
            <h2 id="pedidos-camisetas-editar-title">Editar camisetas</h2>
            <p className="pedidos-camisetas__modal-subtitle">{pessoa.pessoaNome} · {pessoa.equipeNome}</p>
          </div>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Fechar" disabled={isSaving}>
            <X size={20} />
          </button>
        </div>

        <div className="modal-body">
          <ul className="pedidos-camisetas__edit-list">
            {pessoa.itens.map(pedido => {
              const valor = valorDe(pedido);
              const modelo = pedido.camiseta_modelos?.nome || 'Modelo não identificado';
              return (
                <li key={pedido.id} className="pedidos-camisetas__edit-item">
                  <div className="pedidos-camisetas__edit-model">
                    <strong>{modelo}</strong>
                    <small>{formatarValor(pedido.valor_unitario)} cada</small>
                  </div>
                  <label className="pedidos-camisetas__edit-field">
                    <span>Tamanho</span>
                    <select
                      className="form-input"
                      value={valor.tamanho}
                      onChange={event => atualizar(pedido, { tamanho: event.target.value })}
                      disabled={isSaving}
                    >
                      {opcoesDeTamanho(tamanhos, pedido).map(sigla => (
                        <option key={sigla} value={sigla}>{sigla}</option>
                      ))}
                    </select>
                  </label>
                  <label className="pedidos-camisetas__edit-field">
                    <span>Qtd.</span>
                    <input
                      type="number"
                      min="1"
                      inputMode="numeric"
                      className="form-input"
                      value={Number.isNaN(valor.quantidade) ? '' : valor.quantidade}
                      onChange={event => atualizar(pedido, { quantidade: parseInt(event.target.value, 10) })}
                      disabled={isSaving}
                    />
                  </label>
                  <button
                    type="button"
                    className="pedidos-camisetas__edit-remove"
                    onClick={() => onRemove(pedido)}
                    disabled={isSaving}
                    aria-label={`Remover ${modelo} ${pedido.tamanho} de ${pessoa.pessoaNome}`}
                    title="Remover camiseta"
                  >
                    <Trash2 size={16} aria-hidden="true" />
                    <span>Remover</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {quantidadeInvalida && (
            <p className="pedidos-camisetas__edit-error" role="alert">A quantidade precisa ser 1 ou mais.</p>
          )}
        </div>

        <div className="modal-footer pedidos-camisetas__modal-footer">
          <button type="button" className="btn-text" onClick={onClose} disabled={isSaving}>Cancelar</button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => onSave(alteracoes)}
            disabled={isSaving || quantidadeInvalida || alteracoes.length === 0}
          >
            {isSaving ? 'Salvando...' : 'Salvar alterações'}
          </button>
        </div>
      </div>
    </div>
  );
}
