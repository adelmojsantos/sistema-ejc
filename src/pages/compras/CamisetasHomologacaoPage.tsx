import { AlertTriangle, CheckCircle, ChevronDown, ChevronLeft, ChevronRight, Clock3, FileText, FlaskConical, Loader, RotateCcw, Search, Shirt, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-hot-toast';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { PaymentProofGalleryModal } from '../../components/compras/PaymentProofGalleryModal';
import { useEncontros } from '../../contexts/EncontroContext';
import { useDebounce } from '../../hooks/useDebounce';
import { camisetaService } from '../../services/camisetaService';
import { comprasService, type IntencaoCamisetaDetalhe, type PedidoDetalhadoCamiseta } from '../../services/comprasService';
import type { CamisetaModelo, CamisetaTamanho } from '../../types/camiseta';
import {
  agruparPorGrupo,
  contarPorSituacao,
  filtrarPorBusca,
  filtrarPorPublico,
  filtrarPorSituacao,
  formatarMoeda,
  hojeISO,
  montarQuantitativo,
  parsePublicoView,
  parseSituacaoView,
  parseVisaoView,
  percentual,
  prazosDoEncontro,
  PUBLICO_VIEWS,
  resumir,
  SITUACAO_LABEL,
  SITUACAO_VIEWS,
  unificarPessoas,
  type CamisetaGrupo,
  type PublicoView,
  type Situacao,
  type SituacaoView,
  type VisaoView,
} from './camisetasHomologacaoModel';
import './CamisetasHomologacaoPage.css';

const SITUACAO_ICON: Record<Situacao, typeof CheckCircle> = {
  pago: CheckCircle,
  parcial: Clock3,
  a_pagar: Clock3,
  atrasado: AlertTriangle,
};

function SituacaoBadge({ situacao }: { situacao: Situacao }) {
  const Icon = SITUACAO_ICON[situacao];
  return (
    <span className={`camisetas-hml__status is-${situacao}`}>
      <Icon size={12} aria-hidden="true" />
      {SITUACAO_LABEL[situacao]}
    </span>
  );
}

function plural(quantidade: number, singular: string, pluralTexto: string) {
  return `${quantidade} ${quantidade === 1 ? singular : pluralTexto}`;
}

export function CamisetasHomologacaoPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { encontros, encontroSelecionadoId } = useEncontros();
  const encontro = encontros.find(e => e.id === encontroSelecionadoId);

  const [pedidos, setPedidos] = useState<PedidoDetalhadoCamiseta[]>([]);
  const [intencoes, setIntencoes] = useState<IntencaoCamisetaDetalhe[]>([]);
  const [modelos, setModelos] = useState<CamisetaModelo[]>([]);
  const [tamanhos, setTamanhos] = useState<CamisetaTamanho[]>([]);
  const [comprovantesPorEquipe, setComprovantesPorEquipe] = useState<Map<string, string[]>>(new Map());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const [proofGallery, setProofGallery] = useState<{ nome: string; urls: string[] } | null>(null);

  const publicoView = parsePublicoView(searchParams.get('publico'));
  const situacaoView = parseSituacaoView(searchParams.get('situacao'));
  const visaoView = parseVisaoView(searchParams.get('visao'));
  const [busca, setBusca] = useState(() => searchParams.get('busca') || '');
  const buscaDebounced = useDebounce(busca, 300);

  const loadData = useCallback(async () => {
    if (!encontroSelecionadoId) return;
    setLoading(true);
    setLoadError(false);
    try {
      const [pedidosData, intencoesData, modelosData, tamanhosData, relatorioEquipes] = await Promise.all([
        comprasService.listarPedidosDetalhados(encontroSelecionadoId),
        comprasService.listarDetalhesIntencoes(encontroSelecionadoId),
        camisetaService.listarModelos(encontroSelecionadoId),
        camisetaService.listarTamanhos(),
        comprasService.listarRelatorioCamisetasPorEquipe(encontroSelecionadoId),
      ]);
      setPedidos(pedidosData);
      setIntencoes(intencoesData);
      setModelos(modelosData);
      setTamanhos(tamanhosData);
      setComprovantesPorEquipe(new Map(relatorioEquipes.map(r => [r.equipe_id, r.comprovantes_camisetas_urls ?? []])));
    } catch {
      setLoadError(true);
      toast.error('Erro ao carregar os dados de camisetas.');
    } finally {
      setLoading(false);
    }
  }, [encontroSelecionadoId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const updateParam = useCallback((key: string, value: string | null) => {
    setSearchParams(current => {
      const next = new URLSearchParams(current);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  const setPublico = (view: PublicoView) => updateParam('publico', view === 'todos' ? null : view);
  const setSituacao = (view: SituacaoView) => updateParam('situacao', view === 'todas' ? null : view);
  const setVisao = (view: VisaoView) => updateParam('visao', view === 'pessoas' ? null : view);
  const changeBusca = (value: string) => {
    setBusca(value);
    updateParam('busca', value.trim() ? value : null);
  };
  const temFiltros = situacaoView !== 'todas' || busca.trim() !== '';
  const limparFiltros = () => {
    setBusca('');
    setSearchParams(current => {
      const next = new URLSearchParams(current);
      ['situacao', 'busca'].forEach(key => next.delete(key));
      return next;
    }, { replace: true });
  };

  const prazos = useMemo(() => prazosDoEncontro(encontro), [encontro]);
  const pessoas = useMemo(() => unificarPessoas({
    pedidos, intencoes, modelos, comprovantesPorEquipe, prazos, hoje: hojeISO(),
  }), [pedidos, intencoes, modelos, comprovantesPorEquipe, prazos]);

  const doPublico = useMemo(() => filtrarPorPublico(pessoas, publicoView), [pessoas, publicoView]);
  const resumosPorPublico = useMemo(() => ({
    todos: resumir(pessoas),
    equipes: resumir(filtrarPorPublico(pessoas, 'equipes')),
    encontristas: resumir(filtrarPorPublico(pessoas, 'encontristas')),
  }), [pessoas]);

  const buscadas = useMemo(() => filtrarPorBusca(doPublico, buscaDebounced), [doPublico, buscaDebounced]);
  const contagemSituacao = useMemo(() => contarPorSituacao(buscadas), [buscadas]);
  const grupos = useMemo(() => agruparPorGrupo(filtrarPorSituacao(buscadas, situacaoView)), [buscadas, situacaoView]);
  const quantitativo = useMemo(() => montarQuantitativo(doPublico, tamanhos), [doPublico, tamanhos]);

  const forcarAbertos = buscaDebounced.trim() !== '' || situacaoView !== 'todas';
  const toggleGrupo = (key: string) => setAbertos(current => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });

  const renderGrupo = (grupo: CamisetaGrupo) => {
    const aberto = forcarAbertos || abertos.has(grupo.key);
    return (
      <li key={grupo.key} className="camisetas-hml__group">
        <div className="camisetas-hml__group-head">
          <button
            type="button"
            className="camisetas-hml__group-toggle"
            onClick={() => toggleGrupo(grupo.key)}
            aria-expanded={aberto}
          >
            {aberto ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
            <span className="camisetas-hml__group-name">
              <strong>{grupo.nome}</strong>
              <small>
                {grupo.publico === 'equipe' ? 'Equipe' : 'Dupla de visitação'} · {plural(grupo.pessoas.length, 'pessoa', 'pessoas')} · {grupo.camisetasPagas}/{grupo.camisetas} camisetas pagas
              </small>
            </span>
          </button>
          <div className="camisetas-hml__money">
            <span><small>Pedido</small>{formatarMoeda(grupo.valorPedido)}</span>
            <span><small>Pago</small>{formatarMoeda(grupo.valorPago)}</span>
            <span className={grupo.saldo > 0 ? 'has-balance' : ''}><small>Saldo</small>{formatarMoeda(grupo.saldo)}</span>
          </div>
          <div className="camisetas-hml__group-side">
            <SituacaoBadge situacao={grupo.situacao} />
            {grupo.comprovantes.length > 0 && (
              <button
                type="button"
                className="icon-btn camisetas-hml__proof"
                onClick={() => setProofGallery({ nome: grupo.nome, urls: grupo.comprovantes })}
                title="Ver comprovantes"
                aria-label={`Ver comprovantes de ${grupo.nome}`}
              >
                <FileText size={14} />
                <span>{grupo.comprovantes.length}</span>
              </button>
            )}
          </div>
        </div>

        {aberto && (
          <ul className="camisetas-hml__people">
            {grupo.pessoas.map(pessoa => (
              <li key={pessoa.key} className="camisetas-hml__person">
                <div className="camisetas-hml__person-id">
                  <strong>{pessoa.pessoaNome}</strong>
                </div>
                <ul className="camisetas-hml__items" aria-label={`Camisetas de ${pessoa.pessoaNome}`}>
                  {pessoa.itens.map(item => (
                    <li key={item.id} className={item.pago ? 'is-paid' : ''}>
                      {item.modeloNome} · {item.tamanho} <em>×{item.quantidade}</em>
                    </li>
                  ))}
                </ul>
                <div className="camisetas-hml__money is-compact">
                  <span><small>Pedido</small>{formatarMoeda(pessoa.valorPedido)}</span>
                  <span><small>Pago</small>{formatarMoeda(pessoa.valorPago)}</span>
                  <span className={pessoa.saldo > 0 ? 'has-balance' : ''}><small>Saldo</small>{formatarMoeda(pessoa.saldo)}</span>
                </div>
                <SituacaoBadge situacao={pessoa.situacao} />
              </li>
            ))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <div className="fade-in container compras-camisetas-page camisetas-hml">
      <header className="camisetas-hml__header">
        <div className="camisetas-hml__title">
          <button type="button" onClick={() => navigate('/compras')} className="icon-btn" aria-label="Voltar para Compras">
            <ChevronLeft size={18} />
          </button>
          <div>
            <p className="camisetas-hml__eyebrow">Módulo de Compras</p>
            <h1 className="page-title">
              <Shirt size={22} aria-hidden="true" />
              Camisetas: pedido x pago
            </h1>
            <p className="camisetas-hml__subtitle">Pedidos das equipes e dos encontristas, separados, com o que já foi pago.</p>
          </div>
        </div>
      </header>

      <div className="camisetas-hml__notice" role="note">
        <FlaskConical size={16} aria-hidden="true" />
        <span>
          Tela nova em homologação, somente leitura. Para incluir, remover ou exportar pedidos use a{' '}
          <Link to="/compras/camisetas">tela atual de Pedidos de Camisetas</Link>.
        </span>
      </div>

      {loading ? (
        <div className="camisetas-hml__loading"><Loader className="animate-spin" size={24} /></div>
      ) : loadError ? (
        <div className="empty-state camisetas-hml__empty">
          Não foi possível carregar os dados.{' '}
          <button type="button" className="btn-text" onClick={loadData}>Tentar novamente</button>
        </div>
      ) : (
        <>
          <section className="camisetas-hml__dash" aria-label="Resumo pedido x pago. Clique para filtrar">
            {PUBLICO_VIEWS.map(option => {
              const r = resumosPorPublico[option.id];
              const pct = percentual(r.camisetasPagas, r.camisetas);
              const ativo = publicoView === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  className={`camisetas-hml__card is-${option.id}${ativo ? ' is-active' : ''}`}
                  onClick={() => setPublico(option.id)}
                  aria-pressed={ativo}
                >
                  <span className="camisetas-hml__card-head">
                    <strong>{option.label}</strong>
                    <small>{plural(r.pessoas, 'pessoa', 'pessoas')}</small>
                  </span>
                  <span className="camisetas-hml__card-row">
                    <small>Pedido</small>
                    <span className="camisetas-hml__card-qty">{r.camisetas} <small>{r.camisetas === 1 ? 'camiseta' : 'camisetas'}</small></span>
                    <span className="camisetas-hml__card-value">{formatarMoeda(r.valorPedido)}</span>
                  </span>
                  <span className="camisetas-hml__card-row is-paid">
                    <small>Pago</small>
                    <span className="camisetas-hml__card-qty">{r.camisetasPagas} <small>{r.camisetasPagas === 1 ? 'camiseta' : 'camisetas'}</small></span>
                    <span className="camisetas-hml__card-value">{formatarMoeda(r.valorPago)}</span>
                  </span>
                  <span className="camisetas-hml__card-bar" aria-hidden="true"><span style={{ width: `${pct}%` }} /></span>
                  <span className="camisetas-hml__card-foot">
                    <span>{pct}% pago</span>
                    <span className={r.saldo > 0 ? 'has-balance' : ''}>Falta {formatarMoeda(r.saldo)}</span>
                  </span>
                </button>
              );
            })}
          </section>

          <div className="camisetas-hml__visao" role="tablist" aria-label="Visão">
            <button type="button" role="tab" aria-selected={visaoView === 'pessoas'} className={visaoView === 'pessoas' ? 'is-active' : ''} onClick={() => setVisao('pessoas')}>
              Por {publicoView === 'encontristas' ? 'dupla' : publicoView === 'equipes' ? 'equipe' : 'grupo'}
            </button>
            <button type="button" role="tab" aria-selected={visaoView === 'quantitativo'} className={visaoView === 'quantitativo' ? 'is-active' : ''} onClick={() => setVisao('quantitativo')}>
              Quantitativo
            </button>
          </div>

          {visaoView === 'pessoas' ? (
            <section className="camisetas-hml__list" aria-label="Pedidos por grupo">
              <div className="camisetas-hml__toolbar">
                <div className="camisetas-hml__chips" role="tablist" aria-label="Situação">
                  {SITUACAO_VIEWS.map(option => (
                    <button
                      key={option.id}
                      type="button"
                      role="tab"
                      aria-selected={situacaoView === option.id}
                      className={`camisetas-hml__chip${situacaoView === option.id ? ' is-active' : ''}`}
                      onClick={() => setSituacao(option.id)}
                    >
                      {option.label}
                      <span className="camisetas-hml__count">{contagemSituacao[option.id]}</span>
                    </button>
                  ))}
                </div>
                <div className="form-input-wrapper camisetas-hml__search">
                  <div className="form-input-icon"><Search size={16} /></div>
                  <input
                    type="search"
                    className="form-input form-input--with-icon"
                    placeholder="Buscar pessoa, equipe, dupla ou modelo..."
                    aria-label="Buscar pessoa, equipe, dupla ou modelo"
                    value={busca}
                    onChange={event => changeBusca(event.target.value)}
                  />
                  {busca && (
                    <button type="button" className="icon-btn camisetas-hml__clear-search" aria-label="Limpar busca" onClick={() => changeBusca('')}>
                      <X size={14} />
                    </button>
                  )}
                </div>
                {temFiltros && (
                  <button type="button" className="btn-text camisetas-hml__clear" onClick={limparFiltros}>
                    <RotateCcw size={13} aria-hidden="true" /> Limpar filtros
                  </button>
                )}
              </div>

              {grupos.length === 0 ? (
                <div className="empty-state camisetas-hml__empty">
                  {doPublico.length === 0 ? 'Nenhum pedido registrado para este público.' : 'Nenhum pedido encontrado com esses filtros.'}
                </div>
              ) : (
                <ul className="camisetas-hml__groups">
                  {grupos.map(renderGrupo)}
                </ul>
              )}
            </section>
          ) : (
            <section className="camisetas-hml__matrix-wrap" aria-label="Quantitativo por modelo e tamanho">
              <p className="camisetas-hml__matrix-hint">Cada célula mostra <strong>pedido</strong> / <span className="is-paid">pago</span>. A decisão do que encomendar fica com quem faz o pedido ao fornecedor.</p>
              {quantitativo.linhas.length === 0 ? (
                <div className="empty-state camisetas-hml__empty">Nenhum pedido registrado para este público.</div>
              ) : (
                <div className="camisetas-hml__matrix-scroll">
                  <table className="camisetas-hml__matrix">
                    <thead>
                      <tr>
                        <th scope="col">Modelo</th>
                        {quantitativo.tamanhos.map(tamanho => <th key={tamanho} scope="col">{tamanho}</th>)}
                        <th scope="col">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {quantitativo.linhas.map(linha => (
                        <tr key={linha.modeloId}>
                          <th scope="row">{linha.modeloNome}</th>
                          {quantitativo.tamanhos.map(tamanho => {
                            const celula = linha.celulas[tamanho];
                            return (
                              <td key={tamanho}>
                                {celula ? <><strong>{celula.pedido}</strong> / <span className="is-paid">{celula.pago}</span></> : <span className="is-empty">–</span>}
                              </td>
                            );
                          })}
                          <td><strong>{linha.pedido}</strong> / <span className="is-paid">{linha.pago}</span></td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <th scope="row">Total</th>
                        {quantitativo.tamanhos.map(tamanho => {
                          const pedido = quantitativo.linhas.reduce((acc, linha) => acc + (linha.celulas[tamanho]?.pedido ?? 0), 0);
                          const pago = quantitativo.linhas.reduce((acc, linha) => acc + (linha.celulas[tamanho]?.pago ?? 0), 0);
                          return <td key={tamanho}><strong>{pedido}</strong> / <span className="is-paid">{pago}</span></td>;
                        })}
                        <td><strong>{quantitativo.pedido}</strong> / <span className="is-paid">{quantitativo.pago}</span></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </section>
          )}
        </>
      )}

      {proofGallery && (
        <PaymentProofGalleryModal
          title="Comprovantes de camisetas"
          entityName={proofGallery.nome}
          urls={proofGallery.urls}
          onClose={() => setProofGallery(null)}
        />
      )}
    </div>
  );
}
