import type { SavedListPosition } from './listPosition';

/**
 * Memória de retorno das listagens cujo formulário/detalhe fica em outra rota.
 *
 * Vive apenas em memória (some ao recarregar ou fechar a aba), para não gravar termos
 * de busca no navegador.
 */
interface ListReturn {
    childPath: string;
    position: SavedListPosition;
    state: unknown;
}

const returns = new Map<string, ListReturn>();
let currentPath: string | null = null;
let previousPath: string | null = null;

export function recordNavigation(pathname: string) {
    if (pathname === currentPath) return;
    previousPath = currentPath;
    currentPath = pathname;
}

export function saveListReturn(listPath: string, entry: ListReturn) {
    returns.set(listPath, entry);
}

/** Só devolve a memória quando a navegação vem do formulário/detalhe que a lista abriu. */
export function readListReturn(listPath: string): ListReturn | null {
    const entry = returns.get(listPath);
    // Durante a renderização da lista a rota atual pode ainda não ter sido registrada.
    const cameFrom = currentPath === listPath ? previousPath : currentPath;
    return entry && entry.childPath === cameFrom ? entry : null;
}

export function clearListReturn(listPath: string) {
    returns.delete(listPath);
}

/** Usado quando muda a edição selecionada: filtros e posições deixam de fazer sentido. */
export function clearAllListReturns() {
    returns.clear();
}
