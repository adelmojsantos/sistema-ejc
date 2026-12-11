import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'react-hot-toast';
import { camisetaService } from '../../services/camisetaService';
import { equipeService } from '../../services/equipeService';
import type { CamisetaModelo, CamisetaTamanho } from '../../types/camiseta';
import type { Equipe } from '../../types/equipe';

interface CamisetasNovoPedidoModalProps {
  encontroId: string;
  equipes: Equipe[];
  modelos: CamisetaModelo[];
  tamanhos: CamisetaTamanho[];
  onClose: () => void;
  onSaved: () => void;
}

const FORM_VAZIO = { equipe_id: '', participacao_id: '', modelo_id: '', tamanho: '', quantidade: 1 };

/** Mesmo fluxo do "Novo pedido" da tela atual: pedido de integrante de equipe em camiseta_pedidos. */
export function CamisetasNovoPedidoModal({ encontroId, equipes, modelos, tamanhos, onClose, onSaved }: CamisetasNovoPedidoModalProps) {
  const [form, setForm] = useState(FORM_VAZIO);
  const [integrantes, setIntegrantes] = useState<{ id: string; nome: string }[]>([]);
  const [salvando, setSalvando] = useState(false);

  const modelosAtivos = modelos.filter(modelo => modelo.esta_ativo_no_encontro !== false);
  const tamanhosDoModelo = (modeloId: string) => tamanhos.filter(t => !t.modelo_id || t.modelo_id === modeloId);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !salvando) onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKey);
    };
  }, [onClose, salvando]);

  const escolherEquipe = async (equipeId: string) => {
    setForm(atual => ({ ...atual, equipe_id: equipeId, participacao_id: '' }));
    setIntegrantes([]);
    if (!equipeId) return;
    try {
      setIntegrantes(await equipeService.listarIntegrantesNoEncontro(encontroId, equipeId));
    } catch {
      toast.error('Erro ao buscar os integrantes da equipe.');
    }
  };

  const escolherModelo = (modeloId: string) => {
    const primeiro = tamanhosDoModelo(modeloId)[0]?.sigla ?? '';
    setForm(atual => ({ ...atual, modelo_id: modeloId, tamanho: primeiro }));
  };

  const podeSalvar = !!form.participacao_id && !!form.modelo_id && !!form.tamanho && form.quantidade > 0;

  const salvar = async () => {
    if (!podeSalvar) {
      toast.error('Preencha todos os campos obrigatórios.');
      return;
    }
    setSalvando(true);
    try {
      await camisetaService.criarPedido({
        participacao_id: form.participacao_id,
        modelo_id: form.modelo_id,
        tamanho: form.tamanho,
        quantidade: form.quantidade,
      });
      toast.success('Pedido adicionado.');
      onSaved();
    } catch {
      toast.error('Erro ao adicionar o pedido.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div
      className="modal-overlay camisetas-qtd__overlay"
      onClick={event => {
        if (event.target === event.currentTarget && !salvando) onClose();
      }}
    >
      <div className="modal-content animate-fade-in camisetas-qtd camisetas-novo" role="dialog" aria-modal="true" aria-labelledby="camisetas-novo-title">
        <div className="camisetas-qtd__header">
          <div>
            <h2 id="camisetas-novo-title">Novo pedido</h2>
            <p>Pedido de camiseta para um integrante de equipe.</p>
          </div>
          <button type="button" className="camisetas-qtd__close" onClick={onClose} aria-label="Fechar" disabled={salvando}>
            <X size={18} />
          </button>
        </div>

        <div className="camisetas-novo__body">
          <div className="form-group">
            <label className="form-label" htmlFor="camisetas-novo-equipe">Equipe</label>
            <select id="camisetas-novo-equipe" className="form-input" value={form.equipe_id} onChange={event => escolherEquipe(event.target.value)}>
              <option value="">Selecione uma equipe...</option>
              {equipes.map(equipe => <option key={equipe.id} value={equipe.id}>{equipe.nome}</option>)}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="camisetas-novo-pessoa">Pessoa</label>
            <select
              id="camisetas-novo-pessoa"
              className="form-input"
              value={form.participacao_id}
              onChange={event => setForm(atual => ({ ...atual, participacao_id: event.target.value }))}
              disabled={!form.equipe_id}
            >
              <option value="">{form.equipe_id ? 'Selecione uma pessoa...' : 'Selecione a equipe primeiro'}</option>
              {integrantes.map(pessoa => <option key={pessoa.id} value={pessoa.id}>{pessoa.nome}</option>)}
            </select>
          </div>

          <div className="camisetas-novo__grid">
            <div className="form-group">
              <label className="form-label" htmlFor="camisetas-novo-modelo">Modelo</label>
              <select id="camisetas-novo-modelo" className="form-input" value={form.modelo_id} onChange={event => escolherModelo(event.target.value)}>
                <option value="">Selecione...</option>
                {modelosAtivos.map(modelo => <option key={modelo.id} value={modelo.id}>{modelo.nome}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="camisetas-novo-tamanho">Tamanho</label>
              <select
                id="camisetas-novo-tamanho"
                className="form-input"
                value={form.tamanho}
                onChange={event => setForm(atual => ({ ...atual, tamanho: event.target.value }))}
                disabled={!form.modelo_id}
              >
                {form.modelo_id
                  ? tamanhosDoModelo(form.modelo_id).map(t => <option key={t.id} value={t.sigla}>{t.sigla}</option>)
                  : <option value="">-</option>}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="camisetas-novo-qtd">Qtd.</label>
              <input
                id="camisetas-novo-qtd"
                type="number"
                min="1"
                className="form-input"
                value={form.quantidade}
                onChange={event => setForm(atual => ({ ...atual, quantidade: parseInt(event.target.value, 10) || 1 }))}
              />
            </div>
          </div>
        </div>

        <div className="camisetas-novo__footer">
          <button type="button" className="btn-text" onClick={onClose} disabled={salvando}>Cancelar</button>
          <button type="button" className="btn-primary" onClick={salvar} disabled={salvando || !podeSalvar}>
            {salvando ? 'Salvando...' : 'Adicionar pedido'}
          </button>
        </div>
      </div>
    </div>
  );
}
