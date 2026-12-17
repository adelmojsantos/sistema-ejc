import type { CamisetaTamanho } from '../types/camiseta';

/** Ordem usada quando o tamanho não está cadastrado: vai para o fim da lista. */
export const ORDEM_TAMANHO_DESCONHECIDO = Number.MAX_SAFE_INTEGER;

/**
 * Posição do tamanho conforme o cadastro (Configuração de Camisetas).
 * Prefere o tamanho específico do modelo; senão, usa o tamanho geral (sem modelo).
 */
export function ordemDoTamanho(
  tamanhos: CamisetaTamanho[],
  sigla: string | null | undefined,
  modeloId?: string | null,
): number {
  if (!sigla) return ORDEM_TAMANHO_DESCONHECIDO;
  const doModelo = modeloId ? tamanhos.find(t => t.sigla === sigla && t.modelo_id === modeloId) : undefined;
  const geral = tamanhos.find(t => t.sigla === sigla && !t.modelo_id);
  return (doModelo ?? geral)?.ordem ?? ORDEM_TAMANHO_DESCONHECIDO;
}

/** Compara pela ordem cadastrada; tamanhos fora do cadastro ficam no fim, em ordem alfabética. */
export function compararTamanhos(
  a: { size: string; sizeOrder?: number },
  b: { size: string; sizeOrder?: number },
): number {
  const ordemA = a.sizeOrder ?? ORDEM_TAMANHO_DESCONHECIDO;
  const ordemB = b.sizeOrder ?? ORDEM_TAMANHO_DESCONHECIDO;
  if (ordemA !== ordemB) return ordemA < ordemB ? -1 : 1;
  return a.size.localeCompare(b.size, 'pt-BR', { numeric: true });
}
