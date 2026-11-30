import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useListPosition } from './useListPosition';

const offsets: Record<string, number> = {};
const scrollTo = vi.fn();
const animate = vi.fn();

function Harness({ afterEdit = ['a', 'b'] }: { afterEdit?: string[] }) {
    const [items, setItems] = useState(['a', 'b']);
    const [view, setView] = useState<'list' | 'form' | 'loading'>('list');
    const { rememberPosition, getItemProps } = useListPosition(view === 'list');

    if (view !== 'list') {
        return (
            <>
                <button onClick={() => { setItems(afterEdit); setView('list'); }}>voltar</button>
                <button onClick={() => setView('loading')}>recarregar</button>
            </>
        );
    }
    return (
        <>
            {items.map((id) => (
                <div key={id} {...getItemProps(id)}>
                    <button onClick={() => { rememberPosition(id); setView('form'); }}>editar {id}</button>
                </div>
            ))}
            <button onClick={() => { rememberPosition(); setView('form'); }}>criar</button>
            <button onClick={() => setView('loading')}>trocar página</button>
        </>
    );
}

describe('useListPosition', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        Object.assign(offsets, { a: 100, b: 1000 });
        vi.stubGlobal('scrollTo', scrollTo);
        vi.stubGlobal('scrollY', 800);
        vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
            return offsets[this.getAttribute('data-list-item-id') ?? ''] ?? 0;
        });
        Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value: animate });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        Reflect.deleteProperty(HTMLElement.prototype, 'animate');
    });

    it('abre o formulário no topo e devolve o item à mesma altura da tela, com destaque', async () => {
        const user = userEvent.setup();
        render(<Harness />);
        await user.click(screen.getByText('editar b'));
        expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' });

        offsets.b = 1300; // o item mudou de lugar (ex.: nome editado)
        await user.click(screen.getByText('voltar'));
        expect(scrollTo).toHaveBeenLastCalledWith({ top: 1100, behavior: 'instant' });
        expect(animate).toHaveBeenCalledTimes(1);
    });

    it('aguarda a lista ficar pronta antes de restaurar', async () => {
        const user = userEvent.setup();
        render(<Harness />);
        await user.click(screen.getByText('editar b'));
        await user.click(screen.getByText('recarregar'));
        expect(animate).not.toHaveBeenCalled();
        await user.click(screen.getByText('voltar'));
        expect(scrollTo).toHaveBeenLastCalledWith({ top: 800, behavior: 'instant' });
    });

    it('usa a posição aproximada, sem destaque, quando o item saiu da lista', async () => {
        const user = userEvent.setup();
        render(<Harness afterEdit={['a']} />);
        await user.click(screen.getByText('editar b'));
        await user.click(screen.getByText('voltar'));
        expect(scrollTo).toHaveBeenLastCalledWith({ top: 800, behavior: 'instant' });
        expect(animate).not.toHaveBeenCalled();
    });

    it('volta à posição da lista ao cancelar uma criação', async () => {
        const user = userEvent.setup();
        render(<Harness />);
        await user.click(screen.getByText('criar'));
        await user.click(screen.getByText('voltar'));
        expect(scrollTo).toHaveBeenLastCalledWith({ top: 800, behavior: 'instant' });
        expect(animate).not.toHaveBeenCalled();
    });

    it('não mexe na rolagem em recargas sem edição nem depois de já ter restaurado', async () => {
        const user = userEvent.setup();
        render(<Harness />);
        await user.click(screen.getByText('trocar página'));
        await user.click(screen.getByText('voltar'));
        expect(scrollTo).not.toHaveBeenCalled();

        await user.click(screen.getByText('editar a'));
        await user.click(screen.getByText('voltar'));
        expect(scrollTo).toHaveBeenCalledTimes(2);
        await user.click(screen.getByText('trocar página'));
        await user.click(screen.getByText('voltar'));
        expect(scrollTo).toHaveBeenCalledTimes(2);
    });
});
