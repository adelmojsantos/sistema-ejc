BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

SELECT extensions.plan(10);

-- As chaves de visitação existem em produção; garantimos sua presença no
-- banco reconstruído para o teste.
INSERT INTO public.permissoes (chave, descricao)
VALUES
  ('modulo_visitacao_duplas', 'Fixture visitação duplas'),
  ('modulo_visitacao_coordenar', 'Fixture visitação coordenação')
ON CONFLICT (chave) DO NOTHING;

INSERT INTO auth.users (
  id, email, aud, role, encrypted_password, email_confirmed_at,
  created_at, updated_at, is_sso_user, is_anonymous
)
VALUES
  (
    '1a000000-0000-0000-0000-000000000001',
    'visitacao.dupla@example.test',
    'authenticated', 'authenticated',
    crypt('fixture-password', gen_salt('bf')),
    now(), now(), now(), false, false
  ),
  (
    '1a000000-0000-0000-0000-000000000002',
    'visitacao.coordenacao@example.test',
    'authenticated', 'authenticated',
    crypt('fixture-password', gen_salt('bf')),
    now(), now(), now(), false, false
  );

INSERT INTO public.grupos (id, nome, descricao)
VALUES
  ('6a000000-0000-0000-0000-000000000001', 'Teste Visitação Duplas', 'Fixture transacional'),
  ('6a000000-0000-0000-0000-000000000002', 'Teste Visitação Coordenação', 'Fixture transacional');

INSERT INTO public.grupo_permissoes (grupo_id, permissao_id)
SELECT '6a000000-0000-0000-0000-000000000001'::uuid, id
FROM public.permissoes
WHERE chave = 'modulo_visitacao_duplas'
UNION ALL
SELECT '6a000000-0000-0000-0000-000000000002'::uuid, id
FROM public.permissoes
WHERE chave = 'modulo_visitacao_coordenar';

INSERT INTO public.usuario_grupos (usuario_id, grupo_id, encontro_id)
VALUES
  ('1a000000-0000-0000-0000-000000000001', '6a000000-0000-0000-0000-000000000001', NULL),
  ('1a000000-0000-0000-0000-000000000002', '6a000000-0000-0000-0000-000000000002', NULL);

INSERT INTO public.encontros (id, nome, data_inicio, data_fim, ativo, edicao)
VALUES (
  '2a000000-0000-0000-0000-000000000001',
  'Teste catálogo camiseta visitação',
  current_date, current_date + 2, false, 99501
);

INSERT INTO public.camiseta_modelos (id, nome, valor, ativo)
VALUES ('7a000000-0000-0000-0000-000000000001', 'Modelo teste visitação 99501', 45, true);

INSERT INTO public.camiseta_config_encontro (encontro_id, modelo_id, valor, ativo)
VALUES ('2a000000-0000-0000-0000-000000000001', '7a000000-0000-0000-0000-000000000001', 50, true);

-- Grants locais ao teste reproduzem os privilégios do ambiente Supabase;
-- as policies continuam decidindo quais linhas são visíveis e alteráveis.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.camiseta_modelos,
  public.camiseta_config_encontro
TO authenticated;

-- Dupla da visitação
SELECT set_config('request.jwt.claim.sub', '1a000000-0000-0000-0000-000000000001', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SET LOCAL ROLE authenticated;

SELECT extensions.ok(
  public.can_read_camiseta_catalog(),
  'visit pair can read the shirt catalog'
);
SELECT extensions.ok(
  NOT public.can_manage_camiseta_catalog(),
  'visit pair cannot manage the shirt catalog'
);
SELECT extensions.is(
  (SELECT count(*)::int FROM public.camiseta_modelos WHERE id = '7a000000-0000-0000-0000-000000000001'),
  1,
  'visit pair sees active shirt models'
);
SELECT extensions.is(
  (SELECT count(*)::int FROM public.camiseta_config_encontro
   WHERE encontro_id = '2a000000-0000-0000-0000-000000000001'
     AND modelo_id = '7a000000-0000-0000-0000-000000000001'),
  1,
  'visit pair sees the per-encounter shirt configuration'
);
SELECT extensions.throws_ok(
  $$INSERT INTO public.camiseta_modelos (nome, valor, ativo) VALUES ('Modelo indevido', 1, true)$$,
  '42501',
  NULL,
  'visit pair cannot create shirt models'
);

UPDATE public.camiseta_config_encontro
SET valor = 1
WHERE encontro_id = '2a000000-0000-0000-0000-000000000001';

RESET ROLE;
SELECT extensions.is(
  (SELECT valor::numeric FROM public.camiseta_config_encontro
   WHERE encontro_id = '2a000000-0000-0000-0000-000000000001'
     AND modelo_id = '7a000000-0000-0000-0000-000000000001'),
  50::numeric,
  'visit pair cannot change the per-encounter shirt price'
);

-- Coordenação da visitação
SELECT set_config('request.jwt.claim.sub', '1a000000-0000-0000-0000-000000000002', true);
SET LOCAL ROLE authenticated;

SELECT extensions.ok(
  public.can_read_camiseta_catalog(),
  'visit coordination can read the shirt catalog'
);
SELECT extensions.ok(
  NOT public.can_manage_camiseta_catalog(),
  'visit coordination cannot manage the shirt catalog'
);
SELECT extensions.is(
  (SELECT count(*)::int FROM public.camiseta_modelos WHERE id = '7a000000-0000-0000-0000-000000000001'),
  1,
  'visit coordination sees active shirt models'
);
SELECT extensions.is(
  (SELECT count(*)::int FROM public.camiseta_config_encontro
   WHERE encontro_id = '2a000000-0000-0000-0000-000000000001'),
  1,
  'visit coordination sees the per-encounter shirt configuration'
);

RESET ROLE;
SELECT * FROM extensions.finish();
ROLLBACK;
