-- Diário v3, etapa 1 (wiki): colunas que a 1b e a 1c precisam além da etapa 0.
-- Só ADICIONA colunas (todas anuláveis); rodar de novo não muda nada.
--   npx prisma db execute --file prisma/diario-v3-etapa1.sql
-- NUNCA usar `prisma db push` neste banco.

-- 1b: o histórico passa a guardar a ficha da página. Nulo = versão antiga, sem ficha.
alter table public.diario_ficha_versoes add column if not exists categoria_id text; -- sem FK: a categoria pode ter sido apagada
alter table public.diario_ficha_versoes add column if not exists valores jsonb;
alter table public.diario_ficha_versoes add column if not exists extras jsonb;

-- 1c: a sessão também pode ser posta em outro lugar na linha do tempo.
alter table public.sessoes add column if not exists ordem_cronica double precision;
