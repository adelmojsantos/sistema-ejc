-- A tela Secretaria > Fotos das Equipes grava em equipe_confirmacoes, mas o UPDATE
-- só era aceito para administradores e para modulo_coordenador. Sem uma policy
-- aplicável, o banco ignora a alteração sem retornar erro.
-- Libera somente UPDATE; INSERT e DELETE permanecem como estavam.

DROP POLICY IF EXISTS "secretaria_can_update_confirmacoes" ON public.equipe_confirmacoes;
CREATE POLICY "secretaria_can_update_confirmacoes"
ON public.equipe_confirmacoes FOR UPDATE TO authenticated
USING (public.has_permission(auth.uid(), 'modulo_secretaria'))
WITH CHECK (public.has_permission(auth.uid(), 'modulo_secretaria'));
