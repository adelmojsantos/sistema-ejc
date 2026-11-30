import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode, useEffect, useState } from 'react';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearAllListReturns, recordNavigation } from '../utils/listReturn';
import { useListPosition } from './useListPosition';
import { useListReturn } from './useListReturn';

const scrollTo = vi.fn();

function ListPage() {
    const navigate = useNavigate();
    const { restoredState, restoredPosition, rememberReturn } = useListReturn<{ search: string }>('/lista');
    const [search, setSearch] = useState(restoredState?.search ?? '');
    const [ready, setReady] = useState(false);
    const { getItemProps } = useListPosition(ready, restoredPosition);

    return (
        <>
            <input aria-label="busca" value={search} onChange={(event) => setSearch(event.target.value)} />
            {ready && <div {...getItemProps('b')}>item</div>}
            <button onClick={() => setReady((value) => !value)}>alternar carga</button>
            <button onClick={() => { rememberReturn('/lista/b', 'b', { search }); navigate('/lista/b'); }}>abrir</button>
        </>
    );
}

function Nav() {
    const navigate = useNavigate();
    return (
        <>
            <button onClick={() => navigate('/lista')}>ir para lista</button>
            <button onClick={() => navigate('/menu')}>ir para menu</button>
        </>
    );
}

function App() {
    const location = useLocation();
    useEffect(() => recordNavigation(location.pathname), [location.pathname]);
    return (
        <Routes location={location} key={location.pathname}>
            <Route path="/lista" element={<ListPage />} />
            <Route path="*" element={<Nav />} />
        </Routes>
    );
}

async function openWithSearch() {
    const user = userEvent.setup();
    render(<StrictMode><MemoryRouter initialEntries={['/lista']}><App /></MemoryRouter></StrictMode>);
    await user.click(screen.getByText('alternar carga'));
    await user.type(screen.getByLabelText('busca'), 'ana');
    await user.click(screen.getByText('abrir'));
    return user;
}

describe('useListReturn', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        clearAllListReturns();
        recordNavigation('/inicio-do-teste');
        vi.stubGlobal('scrollTo', scrollTo);
        vi.stubGlobal('scrollY', 800);
    });

    afterEach(() => vi.unstubAllGlobals());

    it('restaura filtros e posição ao voltar do formulário aberto pela lista', async () => {
        const user = await openWithSearch();
        await user.click(screen.getByText('ir para lista'));
        expect(screen.getByLabelText('busca')).toHaveValue('ana');

        await user.click(screen.getByText('alternar carga'));
        expect(scrollTo).toHaveBeenLastCalledWith({ top: 800, behavior: 'instant' });
    });

    it('abre a lista limpa quando o usuário entra por outro caminho', async () => {
        const user = await openWithSearch();
        await user.click(screen.getByText('ir para menu'));
        await user.click(screen.getByText('ir para lista'));
        expect(screen.getByLabelText('busca')).toHaveValue('');

        await user.click(screen.getByText('alternar carga'));
        expect(scrollTo).not.toHaveBeenCalled();
    });

    it('descarta a memória quando a edição selecionada muda', async () => {
        const user = await openWithSearch();
        clearAllListReturns();
        await user.click(screen.getByText('ir para lista'));
        expect(screen.getByLabelText('busca')).toHaveValue('');
    });

    it('reaplica a posição se a lista recarregar logo após a volta, até o usuário interagir', async () => {
        const user = await openWithSearch();
        await user.click(screen.getByText('ir para lista'));
        const toggle = screen.getByText('alternar carga');
        // element.click() não dispara pointerdown: simula recarga sem interação do usuário.
        act(() => toggle.click());
        scrollTo.mockClear();
        act(() => toggle.click());
        act(() => toggle.click());
        expect(scrollTo).toHaveBeenCalledTimes(1);
        expect(scrollTo).toHaveBeenLastCalledWith({ top: 800, behavior: 'instant' });

        scrollTo.mockClear();
        await user.click(toggle);
        await user.click(toggle);
        expect(scrollTo).not.toHaveBeenCalled();
    });
});
