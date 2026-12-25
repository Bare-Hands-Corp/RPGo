-- Diário v3: mesmas regras do prisma/diario-rls.sql. RLS ligado e nenhuma
-- política: só o servidor (Prisma) lê e grava; a chave pública não vê nada.
-- NÃO adicionar estas tabelas à publicação do Realtime.
--   npx prisma db execute --file prisma/diario-v3-rls.sql
-- Rodar de novo não muda nada.

alter table public.diario_config           enable row level security;
alter table public.diario_pedacos          enable row level security;
alter table public.diario_categorias       enable row level security;
alter table public.diario_camada_pessoal   enable row level security;
alter table public.diario_colecoes         enable row level security;
alter table public.diario_lacunas          enable row level security;
alter table public.diario_lacuna_respostas enable row level security;
alter table public.diario_leituras         enable row level security;
alter table public.diario_votos            enable row level security;
alter table public.diario_quadro_fatos     enable row level security;
