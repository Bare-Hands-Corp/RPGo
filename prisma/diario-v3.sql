-- Diário v3 (etapa 0 do docs/plano-diario-v3.md): só ADICIONA tabelas e colunas.
-- Não apaga nem altera tipo de coluna: as telas atuais continuam funcionando até
-- a etapa 7 (limpeza). Mesmo esquema do prisma/diario.sql:
--   npx prisma db execute --file prisma/diario-v3.sql
--   npx prisma db execute --file prisma/diario-v3-rls.sql
-- Rodar de novo não muda nada. NUNCA usar `prisma db push` neste banco.

-- ─── Mesa: separador da história e pedaços (arcos, sagas, capítulos…) ────────

create table if not exists public.diario_config (
  mesa_id            text primary key references public.mesas(id) on delete cascade,
  separador_singular text not null default 'Arco',
  separador_plural   text not null default 'Arcos',
  separador_genero   text not null default 'm', -- m | f (o arco / a saga)
  atualizado_em      timestamp(3) not null default current_timestamp
);

create table if not exists public.diario_pedacos (
  id            text primary key,
  mesa_id       text not null references public.mesas(id) on delete cascade,
  titulo        text not null,
  cor           text,
  ordem         double precision not null default 0,
  resumo        jsonb,          -- documento do editor
  resumo_texto  text not null default '',
  resumo_por    text,
  resumo_em     timestamp(3),
  criado_em     timestamp(3) not null default current_timestamp,
  atualizado_em timestamp(3) not null default current_timestamp
);
create index if not exists diario_pedacos_mesa_id_ordem_idx on public.diario_pedacos (mesa_id, ordem);

alter table public.sessoes add column if not exists pedaco_id text references public.diario_pedacos(id) on delete set null;
alter table public.sessoes add column if not exists resumo jsonb;
alter table public.sessoes add column if not exists resumo_texto text not null default '';
alter table public.sessoes add column if not exists resumo_por text;
alter table public.sessoes add column if not exists resumo_em timestamp(3);
create index if not exists sessoes_pedaco_id_idx on public.sessoes (pedaco_id);

-- ─── Páginas: categorias com modelo, valores, camada pessoal, coleções ───────

create table if not exists public.diario_categorias (
  id            text primary key,
  mesa_id       text not null references public.mesas(id) on delete cascade,
  chave         text not null, -- "personagem", "navio"… (estável; o nome pode mudar)
  nome          text not null,
  plural        text not null,
  icone         text not null default 'fa-tag',
  cor           text not null default '#55577a',
  campos        jsonb not null default '[]', -- lib/diario/modelos.ts (Campo[])
  ordem         double precision not null default 0,
  de_fabrica    boolean not null default false,
  criado_em     timestamp(3) not null default current_timestamp,
  atualizado_em timestamp(3) not null default current_timestamp
);
create unique index if not exists diario_categorias_mesa_id_chave_key on public.diario_categorias (mesa_id, chave);

alter table public.diario_fichas add column if not exists categoria_id text references public.diario_categorias(id) on delete set null;
alter table public.diario_fichas add column if not exists valores jsonb not null default '{}';
alter table public.diario_fichas add column if not exists extras jsonb not null default '[]';
alter table public.diario_fichas add column if not exists pedaco_id text references public.diario_pedacos(id) on delete set null;
alter table public.diario_fichas add column if not exists dia integer;                 -- dataDias (acontecimento)
alter table public.diario_fichas add column if not exists ordem_cronica double precision;
alter table public.diario_fichas add column if not exists resumo_json jsonb;           -- substitui `resumo` (texto) na etapa 2
alter table public.diario_fichas add column if not exists resumo_texto text not null default '';
create index if not exists diario_fichas_categoria_id_idx on public.diario_fichas (categoria_id);
create index if not exists diario_fichas_pedaco_id_idx on public.diario_fichas (pedaco_id);

-- "O que eu sei": a parte de cada pessoa numa página comum (lê o dono e o narrador).
create table if not exists public.diario_camada_pessoal (
  ficha_id      text not null references public.diario_fichas(id) on delete cascade,
  user_id       text not null,
  texto         jsonb,
  texto_puro    text not null default '',
  atualizado_em timestamp(3) not null default current_timestamp,
  primary key (ficha_id, user_id)
);
create index if not exists diario_camada_pessoal_user_id_idx on public.diario_camada_pessoal (user_id);

-- Relação guardada uma vez, com os dois verbos (ida visto de `de`, volta visto de `para`).
alter table public.diario_relacoes add column if not exists volta text;
alter table public.diario_relacoes add column if not exists autor_id text;
alter table public.diario_relacoes add column if not exists atualizada_em timestamp(3) not null default current_timestamp;

-- Chave única contra duplicação (wiki, quadro e resgate gravam relações). Se o
-- banco já tiver duplicatas, o índice NÃO é criado e aparece um aviso: limpar
-- à mão e rodar de novo (nada é apagado por este script).
do $$
begin
  if not exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'diario_relacoes_mesa_de_para_verbo_key') then
    if exists (select 1 from public.diario_relacoes group by mesa_id, de_id, para_id, verbo having count(*) > 1) then
      raise notice 'diario_relacoes tem duplicatas: índice único não criado.';
    else
      create unique index diario_relacoes_mesa_de_para_verbo_key on public.diario_relacoes (mesa_id, de_id, para_id, verbo);
    end if;
  end if;
end $$;

create table if not exists public.diario_colecoes (
  id           text primary key,
  mesa_id      text not null references public.mesas(id) on delete cascade,
  autor_id     text not null,
  nome         text not null,
  categoria_id text references public.diario_categorias(id) on delete cascade,
  filtros      jsonb not null default '{}', -- { campoId: [valores aceitos] }
  ordem        double precision not null default 0,
  criado_em    timestamp(3) not null default current_timestamp
);
create index if not exists diario_colecoes_mesa_id_idx on public.diario_colecoes (mesa_id);

