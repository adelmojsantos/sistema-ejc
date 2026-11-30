export const LIST_ITEM_ATTRIBUTE = 'data-list-item-id';
const HIGHLIGHT_DURATION_MS = 1500;

export interface SavedListPosition {
    itemId: string | null;
    /** Distância entre o topo do item e o topo da área visível. */
    itemOffset: number | null;
    scrollY: number;
}

function findItem(itemId: string) {
    return Array.from(document.querySelectorAll<HTMLElement>(`[${LIST_ITEM_ATTRIBUTE}]`))
        .find((element) => element.getAttribute(LIST_ITEM_ATTRIBUTE) === itemId) ?? null;
}

// Usa offsetTop em vez de getBoundingClientRect porque as listas entram com animação
// de deslocamento (transform), que alteraria a medida no momento da restauração.
function getDocumentTop(element: HTMLElement) {
    let top = 0;
    let current: HTMLElement | null = element;
    while (current) {
        top += current.offsetTop;
        current = current.offsetParent as HTMLElement | null;
    }
    return top;
}

function highlightItem(element: HTMLElement) {
    if (typeof element.animate !== 'function') return;
    const visible = { outline: '2px solid var(--primary-color)', outlineOffset: '-2px' };
    element.animate(
        [visible, { ...visible, offset: 0.6 }, { outline: '2px solid transparent', outlineOffset: '-2px' }],
        { duration: HIGHLIGHT_DURATION_MS },
    );
}

export function captureListPosition(itemId: string | null): SavedListPosition {
    const element = itemId ? findItem(itemId) : null;
    return {
        itemId,
        itemOffset: element ? getDocumentTop(element) - window.scrollY : null,
        scrollY: window.scrollY,
    };
}

export function restoreListPosition(saved: SavedListPosition) {
    const element = saved.itemId ? findItem(saved.itemId) : null;
    const top = element && saved.itemOffset !== null
        ? getDocumentTop(element) - saved.itemOffset
        : saved.scrollY;
    window.scrollTo({ top: Math.max(0, top), behavior: 'instant' });
    if (element) highlightItem(element);
}
