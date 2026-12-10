import { CheckCircle, ChevronDown, ChevronLeft, ChevronUp, Clock3, Copy, Download, Eye, FileText, Loader, MoreHorizontal, Receipt, RotateCcw, Search, Users, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'react-hot-toast';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { PaymentProofGalleryModal } from '../../components/compras/PaymentProofGalleryModal';
import { PixPaymentInfo } from '../../components/financeiro/PixPaymentInfo';
import { PessoaContextDrawer } from '../../components/secretaria/PessoaContextDrawer';
import { useEncontros } from '../../contexts/EncontroContext';
import { useDebounce } from '../../hooks/useDebounce';
import { useTaxas, type TaxaTab } from '../../hooks/useTaxas';
import type { InscricaoEnriched } from '../../types/inscricao';
import { exportarTaxasExcel } from './taxasExport';
import {
  comprovantesDaEquipe,
  contarPorSituacao,
  duplaDoEncontrista,
  filtrarParticipantes,
  filtrarPorSituacao,
  formatarValor,
  montarListaPendentes,
  parseTaxaTab,
  parseTaxaView,
  percentual,
  pluralizar,
  TAXA_VIEWS,
  type TaxaView,
} from './taxasModel';
import './TaxasPage.css';

interface IndicadorProps {
  label: string;
  pagos: number;
  total: number;
  valorPago: number;
  valorTotal: number;
}

function Indicador({ label, pagos, total, valorPago, valorTotal }: IndicadorProps) {
  const pendentes = total - pagos;
  const pct = percentual(pagos, total);
  return (
    <div className="taxas-page__kpi">
      <span className="taxas-page__kpi-label">{label}</span>
      <div className="taxas-page__kpi-line">
        <span className="taxas-page__kpi-count">{pagos} <small>/ {total} {total === 1 ? 'pago' : 'pagos'}</small></span>
        <span className="taxas-page__kpi-value">{formatarValor(valorPago)} <small>de {formatarValor(valorTotal)}</small></span>
      </div>
      <div className="taxas-page__bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${label}: ${pct}% pago`}>
        <i style={{ width: `${pct}%` }} />
      </div>
      <span className="taxas-page__kpi-foot">
        {pendentes > 0 ? <b>{pluralizar(pendentes, 'pendente', 'pendentes')}</b> : <b className="is-done">Tudo pago</b>}
        {' · '}{pct}% arrecadado
      </span>
    </div>
  );
}

export function TaxasPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { encontros, encontroSelecionadoId, selecionarEncontro } = useEncontros();
  const encontroData = encontros.find(e => e.id === encontroSelecionadoId);
  const valorTaxa = encontroData?.valor_taxa || 0;

  // Filtros ficam na URL para sobreviver a recarregar e voltar.
  const activeTab = parseTaxaTab(searchParams.get('aba'), searchParams.get('tipo'));
  const situacao = parseTaxaView(searchParams.get('situacao'));
  const selectedEquipeId = activeTab === 'equipes' ? searchParams.get('equipe') || 'all' : 'all';
  const [searchTerm, setSearchTerm] = useState(() => searchParams.get('busca') || '');
  const debouncedSearch = useDebounce(searchTerm, 300);

  const [proofGallery, setProofGallery] = useState<{ equipeNome: string; urls: string[] } | null>(null);
  const [contextParticipacaoId, setContextParticipacaoId] = useState<string | null>(null);
  const [estornoTarget, setEstornoTarget] = useState<InscricaoEnriched | null>(null);
  const [showAllTeams, setShowAllTeams] = useState(false);
  const [isActionsMenuOpen, setIsActionsMenuOpen] = useState(false);
  const actionsMenuRef = useRef<HTMLDivElement>(null);

  const initialEncontroId = searchParams.get('encontro');
  useEffect(() => {
    if (initialEncontroId && encontros.some(encontro => encontro.id === initialEncontroId)) {
      selecionarEncontro(initialEncontroId);
    }
  }, [encontros, initialEncontroId, selecionarEncontro]);

  const { participantes, relatorioTaxas, equipes, stats, loading, updatingId, actions } = useTaxas({
    encontroId: encontroSelecionadoId,
    valorTaxa,
  });

  // Fecha o menu "Mais ações" ao clicar fora ou pressionar Esc.
  useEffect(() => {
    if (!isActionsMenuOpen) return;
    const handlePointer = (event: MouseEvent) => {
      if (!actionsMenuRef.current?.contains(event.target as Node)) setIsActionsMenuOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsActionsMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isActionsMenuOpen]);

  const updateParams = useCallback((changes: Record<string, string | null>) => {
    setSearchParams(current => {
      const next = new URLSearchParams(current);
      Object.entries(changes).forEach(([key, value]) => {
        if (value) next.set(key, value);
        else next.delete(key);
      });
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  const setActiveTab = (tab: TaxaTab) => updateParams({ aba: tab, tipo: null, equipe: null });
  const setSituacao = (view: TaxaView) => updateParams({ situacao: view === 'todos' ? null : view });
  const setSelectedEquipeId = (equipeId: string) => updateParams({ equipe: equipeId === 'all' ? null : equipeId });
  const changeSearch = (value: string) => {
    setSearchTerm(value);
    updateParams({ busca: value.trim() ? value : null });
  };
  const hasActiveFilters = selectedEquipeId !== 'all' || situacao !== 'todos' || searchTerm.trim() !== '';
  const clearFilters = () => {
    setSearchTerm('');
    updateParams({ equipe: null, situacao: null, busca: null });
  };

  const participantesDaAba = useMemo(
    () => filtrarParticipantes(participantes, { tab: activeTab, equipeId: selectedEquipeId, busca: debouncedSearch }),
    [participantes, activeTab, selectedEquipeId, debouncedSearch],
  );
  const contagem = useMemo(() => contarPorSituacao(participantesDaAba), [participantesDaAba]);
  const visiveis = useMemo(() => filtrarPorSituacao(participantesDaAba, situacao), [participantesDaAba, situacao]);
  const pendentesVisiveis = visiveis.filter(p => !p.pago_taxa).length;

  const equipesComIntegrantes = useMemo(() => relatorioTaxas.filter(r => r.total_membros > 0), [relatorioTaxas]);

  const handleCopyPendentes = () => {
    setIsActionsMenuOpen(false);
    const texto = montarListaPendentes(participantesDaAba, activeTab, encontroData?.nome, valorTaxa);
    if (!texto) {
      toast.error('Não há pendentes nesta lista.');
      return;
    }
    navigator.clipboard.writeText(texto);
    toast.success('Lista de pendentes copiada.');
  };

  const handleExport = (somentePendentes: boolean) => {
    setIsActionsMenuOpen(false);
    const exported = exportarTaxasExcel(participantes, relatorioTaxas, valorTaxa, somentePendentes);
    if (!exported) toast.error(somentePendentes ? 'Não há pendentes para exportar.' : 'Não há participantes para exportar.');
  };

  const handleConfirmEstorno = async () => {
    if (!estornoTarget) return;
    await actions.togglePagamento(estornoTarget.id, true);
    setEstornoTarget(null);
  };

  const pessoaNome = (p: InscricaoEnriched) => p.pessoas?.nome_completo || 'Sem nome';

  return (
    <div className="fade-in container taxas-page">
      <header className="taxas-page__header">
        <div className="taxas-page__title">
          <button type="button" onClick={() => navigate('/compras')} className="icon-btn" aria-label="Voltar para Compras">
            <ChevronLeft size={18} />
          </button>
          <div>
            <p className="taxas-page__eyebrow">Módulo de Compras</p>
            <h1 className="page-title">
              <Receipt size={22} aria-hidden="true" />
              Pagamento de taxas
            </h1>
            <p className="taxas-page__subtitle">Confirmação das taxas de encontristas e integrantes das equipes.</p>
          </div>
        </div>

        <div className="taxas-page__menu-wrapper" ref={actionsMenuRef}>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setIsActionsMenuOpen(open => !open)}
            disabled={loading}
            aria-haspopup="menu"
            aria-expanded={isActionsMenuOpen}
          >
            <MoreHorizontal size={16} aria-hidden="true" />
            Mais ações
            <ChevronDown size={16} aria-hidden="true" />
          </button>
          {isActionsMenuOpen && (
            <div className="taxas-page__menu" role="menu">
              <button type="button" role="menuitem" onClick={handleCopyPendentes}>
                <Copy size={16} aria-hidden="true" /> Copiar pendentes da lista
              </button>
              <hr />
              <button type="button" role="menuitem" onClick={() => handleExport(false)}>
                <Download size={16} aria-hidden="true" /> Exportar todos (Excel)
              </button>
              <button type="button" role="menuitem" onClick={() => handleExport(true)}>
                <Download size={16} aria-hidden="true" /> Exportar somente pendentes
              </button>
            </div>
          )}
        </div>
      </header>

      <PixPaymentInfo
        chave={encontroData?.pix_taxa_chave}
        tipo={encontroData?.pix_taxa_tipo}
        qrCodeUrl={encontroData?.pix_taxa_qrcode_url}
        variant="compact"
      />

      <section className="taxas-page__kpis" aria-label="Resumo da arrecadação">
        <Indicador label="Geral" pagos={stats.pagos} total={stats.total} valorPago={stats.financeiroGeral.pago} valorTotal={stats.financeiroGeral.total} />
        <Indicador label="Encontristas" pagos={stats.pagosEnc} total={stats.totalEnc} valorPago={stats.financeiroEnc.pago} valorTotal={stats.financeiroEnc.total} />
        <Indicador label="Equipes" pagos={stats.pagosTrab} total={stats.totalTrab} valorPago={stats.financeiroTrab.pago} valorTotal={stats.financeiroTrab.total} />
      </section>

      <div className="taxas-page__tabs" role="tablist" aria-label="Tipo de participante">
        {([
          { id: 'encontristas', label: 'Encontristas', pagos: stats.pagosEnc, total: stats.totalEnc },
          { id: 'equipes', label: 'Equipes', pagos: stats.pagosTrab, total: stats.totalTrab },
        ] as const).map(tab => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`taxas-page__tab${activeTab === tab.id ? ' is-active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
            <span className="taxas-page__tab-count">{tab.pagos}/{tab.total}</span>
          </button>
        ))}
      </div>

      {activeTab === 'equipes' && !loading && equipesComIntegrantes.length > 0 && (
        <section className="taxas-page__teams" aria-labelledby="taxas-teams-title">
          <div className="taxas-page__teams-head">
            <h2 id="taxas-teams-title">Resumo por equipe</h2>
            <span>Clique para filtrar a lista</span>
          </div>
          <div className={`taxas-page__team-grid${showAllTeams ? '' : ' is-collapsed'}`}>
            <button
              type="button"
              className={`taxas-page__team${selectedEquipeId === 'all' ? ' is-active' : ''}`}
              onClick={() => setSelectedEquipeId('all')}
              aria-pressed={selectedEquipeId === 'all'}
            >
              <TeamTileContent nome="Todas" pagos={stats.pagosTrab} total={stats.totalTrab} />
            </button>

            {equipesComIntegrantes.map(r => {
              const comprovantes = comprovantesDaEquipe(r);
              return (
                <div key={r.equipe_id} className={`taxas-page__team${selectedEquipeId === r.equipe_id ? ' is-active' : ''}`}>
                  <button
                    type="button"
                    className="taxas-page__team-select"
                    onClick={() => setSelectedEquipeId(r.equipe_id)}
                    aria-pressed={selectedEquipeId === r.equipe_id}
                  >
                    <TeamTileContent nome={r.equipe_nome} pagos={r.pagos} total={r.total_membros} />
                  </button>
                  {comprovantes.length > 0 && (
                    <button
                      type="button"
                      className="taxas-page__team-proof"
                      onClick={() => setProofGallery({ equipeNome: r.equipe_nome, urls: comprovantes })}
                      title={`Ver ${pluralizar(comprovantes.length, 'comprovante', 'comprovantes')}`}
                      aria-label={`Ver comprovantes de ${r.equipe_nome}`}
                    >
                      <FileText size={13} />
                    </button>
                  )}
                </div>
              );
            })}

            {equipesComIntegrantes.length > 4 && (
              <button
                type="button"
                className="taxas-page__team taxas-page__team--toggle"
                onClick={() => setShowAllTeams(value => !value)}
                aria-expanded={showAllTeams}
              >
                {showAllTeams ? 'Mostrar menos' : `Ver todas (${equipesComIntegrantes.length})`}
                {showAllTeams ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
              </button>
            )}
          </div>
        </section>
      )}

      <section className="taxas-page__list" aria-label={activeTab === 'equipes' ? 'Integrantes das equipes' : 'Encontristas'}>
        <div className="taxas-page__views" role="tablist" aria-label="Situação do pagamento">
          {TAXA_VIEWS.map(option => (
            <button
              key={option.id}
              type="button"
              role="tab"
              aria-selected={situacao === option.id}
              className={`taxas-page__view${situacao === option.id ? ' is-active' : ''}`}
              onClick={() => setSituacao(option.id)}
            >
              {option.label}
              <span className="taxas-page__view-count">{contagem[option.id]}</span>
            </button>
          ))}
        </div>

        <div className="taxas-page__toolbar">
          <div className="form-input-wrapper taxas-page__search">
            <div className="form-input-icon"><Search size={16} /></div>
            <input
              type="search"
              className="form-input form-input--with-icon"
              placeholder={activeTab === 'equipes' ? 'Buscar por nome ou CPF...' : 'Buscar por nome, CPF ou dupla...'}
              aria-label="Buscar participante"
              value={searchTerm}
              onChange={event => changeSearch(event.target.value)}
            />
            {searchTerm && (
              <button type="button" className="icon-btn taxas-page__clear-search" aria-label="Limpar busca" onClick={() => changeSearch('')}>
                <X size={14} />
              </button>
            )}
          </div>
          {activeTab === 'equipes' && (
            <select
              className="form-input taxas-page__team-select-input"
              aria-label="Filtrar por equipe"
              value={selectedEquipeId}
              onChange={event => setSelectedEquipeId(event.target.value)}
            >
              <option value="all">Todas as equipes</option>
              {equipes.map(eq => (
                <option key={eq.id} value={eq.id}>{eq.nome}</option>
              ))}
            </select>
          )}
        </div>

        <div className="taxas-page__result">
          <span>
            {pluralizar(visiveis.length, 'pessoa', 'pessoas')}
            {hasActiveFilters && (
              <button type="button" className="btn-text taxas-page__clear" onClick={clearFilters}>
                <RotateCcw size={13} aria-hidden="true" /> Limpar filtros
              </button>
            )}
          </span>
          {valorTaxa > 0 && (
            <span>Pendente: <strong>{formatarValor(pendentesVisiveis * valorTaxa)}</strong></span>
          )}
        </div>

        {loading ? (
          <div className="taxas-page__loading">
            <Loader className="animate-spin" size={24} />
          </div>
        ) : visiveis.length === 0 ? (
          <div className="empty-state taxas-page__empty">
            {participantesDaAba.length === 0 && !hasActiveFilters
              ? `Nenhum ${activeTab === 'encontristas' ? 'encontrista' : 'integrante de equipe'} neste encontro.`
              : 'Ninguém encontrado com esses filtros.'}
          </div>
        ) : (
          <ul className="taxas-page__rows">
            {visiveis.map(p => {
              const pago = !!p.pago_taxa;
              const dupla = duplaDoEncontrista(p);
              const isUpdating = updatingId === p.id;
              return (
                <li key={p.id} className="taxas-page__row">
                  <span className="taxas-page__avatar" aria-hidden="true">{pessoaNome(p).charAt(0).toUpperCase()}</span>
                  <div className="taxas-page__identity">
                    <strong>{pessoaNome(p)}</strong>
                    {activeTab === 'encontristas' ? (
                      <small className={dupla ? undefined : 'is-empty'}>
                        <Users size={12} aria-hidden="true" />
                        {dupla || 'Dupla não definida'}
                      </small>
                    ) : (
                      <small>{p.equipes?.nome || 'Sem equipe'}</small>
                    )}
                  </div>
                  <span className={`taxas-page__status ${pago ? 'is-paid' : 'is-pending'}`}>
                    {pago ? <CheckCircle size={12} aria-hidden="true" /> : <Clock3 size={12} aria-hidden="true" />}
                    {pago ? 'Pago' : 'Pendente'}
                  </span>
                  <div className="taxas-page__row-actions">
                    <button type="button" className="btn-secondary taxas-page__summary" onClick={() => setContextParticipacaoId(p.id)}>
                      <Eye size={15} aria-hidden="true" /> Resumo
                    </button>
                    <button
                      type="button"
                      className={`${pago ? 'btn-secondary' : 'btn-primary'} taxas-page__toggle`}
                      disabled={isUpdating}
                      onClick={() => (pago ? setEstornoTarget(p) : actions.togglePagamento(p.id, false))}
                    >
                      {isUpdating ? <Loader className="animate-spin" size={15} /> : pago ? 'Estornar' : <>Confirmar<span className="taxas-page__toggle-extra"> pagamento</span></>}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {proofGallery && (
        <PaymentProofGalleryModal
          title="Comprovantes de taxas"
          entityName={proofGallery.equipeNome}
          urls={proofGallery.urls}
          onClose={() => setProofGallery(null)}
        />
      )}

      <ConfirmDialog
        isOpen={!!estornoTarget}
        title="Estornar pagamento"
        message={estornoTarget ? `Marcar a taxa de ${pessoaNome(estornoTarget)} como pendente novamente?` : ''}
        onConfirm={handleConfirmEstorno}
        onCancel={() => setEstornoTarget(null)}
        confirmText="Estornar"
        isDestructive={true}
        isLoading={!!estornoTarget && updatingId === estornoTarget.id}
      />

      <PessoaContextDrawer
        participacaoId={contextParticipacaoId}
        encontroId={encontroSelecionadoId || null}
        onClose={() => setContextParticipacaoId(null)}
      />
    </div>
  );
}

function TeamTileContent({ nome, pagos, total }: { nome: string; pagos: number; total: number }) {
  const pendentes = total - pagos;
  return (
    <>
      <strong className="taxas-page__team-name">{nome}</strong>
      <span className="taxas-page__team-count">{pagos} <small>/ {total} {total === 1 ? 'pago' : 'pagos'}</small></span>
      <span className="taxas-page__bar taxas-page__bar--thin" aria-hidden="true">
        <i style={{ width: `${percentual(pagos, total)}%` }} />
      </span>
      {pendentes > 0
        ? <small className="taxas-page__team-meta is-pending">{pluralizar(pendentes, 'pendente', 'pendentes')}</small>
        : <small className="taxas-page__team-meta is-done">Tudo pago</small>}
    </>
  );
}
