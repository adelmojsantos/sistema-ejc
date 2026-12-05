-- Duplas e coordenação da visitação registram a intenção de camiseta no
-- detalhe da visita e precisam ler o catálogo (modelos, tamanhos e
-- configuração por encontro). Sem isso, a RLS devolve listas vazias e a tela
-- informa que não há modelos disponíveis.
--
-- A alteração amplia somente a leitura do catálogo. A gestão continua
-- restrita a can_manage_camiseta_catalog() (administração e compras).

BEGIN;

CREATE OR REPLACE FUNCTION public.can_read_camiseta_catalog()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT
    public.is_admin(auth.uid())
    OR public.has_permission(auth.uid(), 'modulo_admin')
    OR public.has_permission(auth.uid(), 'modulo_compras')
    OR public.has_permission(auth.uid(), 'modulo_coordenador')
    OR public.has_permission(auth.uid(), 'modulo_visitacao_duplas')
    OR public.has_permission(auth.uid(), 'modulo_visitacao_coordenar');
$$;

REVOKE ALL ON FUNCTION public.can_read_camiseta_catalog() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_read_camiseta_catalog() FROM anon;
GRANT EXECUTE ON FUNCTION public.can_read_camiseta_catalog() TO authenticated;

COMMIT;
