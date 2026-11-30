import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Users,
    TrendingUp,
    DollarSign,
    CheckCircle,
    Clock,
    AlertCircle,
    Edit3,
    MapPin,
    Loader,
    LayoutGrid,
    Map as MapIcon,
    Car,
    Heart,
    UtensilsCrossed,
    Pill,
    AlertTriangle,
    RotateCcw
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useListPosition } from '../../hooks/useListPosition';
import { useListReturn } from '../../hooks/useListReturn';
import { supabase } from '../../lib/supabase';
import { visitacaoService } from '../../services/visitacaoService';
import { inscricaoService } from '../../services/inscricaoService';
import type { VisitaParticipacaoEnriched, VisitaStatus, VisitaGrupo } from '../../types/visitacao';
import { toast } from 'react-hot-toast';
import { userFacingError } from '../../utils/userFacingError';
import { PageHeader } from '../../components/ui/PageHeader';
import { Modal } from '../../components/ui/Modal';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { MyParticipantsMap } from '../../components/visitacao/MyParticipantsMap';
import { formatPhone } from '../../utils/stringUtils';
import { formatPlate } from '../../utils/plateUtils';
import { WhatsappLogo } from 'phosphor-react';
import { useEncontros } from '../../contexts/EncontroContext';
import { PessoaContextDrawer } from '../../components/secretaria/PessoaContextDrawer';
import { buildGoogleMapsStopUrl } from '../../utils/visitRoutePlanning';

type VisitaListItem = VisitaParticipacaoEnriched & {
    is_history?: boolean;
    motivo_cancelamento?: string | null;
};

type VisitaFilterStatus = 'todos' | 'pendentes' | 'visitados' | 'ausentes' | 'cancelados';

interface ListFilters {
    status: VisitaFilterStatus;
    veiculo: boolean;
}

const LIST_PATH = '/visitacao/meus-participantes';

type VehicleData = {
    veiculo_tipo: 'moto' | 'carro';
    veiculo_modelo: string;
    veiculo_cor: string;
    veiculo_placa: string;
};

const getVehicleData = (recepcaoDados: unknown): VehicleData | null => {
    if (Array.isArray(recepcaoDados)) {
        return (recepcaoDados[0] as VehicleData | undefined) || null;
    }

    return (recepcaoDados as VehicleData | null) || null;
};

const formatVehicleText = (value: string | null | undefined) => {
    if (!value) return '';

    return value
        .toLowerCase()
        .split(' ')
        .map(word => word ? `${word[0].toUpperCase()}${word.slice(1)}` : word)
        .join(' ');
};

