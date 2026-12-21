BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT extensions.plan(5);

INSERT INTO auth.users (
  id, email, aud, role, encrypted_password, email_confirmed_at,
  created_at, updated_at, is_sso_user, is_anonymous
)
VALUES
  ('18000000-0000-0000-0000-000000000001', 'foto-equipe-secretaria@example.test', 'authenticated', 'authenticated', crypt('fixture-password', gen_salt('bf')), now(), now(), now(), false, false),
  ('18000000-0000-0000-0000-000000000002', 'foto-equipe-sem-perfil@example.test', 'authenticated', 'authenticated', crypt('fixture-password', gen_salt('bf')), now(), now(), now(), false, false);

INSERT INTO public.grupos (id, nome, descricao)
VALUES ('68000000-0000-0000-0000-000000000001', 'Teste fotos equipe secretaria', 'Fixture transacional');

INSERT INTO public.grupo_permissoes (grupo_id, permissao_id)
SELECT '68000000-0000-0000-0000-000000000001'::uuid, id
FROM public.permissoes
WHERE chave = 'modulo_secretaria';

INSERT INTO public.encontros (id, nome, data_inicio, data_fim, ativo, edicao)
VALUES ('28000000-0000-0000-0000-000000000001', 'Teste fotos equipe', current_date, current_date + 2, true, 99301);

INSERT INTO public.usuario_grupos (usuario_id, grupo_id, encontro_id)
VALUES ('18000000-0000-0000-0000-000000000001', '68000000-0000-0000-0000-000000000001', '28000000-0000-0000-0000-000000000001');

INSERT INTO public.equipes (id, nome)
VALUES
  ('38000000-0000-0000-0000-000000000001', 'Equipe fotos A'),
  ('38000000-0000-0000-0000-000000000002', 'Equipe fotos B');

INSERT INTO public.equipe_confirmacoes (id, equipe_id, encontro_id, confirmado_por)
VALUES ('78000000-0000-0000-0000-000000000001', '38000000-0000-0000-0000-000000000001', '28000000-0000-0000-0000-000000000001', '18000000-0000-0000-0000-000000000001');

-- Reproduz os privilégios de tabela da produção, ausentes no banco do CI, para que
-- o resultado dependa somente das policies.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.equipe_confirmacoes TO authenticated;
-- As policies de coordenador consultam estas tabelas com o papel do usuário.
GRANT SELECT ON TABLE
  public.usuario_grupos,
  public.grupo_permissoes,
  public.permissoes
TO authenticated;

-- Usuário sem perfil: a alteração não alcança nenhuma linha.
SELECT set_config('request.jwt.claim.sub', '18000000-0000-0000-0000-000000000002', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SET LOCAL ROLE authenticated;

UPDATE public.equipe_confirmacoes
SET foto_url = 'https://arquivos.example.test/negada.webp'
WHERE id = '78000000-0000-0000-0000-000000000001';

SELECT extensions.is(
  (SELECT foto_url FROM public.equipe_confirmacoes WHERE id = '78000000-0000-0000-0000-000000000001'),
  NULL,
  'usuário sem perfil não altera a foto da equipe'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '18000000-0000-0000-0000-000000000001', true);
SET LOCAL ROLE authenticated;

UPDATE public.equipe_confirmacoes
SET foto_url = 'https://arquivos.example.test/equipe.webp', foto_posicao_y = 30
WHERE id = '78000000-0000-0000-0000-000000000001';

SELECT extensions.is(
  (SELECT foto_url FROM public.equipe_confirmacoes WHERE id = '78000000-0000-0000-0000-000000000001'),
  'https://arquivos.example.test/equipe.webp',
  'Secretaria salva a foto da equipe'
);

SELECT extensions.is(
  (SELECT foto_posicao_y::integer FROM public.equipe_confirmacoes WHERE id = '78000000-0000-0000-0000-000000000001'),
  30,
  'Secretaria salva o enquadramento da foto'
);

SELECT extensions.throws_ok(
  $$INSERT INTO public.equipe_confirmacoes (equipe_id, encontro_id, confirmado_por)
    VALUES ('38000000-0000-0000-0000-000000000002', '28000000-0000-0000-0000-000000000001', '18000000-0000-0000-0000-000000000001')$$,
  '42501',
  NULL,
  'a liberação não permite criar confirmação de equipe'
);

DELETE FROM public.equipe_confirmacoes
WHERE id = '78000000-0000-0000-0000-000000000001';

SELECT extensions.is(
  (SELECT count(*)::integer FROM public.equipe_confirmacoes WHERE id = '78000000-0000-0000-0000-000000000001'),
  1,
  'a liberação não permite excluir a confirmação'
);

SELECT * FROM extensions.finish();
ROLLBACK;
