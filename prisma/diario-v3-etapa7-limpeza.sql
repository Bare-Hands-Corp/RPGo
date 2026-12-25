-- Etapa 7: Script de limpeza de tabelas/colunas legadas (diario_wiki_notas, diario_marcos, fundo_*).
-- ATENÇÃO: executar somente após confirmar que todas as branches migraram e não há dados a preservar.

-- 1. Conferir contagens antes de remover:
select count(*) as total_wiki_notas from public.diario_wiki_notas;
select count(*) as total_marcos from public.diario_marcos;
select count(*) as total_quadros_com_fundo_legado from public.diario_quadros where fundo_url is not null;

-- 2. Descomentar quando estiver pronto para remover definitivamente:
-- drop table if exists public.diario_wiki_notas;
-- drop table if exists public.diario_marcos;
-- alter table public.diario_quadros drop column if exists fundo_url, drop column if exists fundo_largura, drop column if exists fundo_altura;
