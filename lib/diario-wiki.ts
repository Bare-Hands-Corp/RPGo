// Carrega a wiki v3 de uma mesa para o que a pessoa pode ver. Só servidor.
// Regras puras em lib/diario/ (paginas, visibilidade, relacoes, modelos).

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { acessoAoDiario, sincronizarPaginasDePersonagens } from "@/lib/diario";
import { carregarCalendario } from "@/lib/calendario/carregar";
import { carregarQuadros } from "@/lib/diario-quadros";
import type { QuadroResumoDTO } from "@/lib/diario-quadro-tipos";
import { docParaLegado, type No } from "@/lib/diario/documento";
import { separadorValido, type Separador } from "@/lib/diario/tempo";
import { normalizarTipoFicha, type CalendarioDiarioDTO, type SessaoDiarioDTO } from "@/lib/diario-tipos";
import {
  categoriaDoTipoAntigo,
  lerCampos,
  lerExtras,
  lerFiltros,
  lerValores,
  naWiki,
  semeaduraDeFabrica,
  tipoAntigoDaCategoria,
  valoresDoLegado,
  type CategoriaDTO,
  type ColecaoDTO,
  type PaginaDTO,
  type RelacaoDTO,
} from "@/lib/diario/paginas";
import { voltaDe } from "@/lib/diario/relacoes";
import type { Acesso } from "@/lib/diario/visibilidade";

// Uma anotação que cita páginas da wiki: as públicas aparecem em "Anotações da
// mesa"; as próprias (privadas) só entram na contagem "no seu caderno".
export type NotaCitanteDTO = {
  id: string;
  autorId: string;
  sessaoId: string | null;
  titulo: string | null;
  corpo: string; // vazio nas privadas (a tela só conta)
  publica: boolean;
  criadaEm: string;
  citam: string[]; // ids das páginas citadas
};

// O resumo é gravado como documento do editor; os de antes dele só têm o texto.
const resumoDe = (r: { resumo: Prisma.JsonValue; resumoTexto: string }) => (r.resumo ? docParaLegado(r.resumo as No) : r.resumoTexto);

// O resumo que a mesa escreve (de um pedaço ou de uma sessão), no formato de texto rico.
export type ResumoDTO = { resumo: string; resumoPor: string | null; resumoEm: string | null };

export type PedacoDTO = ResumoDTO & { id: string; titulo: string; cor: string | null; ordem: number };

export type SessaoCronicaDTO = SessaoDiarioDTO & ResumoDTO & { pedacoId: string | null; ordem: number | null };

export type DadosWiki = {
  mesaNome: string;
  meuId: string;
  ehNarrador: boolean;
  narradorId: string;
  categorias: CategoriaDTO[];
  paginas: PaginaDTO[];
  relacoes: RelacaoDTO[];
  colecoes: ColecaoDTO[];
  // Página citada por outra página (backlink): alvo → origens.
  citadaPor: Record<string, string[]>;
  notas: NotaCitanteDTO[];
  // Anotações marcadas à mão no sistema antigo (página → notas). Sai na etapa 7.
  notasMarcadas: Record<string, string[]>;
  // Páginas onde o usuário atual tem camada pessoal ("O que eu sei").
  minhasCamadas: string[];
  sessoes: SessaoCronicaDTO[];
  pedacos: PedacoDTO[];
  separador: Separador;
  // Quadros onde a pessoa pode pendurar uma página (null = não carregou).
  quadros: QuadroResumoDTO[] | null;
  autores: Record<string, string>;
  // Quem mais participa da mesa, fora o narrador (para escolher editores).
  membros: { id: string; nome: string }[];
  calendario: CalendarioDiarioDTO | null;
};

// A mesa ganha as categorias de fábrica (uma vez) e as fichas sem categoria
// (criadas pelas telas antigas) são adotadas pela equivalente ao `tipo`.
// Idempotente e barata quando não há nada a fazer: uma contagem e uma busca.
export async function garantirCategorias(mesaId: string, total?: number): Promise<void> {
  total ??= await prisma.diarioCategoria.count({ where: { mesaId } });
  if (total === 0) {
    await prisma.diarioCategoria.createMany({
      data: semeaduraDeFabrica().map((c) => ({ ...c, mesaId, campos: c.campos as Prisma.InputJsonValue })),
      skipDuplicates: true, // outra requisição semeou ao mesmo tempo (índice mesa+chave)
    });
  }
  const soltas = await prisma.diarioFicha.findMany({ where: { mesaId, categoriaId: null }, select: { id: true, tipo: true, campos: true } });
  if (soltas.length === 0) return;
  const cats = await prisma.diarioCategoria.findMany({ where: { mesaId }, orderBy: { ordem: "asc" } });
  if (cats.length === 0) return;
  const porChave = new Map(cats.map((c) => [c.chave, c]));
  await prisma.$transaction(
    soltas.map((f) => {
      const cat = porChave.get(categoriaDoTipoAntigo(normalizarTipoFicha(f.tipo))) ?? cats[0];
      const valores = valoresDoLegado(f.campos, lerCampos(cat.campos));
      // `categoriaId: null` no filtro: se outra requisição já adotou, não sobrescreve.
      return prisma.diarioFicha.updateMany({
        where: { id: f.id, categoriaId: null },
        data: { categoriaId: cat.id, valores: valores as Prisma.InputJsonValue },
      });
    }),
  );
}

