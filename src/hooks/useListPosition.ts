import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import {
    captureListPosition,
    LIST_ITEM_ATTRIBUTE,
    restoreListPosition,
    type SavedListPosition,
} from '../utils/listPosition';

const SETTLE_WINDOW_MS = 2000;
const USER_INTERACTION_EVENTS = ['pointerdown', 'wheel', 'touchstart', 'keydown'] as const;

/**
 * Devolve o usuário ao ponto da listagem em que estava ao sair de um formulário.
 *
 * Após restaurar, a posição é reaplicada se a lista recarregar logo em seguida (telas que
 * fazem mais de uma carga ao abrir), até o usuário interagir ou a janela terminar.
 *
 * @param isListVisible deve ser verdadeiro somente quando os itens já estão renderizados.
 * @param initialPosition posição recebida de outra rota (ver useListReturn).
 */
export function useListPosition(isListVisible: boolean, initialPosition: SavedListPosition | null = null) {
    const savedRef = useRef<SavedListPosition | null>(initialPosition);
    const stopSettlingRef = useRef<(() => void) | null>(null);

    const rememberPosition = useCallback((itemId: string | null = null) => {
        stopSettlingRef.current?.();
        savedRef.current = captureListPosition(itemId);
    }, []);

    const getItemProps = useCallback((itemId: string) => ({ [LIST_ITEM_ATTRIBUTE]: itemId }), []);

    useLayoutEffect(() => {
        const saved = savedRef.current;
        if (!saved) return;

        if (!isListVisible) {
            if (!stopSettlingRef.current) window.scrollTo({ top: 0, behavior: 'instant' });
            return;
        }

        restoreListPosition(saved);
        if (stopSettlingRef.current) return;

        const stop = () => {
            window.clearTimeout(timer);
            USER_INTERACTION_EVENTS.forEach((event) => window.removeEventListener(event, stop, true));
            savedRef.current = null;
            stopSettlingRef.current = null;
        };
        const timer = window.setTimeout(stop, SETTLE_WINDOW_MS);
        USER_INTERACTION_EVENTS.forEach((event) => {
            window.addEventListener(event, stop, { capture: true, passive: true });
        });
        stopSettlingRef.current = stop;
    }, [isListVisible]);

    useEffect(() => () => stopSettlingRef.current?.(), []);

    return { rememberPosition, getItemProps };
}
