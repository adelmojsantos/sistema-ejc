import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-hot-toast';
import { comprasService, type TaxaReport } from '../services/comprasService';
import { equipeService } from '../services/equipeService';
import { inscricaoService } from '../services/inscricaoService';
import { taxaService } from '../services/taxaService';
import type { Equipe } from '../types/equipe';
import type { InscricaoEnriched } from '../types/inscricao';

export type TaxaTab = 'encontristas' | 'equipes';

interface UseTaxasProps {
  encontroId: string;
  valorTaxa: number;
}

const isEquipeDirigentes = (nome?: string | null) =>
  nome?.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase() === 'dirigentes';

/** Dados e mutações da tela de taxas. Filtros e apresentação ficam na página. */
export function useTaxas({ encontroId, valorTaxa }: UseTaxasProps) {
  const [participantes, setParticipantes] = useState<InscricaoEnriched[]>([]);
  const [equipes, setEquipes] = useState<Equipe[]>([]);
  const [relatorioTaxas, setRelatorioTaxas] = useState<TaxaReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!encontroId) return;
    setLoading(true);
    try {
      const [partsData, eqData, relData] = await Promise.all([
        inscricaoService.listarResumoPorEncontro(encontroId),
        equipeService.listar(),
        comprasService.listarRelatorioTaxas(encontroId)
      ]);
      setParticipantes(partsData.filter(participacao => !isEquipeDirigentes(participacao.equipes?.nome)));
      setEquipes(eqData.filter(equipe => !isEquipeDirigentes(equipe.nome)));
      setRelatorioTaxas(relData.filter(relatorio => !isEquipeDirigentes(relatorio.equipe_nome)));
    } catch (error) {
      console.error('Erro ao carregar dados de taxas:', error);
      toast.error('Erro ao carregar dados de taxas.');
    } finally {
      setLoading(false);
    }
  }, [encontroId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const stats = useMemo(() =>
    taxaService.calcularStatsGeral(participantes, valorTaxa),
    [participantes, valorTaxa]
  );

  const togglePagamento = async (id: string, currentStatus: boolean) => {
    setUpdatingId(id);
    const novoStatus = !currentStatus;
    try {
      await inscricaoService.alterarStatusPagamento(id, novoStatus);

      // Atualização Local Sincronizada (Otimista)
      setParticipantes(prev => prev.map(p => p.id === id ? { ...p, pago_taxa: novoStatus } : p));
      setRelatorioTaxas(prev => taxaService.atualizarRelatorioOtimista(prev, id, participantes, novoStatus));

      toast.success(novoStatus ? 'Pagamento confirmado.' : 'Pagamento estornado.');
    } catch (error) {
      console.error('Erro ao atualizar pagamento:', error);
      toast.error('Erro ao atualizar pagamento.');
    } finally {
      setUpdatingId(null);
    }
  };

  return {
    participantes,
    equipes,
    relatorioTaxas,
    stats,
    loading,
    updatingId,
    actions: {
      togglePagamento,
      refresh: loadData
    }
  };
}
