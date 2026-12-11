import { AlertTriangle, Check, CheckCircle, ChevronDown, ChevronLeft, Clock3, Copy, Download, FileText, FlaskConical, LayoutGrid, Loader, MoreHorizontal, Plus, RotateCcw, Search, Shirt, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'react-hot-toast';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { PaymentProofGalleryModal } from '../../components/compras/PaymentProofGalleryModal';
import { useEncontros } from '../../contexts/EncontroContext';
import { useDebounce } from '../../hooks/useDebounce';
import { camisetaService } from '../../services/camisetaService';
import { comprasService, type IntencaoCamisetaDetalhe, type PedidoDetalhadoCamiseta } from '../../services/comprasService';
import { equipeService } from '../../services/equipeService';
import type { CamisetaModelo, CamisetaTamanho } from '../../types/camiseta';
import type { Equipe } from '../../types/equipe';
import { exportarSeparacaoExcel, montarResumoCamisetas } from './pedidosCamisetasExport';
import {
  agruparPorGrupo,
  contarPorSituacao,
  filtrarPorBusca,
  filtrarPorPublico,
  filtrarPorSituacao,
  formatarMoeda,
  hojeISO,
  paraItensSeparacao,
  parsePublicoView,
  parseSituacaoView,
  percentual,
  prazosDoEncontro,
  resumir,
  SITUACAO_LABEL,
  SITUACAO_VIEWS,
  unificarPessoas,
  type CamisetaGrupo,
  type CamisetaItem,
  type CamisetaPessoa,
  type PublicoView,
  type ResumoPublico,
  type Situacao,
  type SituacaoView,
} from './camisetasHomologacaoModel';
import { CamisetasNovoPedidoModal } from './CamisetasNovoPedidoModal';
import { CamisetasQuantitativoModal } from './CamisetasQuantitativoModal';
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

/** Linhas pedido x pago, barra e saldo: iguais no bloco Total e nos cartões. */
function ResumoValores({ resumo }: { resumo: ResumoPublico }) {
  const pct = percentual(resumo.camisetasPagas, resumo.camisetas);
  return (
    <>
      <span className="camisetas-hml__row">
        <small>Pedido</small>
        <span className="camisetas-hml__qty">{resumo.camisetas} <small>{resumo.camisetas === 1 ? 'camiseta' : 'camisetas'}</small></span>
        <span className="camisetas-hml__value">{formatarMoeda(resumo.valorPedido)}</span>
      </span>
      <span className="camisetas-hml__row is-paid">
        <small>Pago</small>
        <span className="camisetas-hml__qty">{resumo.camisetasPagas} <small>{resumo.camisetasPagas === 1 ? 'camiseta' : 'camisetas'}</small></span>
        <span className="camisetas-hml__value">{formatarMoeda(resumo.valorPago)}</span>
      </span>
      <span className="camisetas-hml__bar" aria-hidden="true"><span style={{ width: `${pct}%` }} /></span>
      <span className="camisetas-hml__foot">
        <span>{pct}% das camisetas pagas</span>
        <span className={resumo.saldo > 0 ? 'has-balance' : ''}>Falta {formatarMoeda(resumo.saldo)}</span>
      </span>
    </>
  );
}

type QuantitativoAberto = { titulo: string; pessoas: CamisetaPessoa[]; mostrarOrigem: boolean };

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
  const [quantitativoAberto, setQuantitativoAberto] = useState<QuantitativoAberto | null>(null);
  const [equipes, setEquipes] = useState<Equipe[]>([]);
  const [novoPedidoAberto, setNovoPedidoAberto] = useState(false);
  const [menuAberto, setMenuAberto] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [removerAlvo, setRemoverAlvo] = useState<{ item: CamisetaItem; pessoaNome: string } | null>(null);
  const [removendo, setRemovendo] = useState(false);
  const [atualizando, setAtualizando] = useState(false);

  const publicoView = parsePublicoView(searchParams.get('publico'));
  const situacaoView = parseSituacaoView(searchParams.get('situacao'));
  const [busca, setBusca] = useState(() => searchParams.get('busca') || '');
  const buscaDebounced = useDebounce(busca, 300);

  // silent: recarrega mantendo a lista na tela (preserva rolagem e grupos abertos).
  const loadData = useCallback(async ({ silent = false }: { silent?: boolean } = {}) => {
    if (!encontroSelecionadoId) return;
    (silent ? setAtualizando : setLoading)(true);
    if (!silent) setLoadError(false);
    try {
      const [pedidosData, intencoesData, modelosData, tamanhosData, relatorioEquipes, equipesData] = await Promise.all([
        comprasService.listarPedidosDetalhados(encontroSelecionadoId),
        comprasService.listarDetalhesIntencoes(encontroSelecionadoId),
        camisetaService.listarModelos(encontroSelecionadoId),
        camisetaService.listarTamanhos(),
        comprasService.listarRelatorioCamisetasPorEquipe(encontroSelecionadoId),
        equipeService.listar(),
      ]);
      setEquipes(equipesData);
      setPedidos(pedidosData);
      setIntencoes(intencoesData);
      setModelos(modelosData);
      setTamanhos(tamanhosData);
      setComprovantesPorEquipe(new Map(relatorioEquipes.map(r => [r.equipe_id, r.comprovantes_camisetas_urls ?? []])));
    } catch {
      if (!silent) setLoadError(true);
      toast.error('Erro ao carregar os dados de camisetas.');
    } finally {
      (silent ? setAtualizando : setLoading)(false);
    }
  }, [encontroSelecionadoId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Fecha o menu "Mais ações" ao clicar fora ou pressionar Esc.
  useEffect(() => {
    if (!menuAberto) return;
    const handlePointer = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuAberto(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuAberto(false);
    };
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [menuAberto]);

  const updateParam = useCallback((key: string, value: string | null) => {
    setSearchParams(current => {
      const next = new URLSearchParams(current);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  /** Clicar no cartão já selecionado volta para todos. */
  const togglePublico = (view: Exclude<PublicoView, 'todos'>) => updateParam('publico', publicoView === view ? null : view);
  const setSituacao = (view: SituacaoView) => updateParam('situacao', view === 'todas' ? null : view);
  const changeBusca = (value: string) => {
    setBusca(value);
    updateParam('busca', value.trim() ? value : null);
  };
  const temFiltros = situacaoView !== 'todas' || busca.trim() !== '' || publicoView !== 'todos';
  const limparFiltros = () => {
    setBusca('');
    setSearchParams(current => {
      const next = new URLSearchParams(current);
      ['situacao', 'busca', 'publico'].forEach(key => next.delete(key));
      return next;
    }, { replace: true });
  };

  const prazos = useMemo(() => prazosDoEncontro(encontro), [encontro]);
  const pessoas = useMemo(() => unificarPessoas({
    pedidos, intencoes, modelos, comprovantesPorEquipe, prazos, hoje: hojeISO(),
  }), [pedidos, intencoes, modelos, comprovantesPorEquipe, prazos]);

  const pessoasEquipes = useMemo(() => filtrarPorPublico(pessoas, 'equipes'), [pessoas]);
  const pessoasEncontristas = useMemo(() => filtrarPorPublico(pessoas, 'encontristas'), [pessoas]);
  const resumoTotal = useMemo(() => resumir(pessoas), [pessoas]);
  const cartoes = useMemo(() => [
    { id: 'equipes' as const, label: 'Equipes', pessoas: pessoasEquipes, resumo: resumir(pessoasEquipes) },
    { id: 'encontristas' as const, label: 'Encontristas', pessoas: pessoasEncontristas, resumo: resumir(pessoasEncontristas) },
  ], [pessoasEquipes, pessoasEncontristas]);

  const doPublico = useMemo(() => filtrarPorPublico(pessoas, publicoView), [pessoas, publicoView]);
  const buscadas = useMemo(() => filtrarPorBusca(doPublico, buscaDebounced), [doPublico, buscaDebounced]);
  const contagemSituacao = useMemo(() => contarPorSituacao(buscadas), [buscadas]);
  const grupos = useMemo(() => agruparPorGrupo(filtrarPorSituacao(buscadas, situacaoView)), [buscadas, situacaoView]);

  const todosAbertos = grupos.length > 0 && grupos.every(grupo => abertos.has(grupo.key));
  const toggleTodos = () => setAbertos(todosAbertos ? new Set() : new Set(grupos.map(grupo => grupo.key)));
  const toggleGrupo = (key: string) => setAbertos(current => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });

  const abrirQuantitativo = (titulo: string, lista: CamisetaPessoa[], mostrarOrigem = false) => (
    setQuantitativoAberto({ titulo, pessoas: lista, mostrarOrigem })
  );
  const fecharQuantitativo = useCallback(() => setQuantitativoAberto(null), []);
  const fecharNovoPedido = useCallback(() => setNovoPedidoAberto(false), []);

  const copiarResumo = () => {
    setMenuAberto(false);
    const { equipes: itensEquipes, encontristas: itensEncontristas } = paraItensSeparacao(pessoas);
    const texto = montarResumoCamisetas(itensEquipes, itensEncontristas, encontro?.nome);
    if (!texto) {
      toast.error('Não há dados para copiar.');
      return;
    }
    navigator.clipboard.writeText(texto);
    toast.success('Resumo copiado.');
  };

  const exportar = (somentePagos: boolean) => {
    setMenuAberto(false);
    const { equipes: itensEquipes, encontristas: itensEncontristas } = paraItensSeparacao(pessoas);
    if (!exportarSeparacaoExcel(itensEquipes, itensEncontristas, somentePagos)) {
      toast.error(somentePagos ? 'Não há camisetas pagas para exportar.' : 'Não há pedidos para exportar.');
    }
  };

  const confirmarRemocao = async () => {
    if (!removerAlvo) return;
    setRemovendo(true);
    try {
      await camisetaService.excluirPedido(removerAlvo.item.id);
      toast.success('Pedido removido.');
      setRemoverAlvo(null);
      loadData({ silent: true });
    } catch {
      toast.error('Erro ao remover o pedido.');
    } finally {
      setRemovendo(false);
    }
  };

  const renderGrupo = (grupo: CamisetaGrupo) => {
    const aberto = abertos.has(grupo.key);
    const painelId = `camisetas-hml-grupo-${grupo.key}`;
    return (
      <li key={grupo.key} className={`camisetas-hml__group${aberto ? ' is-open' : ''}`}>
        <div className="camisetas-hml__group-head">
          <button
            type="button"
            className="camisetas-hml__group-toggle"
            onClick={() => toggleGrupo(grupo.key)}
            aria-expanded={aberto}
            aria-controls={painelId}
          >
            <span className="camisetas-hml__group-name">
              <strong>{grupo.nome}</strong>
              <small>
                {grupo.publico === 'equipe' ? 'Equipe' : 'Dupla de visitação'} · {plural(grupo.pessoas.length, 'pessoa', 'pessoas')} · {grupo.camisetasPagas}/{grupo.camisetas} pagas
              </small>
            </span>
            <span className="camisetas-hml__money">
              <span><small>Pedido</small>{formatarMoeda(grupo.valorPedido)}</span>
              <span><small>Pago</small>{formatarMoeda(grupo.valorPago)}</span>
              <span className={grupo.saldo > 0 ? 'has-balance' : ''}><small>Saldo</small>{formatarMoeda(grupo.saldo)}</span>
            </span>
            <SituacaoBadge situacao={grupo.situacao} />
            <ChevronDown size={18} className="camisetas-hml__chevron" aria-hidden="true" />
          </button>
          <div className="camisetas-hml__group-actions">
            <button
              type="button"
              className="camisetas-hml__icon-btn"
              onClick={() => abrirQuantitativo(grupo.nome, grupo.pessoas)}
              title="Quantitativo"
              aria-label={`Quantitativo de ${grupo.nome}`}
            >
              <LayoutGrid size={15} />
            </button>
            {grupo.comprovantes.length > 0 && (
              <button
                type="button"
                className="camisetas-hml__icon-btn"
                onClick={() => setProofGallery({ nome: grupo.nome, urls: grupo.comprovantes })}
                title="Ver comprovantes"
                aria-label={`Ver comprovantes de ${grupo.nome}`}
              >
                <FileText size={15} />
                <span>{grupo.comprovantes.length}</span>
              </button>
            )}
          </div>
        </div>

        {aberto && (
          <ul className="camisetas-hml__people" id={painelId}>
            {grupo.pessoas.map(pessoa => (
              <li key={pessoa.key} className="camisetas-hml__person">
                <strong className="camisetas-hml__person-name">{pessoa.pessoaNome}</strong>
                <ul className="camisetas-hml__items" aria-label={`Camisetas de ${pessoa.pessoaNome}`}>
                  {pessoa.itens.map(item => (
                    <li key={item.id} className={item.pago ? 'is-paid' : ''}>
                      {item.modeloNome} · {item.tamanho} <em>×{item.quantidade}</em>
                      {item.origem === 'pedido' && (
                        <button
                          type="button"
                          className="camisetas-hml__item-remove"
                          onClick={() => setRemoverAlvo({ item, pessoaNome: pessoa.pessoaNome })}
                          title="Remover"
                          aria-label={`Remover ${item.modeloNome} ${item.tamanho} de ${pessoa.pessoaNome}`}
                        >
                          <X size={11} />
                        </button>
                      )}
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

        <div className="camisetas-hml__actions">
          <div className="camisetas-hml__menu-wrapper" ref={menuRef}>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setMenuAberto(aberto => !aberto)}
              disabled={loading}
              aria-haspopup="menu"
              aria-expanded={menuAberto}
            >
              <MoreHorizontal size={16} aria-hidden="true" /> Mais ações <ChevronDown size={16} aria-hidden="true" />
            </button>
            {menuAberto && (
              <div className="camisetas-hml__menu" role="menu">
                <button type="button" role="menuitem" onClick={copiarResumo}>
                  <Copy size={16} aria-hidden="true" /> Copiar resumo
                </button>
                <hr />
                <button type="button" role="menuitem" onClick={() => exportar(false)}>
                  <Download size={16} aria-hidden="true" /> Exportar todos os pedidos
                </button>
                <button type="button" role="menuitem" onClick={() => exportar(true)}>
                  <Download size={16} aria-hidden="true" /> Exportar somente pagos
                </button>
              </div>
            )}
          </div>
          <button type="button" className="btn-primary" onClick={() => setNovoPedidoAberto(true)} disabled={loading}>
            <Plus size={16} aria-hidden="true" /> Novo pedido
          </button>
        </div>
      </header>

      <div className="camisetas-hml__notice" role="note">
        <FlaskConical size={16} aria-hidden="true" />
        <span>
          Tela nova em homologação. A{' '}
          <Link to="/compras/camisetas">tela atual de Pedidos de Camisetas</Link> continua disponível até a validação.
        </span>
      </div>

      {loading ? (
        <div className="camisetas-hml__loading"><Loader className="animate-spin" size={24} /></div>
      ) : loadError ? (
        <div className="empty-state camisetas-hml__empty">
          Não foi possível carregar os dados.{' '}
          <button type="button" className="btn-text" onClick={() => loadData()}>Tentar novamente</button>
        </div>
      ) : (
        <>
          <section className={`camisetas-hml__total${publicoView === 'todos' ? ' is-active' : ''}`} aria-label="Total">
            <button
              type="button"
              className="camisetas-hml__card-main camisetas-hml__total-main"
              onClick={() => updateParam('publico', null)}
              aria-pressed={publicoView === 'todos'}
            >
              <span className="camisetas-hml__head">
                <span>
                  <strong className="camisetas-hml__total-title">Total</strong>
                  <small>{plural(resumoTotal.pessoas, 'pessoa', 'pessoas')} · equipes e encontristas</small>
                </span>
                <span className={`camisetas-hml__filter-tag${publicoView === 'todos' ? ' is-on' : ''}`}>
                  {publicoView === 'todos' ? <><Check size={12} aria-hidden="true" /> Mostrando todos</> : 'Mostrar todos'}
                </span>
              </span>
              <ResumoValores resumo={resumoTotal} />
            </button>
            <button type="button" className="camisetas-hml__qtd-btn is-card" onClick={() => abrirQuantitativo('Total', pessoas, true)}>
              <LayoutGrid size={15} aria-hidden="true" /> Quantitativo
            </button>
          </section>

          <section className="camisetas-hml__cards" aria-label="Equipes e encontristas. Toque para filtrar a lista">
            {cartoes.map(cartao => {
              const ativo = publicoView === cartao.id;
              return (
                <article key={cartao.id} className={`camisetas-hml__card is-${cartao.id}${ativo ? ' is-active' : ''}`}>
                  <button
                    type="button"
                    className="camisetas-hml__card-main"
                    onClick={() => togglePublico(cartao.id)}
                    aria-pressed={ativo}
                  >
                    <span className="camisetas-hml__head">
                      <span>
                        <strong>{cartao.label}</strong>
                        <small>{plural(cartao.resumo.pessoas, 'pessoa', 'pessoas')}</small>
                      </span>
                      <span className={`camisetas-hml__filter-tag${ativo ? ' is-on' : ''}`}>
                        {ativo ? <><Check size={12} aria-hidden="true" /> Filtrando</> : 'Filtrar'}
                      </span>
                    </span>
                    <ResumoValores resumo={cartao.resumo} />
                  </button>
                  <button
                    type="button"
                    className="camisetas-hml__qtd-btn is-card"
                    onClick={() => abrirQuantitativo(cartao.label, cartao.pessoas)}
                  >
                    <LayoutGrid size={15} aria-hidden="true" /> Quantitativo
                  </button>
                </article>
              );
            })}
          </section>

          <section className="camisetas-hml__list" aria-label="Pedidos por grupo">
            <div className="camisetas-hml__list-head">
              <h2>
                {publicoView === 'equipes' ? 'Equipes' : publicoView === 'encontristas' ? 'Duplas de visitação' : 'Equipes e duplas de visitação'}
              </h2>
              {grupos.length > 0 && (
                <button type="button" className="btn-text camisetas-hml__expand" onClick={toggleTodos}>
                  {todosAbertos ? 'Recolher todos' : 'Expandir todos'}
                </button>
              )}
            </div>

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
                {doPublico.length === 0 ? 'Nenhum pedido registrado.' : 'Nenhum pedido encontrado com esses filtros.'}
              </div>
            ) : (
              <ul className="camisetas-hml__groups" data-refreshing={atualizando}>
                {grupos.map(renderGrupo)}
              </ul>
            )}
          </section>
        </>
      )}

      {quantitativoAberto && (
        <CamisetasQuantitativoModal
          titulo={quantitativoAberto.titulo}
          pessoas={quantitativoAberto.pessoas}
          tamanhos={tamanhos}
          mostrarOrigem={quantitativoAberto.mostrarOrigem}
          onClose={fecharQuantitativo}
        />
      )}

      {novoPedidoAberto && encontroSelecionadoId && (
        <CamisetasNovoPedidoModal
          encontroId={encontroSelecionadoId}
          equipes={equipes}
          modelos={modelos}
          tamanhos={tamanhos}
          onClose={fecharNovoPedido}
          onSaved={() => {
            setNovoPedidoAberto(false);
            loadData({ silent: true });
          }}
        />
      )}

      <ConfirmDialog
        isOpen={!!removerAlvo}
        title="Remover pedido"
        message={removerAlvo
          ? `Remover ${removerAlvo.item.modeloNome} ${removerAlvo.item.tamanho} (×${removerAlvo.item.quantidade}) de ${removerAlvo.pessoaNome}? Esta ação não pode ser desfeita.`
          : ''}
        onConfirm={confirmarRemocao}
        onCancel={() => setRemoverAlvo(null)}
        confirmText="Remover"
        isDestructive
        isLoading={removendo}
      />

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
