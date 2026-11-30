import { useCallback, useEffect, useState } from 'react';
import { captureListPosition } from '../utils/listPosition';
import { clearListReturn, readListReturn, saveListReturn } from '../utils/listReturn';

/**
 * Preserva posição e filtros de uma listagem cujo formulário/detalhe fica em outra rota.
 * A memória só vale na volta desse formulário; entrar por outro caminho abre a lista limpa.
 *
 * @param listPath rota da listagem, ou null quando a página não está exibindo a lista.
 */
export function useListReturn<TState = undefined>(listPath: string | null) {
    const [entry] = useState(() => (listPath ? readListReturn(listPath) : null));

    useEffect(() => {
        if (listPath) clearListReturn(listPath);
    }, [listPath]);

    const rememberReturn = useCallback((childPath: string, itemId: string | null, state: TState) => {
        if (!listPath) return;
        saveListReturn(listPath, { childPath, position: captureListPosition(itemId), state });
    }, [listPath]);

    return {
        restoredState: (entry?.state ?? null) as TState | null,
        restoredPosition: entry?.position ?? null,
        rememberReturn,
    };
}