export function VisitacaoMeusParticipantesPage() {
    const { profile, userParticipacao, hasPermission } = useAuth();
    const navigate = useNavigate();
    const isCoordinator = hasPermission('modulo_visitacao_coordenar');
    const { encontroSelecionadoId, encontroSelecionado } = useEncontros();

    const { restoredState, restoredPosition, rememberReturn } = useListReturn<ListFilters>(LIST_PATH);
    const [participantes, setParticipantes] = useState<VisitaListItem[]>([]);
    const [loading, setLoading] = useState(true);
    const { getItemProps } = useListPosition(!loading && participantes.length > 0, restoredPosition);
    const [grupos, setGrupos] = useState<VisitaGrupo[]>([]);
    const [selectedGrupoId, setSelectedGrupoId] = useState('');
    const [viewMode, setViewMode] = useState<'list' | 'map'>(() => {
        return (sessionStorage.getItem('visita_view_mode') as 'list' | 'map') || 'list';
    });
    const [grupoNome, setGrupoNome] = useState('');
    const [filterStatus, setFilterStatus] = useState<VisitaFilterStatus>(restoredState?.status ?? 'todos');
    const [filterVeiculo, setFilterVeiculo] = useState(restoredState?.veiculo ?? false);
    const [previewPhoto, setPreviewPhoto] = useState<{ url: string; nome: string } | null>(null);
    const [contextParticipantId, setContextParticipantId] = useState<string | null>(null);
    const [cancelamentoParaRestaurar, setCancelamentoParaRestaurar] = useState<VisitaListItem | null>(null);
    const [isRestaurando, setIsRestaurando] = useState(false);
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {
        sessionStorage.setItem('visita_view_mode', viewMode);
    }, [viewMode]);

    useEffect(() => {
        if (!encontroSelecionadoId) return;

        const storageKey = `visita_selected_grupo_id:${encontroSelecionadoId}`;
        setParticipantes([]);
        setGrupoNome('');
        setSelectedGrupoId(sessionStorage.getItem(storageKey) || '');
        setLoading(true);
    }, [encontroSelecionadoId]);

    useEffect(() => {
        if (!encontroSelecionadoId || !selectedGrupoId) return;
        sessionStorage.setItem(`visita_selected_grupo_id:${encontroSelecionadoId}`, selectedGrupoId);
    }, [encontroSelecionadoId, selectedGrupoId]);

    useEffect(() => {
        let cancelled = false;

        async function loadGroups() {
            if (isCoordinator && encontroSelecionadoId) {
                try {
                    const data = await visitacaoService.listarGrupos(encontroSelecionadoId);
                    if (cancelled) return;
                    setGrupos(data);
                    setSelectedGrupoId((current) => data.some((grupo) => grupo.id === current) ? current : '');
                } catch (error) {
                    if (cancelled) return;
                    console.error('Erro ao carregar grupos:', error);
                }
            } else if (!cancelled) {
                setGrupos([]);
            }
        }
        loadGroups();

        return () => {
            cancelled = true;
        };
    }, [encontroSelecionadoId, isCoordinator]);

    useEffect(() => {
        let cancelled = false;

        async function loadParticipants() {
            if (!cancelled) {
                setLoading(true);
                setParticipantes([]);
                setGrupoNome('');
            }

            if (!profile?.pessoa_id || !encontroSelecionadoId) {
                if (!cancelled) {
                    setParticipantes([]);
                    setLoading(false);
                }
                return;
            }

            try {
                let targetGrupoId = selectedGrupoId;
                let targetGrupoNome = '';

                // If not coordinator or no group selected yet, try to find the user's own group
                if (!isCoordinator || !selectedGrupoId) {
                    const { data: myVinculo, error: vinculoError } = await supabase
                        .from('visita_participacao')
                        .select('grupo_id, visita_grupos(nome), participacoes!inner(encontro_id, pessoa_id)')
                        .eq('participacoes.encontro_id', encontroSelecionadoId)
                        .eq('participacoes.pessoa_id', profile.pessoa_id)
                        .eq('visitante', true)
                        .maybeSingle();

                    if (vinculoError) throw vinculoError;

                    if (myVinculo) {
                        const grupoData = Array.isArray(myVinculo.visita_grupos)
                            ? myVinculo.visita_grupos[0]
                            : myVinculo.visita_grupos;

                        targetGrupoId = myVinculo.grupo_id;
                        targetGrupoNome = (grupoData as { nome?: string } | null)?.nome || 'Minha Dupla';

                        // Set selectedGrupoId only if not already set (initial load)
                        if (!selectedGrupoId) {
                            setSelectedGrupoId(targetGrupoId);
                        }
                    }
                }

                // If we have a group name from the list (for coordinators)
                if (isCoordinator && selectedGrupoId) {
                    const g = grupos.find(g => g.id === selectedGrupoId);
                    if (g) targetGrupoNome = g.nome || '';
                }

                if (cancelled) return;
                setGrupoNome(targetGrupoNome);

                if (targetGrupoId) {
                    const encontroId = encontroSelecionadoId;
                    
                    // 1. Fetch active participants
                    const { data: activeData, error: activeError } = await supabase
                        .from('visita_participacao')
                        .select(`
                            *,
                            visita_grupos:grupo_id (nome),
                            participacoes:participacao_id (
                                id,
                                encontro_id,
                                equipe_id,
                                participante,
                                coordenador,
                                dados_confirmados,
                                confirmado_em,
                                pago_taxa,
                                pago_camiseta,
                                foto_url,
                                pessoas (*),
                                equipes (nome),
                                recepcao_dados (*)
                            )
                        `)
                        .eq('grupo_id', targetGrupoId)
                        .eq('participacoes.encontro_id', encontroId)
                        .eq('visitante', false);

                    if (activeError) throw activeError;

                    // 2. Fetch canceled participants from history
                    let transformedCanceled: VisitaListItem[] = [];
                    try {
                        const canceledData = await inscricaoService.listarCanceladosPorGrupo(targetGrupoId, encontroId);
                        transformedCanceled = canceledData.map(c => {
                            const participacaoSnapshot = c.dados_snapshot?.participacao;

                            return {
                            id: c.id,
                            grupo_id: c.grupo_id,
                            participacao_id: participacaoSnapshot?.id || c.dados_snapshot?.participacao_id || '',
                            visitante: false,
                            created_at: c.data_cancelamento || '',
                            status: 'cancelada' as const,
                            observacoes: c.observacoes,
                            foto_url: null,
                            foto_familia_url: null,
                            motivo_cancelamento: c.motivo_cancelamento,
                            taxa_paga: participacaoSnapshot?.pago_taxa || c.dados_snapshot?.taxa_paga || false,
                            data_visita: null,
                            participacoes: {
                                id: participacaoSnapshot?.id || c.dados_snapshot?.participacao_id || '',
                                encontro_id: encontroId,
                                foto_url: null,
                                pessoas: c.pessoas || null
                            },
                            is_history: true
                            };
                        });
                    } catch (err) {
                        console.error('Erro ao buscar cancelados:', err);
                    }

                    if (!cancelled) {
                        setParticipantes([...(activeData || []) as VisitaParticipacaoEnriched[], ...transformedCanceled]);
                    }
                } else {
                    if (!cancelled) setParticipantes([]);
                }
            } catch (error) {
                if (cancelled) return;
                console.error('Erro ao buscar participantes da visita:', error);
            } finally {
                if (!cancelled) setLoading(false);
            }
        }

        loadParticipants();

        return () => {
            cancelled = true;
        };
    }, [encontroSelecionadoId, profile?.pessoa_id, isCoordinator, selectedGrupoId, grupos, reloadKey]);

    const openVisita = (visitaId: string) => {
        const path = `/visitacao/manutencao/${visitaId}`;
        rememberReturn(path, visitaId, { status: filterStatus, veiculo: filterVeiculo });
        navigate(path);
    };

    const handleRestoreParticipation = async () => {
        if (!cancelamentoParaRestaurar) return;

        try {
            setIsRestaurando(true);
            await inscricaoService.restaurarParticipacaoCancelada(cancelamentoParaRestaurar.id);
            toast.success('Participação restaurada com os dados preservados.');
            setCancelamentoParaRestaurar(null);
            setReloadKey((current) => current + 1);
        } catch (error) {
            console.error('Erro ao restaurar participação:', error);
            toast.error(userFacingError(error, 'Não foi possível restaurar a participação. Tente novamente.'));
        } finally {
            setIsRestaurando(false);
        }
    };

    const stats = useMemo(() => {
        const ativos = participantes.filter(p => p.status !== 'cancelada');
        const total = ativos.length;
        const realizadas = ativos.filter(p => p.status === 'realizada').length;
        const pendentesVisita = total - realizadas;
        const pagas = ativos.filter(p => p.taxa_paga).length;
        const pendentesPagamento = total - pagas;
        return { total, realizadas, pendentesVisita, pagas, pendentesPagamento };
    }, [participantes]);

    const participantesFiltrados = useMemo(() => {
        let lista = [...participantes];
        switch (filterStatus) {
            case 'pendentes': lista = lista.filter(p => p.status === 'pendente'); break;
            case 'visitados': lista = lista.filter(p => p.status === 'realizada'); break;
            case 'ausentes': lista = lista.filter(p => p.status === 'ausente'); break;
            case 'cancelados': lista = lista.filter(p => p.status === 'cancelada'); break;
        }
        if (filterVeiculo) {
            lista = lista.filter(p => !!getVehicleData((p as VisitaListItem).participacoes?.recepcao_dados));
        }
        return lista.sort((a, b) => {
            const aCancelado = a.status === 'cancelada';
            const bCancelado = b.status === 'cancelada';
            if (aCancelado !== bCancelado) return aCancelado ? 1 : -1;

            const orderA = a.ordem_roteiro ?? Number.MAX_SAFE_INTEGER;
            const orderB = b.ordem_roteiro ?? Number.MAX_SAFE_INTEGER;
            if (orderA !== orderB) return orderA - orderB;

            const nomeA = a.participacoes?.pessoas?.nome_completo || '';
            const nomeB = b.participacoes?.pessoas?.nome_completo || '';
            return nomeA.localeCompare(nomeB, 'pt-BR', { sensitivity: 'base' });
        });
    }, [participantes, filterStatus, filterVeiculo]);

    const handleToggleTax = async (pId: string, currentStatus: boolean) => {
        try {
            await visitacaoService.atualizarVisita(pId, { taxa_paga: !currentStatus });
            setParticipantes(prev => prev.map(p => p.id === pId ? { ...p, taxa_paga: !currentStatus } : p));
            toast.success(currentStatus ? 'Pagamento removido' : 'Pagamento registrado com sucesso!');
        } catch (error) {
            console.error('Erro ao atualizar taxa:', error);
            toast.error('Erro ao atualizar pagamento.');
        }
    };

    const getStatusInfo = (status: VisitaStatus) => {
        switch (status) {
            case 'realizada': return { label: 'Visitado', color: '#10b981', icon: <CheckCircle size={14} /> };
            case 'ausente': return { label: 'Ausente', color: '#f59e0b', icon: <AlertCircle size={14} /> };
            case 'cancelada': return { label: 'Desistente', color: '#ef4444', icon: <AlertCircle size={14} /> };
            default: return { label: 'Pendente', color: '#6b7280', icon: <Clock size={14} /> };
        }
    };

    if (loading) {
        return (
            <div style={{ display: 'flex', justifyContent: 'center', padding: '4rem' }}>
                <Loader className="animate-spin" size={32} />
            </div>
        );
    }

    return (
        <>
            <PageHeader
                title={grupoNome || 'Encontristas da Visita'}
                subtitle="Início / Visitação"
                backPath="/visitacao"
            />

            {isCoordinator && (
                <div className="card" style={{ padding: '1.25rem', marginBottom: '1.5rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    <label className="form-label" style={{ marginBottom: 0, fontWeight: 700 }}>Alternar Visualização de Dupla</label>
                    <select
                        className="form-input"
                        value={selectedGrupoId}
                        onChange={(e) => setSelectedGrupoId(e.target.value)}
                    >
                        <option value="">Selecione uma dupla...</option>
                        {grupos.map(g => (
                            <option key={g.id} value={g.id}>{g.nome}</option>
                        ))}
                    </select>
                </div>
            )}

            {userParticipacao && participantes.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', marginBottom: '2.5rem' }}>
                    {/* HERO PROGRESS BAR */}
                    <div className="card" style={{ padding: '1.5rem', background: 'linear-gradient(135deg, var(--card-bg) 0%, rgba(59, 130, 246, 0.05) 100%)', border: '1px solid rgba(59, 130, 246, 0.2)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: '1rem' }}>
                            <div>
                                <h3 style={{ margin: 0, fontSize: '1.1rem', color: 'var(--primary-color)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                    <TrendingUp size={18} /> Progresso da Dupla
                                </h3>
                                <p style={{ margin: '0.25rem 0 0', fontSize: '0.85rem', opacity: 0.7 }}>
                                    Você visitou <strong>{stats.realizadas}</strong> de <strong>{stats.total}</strong> encontristas.
                                </p>
                            </div>
                            <div style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--primary-color)' }}>
                                {stats.total > 0 ? Math.round((stats.realizadas / stats.total) * 100) : 0}%
                            </div>
                        </div>
                        <div style={{ width: '100%', height: '12px', background: 'rgba(0,0,0,0.05)', borderRadius: '99px', overflow: 'hidden' }}>
                            <div style={{
                                height: '100%',
                                width: `${stats.total > 0 ? Math.round((stats.realizadas / stats.total) * 100) : 0}%`,
                                background: 'linear-gradient(90deg, #3b82f6 0%, #10b981 100%)',
                                borderRadius: '99px',
                                transition: 'width 1s cubic-bezier(0.4, 0, 0.2, 1)'
                            }} />
                        </div>
                    </div>

                    {/* STAT CARDS */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
                        <div className="card" style={{ padding: '1.25rem', borderLeft: '4px solid #10b981' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
                                <div style={{ background: '#10b98120', padding: '0.5rem', borderRadius: '8px', color: '#10b981' }}>
                                    <CheckCircle size={20} />
                                </div>
                                <span style={{ fontSize: '1.25rem', fontWeight: 800 }}>{stats.realizadas}/{stats.total}</span>
                            </div>
                            <p style={{ margin: 0, fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-color)', opacity: 0.8 }}>Visitas Realizadas</p>
                            <div style={{ width: '100%', height: '4px', background: 'rgba(0,0,0,0.05)', borderRadius: '99px', marginTop: '0.75rem' }}>
                                <div style={{ height: '100%', width: `${stats.total > 0 ? (stats.realizadas / stats.total) * 100 : 0}%`, background: '#10b981', borderRadius: '99px' }} />
                            </div>
                        </div>

                        <div className="card" style={{ padding: '1.25rem', borderLeft: '4px solid #f59e0b' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
                                <div style={{ background: '#f59e0b20', padding: '0.5rem', borderRadius: '8px', color: '#f59e0b' }}>
                                    <DollarSign size={20} />
                                </div>
                                <span style={{ fontSize: '1.25rem', fontWeight: 800 }}>{stats.pagas}/{stats.total}</span>
                            </div>
                            <p style={{ margin: 0, fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-color)', opacity: 0.8 }}>Taxas Pagas</p>
                            <div style={{ width: '100%', height: '4px', background: 'rgba(0,0,0,0.05)', borderRadius: '99px', marginTop: '0.75rem' }}>
                                <div style={{ height: '100%', width: `${stats.total > 0 ? (stats.pagas / stats.total) * 100 : 0}%`, background: '#f59e0b', borderRadius: '99px' }} />
                            </div>
                        </div>

                        <div className="card" style={{ padding: '1.25rem', borderLeft: '4px solid #6366f1' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
                                <div style={{ background: '#6366f120', padding: '0.5rem', borderRadius: '8px', color: '#6366f1' }}>
                                    <Clock size={20} />
                                </div>
                                <span style={{ fontSize: '1.25rem', fontWeight: 800 }}>{stats.pendentesVisita}</span>
                            </div>
                            <p style={{ margin: 0, fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-color)', opacity: 0.8 }}>Restam Visitar</p>
                            <p style={{ margin: '0.5rem 0 0', fontSize: '0.7rem', opacity: 0.6 }}>Conclua para bater a meta!</p>
                        </div>
                    </div>
                </div>
            )}

            {!userParticipacao ? (
                <div className="card empty-state">
                    <Users size={48} style={{ opacity: 0.2, marginBottom: '1rem' }} />
                    <p>Você não possui uma participação ativa neste encontro.</p>
                </div>
            ) : participantes.length === 0 ? (
                <div className="card empty-state">
                    <Users size={48} style={{ opacity: 0.2, marginBottom: '1rem' }} />
                    <p>Nenhum encontrista vinculado à sua dupla no momento.</p>
                </div>
            ) : (
                <>
                    {/* CONTROLS & FILTERS */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1.5rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--card-bg)', padding: '0.75rem 1.25rem', borderRadius: '12px', border: '1px solid var(--border-color)', flexWrap: 'wrap', gap: '1rem' }}>
                            <div style={{ display: 'flex', gap: '8px' }}>
                                <button
                                    onClick={() => setViewMode('list')}
                                    className={viewMode === 'list' ? 'btn-primary' : 'btn-secondary'}
                                    style={{ padding: '0.4rem 0.8rem', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '6px' }}
                                >
                                    <LayoutGrid size={16} /> Lista
                                </button>
                                <button
                                    onClick={() => setViewMode('map')}
                                    className={viewMode === 'map' ? 'btn-primary' : 'btn-secondary'}
                                    style={{ padding: '0.4rem 0.8rem', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '6px' }}
                                >
                                    <MapIcon size={16} /> Mapa
                                </button>
                            </div>

                            {viewMode === 'list' && (
                                <div className="filter-chips" style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                                    <button
                                        onClick={() => setFilterStatus('todos')}
                                        style={{ padding: '0.3rem 0.8rem', borderRadius: '99px', fontSize: '0.75rem', fontWeight: 600, border: 'none', background: filterStatus === 'todos' ? 'var(--primary-color)' : 'var(--secondary-bg)', color: filterStatus === 'todos' ? 'white' : 'var(--text-color)', cursor: 'pointer', transition: '0.2s' }}
                                    >
                                        Todos
                                    </button>
                                    <button
                                        onClick={() => setFilterStatus('pendentes')}
                                        style={{ padding: '0.3rem 0.8rem', borderRadius: '99px', fontSize: '0.75rem', fontWeight: 600, border: 'none', background: filterStatus === 'pendentes' ? '#6b7280' : 'var(--secondary-bg)', color: filterStatus === 'pendentes' ? 'white' : 'var(--text-color)', cursor: 'pointer', transition: '0.2s' }}
                                    >
                                        Pendentes
                                    </button>
                                    <button
                                        onClick={() => setFilterStatus('visitados')}
                                        style={{ padding: '0.3rem 0.8rem', borderRadius: '99px', fontSize: '0.75rem', fontWeight: 600, border: 'none', background: filterStatus === 'visitados' ? '#10b981' : 'var(--secondary-bg)', color: filterStatus === 'visitados' ? 'white' : 'var(--text-color)', cursor: 'pointer', transition: '0.2s' }}
                                    >
                                        Visitados
                                    </button>
                                    <button
                                        onClick={() => setFilterStatus('ausentes')}
                                        style={{ padding: '0.3rem 0.8rem', borderRadius: '99px', fontSize: '0.75rem', fontWeight: 600, border: 'none', background: filterStatus === 'ausentes' ? '#f59e0b' : 'var(--secondary-bg)', color: filterStatus === 'ausentes' ? 'white' : 'var(--text-color)', cursor: 'pointer', transition: '0.2s' }}
                                    >
                                        Ausentes
                                    </button>
                                    <button
                                        onClick={() => setFilterStatus('cancelados')}
                                        style={{ padding: '0.3rem 0.8rem', borderRadius: '99px', fontSize: '0.75rem', fontWeight: 600, border: 'none', background: filterStatus === 'cancelados' ? '#ef4444' : 'var(--secondary-bg)', color: filterStatus === 'cancelados' ? 'white' : 'var(--text-color)', cursor: 'pointer', transition: '0.2s' }}
                                    >
                                        Desistentes
                                    </button>
                                    <button
                                        onClick={() => setFilterVeiculo(v => !v)}
                                        style={{ padding: '0.3rem 0.8rem', borderRadius: '99px', fontSize: '0.75rem', fontWeight: 600, border: filterVeiculo ? 'none' : '1px dashed var(--border-color)', background: filterVeiculo ? '#2563eb' : 'transparent', color: filterVeiculo ? 'white' : 'var(--text-color)', cursor: 'pointer', transition: '0.2s', display: 'flex', alignItems: 'center', gap: '4px' }}
                                        title={filterVeiculo ? 'Remover filtro' : 'Mostrar apenas com veículo'}
                                    >
                                        <Car size={12} /> Com veículo
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>

                    {viewMode === 'map' ? (
                        <MyParticipantsMap
                            participantes={participantesFiltrados}
                            onSelect={openVisita}
                        />
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                            {participantesFiltrados.length === 0 ? (
                                <div style={{ textAlign: 'center', padding: '3rem', opacity: 0.6 }}>
                                    Nenhum encontrista encontrado para este filtro.
                                </div>
                            ) : (
                                participantesFiltrados.map((p) => {
                                    const status = getStatusInfo(p.status);
                                    const pessoa = p.participacoes?.pessoas;
                                    const fotoUrl = p.participacoes?.foto_url;
                                    const fotoPosicaoY = p.participacoes?.foto_posicao_y ?? 50;
                                    const veiculo = getVehicleData(p.participacoes?.recepcao_dados);
                                    const mapsUrl = pessoa ? buildGoogleMapsStopUrl({ ...pessoa, id: p.id }) : null;
                                    return (
                                        <div key={p.id} {...getItemProps(p.id)} className="card card-hover" style={{ padding: '1.25rem', position: 'relative', overflow: 'hidden', maxWidth: '100%' }}>
                                            {/* Indicador de status lateral (borda) */}
                                            <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '4px', background: status.color }} />

                                            <div style={{ display: 'flex', gap: '1.25rem', flexDirection: 'column', paddingLeft: '0.5rem' }}>
                                                {/* Header do Card */}
                                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', minWidth: 0, flex: 1 }}>
                                                        <button
                                                            type="button"
                                                            className={`visita-participant-avatar${fotoUrl ? ' has-photo' : ''}`}
                                                            style={{ background: status.color + '20', color: status.color }}
                                                            onClick={fotoUrl
                                                                ? (event) => {
                                                                    event.stopPropagation();
                                                                    setPreviewPhoto({
                                                                        url: fotoUrl,
                                                                        nome: pessoa?.nome_completo || 'Encontrista',
                                                                    });
                                                                }
                                                                : undefined}
                                                            aria-label={fotoUrl ? `Abrir foto de ${pessoa?.nome_completo || 'encontrista'}` : undefined}
                                                        >
                                                            {fotoUrl ? (
                                                                <img
                                                                    src={fotoUrl}
                                                                    alt={pessoa?.nome_completo || 'Encontrista'}
                                                                    loading="lazy"
                                                                    decoding="async"
                                                                    style={{ objectPosition: `center ${fotoPosicaoY}%` }}
                                                                />
                                                            ) : (
                                                                pessoa?.nome_completo?.charAt(0) || <Users size={24} />
                                                            )}
                                                        </button>
                                                        <div style={{ minWidth: 0, flex: 1 }}>
                                                            <h4 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{pessoa?.nome_completo}</h4>
                                                            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.35rem', flexWrap: 'wrap' }}>
                                                                <span style={{
                                                                    padding: '2px 8px', borderRadius: '12px', fontSize: '0.7rem',
                                                                    background: status.color + '15', color: status.color,
                                                                    fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px', border: `1px solid ${status.color}30`
                                                                }}>
                                                                    {status.icon} {status.label}
                                                                </span>
                                                                {p.taxa_paga ? (
                                                                    <span style={{
                                                                        padding: '2px 8px', borderRadius: '12px', fontSize: '0.7rem',
                                                                        background: '#10b98115', color: '#10b981',
                                                                        fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px', border: '1px solid #10b98130'
                                                                    }}>
                                                                        <DollarSign size={12} /> Taxa Paga
                                                                    </span>
                                                                ) : (
                                                                    <span style={{
                                                                        padding: '2px 8px', borderRadius: '12px', fontSize: '0.7rem',
                                                                        background: '#ef444415', color: '#ef4444',
                                                                        fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px', border: '1px solid #ef444430'
                                                                    }}>
                                                                        <DollarSign size={12} /> Pendente
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>

                                                    {/* Ações Rápidas Topo */}
                                                    {!p.is_history && <div style={{ display: 'flex', gap: '0.5rem' }}>
                                                        <button
                                                            onClick={(e) => { e.stopPropagation(); handleToggleTax(p.id, p.taxa_paga); }}
                                                            style={{
                                                                padding: '0.4rem 0.8rem', borderRadius: '8px',
                                                                background: p.taxa_paga ? '#10b98110' : 'transparent',
                                                                color: p.taxa_paga ? '#10b981' : 'var(--text-color)',
                                                                border: p.taxa_paga ? '1px solid #10b98130' : '1px solid var(--border-color)',
                                                                display: 'flex', alignItems: 'center', gap: '0.4rem',
                                                                cursor: 'pointer', fontSize: '0.75rem', fontWeight: 600, transition: '0.2s'
                                                            }}
                                                            title={p.taxa_paga ? "Remover pagamento" : "Marcar como pago"}
                                                        >
                                                            {p.taxa_paga ? <CheckCircle size={14} /> : <DollarSign size={14} />}
                                                            {p.taxa_paga ? 'Pago' : 'Marcar Pago'}
                                                        </button>
                                                    </div>}
                                                </div>

                                                {/* Info Secundária (Endereço e Contatos) */}
                                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.5rem', padding: '0.75rem 1rem', background: 'var(--secondary-bg)', borderRadius: '8px', fontSize: '0.85rem', overflow: 'hidden' }}>
                                                    <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                                                        <a
                                                            href={mapsUrl || undefined}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            style={{ display: 'inline-flex', alignItems: 'flex-start', gap: '6px', color: 'var(--text-color)', textDecoration: 'none', transition: 'color 0.2s' }}
                                                            onClick={(e) => e.stopPropagation()}
                                                            className={mapsUrl ? 'hover-primary' : undefined}
                                                            aria-disabled={!mapsUrl}
                                                            title={mapsUrl ? 'Abrir no Google Maps' : 'Navegação indisponível: endereço incompleto'}
                                                        >
                                                            <MapPin size={16} style={{ color: 'var(--primary-color)', flexShrink: 0, marginTop: '2px' }} />
                                                            <span style={{ lineHeight: 1.4, wordBreak: 'break-word', overflowWrap: 'anywhere' }}>
                                                                {pessoa?.endereco ? `${pessoa?.endereco}, ${pessoa?.numero}${pessoa?.complemento ? ` - ${pessoa.complemento}` : ''}` : 'Endereço não informado'}<br />
                                                                <span style={{ opacity: 0.6, fontSize: '0.75rem' }}>
                                                                    {pessoa?.bairro}{pessoa?.cidade ? ` — ${pessoa.cidade}` : ''}{pessoa?.estado ? `/${pessoa.estado}` : ''}{pessoa?.cep ? ` • CEP: ${pessoa.cep}` : ''}
                                                                </span>
                                                            </span>
                                                        </a>
                                                        {veiculo && (
                                                            <div style={{ marginTop: '0.65rem', display: 'flex' }}>
                                                                <span
                                                                    style={{
                                                                        padding: '0.45rem 0.75rem',
                                                                        borderRadius: '10px',
                                                                        fontSize: '0.82rem',
                                                                        background: '#2563eb',
                                                                        color: 'white',
                                                                        fontWeight: 800,
                                                                        display: 'inline-flex',
                                                                        alignItems: 'center',
                                                                        gap: '0.45rem',
                                                                        border: '1px solid #2563eb',
                                                                        boxShadow: '0 4px 10px rgba(37, 99, 235, 0.22)',
                                                                        maxWidth: '100%',
                                                                        overflowWrap: 'anywhere'
                                                                    }}
                                                                    title={`${formatVehicleText(veiculo.veiculo_tipo)} ${veiculo.veiculo_modelo} ${veiculo.veiculo_cor} - ${formatPlate(veiculo.veiculo_placa)}`}
                                                                >
                                                                    <Car size={14} />
                                                                    {formatVehicleText(veiculo.veiculo_tipo)} · {veiculo.veiculo_modelo} · {formatVehicleText(veiculo.veiculo_cor)} · {formatPlate(veiculo.veiculo_placa)}
                                                                </span>
                                                            </div>
                                                        )}
                                                    </div>

                                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', flex: '1 1 200px' }}>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-color)' }}>
                                                            {pessoa?.telefone ? (
                                                                <a
                                                                    href={`https://wa.me/55${pessoa.telefone.replace(/\D/g, '')}`}
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    style={{ fontWeight: 700, color: 'inherit', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '6px' }}
                                                                    className="whatsapp-link"
                                                                    onClick={(e) => e.stopPropagation()}
                                                                >
                                                                    <WhatsappLogo size={16} color="#25D366" weight="fill" />
                                                                    {formatPhone(pessoa.telefone)}
                                                                </a>
                                                            ) : (
                                                                <span style={{ fontWeight: 600 }}>Ñ inf.</span>
                                                            )}
                                                        </div>
                                                        {pessoa?.telefone_pai && (
                                                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', opacity: 0.9 }}>
                                                                <a
                                                                    href={`https://wa.me/55${pessoa.telefone_pai.replace(/\D/g, '')}`}
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    style={{ color: 'inherit', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '6px' }}
                                                                    className="whatsapp-link"
                                                                    onClick={(e) => e.stopPropagation()}
                                                                >
                                                                    <WhatsappLogo size={14} color="#25D366" weight="fill" />
                                                                    Pai ({pessoa.nome_pai?.split(' ')[0]}): {formatPhone(pessoa.telefone_pai)}
                                                                </a>
                                                            </div>
                                                        )}
                                                        {pessoa?.telefone_mae && (
                                                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', opacity: 0.9 }}>
                                                                <a
                                                                    href={`https://wa.me/55${pessoa.telefone_mae.replace(/\D/g, '')}`}
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    style={{ color: 'inherit', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '6px' }}
                                                                    className="whatsapp-link"
                                                                    onClick={(e) => e.stopPropagation()}
                                                                >
                                                                    <WhatsappLogo size={14} color="#25D366" weight="fill" />
                                                                    Mãe ({pessoa.nome_mae?.split(' ')[0]}): {formatPhone(pessoa.telefone_mae)}
                                                                </a>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>

                                                {p.status === 'cancelada' && p.motivo_cancelamento && (
                                                    <div style={{
                                                        display: 'flex',
                                                        flexDirection: 'column',
                                                        gap: '0.35rem',
                                                        padding: '0.75rem 1rem',
                                                        background: 'rgba(239, 68, 68, 0.08)',
                                                        borderRadius: '8px',
                                                        border: '1px solid rgba(239, 68, 68, 0.18)',
                                                        color: 'var(--text-color)',
                                                        fontSize: '0.85rem',
                                                        lineHeight: 1.45
                                                    }}>
                                                        <strong style={{ color: '#ef4444', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                                                            Motivo da desistência
                                                        </strong>
                                                        <span>{p.motivo_cancelamento}</span>
                                                    </div>
                                                )}

                                                {/* Informações de Saúde */}
                                                {(pessoa?.possui_restricao_alimentar || pessoa?.possui_alergia || pessoa?.usa_medicamento_continuo || pessoa?.possui_observacao_saude) && (
                                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', padding: '0.75rem 1rem', background: 'linear-gradient(135deg, rgba(239, 68, 68, 0.04) 0%, rgba(245, 158, 11, 0.04) 100%)', borderRadius: '8px', border: '1px solid rgba(239, 68, 68, 0.1)' }}>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', opacity: 0.7, color: '#ef4444' }}>
                                                            <Heart size={12} />
                                                            Informações de Saúde
                                                        </div>
                                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                                                            {pessoa?.possui_restricao_alimentar === true && (
                                                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 8px', borderRadius: '8px', fontSize: '0.72rem', fontWeight: 600, background: '#f59e0b15', color: '#d97706', border: '1px solid #f59e0b25' }}>
                                                                    <UtensilsCrossed size={11} /> {pessoa.restricao_alimentar || 'Restrição alimentar informada'}
                                                                </span>
                                                            )}
                                                            {pessoa?.possui_alergia === true && (
                                                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 8px', borderRadius: '8px', fontSize: '0.72rem', fontWeight: 600, background: '#ef444415', color: '#dc2626', border: '1px solid #ef444425' }}>
                                                                    <AlertTriangle size={11} /> {pessoa.alergia || 'Alergia informada'}
                                                                </span>
                                                            )}
                                                            {pessoa?.usa_medicamento_continuo === true && (
                                                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 8px', borderRadius: '8px', fontSize: '0.72rem', fontWeight: 600, background: '#6366f115', color: '#4f46e5', border: '1px solid #6366f125' }}>
                                                                    <Pill size={11} /> {pessoa.medicamento_continuo || 'Medicamento informado'}
                                                                </span>
                                                            )}
                                                            {pessoa?.possui_observacao_saude === true && (
                                                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 8px', borderRadius: '8px', fontSize: '0.72rem', fontWeight: 600, background: '#10b98115', color: '#059669', border: '1px solid #10b98125' }}>
                                                                    <Heart size={11} /> {pessoa.observacoes_saude || 'Observação informada'}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                )}

                                                {/* Rodapé do Card / Ação Principal */}
                                                <div className="visita-card-actions" style={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: '0.65rem', marginTop: '0.25rem' }}>
                                                    {!p.is_history && <>
                                                        <button
                                                            type="button"
                                                            onClick={() => setContextParticipantId(p.participacao_id)}
                                                            className="btn-secondary"
                                                            style={{ padding: '0.5rem 1rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', fontSize: '0.85rem', borderRadius: '8px' }}
                                                        >
                                                            <Users size={16} /> <span>Resumo da pessoa</span>
                                                        </button>
                                                        <button
                                                            onClick={() => openVisita(p.id)}
                                                            className="btn-primary visita-detail-btn"
                                                            style={{ padding: '0.5rem 1rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', fontSize: '0.85rem', borderRadius: '8px' }}
                                                        >
                                                            <Edit3 size={16} /> <span>Detalhes da Visita</span>
                                                        </button>
                                                    </>}
                                                    {p.is_history && encontroSelecionado?.ativo && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setCancelamentoParaRestaurar(p as VisitaListItem)}
                                                            className="btn-primary visita-detail-btn"
                                                            style={{ padding: '0.5rem 1rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', fontSize: '0.85rem', borderRadius: '8px' }}
                                                        >
                                                            <RotateCcw size={16} /> <span>Restaurar participação</span>
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    )}
                </>
            )}

            <Modal
                isOpen={!!previewPhoto}
                onClose={() => setPreviewPhoto(null)}
                title={previewPhoto?.nome || 'Foto do encontrista'}
                maxWidth="min(92vw, 900px)"
            >
                {previewPhoto && (
                    <div className="visita-photo-preview">
                        <img src={previewPhoto.url} alt={previewPhoto.nome} />
                    </div>
                )}
            </Modal>

            <PessoaContextDrawer
                participacaoId={contextParticipantId}
                encontroId={encontroSelecionadoId || null}
                onClose={() => setContextParticipantId(null)}
            />

            <ConfirmDialog
                isOpen={!!cancelamentoParaRestaurar}
                title="Restaurar participação"
                message={
                    <>Deseja restaurar a participação de <strong>{cancelamentoParaRestaurar?.participacoes?.pessoas?.nome_completo}</strong>? A pessoa voltará para esta dupla e os dados operacionais preservados serão recuperados.</>
                }
                confirmText="Restaurar participação"
                cancelText="Cancelar"
                onConfirm={handleRestoreParticipation}
                onCancel={() => setCancelamentoParaRestaurar(null)}
                isLoading={isRestaurando}
            />

            <style>{`
                    .hover-primary:hover {
                        color: var(--primary-color) !important;
                    }
                    .whatsapp-link {
                        transition: all 0.2s ease;
                    }
                    .whatsapp-link:hover {
                        color: #25D366 !important;
                        transform: translateX(4px);
                    }
                    .visita-participant-avatar {
                        width: 48px;
                        height: 48px;
                        border-radius: 50%;
                        border: 1px solid var(--border-color);
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        overflow: hidden;
                        font-weight: 700;
                        font-size: 1.2rem;
                        flex-shrink: 0;
                        padding: 0;
                    }
                    .visita-participant-avatar.has-photo {
                        cursor: pointer;
                    }
                    .visita-participant-avatar.has-photo:hover {
                        border-color: var(--primary-color);
                    }
                    .visita-participant-avatar img {
                        width: 100%;
                        height: 100%;
                        object-fit: cover;
                        display: block;
                    }
                    .visita-photo-preview {
                        width: 100%;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                    }
                    .visita-photo-preview img {
                        display: block;
                        max-width: 100%;
                        max-height: calc(100vh - 190px);
                        object-fit: contain;
                        border-radius: 8px;
                        background: var(--secondary-bg);
                    }
                    .visita-card-actions > button {
                        min-width: 0;
                        width: auto;
                        flex: 0 1 auto;
                    }
                    @media (max-width: 520px) {
                        .visita-card-actions {
                            justify-content: stretch !important;
                        }
                        .visita-card-actions > button {
                            flex: 1 1 100%;
                            width: 100%;
                        }
                    }
                `}</style>
        </>
    );
}