-- ─── Notas ───────────────────────────────────────────────────────────────────

alter table public.diario_notas add column if not exists pedaco_id text references public.diario_pedacos(id) on delete set null;
alter table public.diario_notas add column if not exists editores text[] not null default '{}';
alter table public.diario_notas add column if not exists resgate boolean not null default false; -- escrita no resgate do passado
alter table public.diario_notas add column if not exists corpo_json jsonb;
alter table public.diario_notas add column if not exists texto_puro text not null default '';
create index if not exists diario_notas_pedaco_id_idx on public.diario_notas (pedaco_id);

-- Perguntas abertas (lacunas): memória que falta, fora do jogo. Presas a um pedaço.
create table if not exists public.diario_lacunas (
  id        text primary key,
  mesa_id   text not null references public.mesas(id) on delete cascade,
  pedaco_id text references public.diario_pedacos(id) on delete set null,
  autor_id  text not null,
  pergunta  text not null,
  resolvida boolean not null default false,
  criada_em timestamp(3) not null default current_timestamp
);
create index if not exists diario_lacunas_mesa_id_pedaco_id_idx on public.diario_lacunas (mesa_id, pedaco_id);

create table if not exists public.diario_lacuna_respostas (
  id        text primary key,
  lacuna_id text not null references public.diario_lacunas(id) on delete cascade,
  autor_id  text not null,
  texto     text not null,
  oficial   boolean not null default false,
  criada_em timestamp(3) not null default current_timestamp
);
create index if not exists diario_lacuna_respostas_lacuna_id_idx on public.diario_lacuna_respostas (lacuna_id);

-- Até onde cada um leu (o narrador usa para as bolinhas e os post-its de mudança).
create table if not exists public.diario_leituras (
  user_id   text not null,
  alvo_tipo text not null, -- ficha | nota | caderno
  alvo_id   text not null,
  lido_em   timestamp(3) not null default current_timestamp,
  primary key (user_id, alvo_tipo, alvo_id)
);

-- ─── Quadro ──────────────────────────────────────────────────────────────────

alter table public.diario_quadros add column if not exists sincronizar boolean not null default false;

alter table public.diario_cartoes add column if not exists status text;   -- teoria: aberta | confirmada | descartada
alter table public.diario_cartoes add column if not exists pai_id text;   -- alfinete: o cartão de mapa
alter table public.diario_cartoes add column if not exists italico boolean not null default false;
alter table public.diario_cartoes add column if not exists dia integer;   -- dataDias, para a linha do tempo do quadro
create index if not exists diario_cartoes_pai_id_idx on public.diario_cartoes (pai_id);

-- Uma página aparece no máximo uma vez por quadro (decisão 2.2.4). Mesmo cuidado
-- da chave das relações: com duplicatas, avisa e não cria.
do $$
begin
  if not exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'diario_cartoes_quadro_pagina_key') then
    if exists (
      select 1 from public.diario_cartoes
      where tipo = 'pagina' and ref_id is not null and apagado_em is null
      group by quadro_id, ref_id having count(*) > 1
    ) then
      raise notice 'diario_cartoes tem a mesma página duas vezes num quadro: índice único não criado.';
    else
      create unique index diario_cartoes_quadro_pagina_key on public.diario_cartoes (quadro_id, ref_id)
        where tipo = 'pagina' and ref_id is not null and apagado_em is null;
    end if;
  end if;
end $$;

create table if not exists public.diario_votos (
  cartao_id text not null references public.diario_cartoes(id) on delete cascade,
  user_id   text not null,
  valor     smallint not null, -- +1 | -1
  criado_em timestamp(3) not null default current_timestamp,
  primary key (cartao_id, user_id)
);

alter table public.diario_ligacoes add column if not exists tipo text not null default 'livre'; -- livre | teoria | fato
alter table public.diario_ligacoes add column if not exists status text;
alter table public.diario_ligacoes add column if not exists ponto_de text;   -- t | r | b | l (null = automático)
alter table public.diario_ligacoes add column if not exists ponto_para text;
alter table public.diario_ligacoes add column if not exists rotulo_dx double precision not null default 0;
alter table public.diario_ligacoes add column if not exists rotulo_dy double precision not null default 0;
alter table public.diario_ligacoes add column if not exists volta text;      -- rótulo visto do outro lado

-- `seta` (boolean) vira `direcao`. Preenche uma vez só, ao criar a coluna, para
-- rodar de novo não desfazer o que alguém já mudou.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'diario_ligacoes' and column_name = 'direcao'
  ) then
    alter table public.diario_ligacoes add column direcao text not null default 'nenhuma'; -- nenhuma | ida | volta | ambas
    update public.diario_ligacoes set direcao = 'ida' where seta;
  end if;
end $$;

-- Como um fato da wiki (relação) aparece num quadro sincronizado.
create table if not exists public.diario_quadro_fatos (
  quadro_id  text not null references public.diario_quadros(id) on delete cascade,
  relacao_id text not null references public.diario_relacoes(id) on delete cascade,
  ponto_de   text,
  ponto_para text,
  direcao    text not null default 'ida',
  cor        text,
  rotulo_dx  double precision not null default 0,
  rotulo_dy  double precision not null default 0,
  escondido  boolean not null default false, -- tirado só deste quadro
  primary key (quadro_id, relacao_id)
);
create index if not exists diario_quadro_fatos_relacao_id_idx on public.diario_quadro_fatos (relacao_id);
