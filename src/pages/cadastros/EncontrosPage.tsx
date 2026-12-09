import { useState, useEffect, useCallback, useMemo } from 'react';
import { toast } from 'react-hot-toast';
import { useNavigate, useParams } from 'react-router-dom';
import { Search, Calendar as CalIcon, Plus, X } from 'lucide-react';
import { PageHeader } from '../../components/ui/PageHeader';
import { EncontroRow } from '../../components/encontro/EncontroRow';
import { EncontroForm } from '../../components/encontro/EncontroForm';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { encontroService } from '../../services/encontroService';
import { useListPosition } from '../../hooks/useListPosition';
import { useListReturn } from '../../hooks/useListReturn';
import { normalizeString } from '../../utils/stringUtils';
import type { Encontro, EncontroFormData } from '../../types/encontro';
import { userFacingError } from '../../utils/userFacingError';

type Mode = 'list' | 'create' | 'edit';

const LIST_PATH = '/cadastros/encontros';

// Ordem histórica: edição mais recente primeiro; encontros sem edição ficam ao final.
function sortEncontrosDesc(encontros: Encontro[]): Encontro[] {
    return [...encontros].sort((a, b) => (b.edicao ?? -Infinity) - (a.edicao ?? -Infinity));
}

export function EncontrosPage() {
    const navigate = useNavigate();
    const { id: encontroId } = useParams<{ id: string }>();
    const [encontros, setEncontros] = useState<Encontro[]>([]);
    const { restoredState, restoredPosition, rememberReturn } = useListReturn<{ search: string }>(encontroId ? null : LIST_PATH);
    const [search, setSearch] = useState(restoredState?.search ?? '');
    const [mode, setMode] = useState<Mode>('list');
    const [selected, setSelected] = useState<Encontro | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [isFetching, setIsFetching] = useState(true);
    const { rememberPosition, getItemProps } = useListPosition(mode === 'list' && !isFetching, restoredPosition);
    const [fetchError, setFetchError] = useState<string | null>(null);
    const [formError, setFormError] = useState<string | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<Encontro | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);

    const load = useCallback(async () => {
        setIsFetching(true);
        try {
            const data = await encontroService.listar();
            setEncontros(sortEncontrosDesc(data));

            if (encontroId) {
                const encontro = data.find((item) => item.id === encontroId);
                if (!encontro) {
                    toast.error('Encontro não encontrado.');
                    navigate('/cadastros/encontros', { replace: true });
                    setSelected(null);
                    setMode('list');
                    return;
                }

                setSelected(encontro);
                setFormError(null);
                setMode('edit');
            }
        } catch (err: unknown) {
            const msg = userFacingError(err, 'Não foi possível carregar os encontros. Tente novamente.');
            setFetchError(msg);
            toast.error(msg);
        } finally {
            setIsFetching(false);
        }
    }, [encontroId, navigate]);

    useEffect(() => { load(); }, [load]);

    const filtered = useMemo(() => {
        const q = normalizeString(search);
        return !q ? encontros : encontros.filter(
            (p) =>
                normalizeString(p.nome).includes(q) ||
                normalizeString(p.tema || '').includes(q) ||
                normalizeString(p.local || '').includes(q)
        );
    }, [search, encontros]);

    const openCreate = () => { rememberPosition(); setSelected(null); setFormError(null); setMode('create'); };
    const openEdit = (p: Encontro) => {
        const path = `${LIST_PATH}/${p.id}/editar`;
        rememberReturn(path, p.id, { search });
        setSelected(p);
        setFormError(null);
        setMode('edit');
        navigate(path);
    };
    const openQuadrante = (p: Encontro) => {
        const path = `${LIST_PATH}/${p.id}/quadrante`;
        rememberReturn(path, p.id, { search });
        navigate(path);
    };
    const backToList = () => {
        setMode('list');
        setSelected(null);
        if (encontroId) navigate('/cadastros/encontros');
    };

    const handleBack = () => {
        if (mode !== 'list') {
            backToList();
        } else {
            navigate('/cadastros');
        }
    };

    const handleSubmit = async (data: EncontroFormData) => {
        setIsLoading(true);
        setFormError(null);
        try {
            if (mode === 'create') {
                const nova = await encontroService.criar(data);
                setEncontros((prev) => sortEncontrosDesc([nova, ...prev]));
                toast.success('Encontro criado com sucesso!');
            } else if (mode === 'edit' && selected) {
                const atualizada = await encontroService.atualizar(selected.id, data);
                setEncontros((prev) => prev.map((p) => (p.id === atualizada.id ? atualizada : p)));
                toast.success('Encontro atualizado com sucesso!');
            }
            backToList();
        } catch {
            setFormError('Erro ao salvar encontro.');
            toast.error('Erro ao salvar encontro.');
        } finally {
            setIsLoading(false);
        }
    };

    const handleDeleteConfirm = async () => {
        if (!deleteTarget) return;
        setIsDeleting(true);
        try {
            await encontroService.excluir(deleteTarget.id);
            setEncontros((prev) => prev.filter((p) => p.id !== deleteTarget.id));
            setDeleteTarget(null);
            toast.success('Encontro excluído com sucesso!');
        } catch (err: unknown) {
            const errorObj = err as { code?: string };
            if (errorObj.code === '23503') {
                toast.error('Não é possível excluir pois existem registros vinculados.');
            } else {
                toast.error('Erro ao excluir encontro.');
            }
        } finally {
            setIsDeleting(false);
        }
    };

    return (
        <div className="container" style={{ paddingBottom: '2rem' }}>
            <PageHeader 
                title="Encontros"
                subtitle="Gestão de Cadastros"
                onBack={handleBack}
                actions={mode === 'list' && (
                    <button onClick={openCreate} className="btn-primary flex items-center gap-2">
                        <Plus size={18} />
                        <span>Novo Encontro</span>
                    </button>
                )}
            />

            {(mode === 'create' || mode === 'edit') && (
                <div className="card encontro-form-shell" style={{ marginTop: '1rem' }}>
                    {formError && <div className="error-message" style={{ marginBottom: '1rem' }}>{formError}</div>}
                    <EncontroForm
                        title={mode === 'create' ? 'Novo Encontro' : `Editando: ${selected?.nome}`}
                        initialData={selected ?? undefined}
                        onSubmit={handleSubmit}
                        onCancel={backToList}
                        isLoading={isLoading}
                    />
                </div>
            )}

            {mode === 'list' && (
                <>
                    <div className="search-bar">
                        <Search size={18} style={{ opacity: 0.5 }} />
                        <input
                            className="search-input"
                            type="text"
                            placeholder="Buscar por nome, tema ou local..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                        />
                        {search && (
                            <button
                                onClick={() => setSearch('')}
                                style={{ background: 'none', border: 'none', padding: '0.25rem', cursor: 'pointer', color: 'var(--text-color)', opacity: 0.5 }}
                                aria-label="Limpar busca"
                            >
                                <X size={16} />
                            </button>
                        )}
                    </div>

                    {isFetching && (
                        <div className="empty-state">Carregando...</div>
                    )}

                    {fetchError && !isFetching && (
                        <div className="empty-state">
                            <p style={{ color: '#ef4444' }}>{fetchError}</p>
                            <button onClick={load}>Tentar novamente</button>
                        </div>
                    )}

                    {!isFetching && !fetchError && filtered.length === 0 ? (
                        <div className="empty-state">
                            <CalIcon size={48} style={{ opacity: 0.3 }} />
                            <p>Nenhum encontro encontrado.</p>
                        </div>
                    ) : !isFetching && !fetchError && filtered.length > 0 && (
                        <div className="pessoa-grid">
                            {filtered.map((e) => (
                                <EncontroRow
                                    key={e.id}
                                    encontro={e}
                                    itemProps={getItemProps(e.id)}
                                    onQuadrante={openQuadrante}
                                    onEdit={openEdit}
                                    onDelete={setDeleteTarget}
                                />
                            ))}
                        </div>
                    )}
                </>
            )}

            <ConfirmDialog
                isOpen={!!deleteTarget}
                title="Excluir Encontro"
                message={`Deseja excluir "${deleteTarget?.nome}"?`}
                onConfirm={handleDeleteConfirm}
                onCancel={() => setDeleteTarget(null)}
                isLoading={isDeleting}
                isDestructive={true}
            />

            <style>{`
                .encontro-form-shell {
                    background: transparent;
                    border: 1px solid rgba(148, 163, 184, 0.28);
                    box-shadow: 0 14px 34px rgba(0, 0, 0, 0.16);
                }
            `}</style>
        </div>
    );
}
