import { Fragment, useState, useEffect, useMemo } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { inscricaoService } from '../../services/inscricaoService';
import { equipeService } from '../../services/equipeService';
import { pessoaService } from '../../services/pessoaService';
import { useEncontros } from '../../contexts/EncontroContext';
import type { InscricaoEnriched } from '../../types/inscricao';
import type { Pessoa, PessoaFormData } from '../../types/pessoa';
import {
  ChevronLeft,
  ChevronRight,
  CheckCircle,
  AlertCircle,
  Users,
  Phone,
  Mail,
  MapPin,
  Pencil,
  Check,
  Loader,
  Car,
  Baby,
  Trash2,
  Download,
  FileSpreadsheet,
  FileText,
  UserPlus,
  Plus,
  Search,
  X,
  UserX,
  Camera,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { exportConfigService } from '../../services/exportConfigService';
import { RecepcaoDadosModal } from '../../components/coordenador/RecepcaoDadosModal';
import { RecreacaoDadosModal } from '../../components/coordenador/RecreacaoDadosModal';
import { recepcaoService } from '../../services/recepcaoService';
import { formatPlate } from '../../utils/plateUtils';
import type { RecreacaoDados } from '../../types/recreacao';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { toast } from 'react-hot-toast';
import { Modal as _Modal } from '../../components/ui/Modal';
import { PessoaForm } from '../../components/pessoa/PessoaForm';
import { useAuth } from '../../hooks/useAuth';
import { useListPosition } from '../../hooks/useListPosition';
import { validatePessoaForConfirmation } from '../../utils/pessoaValidation';
import { PessoaContextDrawer } from '../../components/secretaria/PessoaContextDrawer';
import { EncontreiroFotoModal, type EncontreiroFotoTarget } from '../../components/coordenador/EncontreiroFotoModal';
import { getInitials } from '../../components/equipe/teamMemberCard';
import '../../components/equipe/TeamMemberCard.css';

function formatEndereco(pessoa: Pick<Pessoa, 'endereco' | 'numero' | 'bairro' | 'cidade'>) {
  const rua = [pessoa.endereco, pessoa.numero].filter(Boolean).join(', ');
  return [rua, pessoa.bairro, pessoa.cidade].filter(Boolean).join(' · ');
}

function formatTelefone(tel: string | null | undefined) {
  if (!tel) return '—';
  const d = tel.replace(/\D/g, '');
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return tel;
}

export function ConfirmationTeamDetailPage() {
  const navigate = useNavigate();
  const { equipe_id } = useParams<{ equipe_id: string }>();
  const location = useLocation();
  const { user } = useAuth();

  // O encontroId vem via route state (passado pelo navigate da página de listagem)
  // Caso acesso direto pela URL: busca o encontro ativo como fallback
  const [encontroId, setEncontroId] = useState<string>(
    (location.state as { encontroId?: string } | null)?.encontroId || ''
  );
  const [equipeNome, setEquipeNome] = useState<string>('');
  const [participacoes, setParticipacoes] = useState<InscricaoEnriched[]>([]);
  const [contextParticipantId, setContextParticipantId] = useState<string | null>(null);
  const [isTeamConfirmed, setIsTeamConfirmed] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [editingPessoa, setEditingPessoa] = useState<Pessoa | null>(null);
  const { rememberPosition, getItemProps } = useListPosition(!editingPessoa && !isLoading);
  const [finalizeModal, setFinalizeModal] = useState(false);
  const [isFinalizing, setIsFinalizing] = useState(false);
  const [activeTeamFilter, setActiveTeamFilter] = useState<'all' | 'confirmed' | 'pending'>('all');
  const [recepcaoParticipacaoId, setRecepcaoParticipacaoId] = useState<string | null>(null);
  const [recepcaoParticipanteNome, setRecepcaoParticipanteNome] = useState<string>('');
  const [recreacaoParticipacaoId, setRecreacaoParticipacaoId] = useState<string | null>(null);
  const [recreacaoParticipanteNome, setRecreacaoParticipanteNome] = useState<string>('');
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  // Estados para Adicionar/Remover Integrantes
  const [memberToRemove, setMemberToRemove] = useState<InscricaoEnriched | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [searchPessoa, setSearchPessoa] = useState('');
  const [searchResults, setSearchResults] = useState<(Pessoa & { infoEquipe?: { id: string | null; nome: string } })[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [allInscricoesInEncontro, setAllInscricoesInEncontro] = useState<InscricaoEnriched[]>([]);
  const [showQuickAddPerson, setShowQuickAddPerson] = useState(false);
  const [expandedMemberId, setExpandedMemberId] = useState<string | null>(null);
  const [fotoTarget, setFotoTarget] = useState<EncontreiroFotoTarget | null>(null);
  const [vehicleToRemove, setVehicleToRemove] = useState<{ id: string; nome: string } | null>(null);
  const [isRemovingVehicle, setIsRemovingVehicle] = useState(false);

  const toggleMemberDetails = (memberId: string) => {
    setExpandedMemberId(currentId => currentId === memberId ? null : memberId);
  };

  // Resolve encontroId caso acesso direto pela URL (sem route state), usando o contexto
  const { encontroAtivo } = useEncontros();
  useEffect(() => {
    if (encontroId) return;
    if (encontroAtivo) {
      setEncontroId(encontroAtivo.id);
    }
  }, [encontroId, encontroAtivo]);

  // silent: atualiza os registros sem trocar a lista pelo "Carregando..." (mantém a rolagem).
  const loadData = async ({ silent = false }: { silent?: boolean } = {}) => {
    if (!equipe_id || !encontroId) {
      setIsLoading(false);
      return;
    }
    if (!silent) setIsLoading(true);
    try {
      const [parts, conf, equipe] = await Promise.all([
        inscricaoService.listarPorEquipeEEncontro(equipe_id, encontroId),
        equipeService.obterConfirmacao(equipe_id, encontroId),
        equipeService.buscarPorId(equipe_id),
      ]);

      setParticipacoes(parts);
      setIsTeamConfirmed(!!conf);
      setEquipeNome(equipe?.nome || 'Equipe');
    } catch {
      toast.error('Erro ao carregar dados da equipe.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [equipe_id, encontroId]);

  // ─── Stats locais ──────────────────────────────────────────────
  const teamStats = useMemo(() => {
    const all = participacoes.filter(p => !!p.pessoas);
    const confirmed = all.filter(p => p.dados_confirmados).length;
    return { total: all.length, confirmed, pending: all.length - confirmed };
  }, [participacoes]);

  const allConfirmed = teamStats.total > 0 && teamStats.confirmed === teamStats.total;

  // ─── Lista filtrada ─────────────────────────────────────────────
  const filteredParts = useMemo(() => {
    return participacoes
      .filter((p): p is InscricaoEnriched & { pessoas: Pessoa } => !!p.pessoas)
      .filter(p => {
        if (activeTeamFilter === 'confirmed') return p.dados_confirmados;
        if (activeTeamFilter === 'pending') return !p.dados_confirmados;
        return true;
      })
      .sort((a, b) => {
        if (a.coordenador && !b.coordenador) return -1;
        if (!a.coordenador && b.coordenador) return 1;
        return a.pessoas.nome_completo.localeCompare(b.pessoas.nome_completo);
      });
  }, [participacoes, activeTeamFilter]);

  // Rótulos de grupo exibidos no layout de celular/tablet.
  const memberGroupStats = useMemo(() => {
    const integrantes = filteredParts.filter(p => !p.coordenador);
    return {
      integrantes: integrantes.length,
      pendentes: integrantes.filter(p => !p.dados_confirmados).length,
    };
  }, [filteredParts]);

  // ─── Confirmar integrante individual ────────────────────────────
  const handleConfirmOneMember = async (memberId: string) => {
    const member = participacoes.find(p => p.id === memberId);
    if (!member) return;

    if (member.pessoas) {
      const validation = validatePessoaForConfirmation(member.pessoas);
      if (!validation.isValid) {
        toast.error(
          `Para confirmar, preencha: ${validation.missingFields.join(', ')}`,
          { duration: 5000, icon: '⚠️' }
        );
        return;
      }
    }

    setIsActionLoading(true);
    try {
      await inscricaoService.confirmarDados(memberId);
      toast.success('Integrante confirmado!');

      // Atualiza localmente para não recarregar tudo
      setParticipacoes(prev =>
        prev.map(p => p.id === memberId ? { ...p, dados_confirmados: true } : p)
      );

      // Verifica se agora todos estão confirmados
      const updatedAll = participacoes.map(p => p.id === memberId ? { ...p, dados_confirmados: true } : p);
      const updatedConfirmed = updatedAll.filter(p => !!p.pessoas && p.dados_confirmados).length;
      const updatedTotal = updatedAll.filter(p => !!p.pessoas).length;

      if (updatedTotal > 0 && updatedConfirmed === updatedTotal && !isTeamConfirmed) {
        setFinalizeModal(true);
      }
    } catch {
      toast.error('Erro ao confirmar integrante.');
    } finally {
      setIsActionLoading(false);
    }
  };

  // ─── Salvar edição de pessoa ─────────────────────────────────────
  const handleOpenPessoaEdit = async (pessoaId: string) => {
    setIsActionLoading(true);
    try {
      const pessoa = await pessoaService.buscarPorId(pessoaId);
      rememberPosition(pessoaId);
      setEditingPessoa(pessoa);
    } catch (error) {
      console.error('Erro ao carregar dados completos da pessoa:', error);
      toast.error('Não foi possível carregar os dados completos para edição.');
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleEditSubmit = async (data: PessoaFormData, shouldConfirm: boolean) => {
    if (!editingPessoa?.id) {
      toast.error('Erro: ID do integrante não encontrado.');
      return;
    }
    setIsActionLoading(true);
    try {
      const participacao = participacoes.find(p => p.pessoa_id === editingPessoa.id);

      const updatedPessoa = await pessoaService.atualizar(editingPessoa.id, data);

      // Atualiza dados locais da pessoa
      setParticipacoes(prev => prev.map(p => {
        if (p.pessoa_id !== editingPessoa.id) return p;
        return { ...p, pessoas: { ...p.pessoas, ...updatedPessoa } as Pessoa };
      }));

      if (participacao && shouldConfirm) {
        await inscricaoService.confirmarDados(participacao.id);
        toast.success('Dados salvos e confirmados!');

        // Atualiza confirmação local
        setParticipacoes(prev =>
          prev.map(p => p.id === participacao.id ? { ...p, dados_confirmados: true } : p)
        );

        // Verifica se todos foram confirmados agora
        const updatedAll = participacoes.map(p =>
          p.id === participacao.id ? { ...p, dados_confirmados: true } : p
        );
        const updatedConfirmed = updatedAll.filter(p => !!p.pessoas && p.dados_confirmados).length;
        const updatedTotal = updatedAll.filter(p => !!p.pessoas).length;

        if (updatedTotal > 0 && updatedConfirmed === updatedTotal && !isTeamConfirmed) {
          setFinalizeModal(true);
        }
      } else {
        toast.success('Dados salvos!');
      }

      setEditingPessoa(null);
    } catch (error) {
      console.error('Erro ao salvar:', error);
      toast.error('Erro ao salvar alterações.');
    } finally {
      setIsActionLoading(false);
    }
  };

  // Carrega todas as inscrições do encontro ao abrir modal para checar duplicados
  useEffect(() => {
    if (showAddModal && encontroId) {
      inscricaoService.listarResumoPorEncontro(encontroId)
        .then(setAllInscricoesInEncontro)
        .catch(err => console.error("Erro ao carregar participações:", err));
    }
  }, [showAddModal, encontroId]);

  // Busca debounced de pessoas
  useEffect(() => {
    if (searchPessoa.length < 2) {
      setSearchResults([]);
      return;
    }

    const handler = setTimeout(async () => {
      setIsSearching(true);
      try {
        const { data } = await pessoaService.buscarComPaginacao(searchPessoa, 1, 20);

        // Mapear quem já está no encontro para saber a equipe
        const inscricoesMap = new Map(
          allInscricoesInEncontro.map(i => [
            i.pessoa_id, 
            { id: i.equipe_id, nome: i.equipes?.nome || (i.participante ? 'Participante' : 'Outra equipe') }
          ])
        );

        const enrichedResults = data.map(p => ({
          ...p,
          infoEquipe: inscricoesMap.get(p.id)
        }));

        setSearchResults(enrichedResults);
      } catch (error) {
        console.error("Erro na busca de pessoas:", error);
      } finally {
        setIsSearching(false);
      }
    }, 300);

    return () => clearTimeout(handler);
  }, [searchPessoa, allInscricoesInEncontro]);

  const handleAddMember = async (pessoa: Pessoa) => {
    if (!equipe_id || !encontroId) return;
    setIsActionLoading(true);
    try {
      const payload = {
        encontro_id: encontroId,
        equipe_id: equipe_id,
        pessoa_id: pessoa.id,
        coordenador: false,
        participante: false,
        dados_confirmados: false,
        confirmado_em: null,
        pago_taxa: false
      };
      await inscricaoService.criar(payload);
      toast.success(`${pessoa.nome_completo} adicionado(a) com sucesso!`);
      setShowAddModal(false);
      setSearchPessoa('');
      await loadData({ silent: true });
    } catch (error) {
      console.error(error);
      toast.error('Erro ao adicionar integrante.');
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleRemoveVehicle = async () => {
    if (!vehicleToRemove) return;
    setIsRemovingVehicle(true);
    try {
      await recepcaoService.excluir(vehicleToRemove.id);
      toast.success('Veículo removido!');
      setVehicleToRemove(null);
      await loadData({ silent: true });
    } catch {
      toast.error('Erro ao remover veículo');
    } finally {
      setIsRemovingVehicle(false);
    }
  };

  const handleRemoveMember = async () => {
    if (!memberToRemove) return;
    setIsActionLoading(true);
    try {
      await inscricaoService.desvincularDoEncontro(memberToRemove.id);
      toast.success(`${memberToRemove.pessoas?.nome_completo} removido(a) do encontro.`);
      setMemberToRemove(null);
      await loadData({ silent: true });
    } catch {
      toast.error('Erro ao remover integrante.');
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleQuickAddPerson = async (formData: PessoaFormData) => {
    if (!equipe_id || !encontroId) return;
    setIsActionLoading(true);
    try {
      const newPerson = await pessoaService.criar(formData);
      const payload = {
        encontro_id: encontroId,
        equipe_id: equipe_id,
        pessoa_id: newPerson.id,
        coordenador: false,
        participante: false,
        dados_confirmados: false,
        confirmado_em: null,
        pago_taxa: false
      };
      await inscricaoService.criar(payload);
      toast.success(`${newPerson.nome_completo} cadastrado(a) e adicionado(a) com sucesso!`);
      setShowQuickAddPerson(false);
      setShowAddModal(false);
      setSearchPessoa('');
      await loadData({ silent: true });
    } catch (error) {
      console.error(error);
      toast.error('Erro ao cadastrar e adicionar pessoa.');
    } finally {
      setIsActionLoading(false);
    }
  };

  // ─── Finalizar equipe ────────────────────────────────────────────
  const handleFinalizeTeam = async () => {
    if (!equipe_id || !encontroId || !user?.id) return;
    setIsFinalizing(true);
    try {
      await equipeService.confirmarEquipe(equipe_id, encontroId, user.id);
      toast.success(`Equipe ${equipeNome} finalizada com sucesso!`);
      setIsTeamConfirmed(true);
      setFinalizeModal(false);
    } catch (error) {
      console.error('Erro ao finalizar equipe:', error);
      toast.error('Erro ao finalizar equipe.');
    } finally {
      setIsFinalizing(false);
    }
  };

  // ─── Exportação ──────────────────────────────────────────────────
  const getExportData = () => {
    return filteredParts.map((p, index) => {
      return {
        '#': index + 1,
        'Nome Completo': p.pessoas.nome_completo,
        'Função': p.coordenador ? 'Coordenador' : 'Integrante',
        'Nascimento': p.pessoas.data_nascimento ? new Date(p.pessoas.data_nascimento).toLocaleDateString('pt-BR') : '—',
        'Email': p.pessoas.email || '—',
        'Telefone': formatTelefone(p.pessoas.telefone),
        'Endereço': p.pessoas.endereco || '—',
        'Número': p.pessoas.numero || '—',
        'Bairro': p.pessoas.bairro || '—',
        'Cidade': p.pessoas.cidade || '—',
        'CEP': p.pessoas.cep || '—'
      };
    });
  };

  const handleExportPDF = async () => {
    if (!encontroId) return;
    setIsExporting(true);
    try {
      const config = await exportConfigService.obter(encontroId);
      const data = getExportData();
      const doc = new jsPDF('l', 'mm', 'a4');

      if (config?.imagem_esq_base64) doc.addImage(config.imagem_esq_base64, 'PNG', 10, 5, 20, 20);
      if (config?.imagem_dir_base64) doc.addImage(config.imagem_dir_base64, 'PNG', 265, 5, 20, 20);

      doc.setFontSize(16);
      doc.setTextColor(40);
      doc.text(config?.titulo || 'Sistema EJC', 148, 12, { align: 'center' });
      doc.setFontSize(10);
      doc.text(config?.subtitulo || 'Relatório de Equipe', 148, 18, { align: 'center' });
      
      doc.setFontSize(12);
      doc.text(`Equipe: ${equipeNome}`, 14, 30);
      doc.setFontSize(10);
      doc.text(`Encontro: ${encontroAtivo?.nome || '—'}`, 14, 36);

      autoTable(doc, {
        head: [['#', 'Nome Completo', 'Função', 'Nasc.', 'Email', 'Telefone', 'Endereço', 'Nº', 'Bairro', 'Cidade', 'CEP']],
        body: data.map(d => [
          d['#'], 
          d['Nome Completo'], 
          d['Função'],
          d['Nascimento'], 
          d['Email'],
          d['Telefone'], 
          d['Endereço'], 
          d['Número'],
          d['Bairro'], 
          d['Cidade'],
          d['CEP']
        ]),
        startY: 42,
        styles: { fontSize: 6.5, cellPadding: 1.2 },
        columnStyles: {
          1: { cellWidth: 40 }, // Nome
          2: { cellWidth: 18 }, // Função
          4: { cellWidth: 32 }, // Email
          6: { cellWidth: 42 }, // Endereço
          7: { cellWidth: 10 }, // Número
          8: { cellWidth: 28 }, // Bairro
          9: { cellWidth: 28 }, // Cidade
          10: { cellWidth: 20 }, // CEP
        }
      });

      doc.save(`equipe_${equipeNome.toLowerCase().replace(/\s+/g, '_')}.pdf`);
      setShowExportMenu(false);
    } catch (error) {
      console.error('Erro PDF:', error);
      toast.error('Erro ao gerar PDF.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportExcel = async () => {
    setIsExporting(true);
    try {
      const data = getExportData();
      const worksheet = XLSX.utils.json_to_sheet(data);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Integrantes');
      
      // Auto-ajuste de colunas
      const maxWidths = Object.keys(data[0] || {}).map(key => {
        return Math.max(
          key.length,
          ...data.map(row => String(row[key as keyof typeof row]).length)
        );
      });
      worksheet['!cols'] = maxWidths.map(w => ({ wch: w + 2 }));

      XLSX.writeFile(workbook, `equipe_${equipeNome.toLowerCase().replace(/\s+/g, '_')}.xlsx`);
      setShowExportMenu(false);
    } catch (error) {
      console.error('Erro Excel:', error);
      toast.error('Erro ao gerar planilha.');
    } finally {
      setIsExporting(false);
    }
  };

  // ─── Tela de edição ─────────────────────────────────────────────
  if (editingPessoa) {
    return (
      <div className="fade-in">
        <div className="page-header" style={{ marginBottom: '1.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <button onClick={() => setEditingPessoa(null)} className="icon-btn" aria-label="Voltar">
              <ChevronLeft size={20} />
            </button>
            <div>
              <p style={{ margin: 0, fontSize: '0.8rem', opacity: 0.55, fontWeight: 600, textTransform: 'uppercase' }}>Editando Integrante</p>
              <h1 className="page-title text-gradient" style={{ margin: 0, fontSize: '1.5rem' }}>{editingPessoa.nome_completo}</h1>
            </div>
          </div>
        </div>
        <div className="card shadow-sm animate-fade-in">
          <PessoaForm
            initialData={editingPessoa}
            onSubmit={handleEditSubmit}
            onCancel={() => setEditingPessoa(null)}
            isLoading={isActionLoading}
            isConfirmationContext={true}
            hideConfirmAction={false}
          />
        </div>
      </div>
    );
  }

  // ─── Tela de detalhe da equipe ───────────────────────────────────
  return (
    <div className="fade-in">
      {/* Cabeçalho */}
      <div className="page-header secretaria-team-detail-header" style={{ marginBottom: '1.5rem' }}>
        <div className="secretaria-team-detail-header__title" style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <button
            onClick={() => navigate('/secretaria/confirmacoes', { state: { encontroId } })}
            className="icon-btn"
            aria-label="Voltar"
          >
            <ChevronLeft size={20} />
          </button>
          <div>
            <p style={{ margin: 0, fontSize: '0.8rem', opacity: 0.55, fontWeight: 600, textTransform: 'uppercase' }}>Equipe</p>
            <h1 className="page-title text-gradient" style={{ margin: 0, fontSize: '1.75rem' }}>
              {isLoading ? 'Carregando...' : equipeNome}
            </h1>
          </div>
        </div>

        {!isLoading && !isTeamConfirmed && (
          <div className="secretaria-team-detail-header__actions" style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
            {/* Menu de Exportação Moderno */}
            <div className="secretaria-team-detail-header__export" style={{ position: 'relative' }}>
              <button
                onClick={() => setShowExportMenu(!showExportMenu)}
                className="btn-primary"
                style={{ 
                  fontSize: '0.875rem', 
                  padding: '0.6rem 1.25rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  borderRadius: '12px',
                  background: 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)',
                  border: 'none',
                  boxShadow: '0 4px 12px rgba(37, 99, 235, 0.25)',
                  transition: 'all 0.2s ease',
                  fontWeight: 600
                }}
                disabled={filteredParts.length === 0 || isExporting}
                onMouseEnter={e => e.currentTarget.style.transform = 'translateY(-1px)'}
                onMouseLeave={e => e.currentTarget.style.transform = 'translateY(0)'}
              >
                {isExporting ? <Loader size={18} className="animate-spin" /> : <Download size={18} />}
                <span>Exportar</span>
              </button>

              {showExportMenu && (
                <>
                  <div 
                    style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 100 }} 
                    onClick={() => setShowExportMenu(false)} 
                  />
                  <div className="secretaria-team-export-menu" style={{
                    position: 'absolute',
                    top: 'calc(100% + 8px)',
                    right: 0,
                    backgroundColor: 'rgba(30, 41, 59, 0.95)',
                    backdropFilter: 'blur(10px)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: '16px',
                    boxShadow: '0 20px 40px rgba(0,0,0,0.4)',
                    padding: '0.75rem',
                    minWidth: '260px',
                    zIndex: 101,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    justifyContent: 'flex-start',
                    gap: '4px',
                    animation: 'slideUp 0.2s ease-out'
                  }}>
                    <div style={{ 
                      fontSize: '0.65rem', 
                      fontWeight: 800, 
                      color: 'rgba(255,255,255,0.4)', 
                      padding: '0.5rem 0.75rem', 
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}>
                      Exportar Como
                    </div>

                    <button
                      onClick={handleExportPDF}
                      disabled={isExporting}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '12px',
                        padding: '0.75rem',
                        borderRadius: '12px',
                        border: 'none',
                        background: 'transparent',
                        color: '#fff',
                        cursor: 'pointer',
                        textAlign: 'left',
                        transition: 'all 0.2s',
                        width: '100%'
                      }}
                      onMouseEnter={e => e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.05)'}
                      onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
                    >
                      <div style={{ 
                        width: '40px', height: '40px', borderRadius: '10px', 
                        backgroundColor: 'rgba(239, 68, 68, 0.15)', color: '#ef4444',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        flexShrink: 0
                      }}>
                        <FileText size={20} />
                      </div>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>PDF</div>
                        <div style={{ fontSize: '0.75rem', opacity: 0.5 }}>Documento formatado</div>
                      </div>
                    </button>

                    <button
                      onClick={handleExportExcel}
                      disabled={isExporting}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'flex-start',
                        gap: '12px',
                        padding: '0.75rem',
                        borderRadius: '12px',
                        border: 'none',
                        background: 'transparent',
                        color: '#fff',
                        cursor: 'pointer',
                        textAlign: 'left',
                        transition: 'all 0.2s',
                        width: '100%'
                      }}
                      onMouseEnter={e => e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.05)'}
                      onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
                    >
                      <div style={{ 
                        width: '40px', height: '40px', borderRadius: '10px', 
                        backgroundColor: 'rgba(16, 185, 129, 0.15)', color: '#10b981',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        flexShrink: 0
                      }}>
                        <FileSpreadsheet size={20} />
                      </div>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Excel</div>
                        <div style={{ fontSize: '0.75rem', opacity: 0.5 }}>Planilha editável</div>
                      </div>
                    </button>
                  </div>
                </>
              )}
            </div>

            <button
              onClick={() => {
                if (!allConfirmed) {
                  toast.error('Todos os integrantes devem ser confirmados individualmente antes da finalização.');
                  return;
                }
                setFinalizeModal(true);
              }}
              disabled={isActionLoading}
              className="btn-primary flex items-center gap-2"
              style={{
                fontSize: '0.85rem',
                padding: '0.5rem 1rem',
                backgroundColor: allConfirmed ? '#10b981' : '#cbd5e1',
                borderColor: allConfirmed ? '#10b981' : '#cbd5e1',
                cursor: allConfirmed ? 'pointer' : 'not-allowed'
              }}
            >
              {isActionLoading ? <Loader className="animate-spin" size={16} /> : <CheckCircle size={16} />}
              <span>Finalizar Equipe</span>
            </button>
          </div>
        )}

        {!isLoading && isTeamConfirmed && (
          <div className="secretaria-team-detail-header__actions" style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
            {/* Menu de Exportação Moderno */}
            <div className="secretaria-team-detail-header__export" style={{ position: 'relative' }}>
              <button
                onClick={() => setShowExportMenu(!showExportMenu)}
                className="btn-primary"
                style={{ 
                  fontSize: '0.875rem', 
                  padding: '0.6rem 1.25rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  borderRadius: '12px',
                  background: 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)',
                  border: 'none',
                  boxShadow: '0 4px 12px rgba(37, 99, 235, 0.25)',
                  transition: 'all 0.2s ease',
                  fontWeight: 600
                }}
                disabled={filteredParts.length === 0 || isExporting}
                onMouseEnter={e => e.currentTarget.style.transform = 'translateY(-1px)'}
                onMouseLeave={e => e.currentTarget.style.transform = 'translateY(0)'}
              >
                {isExporting ? <Loader size={18} className="animate-spin" /> : <Download size={18} />}
                <span>Exportar</span>
              </button>

              {showExportMenu && (
                <>
                  <div 
                    style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 100 }} 
                    onClick={() => setShowExportMenu(false)} 
                  />
                  <div className="secretaria-team-export-menu" style={{
                    position: 'absolute',
                    top: 'calc(100% + 8px)',
                    right: 0,
                    backgroundColor: 'rgba(30, 41, 59, 0.95)',
                    backdropFilter: 'blur(10px)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: '16px',
                    boxShadow: '0 20px 40px rgba(0,0,0,0.4)',
                    padding: '0.75rem',
                    minWidth: '260px',
                    zIndex: 101,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px',
                    animation: 'slideUp 0.2s ease-out'
                  }}>
                    <div style={{ 
                      fontSize: '0.65rem', 
                      fontWeight: 800, 
                      color: 'rgba(255,255,255,0.4)', 
                      padding: '0.5rem 0.75rem', 
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}>
                      Exportar Como
                    </div>

                    <button
                      onClick={handleExportPDF}
                      disabled={isExporting}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '12px',
                        padding: '0.75rem',
                        borderRadius: '12px',
                        border: 'none',
                        background: 'transparent',
                        color: '#fff',
                        cursor: 'pointer',
                        textAlign: 'left',
                        transition: 'all 0.2s',
                        width: '100%'
                      }}
                      onMouseEnter={e => e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.05)'}
                      onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
                    >
                      <div style={{ 
                        width: '40px', height: '40px', borderRadius: '10px', 
                        backgroundColor: 'rgba(239, 68, 68, 0.15)', color: '#ef4444',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        flexShrink: 0
                      }}>
                        <FileText size={20} />
                      </div>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>PDF</div>
                        <div style={{ fontSize: '0.75rem', opacity: 0.5 }}>Documento formatado</div>
                      </div>
                    </button>

                    <button
                      onClick={handleExportExcel}
                      disabled={isExporting}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '12px',
                        padding: '0.75rem',
                        borderRadius: '12px',
                        border: 'none',
                        background: 'transparent',
                        color: '#fff',
                        cursor: 'pointer',
                        textAlign: 'left',
                        transition: 'all 0.2s',
                        width: '100%'
                      }}
                      onMouseEnter={e => e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.05)'}
                      onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
                    >
                      <div style={{ 
                        width: '40px', height: '40px', borderRadius: '10px', 
                        backgroundColor: 'rgba(16, 185, 129, 0.15)', color: '#10b981',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        flexShrink: 0
                      }}>
                        <FileSpreadsheet size={20} />
                      </div>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Excel</div>
                        <div style={{ fontSize: '0.75rem', opacity: 0.5 }}>Planilha editável</div>
                      </div>
                    </button>
                  </div>
                </>
              )}
            </div>

            <span className="secretaria-team-detail-header__status" style={{
              padding: '0.4rem 1rem', borderRadius: '20px', fontSize: '0.8rem', fontWeight: 700,
              backgroundColor: 'rgba(16, 185, 129, 0.1)', color: '#10b981', border: '1px solid rgba(16, 185, 129, 0.2)'
            }}>
              ✓ FINALIZADA
            </span>
          </div>
        )}
      </div>

      {/* Stats da equipe */}
      {!isLoading && (
        <>
          <div className="secretaria-team-stats" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '1rem', marginBottom: '1rem' }}>
            {/* Total */}
            <div
              onClick={() => setActiveTeamFilter('all')}
              className="card secretaria-team-stat-card"
              style={{
                padding: '1rem 1.25rem', display: 'flex', alignItems: 'center', gap: '0.75rem', cursor: 'pointer',
                border: activeTeamFilter === 'all' ? '2px solid var(--primary-color)' : '1px solid var(--border-color)',
                transform: activeTeamFilter === 'all' ? 'translateY(-2px)' : 'none',
                transition: 'all 0.2s', position: 'relative'
              }}
            >
            <div className="secretaria-team-stat-card__icon" style={{ width: '40px', height: '40px', borderRadius: '10px', backgroundColor: 'rgba(37, 99, 235, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--primary-color)' }}>
              <Users size={20} />
            </div>
            <div className="secretaria-team-stat-card__content" style={{ flex: 1 }}>
              <div style={{ fontSize: '1.5rem', fontWeight: 700, lineHeight: 1 }}>{teamStats.total}</div>
              <div style={{ fontSize: '0.75rem', opacity: 0.5, fontWeight: 600, textTransform: 'uppercase' }}>Total</div>
            </div>
            <div className="secretaria-team-stat-card__filter" style={{ display: 'flex', alignItems: 'center', gap: '0.2rem', color: 'var(--primary-color)', fontSize: '0.65rem', fontWeight: 700, opacity: 0.7 }}>
              <span>FILTRAR</span><ChevronRight size={10} />
            </div>
            </div>

            {/* Confirmados */}
            <div
            onClick={() => setActiveTeamFilter('confirmed')}
            className="card secretaria-team-stat-card"
            style={{
              padding: '1rem 1.25rem', display: 'flex', alignItems: 'center', gap: '0.75rem', cursor: 'pointer',
              border: activeTeamFilter === 'confirmed' ? '2px solid #10b981' : '1px solid var(--border-color)',
              transform: activeTeamFilter === 'confirmed' ? 'translateY(-2px)' : 'none',
              transition: 'all 0.2s', position: 'relative'
            }}
          >
            <div className="secretaria-team-stat-card__icon" style={{ width: '40px', height: '40px', borderRadius: '10px', backgroundColor: 'rgba(16, 185, 129, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#10b981' }}>
              <CheckCircle size={20} />
            </div>
            <div className="secretaria-team-stat-card__content" style={{ flex: 1 }}>
              <div style={{ fontSize: '1.5rem', fontWeight: 700, lineHeight: 1 }}>{teamStats.confirmed}</div>
              <div style={{ fontSize: '0.75rem', opacity: 0.5, fontWeight: 600, textTransform: 'uppercase' }}>Confirmados</div>
            </div>
            <div className="secretaria-team-stat-card__filter" style={{ display: 'flex', alignItems: 'center', gap: '0.2rem', color: '#10b981', fontSize: '0.65rem', fontWeight: 700, opacity: 0.7 }}>
              <span>FILTRAR</span><ChevronRight size={10} />
            </div>
            </div>

            {/* Pendentes */}
            <div
            onClick={() => setActiveTeamFilter('pending')}
            className="card secretaria-team-stat-card"
            style={{
              padding: '1rem 1.25rem', display: 'flex', alignItems: 'center', gap: '0.75rem', cursor: 'pointer',
              border: activeTeamFilter === 'pending' ? '2px solid #f59e0b' : '1px solid var(--border-color)',
              transform: activeTeamFilter === 'pending' ? 'translateY(-2px)' : 'none',
              transition: 'all 0.2s', position: 'relative'
            }}
          >
            <div className="secretaria-team-stat-card__icon" style={{ width: '40px', height: '40px', borderRadius: '10px', backgroundColor: 'rgba(245, 158, 11, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#f59e0b' }}>
              <AlertCircle size={20} />
            </div>
            <div className="secretaria-team-stat-card__content" style={{ flex: 1 }}>
              <div style={{ fontSize: '1.5rem', fontWeight: 700, lineHeight: 1 }}>{teamStats.pending}</div>
              <div style={{ fontSize: '0.75rem', opacity: 0.5, fontWeight: 600, textTransform: 'uppercase' }}>Pendentes</div>
            </div>
            <div className="secretaria-team-stat-card__filter" style={{ display: 'flex', alignItems: 'center', gap: '0.2rem', color: '#f59e0b', fontSize: '0.65rem', fontWeight: 700, opacity: 0.7 }}>
              <span>FILTRAR</span><ChevronRight size={10} />
            </div>
            </div>
          </div>

          <div className="secretaria-team-add-member-action">
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="btn-secondary flex items-center gap-2"
            >
              <UserPlus size={17} />
              <span>Adicionar Integrante</span>
            </button>
          </div>
        </>
      )}

      {/* Lista de integrantes */}
      {isLoading ? (
        <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.75rem', padding: '2.5rem', opacity: 0.6 }}>
          <Loader className="animate-spin" size={20} />
          <span>Carregando integrantes...</span>
        </div>
      ) : (
        <div className="secretaria-team-member-list">
          {filteredParts.length === 0 ? (
            <div className="card empty-state">
              <Users size={48} style={{ opacity: 0.2, marginBottom: '1rem' }} />
              <p>Nenhum integrante encontrado.</p>
            </div>
          ) : (
            filteredParts.map((p, index) => {
              const isExpanded = expandedMemberId === p.id;
              const previous = filteredParts[index - 1];
              const showCoordinationLabel = p.coordenador && index === 0;
              const showMembersLabel = !p.coordenador && (!previous || previous.coordenador);

              return (
              <Fragment key={p.id}>
              {showCoordinationLabel && (
                <div className="secretaria-team-member-group-label">
                  <span>Coordenação</span>
                </div>
              )}
              {showMembersLabel && (
                <div className="secretaria-team-member-group-label">
                  <span>Integrantes ({memberGroupStats.integrantes})</span>
                  {memberGroupStats.pendentes > 0 && (
                    <small>
                      {memberGroupStats.pendentes} {memberGroupStats.pendentes === 1 ? 'pendente' : 'pendentes'}
                    </small>
                  )}
                </div>
              )}
              <div
                {...getItemProps(p.pessoas.id)}
                className={`card animate-fade-in secretaria-team-member-card${isExpanded ? ' secretaria-team-member-card--expanded' : ''}${p.dados_confirmados ? '' : ' secretaria-team-member-card--pending'}`}
                style={{
                  padding: '1.25rem',
                  borderLeft: p.coordenador ? '4px solid #f59e0b' : '1px solid var(--border-color)'
                }}
              >
                <div
                  className="secretaria-team-member-card__header"
                  onClick={() => toggleMemberDetails(p.id)}
                  role="button"
                  tabIndex={0}
                  aria-expanded={isExpanded}
                  onKeyDown={event => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      toggleMemberDetails(p.id);
                    }
                  }}
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}
                >
                  <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flex: 1, minWidth: 0 }}>
                    {/* A autorização definitiva fica na RPC definir_foto_encontreiro. */}
                    <button
                      type="button"
                      className={`secretaria-team-member-photo secretaria-team-member-photo--${p.coordenador ? 'coordenacao' : 'integrante'}${p.foto_url ? '' : ' is-empty'}`}
                      onClick={event => {
                        event.stopPropagation();
                        setFotoTarget({
                          id: p.id,
                          nome: p.pessoas.nome_completo,
                          foto_url: p.foto_url ?? null,
                          foto_posicao_y: p.foto_posicao_y ?? null,
                        });
                      }}
                      onKeyDown={event => event.stopPropagation()}
                      title={p.foto_url ? 'Alterar foto' : 'Adicionar foto'}
                      aria-label={`${p.foto_url ? 'Alterar' : 'Adicionar'} foto de ${p.pessoas.nome_completo}`}
                    >
                      {p.foto_url ? (
                        <img
                          src={p.foto_url}
                          alt=""
                          loading="lazy"
                          style={{ objectPosition: `center ${p.foto_posicao_y ?? 50}%` }}
                        />
                      ) : (
                        <span className="secretaria-team-member-photo__initials">{getInitials(p.pessoas.nome_completo)}</span>
                      )}
                      <span className="secretaria-team-member-photo__badge" aria-hidden="true"><Camera size={10} /></span>
                    </button>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>{p.pessoas.nome_completo}</h3>
                        {p.coordenador && (
                          <span className="badge secretaria-team-member-card__coordinator-badge" style={{ fontSize: '0.6rem', backgroundColor: 'rgba(245, 158, 11, 0.1)', color: '#f59e0b', fontWeight: 800 }}>COORDENADOR</span>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: '1rem', marginTop: '0.25rem', fontSize: '0.85rem', opacity: 0.7, flexWrap: 'wrap', minWidth: 0 }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          <Phone size={14} style={{ flexShrink: 0 }} /> {formatTelefone(p.pessoas.telefone)}
                        </span>
                        {(() => {
                          const endereco = formatEndereco(p.pessoas);
                          if (!p.pessoas.email && !endereco) {
                            return (
                              <span className="secretaria-team-member-card__contact-extra is-missing">
                                E-mail e endereço ainda não informados
                              </span>
                            );
                          }
                          return (
                            <>
                              {p.pessoas.email && (
                                <span className="secretaria-team-member-card__contact-extra" title={p.pessoas.email}>
                                  <Mail size={14} /> {p.pessoas.email}
                                </span>
                              )}
                              {endereco && (
                                <span className="secretaria-team-member-card__contact-extra secretaria-team-member-card__contact-extra--address" title={endereco}>
                                  <MapPin size={14} />
                                  <span className="secretaria-team-member-card__address-label">{endereco}</span>
                                </span>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    </div>
                  </div>

                  <div
                    className="secretaria-team-member-card__actions"
                    onClick={event => event.stopPropagation()}
                    onKeyDown={event => event.stopPropagation()}
                    style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}
                  >
                    {p.dados_confirmados ? (
                      <span className="secretaria-team-member-card__confirmed-badge">
                        <Check size={16} aria-hidden="true" />
                        Confirmado
                      </span>
                    ) : (
                      <>
                      <span className="secretaria-team-member-card__pending-badge">
                        <AlertCircle size={16} aria-hidden="true" />
                        Pendente
                      </span>
                      <button
                        onClick={() => handleConfirmOneMember(p.id)}
                        disabled={isActionLoading}
                        className="btn-icon secretaria-team-member-card__confirm-action"
                        style={{
                          backgroundColor: 'rgba(255, 255, 255, 0.03)', color: 'var(--text-color)',
                          border: '1px solid var(--border-color)', opacity: 0.8,
                          height: '32px', padding: '0 0.65rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem'
                        }}
                        title="Confirmar dados do integrante"
                      >
                        <Check size={18} style={{ flexShrink: 0 }} />
                        <span>Confirmar dados</span>
                      </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setContextParticipantId(p.id)}
                      className="btn-secondary secretaria-team-member-card__summary-action"
                      title="Ver resumo da pessoa"
                    >
                      <FileText size={16} />
                      <span>Ver resumo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMemberToRemove(p)}
                      disabled={isActionLoading}
                      className="secretaria-team-member-card__desktop-action secretaria-team-member-card__desktop-action--remove"
                      title="Desvincular integrante"
                    >
                      <UserX size={16} />
                      <span>Desvincular</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleOpenPessoaEdit(p.pessoas.id)}
                      disabled={isActionLoading}
                      className="secretaria-team-member-card__desktop-action secretaria-team-member-card__desktop-action--edit"
                      title="Editar dados do integrante"
                    >
                      <Pencil size={16} />
                      <span>Editar integrante</span>
                    </button>
                    <button
                      type="button"
                      className="btn-icon secretaria-team-member-card__toggle"
                      onClick={() => toggleMemberDetails(p.id)}
                      aria-label={isExpanded ? 'Ocultar detalhes do integrante' : 'Exibir detalhes do integrante'}
                      aria-expanded={isExpanded}
                    >
                      <span className="secretaria-team-member-card__toggle-label">
                        {isExpanded ? 'Menos detalhes' : 'Mais detalhes'}
                      </span>
                      <span className="secretaria-team-member-card__chevron" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="secretaria-team-member-card__details">
                  <div className="secretaria-team-member-card__contact-details">
                    {p.pessoas.email && (
                      <span title={p.pessoas.email}>
                        <Mail size={14} /> {p.pessoas.email}
                      </span>
                    )}
                    <span>
                      <MapPin size={14} />
                      {[p.pessoas.endereco, p.pessoas.numero, p.pessoas.bairro, p.pessoas.cidade].filter(Boolean).join(', ') || 'Endereço não informado'}
                    </span>
                  </div>

                  <div className="secretaria-team-member-card__mobile-actions">
                    <button
                      type="button"
                      onClick={() => setMemberToRemove(p)}
                      disabled={isActionLoading}
                      className="btn-secondary secretaria-team-member-card__remove-action"
                    >
                      <UserX size={16} />
                      Desvincular
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleOpenPessoaEdit(p.pessoas.id)}
                      disabled={isActionLoading}
                      className="btn-secondary secretaria-team-member-card__edit-action"
                    >
                      <Pencil size={16} />
                      Editar integrante
                    </button>
                    <button
                      type="button"
                      onClick={() => setContextParticipantId(p.id)}
                      className="btn-secondary secretaria-team-member-card__summary-inline"
                    >
                      <FileText size={16} />
                      Ver resumo
                    </button>
                  </div>

                {/* Recepção e Recreação */}
                {(() => {
                  const recepcao = p.recepcao_dados;
                  const criancas = [...(p.recreacao_dados || []), ...(p.recreacao_dados_secundario || [])];
                  const openRecepcao = () => {
                    setRecepcaoParticipacaoId(p.id);
                    setRecepcaoParticipanteNome(p.pessoas.nome_completo || '');
                  };
                  const openRecreacao = () => {
                    setRecreacaoParticipacaoId(p.id);
                    setRecreacaoParticipanteNome(p.pessoas.nome_completo || '');
                  };

                  return (
                    <div className="secretaria-team-member-card__sections secretaria-team-member-card__sections--inline-actions">
                      <div className={`secretaria-member-panel${recepcao ? '' : ' is-empty'}`}>
                        <span className="secretaria-member-panel__icon" aria-hidden="true"><Car size={18} /></span>
                        <div className="secretaria-member-panel__body">
                          <strong>Recepção</strong>
                          {recepcao ? (
                            <span>
                              {recepcao.veiculo_tipo === 'moto' ? 'Moto' : 'Carro'} · {[recepcao.veiculo_modelo, recepcao.veiculo_cor].filter(Boolean).join(' ')}
                              {recepcao.veiculo_placa ? ` · ${formatPlate(recepcao.veiculo_placa)}` : ''}
                            </span>
                          ) : (
                            <span>Não cadastrado</span>
                          )}
                        </div>
                        <div className="secretaria-member-panel__actions">
                          {recepcao && (
                            <button
                              type="button"
                              className="secretaria-member-panel__icon-action"
                              onClick={() => setVehicleToRemove({ id: recepcao.id, nome: p.pessoas.nome_completo })}
                              title="Remover veículo"
                              aria-label={`Remover veículo de ${p.pessoas.nome_completo}`}
                            >
                              <Trash2 size={15} />
                              <span className="secretaria-member-panel__label">Excluir</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className={`secretaria-member-panel__action${recepcao ? '' : ' is-add'}`}
                            onClick={openRecepcao}
                            title={recepcao ? 'Editar recepção' : 'Cadastrar recepção'}
                          >
                            {recepcao ? <Pencil size={14} /> : <Plus size={14} />}
                            <span className="secretaria-member-panel__label">{recepcao ? 'Editar' : 'Cadastrar'}</span>
                          </button>
                        </div>
                      </div>

                      <div className={`secretaria-member-panel${criancas.length > 0 ? '' : ' is-empty'}`}>
                        <span className="secretaria-member-panel__icon" aria-hidden="true"><Baby size={18} /></span>
                        <div className="secretaria-member-panel__body">
                          <strong>
                            Recreação
                            {criancas.length > 0 && ` · ${criancas.length} ${criancas.length === 1 ? 'criança' : 'crianças'}`}
                          </strong>
                          <span>
                            {criancas.length > 0
                              ? criancas.map((c: RecreacaoDados) => `${c.nome_crianca}, ${c.idade} ${c.idade === 1 ? 'ano' : 'anos'}`).join(' · ')
                              : 'Não cadastrado'}
                          </span>
                        </div>
                        <div className="secretaria-member-panel__actions">
                          <button
                            type="button"
                            className={`secretaria-member-panel__action${criancas.length > 0 ? '' : ' is-add'}`}
                            onClick={openRecreacao}
                            title={criancas.length > 0 ? 'Editar recreação' : 'Cadastrar recreação'}
                          >
                            {criancas.length > 0 ? <Pencil size={14} /> : <Plus size={14} />}
                            <span className="secretaria-member-panel__label">{criancas.length > 0 ? 'Editar' : 'Cadastrar'}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })()}
                </div>
              </div>
              </Fragment>
              );
            })
          )}
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="secretaria-team-member-add-bottom"
          >
            <Plus size={17} />
            <span>Adicionar integrante</span>
          </button>
        </div>
      )}

      {/* Modal de finalização da equipe */}
      <ConfirmDialog
        isOpen={finalizeModal}
        title="Finalizar Confirmação da Equipe"
        message={`Todos os integrantes da equipe "${equipeNome}" foram confirmados! Deseja finalizar a confirmação desta equipe agora?`}
        onConfirm={handleFinalizeTeam}
        onCancel={() => setFinalizeModal(false)}
        confirmText="Finalizar Equipe"
        isLoading={isFinalizing}
      />

      <RecepcaoDadosModal
        isOpen={!!recepcaoParticipacaoId}
        onClose={() => {
          setRecepcaoParticipacaoId(null);
          loadData({ silent: true });
        }}
        participacaoId={recepcaoParticipacaoId || ''}
        participanteNome={recepcaoParticipanteNome}
        equipeNome={equipeNome}
      />

      <RecreacaoDadosModal
        isOpen={!!recreacaoParticipacaoId}
        onClose={() => {
          setRecreacaoParticipacaoId(null);
          loadData({ silent: true });
        }}
        participacaoId={recreacaoParticipacaoId || ''}
        participanteNome={recreacaoParticipanteNome}
        encontroId={encontroId}
      />
      <PessoaContextDrawer
        participacaoId={contextParticipantId}
        encontroId={encontroId || null}
        onClose={() => setContextParticipantId(null)}
      />
      <EncontreiroFotoModal
        target={fotoTarget}
        onClose={() => setFotoTarget(null)}
        onChange={(participacaoId, foto) => {
          setParticipacoes(current => current.map(participacao => (
            participacao.id === participacaoId ? { ...participacao, ...foto } : participacao
          )));
          setFotoTarget(current => (current?.id === participacaoId ? { ...current, ...foto } : current));
        }}
      />
      <ConfirmDialog
        isOpen={!!vehicleToRemove}
        title="Remover veículo"
        message={
          <>
            Deseja remover o veículo de <strong style={{ color: 'var(--text-color)' }}>{vehicleToRemove?.nome}</strong>?
          </>
        }
        confirmText="Sim, remover"
        loadingText="Removendo..."
        cancelText="Cancelar"
        onConfirm={() => void handleRemoveVehicle()}
        onCancel={() => setVehicleToRemove(null)}
        isLoading={isRemovingVehicle}
        isDestructive
      />
      {/* Modal de remoção de integrante */}
      <ConfirmDialog
        isOpen={!!memberToRemove}
        title="Desvincular Integrante da Equipe"
        message={
          <>
            Tem certeza que deseja desvincular <strong style={{ color: 'var(--text-color)' }}>{memberToRemove?.pessoas?.nome_completo}</strong> desta equipe?
            <br /><br />
            Esta ação removerá a participação da pessoa neste encontro e a deixará disponível para ser adicionada a outra equipe.
          </>
        }
        confirmText="Sim, desvincular"
        cancelText="Cancelar"
        onConfirm={handleRemoveMember}
        onCancel={() => setMemberToRemove(null)}
        isLoading={isActionLoading}
        isDestructive={true}
      />

      {/* Modal para adicionar integrante */}
      {showAddModal && (
        <_Modal
          isOpen={showAddModal}
          onClose={() => { setShowAddModal(false); setSearchPessoa(''); }}
          title="Adicionar Integrante"
          maxWidth="600px"
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div className="search-bar" style={{ background: 'var(--surface-1)', border: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', padding: '0.5rem 1rem', borderRadius: '8px', gap: '0.5rem' }}>
              <Search size={18} style={{ opacity: 0.5 }} />
              <input
                className="search-input"
                placeholder="Buscar pessoa por nome ou CPF..."
                value={searchPessoa}
                onChange={e => setSearchPessoa(e.target.value)}
                style={{ border: 'none', background: 'transparent', outline: 'none', width: '100%', color: 'var(--text-color)' }}
              />
              {searchPessoa && (
                <button
                  onClick={() => setSearchPessoa('')}
                  style={{ background: 'none', border: 'none', color: 'var(--muted-text)', cursor: 'pointer' }}
                >
                  <X size={16} />
                </button>
              )}
            </div>

            <div style={{ maxHeight: '300px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {isSearching ? (
                <div style={{ padding: '2rem', textAlign: 'center' }}>
                  <Loader size={24} className="animate-spin" style={{ margin: '0 auto', opacity: 0.3 }} />
                </div>
              ) : searchPessoa.length < 2 ? (
                <div style={{ padding: '2rem', textAlign: 'center', opacity: 0.5, fontSize: '0.875rem' }}>
                  Digite pelo menos 2 caracteres para buscar...
                </div>
              ) : searchResults.length === 0 ? (
                <div style={{ padding: '2rem', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '1rem', alignItems: 'center' }}>
                  <span style={{ opacity: 0.5, fontSize: '0.875rem' }}>Nenhuma pessoa encontrada com este termo.</span>
                  <button
                    onClick={() => setShowQuickAddPerson(true)}
                    className="btn-secondary flex items-center gap-2"
                    style={{ fontSize: '0.8rem', padding: '0.5rem 1.25rem', cursor: 'pointer', borderRadius: '8px' }}
                  >
                    <UserPlus size={16} />
                    <span>Cadastrar Nova Pessoa</span>
                  </button>
                </div>
              ) : (
                searchResults.map(p => {
                  const info = p.infoEquipe;
                  const isAlreadyInEncontro = !!info;
                  
                  return (
                    <div
                      key={p.id}
                      style={{
                        padding: '0.75rem 1rem',
                        border: '1px solid var(--border-color)',
                        borderRadius: '8px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        background: 'var(--surface-1)'
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1, marginRight: '1rem' }}>
                        <div style={{ fontWeight: 600, fontSize: '0.9rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {p.nome_completo}
                        </div>
                        <div style={{ fontSize: '0.75rem', opacity: 0.6 }}>
                          {isAlreadyInEncontro ? `Já vinculado: ${info?.nome}` : `CPF: ${p.cpf || 'Não informado'}`}
                        </div>
                      </div>
                      <button
                        onClick={() => handleAddMember(p)}
                        disabled={isAlreadyInEncontro || isActionLoading}
                        className="btn-primary"
                        style={{
                          fontSize: '0.75rem',
                          padding: '0.4rem 0.8rem',
                          opacity: isAlreadyInEncontro ? 0.5 : 1,
                          cursor: isAlreadyInEncontro ? 'not-allowed' : 'pointer'
                        }}
                      >
                        {isAlreadyInEncontro ? 'Indisponível' : 'Adicionar'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
            <div style={{
              display: 'flex',
              justifyContent: 'center',
              paddingTop: '1rem',
              borderTop: '1px solid var(--border-color)',
              marginTop: '0.5rem'
            }}>
              <button
                onClick={() => setShowQuickAddPerson(true)}
                className="btn-text flex items-center gap-2"
                style={{ fontSize: '0.85rem', color: 'var(--primary-color)', cursor: 'pointer', fontWeight: 600 }}
              >
                <Plus size={16} />
                <span>Não encontrou? Cadastrar nova pessoa</span>
              </button>
            </div>
          </div>
        </_Modal>
      )}

      {/* Modal de Cadastro Rápido de Pessoa */}
      {showQuickAddPerson && (
        <_Modal
          isOpen={showQuickAddPerson}
          onClose={() => setShowQuickAddPerson(false)}
          title="Cadastrar Integrante"
          maxWidth="800px"
        >
          <PessoaForm
            onSubmit={handleQuickAddPerson}
            onCancel={() => setShowQuickAddPerson(false)}
            isLoading={isActionLoading}
          />
        </_Modal>
      )}
    </div>
  );
}