// null = a pessoa não participa da mesa.
export async function carregarWiki(mesaId: string, userId: string): Promise<DadosWiki | null> {
  const acesso: Acesso | null = await acessoAoDiario(mesaId, userId);
  if (!acesso) return null;

  // Em paralelo: as páginas dos personagens (falha não derruba a wiki) e a
  // contagem de categorias. A adoção vem depois, para pegar as páginas novas.
  const [, totalCategorias] = await Promise.all([
    sincronizarPaginasDePersonagens(mesaId).catch(() => {}),
    prisma.diarioCategoria.count({ where: { mesaId } }),
  ]);
  await garantirCategorias(mesaId, totalCategorias);

  const filtroLeitura = acesso.narrador ? {} : { OR: [{ autorId: acesso.userId }, { visibilidade: "publica" }] };
  const [mesa, cats, fichas, colecoes, sessoes, membros, cal, todasRelacoes, marcadas, pedacos, config, quadros, camadas] = await Promise.all([
    prisma.mesa.findUniqueOrThrow({ where: { id: mesaId }, select: { nome: true, userId: true } }),
    prisma.diarioCategoria.findMany({ where: { mesaId }, orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }] }),
    prisma.diarioFicha.findMany({
      where: { mesaId, ...filtroLeitura },
      orderBy: { nome: "asc" },
      include: { retratos: { orderBy: { ordem: "asc" } } },
    }),
    prisma.diarioColecao.findMany({ where: { mesaId }, orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }] }),
    prisma.sessao.findMany({ where: { mesaId }, orderBy: { iniciadaEm: "desc" } }),
    prisma.personagem.findMany({
      where: { OR: [{ mesaId }, { dono: { mesaId } }], donoPersonagemId: null },
      select: { userId: true, nome: true },
    }),
    carregarCalendario(mesaId, { isNarrador: acesso.narrador }),
    // Da mesa inteira; abaixo ficam só as entre páginas que esta pessoa vê.
    prisma.diarioRelacao.findMany({ where: { mesaId }, orderBy: { criadaEm: "asc" } }),
    prisma.diarioWikiNota.findMany({ where: { ficha: { mesaId } }, select: { fichaId: true, notaId: true } }),
    prisma.diarioPedaco.findMany({ where: { mesaId }, orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }] }),
    prisma.diarioConfig.findUnique({ where: { mesaId } }),
    // A lista de quadros não pode derrubar a wiki.
    carregarQuadros(mesaId, userId).catch(() => null),
    prisma.diarioCamadaPessoal.findMany({ where: { userId: acesso.userId, ficha: { mesaId } }, select: { fichaId: true } }),
  ]);

  const chaveDe = new Map(cats.map((c) => [c.id, c.chave]));
  const visiveis = fichas.filter((f) => naWiki(acesso, f));
  const ids = visiveis.map((f) => f.id);
  const idSet = new Set(ids);

  const relacoes = todasRelacoes.filter((r) => idSet.has(r.deId) && idSet.has(r.paraId));
  const mencoes = await prisma.diarioMencao.findMany({ where: { alvoTipo: "ficha", alvoId: { in: ids } } });

  // Backlinks de páginas: só de origens que também estão na wiki desta pessoa.
  const citadaPor: Record<string, string[]> = {};
  for (const m of mencoes) {
    if (m.origemTipo !== "ficha" || !idSet.has(m.origemId)) continue;
    (citadaPor[m.alvoId] ??= []).push(m.origemId);
  }

  // Anotações que citam páginas (ou que foram marcadas à mão): públicas e as minhas.
  const citamPorNota = new Map<string, string[]>();
  for (const m of mencoes) if (m.origemTipo === "nota") citamPorNota.set(m.origemId, [...(citamPorNota.get(m.origemId) ?? []), m.alvoId]);
  const idsNotas = [...new Set([...citamPorNota.keys(), ...marcadas.filter((w) => idSet.has(w.fichaId)).map((w) => w.notaId)])];
  // Todas as públicas (a linha do tempo mostra por sessão) e as minhas que citam.
  const notas = await prisma.diarioNota.findMany({
    where: { mesaId, OR: [{ visibilidade: "publica" }, { id: { in: idsNotas }, autorId: acesso.userId }] },
    orderBy: { criadaEm: "desc" },
    select: { id: true, autorId: true, sessaoId: true, titulo: true, corpo: true, visibilidade: true, criadaEm: true },
  });
  const notasLidas = new Set(notas.map((n) => n.id));
  const notasMarcadas: Record<string, string[]> = {};
  for (const w of marcadas) if (idSet.has(w.fichaId) && notasLidas.has(w.notaId)) (notasMarcadas[w.fichaId] ??= []).push(w.notaId);

  const autores: Record<string, string> = {};
  for (const m of membros) autores[m.userId] = autores[m.userId] ? `${autores[m.userId]}, ${m.nome}` : m.nome;
  const jogadores = Object.entries(autores)
    .filter(([id]) => id !== mesa.userId && id !== acesso.userId)
    .map(([id, nome]) => ({ id, nome }));
  autores[mesa.userId] = "Narrador";

  return {
    mesaNome: mesa.nome,
    meuId: acesso.userId,
    ehNarrador: acesso.narrador,
    narradorId: mesa.userId,
    categorias: cats.map((c) => ({
      id: c.id,
      chave: c.chave,
      nome: c.nome,
      plural: c.plural,
      icone: c.icone,
      cor: c.cor,
      campos: lerCampos(c.campos),
      deFabrica: c.deFabrica,
    })),
    paginas: visiveis.map((f) => ({
      id: f.id,
      autorId: f.autorId,
      nome: f.nome,
      apelidos: f.apelidos,
      categoriaId: f.categoriaId,
      tipo: f.categoriaId ? tipoAntigoDaCategoria(chaveDe.get(f.categoriaId)) : normalizarTipoFicha(f.tipo),
      valores: lerValores(f.valores),
      extras: lerExtras(f.extras),
      retratos:
        f.retratos.length > 0
          ? f.retratos.map((r) => ({ id: r.id, url: r.url, legenda: r.legenda }))
          : f.retratoUrl
            ? [{ id: "legado", url: f.retratoUrl, legenda: "" }]
            : [],
      resumo: f.resumo,
      visibilidade: f.visibilidade,
      editores: f.editores,
      doPersonagem: !!f.personagemId,
      pedacoId: f.pedacoId,
      dia: f.dia,
      ordem: f.ordemCronica,
      criadaEm: f.criadaEm.toISOString(),
      atualizadaEm: f.atualizadaEm.toISOString(),
    })),
    relacoes: relacoes.map((r) => ({ id: r.id, deId: r.deId, paraId: r.paraId, ida: r.verbo, volta: voltaDe(r.verbo, r.volta) })),
    colecoes: colecoes.map((c) => ({ id: c.id, autorId: c.autorId, nome: c.nome, categoriaId: c.categoriaId, filtros: lerFiltros(c.filtros) })),
    citadaPor,
    notas: notas.map((n) => {
      const publica = n.visibilidade === "publica";
      return {
        id: n.id,
        autorId: n.autorId,
        sessaoId: n.sessaoId,
        titulo: publica ? n.titulo : null,
        corpo: publica ? n.corpo : "",
        publica,
        criadaEm: n.criadaEm.toISOString(),
        citam: (citamPorNota.get(n.id) ?? []).filter((id) => idSet.has(id)),
      };
    }),
    notasMarcadas,
    minhasCamadas: camadas.map((c) => c.fichaId),
    sessoes: sessoes.map((s) => ({
      id: s.id,
      numero: s.numero,
      titulo: s.titulo,
      iniciadaEm: s.iniciadaEm.toISOString(),
      encerradaEm: s.encerradaEm?.toISOString() ?? null,
      ativa: s.encerradaEm === null,
      retroativa: s.retroativa,
      pedacoId: s.pedacoId,
      ordem: s.ordemCronica,
      resumo: resumoDe(s),
      resumoPor: s.resumoPor,
      resumoEm: s.resumoEm?.toISOString() ?? null,
    })),
    pedacos: pedacos.map((p) => ({
      id: p.id,
      titulo: p.titulo,
      cor: p.cor,
      ordem: p.ordem,
      resumo: resumoDe(p),
      resumoPor: p.resumoPor,
      resumoEm: p.resumoEm?.toISOString() ?? null,
    })),
    separador: separadorValido(config && { singular: config.separadorSingular, plural: config.separadorPlural, genero: config.separadorGenero as "m" | "f" }),
    quadros,
    autores,
    membros: jogadores,
    calendario: cal
      ? { config: cal.config, hoje: cal.dataAtualDias, eventos: cal.eventos.map((e) => ({ id: e.id, titulo: e.titulo, dataDias: e.dataDias })) }
      : null,
  };
}
