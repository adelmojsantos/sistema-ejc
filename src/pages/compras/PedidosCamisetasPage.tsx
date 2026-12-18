import { CheckCircle, ChevronDown, ChevronLeft, ChevronUp, CircleDashed, Clock3, Copy, Download, FileText, Loader, MoreHorizontal, Pencil, Plus, RotateCcw, Search, Shirt, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'react-hot-toast';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { CamisetaSeparationPanel, type CamisetaSeparationItem } from '../../components/compras/CamisetaSeparationPanel';
import { PaymentProofGalleryModal } from '../../components/compras/PaymentProofGalleryModal';
import { PixPaymentInfo } from '../../components/financeiro/PixPaymentInfo';
import { StorageLink } from '../../components/storage/StorageLink';
import { useEncontros } from '../../contexts/EncontroContext';
import { useDebounce } from '../../hooks/useDebounce';
import { camisetaService } from '../../services/camisetaService';
import { comprasService, type CamisetaEquipeReport, type IntencaoCamisetaDetalhe } from '../../services/comprasService';
import { equipeService } from '../../services/equipeService';
import type { CamisetaModelo, CamisetaTamanho } from '../../types/camiseta';
import type { Equipe } from '../../types/equipe';
import { ordemDoTamanho } from '../../utils/camisetaTamanhos';
import { EditarCamisetasPessoaModal, type AlteracaoPedidoCamiseta } from './EditarCamisetasPessoaModal';
import { exportarSeparacaoExcel, montarResumoCamisetas } from './pedidosCamisetasExport';
import {
  agruparEncontristas,
  contarEncontristasPorPagamento,
  filtrarEncontristas,
  filtrarEncontristasPorPagamento,
  parsePublico,
  precosPorModelo,
  resumirDuplas,
  type PublicoCamisetas,
  type SituacaoEncontrista,
} from './pedidosCamisetasEncontristasModel';
import {
  agruparPorPessoa,
  contarPorPagamento,
  filtrarPedidos,
  filtrarPorPagamento,
  formatarReais,
  formatarValor,
  PAGAMENTO_VIEWS,
  percentualPago,
  parsePagamentoView,
  pluralizar,
  resumirPessoas,
  valorPagoPorEquipe,
  type PagamentoView,
  type PedidoDetalhado,
} from './pedidosCamisetasModel';
import './PedidosCamisetasPage.css';

/** "R$ 900,00 de R$ 2.290,00 pagos" com barra de progresso. */
function ProgressoPagamento({ pago, total }: { pago: number; total: number }) {
  if (total <= 0) return <small className="pedidos-camisetas__paid">{formatarValor(0)}</small>;
  return (
    <span className="pedidos-camisetas__paid">
      <small><strong>{formatarReais(pago)}</strong> de {formatarReais(total)} pagos</small>
      <span className="pedidos-camisetas__paid-bar" aria-hidden="true">
        <span style={{ width: `${percentualPago(pago, total)}%` }} />
      </span>
    </span>
  );
}

const SITUACAO_ENCONTRISTA: Record<SituacaoEncontrista, { label: string; className: string }> = {
  pago: { label: 'Pago', className: 'is-paid' },
  parcial: { label: 'Parcial', className: 'is-partial' },
  pendente: { label: 'Pendente', className: 'is-pending' },
};

function IconeSituacao({ situacao }: { situacao: SituacaoEncontrista }) {
  if (situacao === 'pago') return <CheckCircle size={12} aria-hidden="true" />;
  if (situacao === 'parcial') return <CircleDashed size={12} aria-hidden="true" />;
  return <Clock3 size={12} aria-hidden="true" />;
}

function comprovantesDaEquipe(relatorio: CamisetaEquipeReport): string[] {
  if (relatorio.comprovantes_camisetas_urls?.length) return relatorio.comprovantes_camisetas_urls;
  return relatorio.comprovante_camisetas_url ? [relatorio.comprovante_camisetas_url] : [];
}

export function PedidosCamisetasPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { encontros, encontroSelecionadoId: selectedEncontroId } = useEncontros();
  const encontroData = encontros.find(e => e.id === selectedEncontroId);
  const [pedidos, setPedidos] = useState<PedidoDetalhado[]>([]);
  const [relatorioEquipes, setRelatorioEquipes] = useState<CamisetaEquipeReport[]>([]);
  const [equipes, setEquipes] = useState<Equipe[]>([]);
  const [intencoesDetalhadas, setIntencoesDetalhadas] = useState<IntencaoCamisetaDetalhe[]>([]);
  const [proofGallery, setProofGallery] = useState<{ equipeNome: string; urls: string[] } | null>(null);

  // Filtros ficam na URL para sobreviver a recarregar e voltar.
  const publico: PublicoCamisetas = parsePublico(searchParams.get('publico'));
  const selectedEquipeId = searchParams.get('equipe') || 'all';
  const selectedDuplaKey = searchParams.get('dupla') || 'all';
  const pagamentoView = parsePagamentoView(searchParams.get('pagamento'));
  const [searchTerm, setSearchTerm] = useState(() => searchParams.get('busca') || '');
  const debouncedSearch = useDebounce(searchTerm, 400);
  const [showAllTeams, setShowAllTeams] = useState(false);

  // Estados para Novo Pedido
  const [isAddingOrder, setIsAddingOrder] = useState(false);
  const [modelosCamiseta, setModelosCamiseta] = useState<CamisetaModelo[]>([]);
  // Todos os modelos (ativos ou não no encontro), só para saber o preço das intenções.
  const [precosModelos, setPrecosModelos] = useState<Map<string, number>>(() => new Map());
  const [tamanhosCamiseta, setTamanhosCamiseta] = useState<CamisetaTamanho[]>([]);
  const [equipeParticipantes, setEquipeParticipantes] = useState<{ id: string, nome: string }[]>([]);
  const [newOrderForm, setNewOrderForm] = useState({ equipe_id: '', participacao_id: '', modelo_id: '', tamanho: '', quantidade: 1 });
  const [isSavingOrder, setIsSavingOrder] = useState(false);

  // Estado para Edição e Exclusão
  const [editingParticipacaoId, setEditingParticipacaoId] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PedidoDetalhado | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isActionsMenuOpen, setIsActionsMenuOpen] = useState(false);
  const actionsMenuRef = useRef<HTMLDivElement>(null);

  // Bloqueia a rolagem do corpo da página quando um modal está aberto
  const isModalOpen = isAddingOrder || editingParticipacaoId !== null;
  useEffect(() => {
    if (isModalOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isModalOpen]);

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

  // silent: recarrega mantendo a lista na tela (preserva a rolagem).
  const loadData = useCallback(async ({ silent = false }: { silent?: boolean } = {}) => {
    if (!selectedEncontroId) return;
    (silent ? setIsRefreshing : setLoading)(true);
    try {
      const [pedData, eqData, relEqData, modsData, tamsData, intDetailsData] = await Promise.all([
        comprasService.listarPedidosDetalhados(selectedEncontroId),
        equipeService.listar(),
        comprasService.listarRelatorioCamisetasPorEquipe(selectedEncontroId),
        camisetaService.listarModelos(selectedEncontroId),
        camisetaService.listarTamanhos(),
        comprasService.listarDetalhesIntencoes(selectedEncontroId).catch(() => [] as IntencaoCamisetaDetalhe[])
      ]);
      setPedidos(pedData);
      setEquipes(eqData);
      setRelatorioEquipes(relEqData);
      setIntencoesDetalhadas(intDetailsData);
      // Filtra apenas modelos ativos para este encontro
      setModelosCamiseta(modsData.filter(m => m.esta_ativo_no_encontro !== false));
      setPrecosModelos(precosPorModelo(modsData));
      setTamanhosCamiseta(tamsData);
    } catch {
      toast.error('Erro ao carregar dados de camisetas.');
    } finally {
      (silent ? setIsRefreshing : setLoading)(false);
    }
  }, [selectedEncontroId]);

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

  const setSelectedEquipeId = (equipeId: string) => updateParam('equipe', equipeId === 'all' ? null : equipeId);
  const setPagamentoView = (view: PagamentoView) => updateParam('pagamento', view === 'todos' ? null : view);
  const changeSearch = (value: string) => {
    setSearchTerm(value);
    updateParam('busca', value.trim() ? value : null);
  };
  const setSelectedDuplaKey = (duplaKey: string) => updateParam('dupla', duplaKey === 'all' ? null : duplaKey);
  const selectedGroup = publico === 'equipes' ? selectedEquipeId : selectedDuplaKey;
  const hasActiveFilters = selectedGroup !== 'all' || pagamentoView !== 'todos' || searchTerm.trim() !== '';
  const clearFilters = () => {
    setSearchTerm('');
    setSearchParams(current => {
      const next = new URLSearchParams(current);
      ['equipe', 'dupla', 'pagamento', 'busca'].forEach(key => next.delete(key));
      return next;
    }, { replace: true });
  };
  // Troca o público mantendo busca e aba de pagamento; o filtro de grupo não vale para o outro público.
  const changePublico = (value: PublicoCamisetas) => {
    setShowAllTeams(false);
    setSearchParams(current => {
      const next = new URLSearchParams(current);
      ['equipe', 'dupla'].forEach(key => next.delete(key));
      if (value === 'encontristas') next.set('publico', value);
      else next.delete('publico');
      return next;
    }, { replace: true });
  };

  const pessoasFiltradas = useMemo(
    () => agruparPorPessoa(filtrarPedidos(pedidos, selectedEquipeId, debouncedSearch), tamanhosCamiseta),
    [pedidos, selectedEquipeId, debouncedSearch, tamanhosCamiseta],
  );
  // Busca nos pedidos sem filtros, para a janela continuar aberta mesmo que a pessoa saia do filtro.
  const pessoaEmEdicao = useMemo(() => {
    if (!editingParticipacaoId) return null;
    return agruparPorPessoa(pedidos.filter(p => p.participacao_id === editingParticipacaoId), tamanhosCamiseta)[0] ?? null;
  }, [editingParticipacaoId, pedidos, tamanhosCamiseta]);
  const contagemPagamento = useMemo(() => contarPorPagamento(pessoasFiltradas), [pessoasFiltradas]);
  const pessoasVisiveis = useMemo(
    () => filtrarPorPagamento(pessoasFiltradas, pagamentoView),
    [pessoasFiltradas, pagamentoView],
  );
  const resumoVisivel = useMemo(() => resumirPessoas(pessoasVisiveis), [pessoasVisiveis]);

  const encontristas = useMemo(
    () => agruparEncontristas(intencoesDetalhadas, precosModelos, tamanhosCamiseta),
    [intencoesDetalhadas, precosModelos, tamanhosCamiseta],
  );
  const duplas = useMemo(() => resumirDuplas(encontristas), [encontristas]);
  const totalDuplas = useMemo(() => duplas.reduce((acc, dupla) => ({
    camisetas: acc.camisetas + dupla.camisetas,
    encontristas: acc.encontristas + dupla.encontristas,
    valor: acc.valor + dupla.valor,
    valorPago: acc.valorPago + dupla.valorPago,
  }), { camisetas: 0, encontristas: 0, valor: 0, valorPago: 0 }), [duplas]);
  const encontristasFiltrados = useMemo(
    () => filtrarEncontristas(encontristas, selectedDuplaKey, debouncedSearch),
    [encontristas, selectedDuplaKey, debouncedSearch],
  );
  const encontristasVisiveis = useMemo(
    () => filtrarEncontristasPorPagamento(encontristasFiltrados, pagamentoView),
    [encontristasFiltrados, pagamentoView],
  );

  // Números da lista conforme o público escolhido.
  const isEncontristas = publico === 'encontristas';
  const contagemLista = isEncontristas ? contarEncontristasPorPagamento(encontristasFiltrados) : contagemPagamento;
  const resumoLista = isEncontristas
    ? encontristasVisiveis.reduce((acc, e) => ({
      pessoas: acc.pessoas + 1,
      camisetas: acc.camisetas + e.totalCamisetas,
      valor: acc.valor + e.totalValor,
      valorPago: acc.valorPago + e.valorPago,
    }), { pessoas: 0, camisetas: 0, valor: 0, valorPago: 0 })
    : resumoVisivel;
  const listaVazia = isEncontristas ? encontristasVisiveis.length === 0 : pessoasVisiveis.length === 0;
  const semRegistros = isEncontristas ? encontristas.length === 0 : pedidos.length === 0;

  const equipesComPedidos = useMemo(() => relatorioEquipes.filter(r => r.total_camisetas > 0), [relatorioEquipes]);
  const totalGeral = useMemo(() => relatorioEquipes.reduce((acc, curr) => ({
    camisetas: acc.camisetas + curr.total_camisetas,
    pessoas: acc.pessoas + curr.total_pedidos,
    valor: acc.valor + curr.total_valor,
  }), { camisetas: 0, pessoas: 0, valor: 0 }), [relatorioEquipes]);
  const pagoPorEquipe = useMemo(() => valorPagoPorEquipe(pedidos), [pedidos]);
  const totalPago = useMemo(
    () => Array.from(pagoPorEquipe.values()).reduce((soma, valor) => soma + valor, 0),
    [pagoPorEquipe],
  );

  const teamSeparationItems = useMemo<CamisetaSeparationItem[]>(() => pedidos.map(pedido => ({
    id: `equipe-${pedido.id}`,
    groupKey: pedido.equipe_id || 'sem-equipe',
    groupName: pedido.equipe_nome || 'Sem equipe de trabalho',
    personName: pedido.pessoa_nome,
    modelName: pedido.camiseta_modelos?.nome || 'Modelo não identificado',
    size: pedido.tamanho || 'Não informado',
    sizeOrder: ordemDoTamanho(tamanhosCamiseta, pedido.tamanho, pedido.modelo_id),
    quantity: pedido.quantidade,
    paid: pedido.pago_camiseta,
    missingGroup: !pedido.equipe_id,
  })), [pedidos, tamanhosCamiseta]);

  const encounteredSeparationItems = useMemo<CamisetaSeparationItem[]>(() => intencoesDetalhadas.map(pedido => ({
    id: `encontrista-${pedido.id}`,
    groupKey: pedido.dupla_nome || 'sem-dupla',
    groupName: pedido.dupla_nome || 'Sem dupla de visitação',
    personName: pedido.encontrista_nome,
    modelName: pedido.modelo_nome || 'Modelo não identificado',
    size: pedido.tamanho || 'Não informado',
    sizeOrder: ordemDoTamanho(tamanhosCamiseta, pedido.tamanho, pedido.modelo_id),
    quantity: pedido.quantidade,
    paid: pedido.pago,
    missingGroup: !pedido.dupla_nome,
    proofReference: pedido.comprovante_url,
  })), [intencoesDetalhadas, tamanhosCamiseta]);

  const handleCopySummary = () => {
    setIsActionsMenuOpen(false);
    const text = montarResumoCamisetas(teamSeparationItems, encounteredSeparationItems, encontroData?.nome);
    if (!text) {
      toast.error('Não há dados para copiar.');
      return;
    }
    navigator.clipboard.writeText(text);
    toast.success('Resumo copiado.');
  };

  const handleExport = (onlyPaid: boolean) => {
    setIsActionsMenuOpen(false);
    const exported = exportarSeparacaoExcel(teamSeparationItems, encounteredSeparationItems, onlyPaid);
    if (!exported) {
      toast.error(onlyPaid ? 'Não há camisetas pagas para exportar.' : 'Não há pedidos ou intenções para exportar.');
    }
  };

  const loadTeamMembers = async (equipeId: string) => {
    if (!equipeId || !selectedEncontroId) {
      setEquipeParticipantes([]);
      return;
    }
    try {
      setEquipeParticipantes(await equipeService.listarIntegrantesNoEncontro(selectedEncontroId, equipeId));
    } catch {
      toast.error('Erro ao buscar participantes da equipe.');
    }
  };

  const handleAddOrder = async () => {
    if (!newOrderForm.participacao_id || !newOrderForm.modelo_id || !newOrderForm.tamanho) {
      toast.error('Preencha todos os campos obrigatórios.');
      return;
    }
    setIsSavingOrder(true);
    try {
      await camisetaService.criarPedido({
        participacao_id: newOrderForm.participacao_id,
        modelo_id: newOrderForm.modelo_id,
        tamanho: newOrderForm.tamanho,
        quantidade: newOrderForm.quantidade
      });
      toast.success('Pedido adicionado com sucesso!');
      setIsAddingOrder(false);
      setNewOrderForm({ equipe_id: '', participacao_id: '', modelo_id: '', tamanho: '', quantidade: 1 });
      loadData({ silent: true });
    } catch {
      toast.error('Erro ao adicionar pedido.');
    } finally {
      setIsSavingOrder(false);
    }
  };

  const handleSaveEdit = async (alteracoes: AlteracaoPedidoCamiseta[]) => {
    if (alteracoes.length === 0) return;
    setIsSavingEdit(true);
    try {
      await Promise.all(alteracoes.map(({ id, tamanho, quantidade }) => (
        camisetaService.atualizarPedido(id, { tamanho, quantidade })
      )));
      toast.success(alteracoes.length === 1 ? 'Camiseta atualizada.' : 'Camisetas atualizadas.');
      setEditingParticipacaoId(null);
    } catch {
      toast.error('Erro ao salvar as alterações.');
    } finally {
      setIsSavingEdit(false);
      loadData({ silent: true });
    }
  };

  const handleDeleteOrder = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await camisetaService.excluirPedido(deleteTarget.id);
      toast.success('Pedido removido.');
      // Fecha a janela de edição quando a pessoa fica sem camisetas.
      if (pessoaEmEdicao && pessoaEmEdicao.itens.every(item => item.id === deleteTarget.id)) {
        setEditingParticipacaoId(null);
      }
      setDeleteTarget(null);
      loadData({ silent: true });
    } catch {
      toast.error('Erro ao remover pedido.');
    } finally {
      setIsDeleting(false);
    }
  };

  const modeloNome = (pedido: PedidoDetalhado) => pedido.camiseta_modelos?.nome || 'Modelo não identificado';

  return (
    <div className="fade-in container compras-camisetas-page pedidos-camisetas">
      <header className="pedidos-camisetas__header">
        <div className="pedidos-camisetas__title">
          <button type="button" onClick={() => navigate('/compras')} className="icon-btn" aria-label="Voltar para Compras">
            <ChevronLeft size={18} />
          </button>
          <div>
            <p className="pedidos-camisetas__eyebrow">Módulo de Compras</p>
            <h1 className="page-title">
              <Shirt size={22} aria-hidden="true" />
              Pedidos de camisetas
            </h1>
            <p className="pedidos-camisetas__subtitle">Pedidos das equipes e intenções dos encontristas neste encontro.</p>
          </div>
        </div>

        <div className="pedidos-camisetas__actions">
          <div className="pedidos-camisetas__menu-wrapper" ref={actionsMenuRef}>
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
              <div className="pedidos-camisetas__menu" role="menu">
                <button type="button" role="menuitem" onClick={handleCopySummary}>
                  <Copy size={16} aria-hidden="true" /> Copiar resumo
                </button>
                <hr />
                <button type="button" role="menuitem" onClick={() => handleExport(false)}>
                  <Download size={16} aria-hidden="true" /> Exportar todos os pedidos
                </button>
                <button type="button" role="menuitem" onClick={() => handleExport(true)}>
                  <Download size={16} aria-hidden="true" /> Exportar somente pagos
                </button>
              </div>
            )}
          </div>
          {!isEncontristas && (
            <button type="button" className="btn-primary" onClick={() => setIsAddingOrder(true)} disabled={loading}>
              <Plus size={16} aria-hidden="true" /> Novo pedido
            </button>
          )}
        </div>
      </header>

      <div className="pedidos-camisetas__body">
        {/* Informações de Pagamento PIX */}
        {encontroData?.pix_camisetas_chave && (
          <PixPaymentInfo
            chave={encontroData.pix_camisetas_chave}
            tipo={encontroData.pix_camisetas_tipo}
            qrCodeUrl={encontroData.pix_camisetas_qrcode_url}
            variant="compact"
          />
        )}

        <CamisetaSeparationPanel
          teamItems={teamSeparationItems}
          encounteredItems={encounteredSeparationItems}
          loading={loading}
        />

        {/* Público: tudo abaixo daqui muda conforme a escolha */}
        <div className="pedidos-camisetas__publico" role="tablist" aria-label="Público">
          {([
            { id: 'equipes', label: 'Equipes', count: totalGeral.camisetas },
            { id: 'encontristas', label: 'Encontristas', count: totalDuplas.camisetas },
          ] as const).map(option => (
            <button
              key={option.id}
              type="button"
              role="tab"
              aria-selected={publico === option.id}
              className={publico === option.id ? 'is-active' : ''}
              onClick={() => changePublico(option.id)}
            >
              {option.label}
              <span>{option.count} camisetas</span>
            </button>
          ))}
        </div>

        {/* Resumo por dupla de visitação */}
        {isEncontristas && !loading && duplas.length > 0 && (
          <section className="pedidos-camisetas__teams" aria-labelledby="pedidos-camisetas-duplas-title">
            <div className="pedidos-camisetas__teams-head">
              <h2 id="pedidos-camisetas-duplas-title">Resumo por dupla de visitação</h2>
              <span>Clique para filtrar a lista</span>
            </div>
            <div className={`pedidos-camisetas__team-grid${showAllTeams ? '' : ' is-collapsed'}`}>
              <button
                type="button"
                className={`pedidos-camisetas__team${selectedDuplaKey === 'all' ? ' is-active' : ''}`}
                onClick={() => setSelectedDuplaKey('all')}
                aria-pressed={selectedDuplaKey === 'all'}
              >
                <strong className="pedidos-camisetas__team-name">Todas as duplas</strong>
                <span className="pedidos-camisetas__team-count">{totalDuplas.camisetas} <small>camisetas</small></span>
                <small className="pedidos-camisetas__team-meta">{pluralizar(totalDuplas.encontristas, 'encontrista', 'encontristas')}</small>
                <ProgressoPagamento pago={totalDuplas.valorPago} total={totalDuplas.valor} />
              </button>
              {duplas.map(dupla => (
                <button
                  key={dupla.key}
                  type="button"
                  className={`pedidos-camisetas__team${selectedDuplaKey === dupla.key ? ' is-active' : ''}`}
                  onClick={() => setSelectedDuplaKey(dupla.key)}
                  aria-pressed={selectedDuplaKey === dupla.key}
                >
                  <strong className="pedidos-camisetas__team-name">{dupla.nome}</strong>
                  <span className="pedidos-camisetas__team-count">{dupla.camisetas} <small>{dupla.camisetas === 1 ? 'camiseta' : 'camisetas'}</small></span>
                  <small className="pedidos-camisetas__team-meta">{pluralizar(dupla.encontristas, 'encontrista', 'encontristas')}</small>
                  <ProgressoPagamento pago={dupla.valorPago} total={dupla.valor} />
                </button>
              ))}
              {duplas.length > 4 && (
                <button
                  type="button"
                  className="pedidos-camisetas__team pedidos-camisetas__team--toggle"
                  onClick={() => setShowAllTeams(value => !value)}
                  aria-expanded={showAllTeams}
                >
                  {showAllTeams ? 'Mostrar menos' : `Ver todas (${duplas.length})`}
                  {showAllTeams ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
                </button>
              )}
            </div>
          </section>
        )}

        {/* Resumo por equipe */}
        {!isEncontristas && !loading && equipesComPedidos.length > 0 && (
          <section className="pedidos-camisetas__teams" aria-labelledby="pedidos-camisetas-teams-title">
            <div className="pedidos-camisetas__teams-head">
              <h2 id="pedidos-camisetas-teams-title">Resumo por equipe</h2>
              <span>Clique para filtrar a lista</span>
            </div>
            <div className={`pedidos-camisetas__team-grid${showAllTeams ? '' : ' is-collapsed'}`}>
              <button
                type="button"
                className={`pedidos-camisetas__team${selectedEquipeId === 'all' ? ' is-active' : ''}`}
                onClick={() => setSelectedEquipeId('all')}
                aria-pressed={selectedEquipeId === 'all'}
              >
                <strong className="pedidos-camisetas__team-name">Todas as equipes</strong>
                <span className="pedidos-camisetas__team-count">{totalGeral.camisetas} <small>camisetas</small></span>
                <small className="pedidos-camisetas__team-meta">{pluralizar(totalGeral.pessoas, 'pessoa', 'pessoas')}</small>
                <ProgressoPagamento pago={totalPago} total={totalGeral.valor} />
              </button>

              {equipesComPedidos.map(r => {
                const comprovantes = comprovantesDaEquipe(r);
                return (
                  <div
                    key={r.equipe_id}
                    className={`pedidos-camisetas__team${selectedEquipeId === r.equipe_id ? ' is-active' : ''}`}
                  >
                    <button
                      type="button"
                      className="pedidos-camisetas__team-select"
                      onClick={() => setSelectedEquipeId(r.equipe_id)}
                      aria-pressed={selectedEquipeId === r.equipe_id}
                    >
                      <strong className="pedidos-camisetas__team-name">{r.equipe_nome}</strong>
                      <span className="pedidos-camisetas__team-count">{r.total_camisetas} <small>{r.total_camisetas === 1 ? 'camiseta' : 'camisetas'}</small></span>
                      <small className="pedidos-camisetas__team-meta">{pluralizar(r.total_pedidos, 'pessoa', 'pessoas')}</small>
                      <ProgressoPagamento pago={pagoPorEquipe.get(r.equipe_id) ?? 0} total={r.total_valor} />
                    </button>
                    {comprovantes.length > 0 && (
                      <button
                        type="button"
                        className="pedidos-camisetas__team-proof"
                        onClick={() => setProofGallery({ equipeNome: r.equipe_nome, urls: comprovantes })}
                        title="Ver comprovantes"
                        aria-label={`Ver comprovantes de ${r.equipe_nome}`}
                      >
                        <FileText size={13} />
                      </button>
                    )}
                  </div>
                );
              })}

              {equipesComPedidos.length > 4 && (
                <button
                  type="button"
                  className="pedidos-camisetas__team pedidos-camisetas__team--toggle"
                  onClick={() => setShowAllTeams(value => !value)}
                  aria-expanded={showAllTeams}
                >
                  {showAllTeams ? 'Mostrar menos' : `Ver todas (${equipesComPedidos.length})`}
                  {showAllTeams ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
                </button>
              )}
            </div>
          </section>
        )}

        {/* Listagem */}
        <section className="pedidos-camisetas__list" aria-label={isEncontristas ? 'Pedidos por encontrista' : 'Pedidos por pessoa'}>
          <div
            className="pedidos-camisetas__views"
            role="tablist"
            aria-label={isEncontristas ? 'Situação do pagamento, contando encontristas' : 'Situação do pagamento, contando pessoas'}
          >
            <span className="pedidos-camisetas__views-label" aria-hidden="true">{isEncontristas ? 'Encontristas' : 'Pessoas'}</span>
            {PAGAMENTO_VIEWS.map(option => (
              <button
                key={option.id}
                type="button"
                role="tab"
                aria-selected={pagamentoView === option.id}
                className={`pedidos-camisetas__view${pagamentoView === option.id ? ' is-active' : ''}`}
                onClick={() => setPagamentoView(option.id)}
              >
                {option.label}
                <span className="pedidos-camisetas__view-count">{contagemLista[option.id]}</span>
              </button>
            ))}
          </div>

          <div className="pedidos-camisetas__toolbar">
            <div className="form-input-wrapper pedidos-camisetas__search">
              <div className="form-input-icon"><Search size={16} /></div>
              <input
                type="search"
                className="form-input form-input--with-icon"
                placeholder={isEncontristas ? 'Buscar encontrista ou modelo...' : 'Buscar pessoa ou modelo...'}
                aria-label={isEncontristas ? 'Buscar encontrista ou modelo' : 'Buscar pessoa ou modelo'}
                value={searchTerm}
                onChange={event => changeSearch(event.target.value)}
              />
              {searchTerm && (
                <button type="button" className="icon-btn pedidos-camisetas__clear-search" aria-label="Limpar busca" onClick={() => changeSearch('')}>
                  <X size={14} />
                </button>
              )}
            </div>
            {isEncontristas ? (
              <select
                className="form-input pedidos-camisetas__team-select-input"
                aria-label="Filtrar por dupla de visitação"
                value={selectedDuplaKey}
                onChange={event => setSelectedDuplaKey(event.target.value)}
              >
                <option value="all">Todas as duplas</option>
                {duplas.map(dupla => (
                  <option key={dupla.key} value={dupla.key}>{dupla.nome}</option>
                ))}
              </select>
            ) : (
              <select
                className="form-input pedidos-camisetas__team-select-input"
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

          <div className="pedidos-camisetas__result">
            <span>
              {isEncontristas
                ? pluralizar(resumoLista.pessoas, 'encontrista', 'encontristas')
                : pluralizar(resumoLista.pessoas, 'pessoa', 'pessoas')} · {pluralizar(resumoLista.camisetas, 'camiseta', 'camisetas')}
              {hasActiveFilters && (
                <button type="button" className="btn-text pedidos-camisetas__clear" onClick={clearFilters}>
                  <RotateCcw size={13} aria-hidden="true" /> Limpar filtros
                </button>
              )}
            </span>
            <div className="pedidos-camisetas__result-money">
              <strong>{formatarValor(resumoLista.valor)}</strong>
              {resumoLista.valor > 0 && <> pedidos · <strong className="is-paid">{formatarReais(resumoLista.valorPago)}</strong> pagos</>}
            </div>
          </div>

          {loading ? (
            <div className="pedidos-camisetas__loading">
              <Loader className="animate-spin" size={24} />
            </div>
          ) : listaVazia ? (
            <div className="empty-state pedidos-camisetas__empty">
              {semRegistros
                ? (isEncontristas ? 'Nenhuma camiseta de encontrista registrada neste encontro.' : 'Nenhum pedido registrado neste encontro.')
                : 'Nenhum pedido encontrado com esses filtros.'}
            </div>
          ) : isEncontristas ? (
            <ul className="pedidos-camisetas__rows" data-refreshing={isRefreshing}>
              {encontristasVisiveis.map(encontrista => {
                const situacao = SITUACAO_ENCONTRISTA[encontrista.situacao];
                return (
                  <li key={encontrista.visitaId} className="pedidos-camisetas__row">
                    <span className="pedidos-camisetas__avatar is-encontrista" aria-hidden="true">{encontrista.nome.charAt(0).toUpperCase()}</span>
                    <div className="pedidos-camisetas__identity">
                      <strong>{encontrista.nome}</strong>
                      <small>{encontrista.duplaNome}</small>
                    </div>
                    <ul className="pedidos-camisetas__items" aria-label={`Camisetas de ${encontrista.nome}`}>
                      {encontrista.itens.map(item => (
                        <li key={item.id} className={`pedidos-camisetas__item${item.pago ? ' is-paid' : ''}`}>
                          {encontrista.situacao === 'parcial' && item.pago && <CheckCircle size={12} aria-label="Paga" />}
                          <span>{item.modelo_nome} · {item.tamanho}</span>
                          <em>×{item.quantidade}</em>
                          {item.comprovante_url && (
                            <StorageLink
                              reference={item.comprovante_url}
                              target="_blank"
                              rel="noreferrer"
                              className="pedidos-camisetas__item-proof"
                              title="Ver comprovante"
                              aria-label={`Ver comprovante de ${item.modelo_nome} ${item.tamanho} de ${encontrista.nome}`}
                            >
                              <FileText size={13} aria-hidden="true" />
                            </StorageLink>
                          )}
                        </li>
                      ))}
                    </ul>
                    <span className={`pedidos-camisetas__status ${situacao.className}`}>
                      <IconeSituacao situacao={encontrista.situacao} />
                      {situacao.label}
                    </span>
                    <div className="pedidos-camisetas__total">
                      <strong>{formatarValor(encontrista.totalValor)}</strong>
                      <small>{pluralizar(encontrista.totalCamisetas, 'camiseta', 'camisetas')}</small>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <ul className="pedidos-camisetas__rows" data-refreshing={isRefreshing}>
              {pessoasVisiveis.map(pessoa => (
                <li key={pessoa.participacaoId} className="pedidos-camisetas__row">
                  <span className="pedidos-camisetas__avatar" aria-hidden="true">{pessoa.pessoaNome.charAt(0).toUpperCase()}</span>
                  <div className="pedidos-camisetas__identity">
                    <strong>{pessoa.pessoaNome}</strong>
                    <small>{pessoa.equipeNome}</small>
                  </div>
                  <ul className="pedidos-camisetas__items" aria-label={`Camisetas de ${pessoa.pessoaNome}`}>
                    {pessoa.itens.map(item => (
                      <li key={item.id} className="pedidos-camisetas__item">
                        <span>{modeloNome(item)} · {item.tamanho}</span>
                        <em>×{item.quantidade}</em>
                      </li>
                    ))}
                  </ul>
                  <span className={`pedidos-camisetas__status ${pessoa.pago ? 'is-paid' : 'is-pending'}`}>
                    {pessoa.pago ? <CheckCircle size={12} aria-hidden="true" /> : <Clock3 size={12} aria-hidden="true" />}
                    {pessoa.pago ? 'Pago' : 'Pendente'}
                  </span>
                  <div className="pedidos-camisetas__total">
                    <strong>{formatarValor(pessoa.totalValor)}</strong>
                    <small>{pluralizar(pessoa.totalCamisetas, 'camiseta', 'camisetas')}</small>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary pedidos-camisetas__edit"
                    onClick={() => setEditingParticipacaoId(pessoa.participacaoId)}
                    title="Editar camisetas"
                    aria-label={`Editar camisetas de ${pessoa.pessoaNome}`}
                  >
                    <Pencil size={14} aria-hidden="true" />
                    <span>Editar</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Galeria de comprovantes da equipe */}
        {proofGallery && (
          <PaymentProofGalleryModal
            title="Comprovantes de camisetas"
            entityName={proofGallery.equipeNome}
            urls={proofGallery.urls}
            onClose={() => setProofGallery(null)}
          />
        )}

        {/* Modal Novo Pedido */}
        {isAddingOrder && (
          <div className="modal-overlay pedidos-camisetas__modal-overlay">
            <div className="modal-content animate-fade-in pedidos-camisetas__modal" role="dialog" aria-modal="true" aria-labelledby="pedidos-camisetas-modal-title">
              <div className="modal-header pedidos-camisetas__modal-header">
                <h2 id="pedidos-camisetas-modal-title">Adicionar pedido</h2>
                <button type="button" className="btn-icon" onClick={() => setIsAddingOrder(false)} aria-label="Fechar">
                  <X size={20} />
                </button>
              </div>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label" htmlFor="novo-pedido-equipe">Equipe</label>
                  <select
                    id="novo-pedido-equipe"
                    className="form-input"
                    value={newOrderForm.equipe_id}
                    onChange={e => {
                      const eqId = e.target.value;
                      setNewOrderForm({ ...newOrderForm, equipe_id: eqId, participacao_id: '' });
                      loadTeamMembers(eqId);
                    }}
                  >
                    <option value="">Selecione uma equipe...</option>
                    {equipes.map(eq => (
                      <option key={eq.id} value={eq.id}>{eq.nome}</option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="novo-pedido-pessoa">Encontreiro/Participante</label>
                  <select
                    id="novo-pedido-pessoa"
                    className="form-input"
                    value={newOrderForm.participacao_id}
                    onChange={e => setNewOrderForm({ ...newOrderForm, participacao_id: e.target.value })}
                    disabled={!newOrderForm.equipe_id}
                  >
                    <option value="">{newOrderForm.equipe_id ? 'Selecione uma pessoa...' : 'Selecione a equipe primeiro'}</option>
                    {equipeParticipantes.map(p => (
                      <option key={p.id} value={p.id}>{p.nome}</option>
                    ))}
                  </select>
                </div>

                <div className="pedidos-camisetas__modal-grid">
                  <div className="form-group">
                    <label className="form-label" htmlFor="novo-pedido-modelo">Modelo</label>
                    <select
                      id="novo-pedido-modelo"
                      className="form-input"
                      value={newOrderForm.modelo_id}
                      onChange={e => {
                        const modId = e.target.value;
                        const availableSizes = tamanhosCamiseta.filter(t => !t.modelo_id || t.modelo_id === modId);
                        const newSize = availableSizes.length > 0 ? availableSizes[0].sigla : '';
                        setNewOrderForm({ ...newOrderForm, modelo_id: modId, tamanho: newSize });
                      }}
                    >
                      <option value="">Selecione...</option>
                      {modelosCamiseta.map(mod => (
                        <option key={mod.id} value={mod.id}>{mod.nome}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="novo-pedido-tamanho">Tamanho</label>
                    <select
                      id="novo-pedido-tamanho"
                      className="form-input"
                      value={newOrderForm.tamanho}
                      onChange={e => setNewOrderForm({ ...newOrderForm, tamanho: e.target.value })}
                      disabled={!newOrderForm.modelo_id}
                    >
                      {newOrderForm.modelo_id ? (
                        tamanhosCamiseta
                          .filter(t => !t.modelo_id || t.modelo_id === newOrderForm.modelo_id)
                          .map(t => (
                            <option key={t.id} value={t.sigla}>{t.sigla}</option>
                          ))
                      ) : (
                        <option value="">-</option>
                      )}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="novo-pedido-quantidade">Qtd.</label>
                    <input
                      id="novo-pedido-quantidade"
                      type="number"
                      min="1"
                      className="form-input"
                      value={newOrderForm.quantidade}
                      onChange={e => setNewOrderForm({ ...newOrderForm, quantidade: parseInt(e.target.value) || 1 })}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer pedidos-camisetas__modal-footer">
                <button type="button" className="btn-text" onClick={() => setIsAddingOrder(false)}>Cancelar</button>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={handleAddOrder}
                  disabled={isSavingOrder || !newOrderForm.participacao_id || !newOrderForm.modelo_id || !newOrderForm.tamanho}
                >
                  {isSavingOrder ? 'Salvando...' : 'Adicionar pedido'}
                </button>
              </div>
            </div>
          </div>
        )}

        {pessoaEmEdicao && (
          <EditarCamisetasPessoaModal
            key={pessoaEmEdicao.participacaoId}
            pessoa={pessoaEmEdicao}
            tamanhos={tamanhosCamiseta}
            isSaving={isSavingEdit}
            onClose={() => setEditingParticipacaoId(null)}
            onSave={handleSaveEdit}
            onRemove={setDeleteTarget}
          />
        )}

        <ConfirmDialog
          isOpen={!!deleteTarget}
          title="Remover pedido"
          message={deleteTarget
            ? `Remover ${modeloNome(deleteTarget)} ${deleteTarget.tamanho} (×${deleteTarget.quantidade}) de ${deleteTarget.pessoa_nome}? Esta ação não pode ser desfeita.`
            : ''}
          onConfirm={handleDeleteOrder}
          onCancel={() => setDeleteTarget(null)}
          confirmText="Remover"
          isDestructive={true}
          isLoading={isDeleting}
        />
      </div>
    </div>
  );
}
