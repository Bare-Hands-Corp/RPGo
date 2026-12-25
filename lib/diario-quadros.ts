// Quadros de investigação: leitura no servidor. Só servidor.
// Toda leitura passa pela permissão de lib/diario-quadro-permissao.ts; as tabelas
// têm RLS fechado e ficam fora do Realtime (o navegador nunca lê direto do banco).

import { prisma } from "@/lib/prisma";
import { acessoAoDiario, filtroLeituraDiario, podeLerDiario, type AcessoDiario } from "@/lib/diario";
import { textoPuroRico } from "@/lib/descricao-rica";
import { normalizarTipoFicha } from "@/lib/diario-tipos";
import {
  filtroListaQuadros,
  permissoesDoQuadro,
  podeRestaurarCartao,
  type AcessoQuadro,
  type Compartilhado,
  type QuadroPermissao,
} from "@/lib/diario-quadro-permissao";
import {
  LIMITES_QUADRO,
  ehCorCartao,
  ehAlinhamento,
  ehCorLigacao,
  ehCorTexto,
  ehFormatoCartao,
  ehNivelAcesso,
  ehTipoCartao,
  ehTracoLigacao,
  type CartaoDTO,
  type ConteudoQuadroDTO,
  type FundoQuadro,
  type ItemLixeiraDTO,
  type MudancasQuadroDTO,
  type RefNotaDTO,
  type RefPaginaDTO,
  type RefSessaoDTO,
  type LigacaoDTO,
  type PapelNoQuadro,
  type QuadroResumoDTO,
  type TipoQuadro,
} from "@/lib/diario-quadro-tipos";
import { ehStatusTeoria, resumirVotos, type VotoRegistro } from "@/lib/diario/quadro-cartoes";
import { direcaoDeSetaLegada, ehPontoEncaixe, ehTipoLigacao, normalizarCorLigacao } from "@/lib/diario/quadro-ligacoes";
import { projetarFatosNoQuadro, type AjusteFatoQuadro } from "@/lib/diario/quadro-sinc";
import { filtrar as filtrarColecao, indexar as indexarColecao } from "@/lib/diario/colecoes";
import { lerCampos, lerFiltros, lerValores } from "@/lib/diario/paginas";
import { voltaDe, type Relacao } from "@/lib/diario/relacoes";

export const NOME_QUADRO_DA_MESA = "Quadro da mesa";

// Cada mesa tem um quadro público. Cria na primeira vez; o índice único parcial do banco
// garante que duas pessoas abrindo ao mesmo tempo não criem dois.
export async function garantirQuadroDaMesa(mesaId: string): Promise<void> {
  const existe = await prisma.diarioQuadro.findFirst({ where: { mesaId, tipo: "mesa" }, select: { id: true } });
  if (existe) return;
  await prisma.diarioQuadro.createMany({
    data: [{ mesaId, tipo: "mesa", nome: NOME_QUADRO_DA_MESA }],
    skipDuplicates: true,
  });
}

function papelDe(a: AcessoQuadro, q: { tipo: string; donoId: string | null }, comp: Compartilhado): PapelNoQuadro {
  if (q.tipo === "mesa") return "mesa";
  if (q.donoId === a.userId) return "dono";
  if (comp) return "compartilhado";
  return "narrador";
}

// Lista de quadros que a pessoa enxerga (null = fora da mesa).
// `comoUserId`: o narrador vendo a ficha de um jogador recebe a lista COMO esse jogador (o quadro da mesa, os dele e os
// compartilhados com ele). Abrir um quadro continua com o acesso do narrador, que só lê o que não é dele.
export async function carregarQuadros(mesaId: string, userId: string, opts?: { comoUserId?: string }): Promise<QuadroResumoDTO[] | null> {
  const real = await acessoAoDiario(mesaId, userId);
  if (!real) return null;
  let acesso = real;
  if (opts?.comoUserId && opts.comoUserId !== userId) {
    if (!real.narrador) return null;
    const como = await acessoAoDiario(mesaId, opts.comoUserId);
    if (!como) return null;
    acesso = como;
  }
  await garantirQuadroDaMesa(mesaId).catch(() => {});

  const linhas = await prisma.diarioQuadro.findMany({
    where: { mesaId, ...filtroListaQuadros(acesso) },
    orderBy: { atualizadoEm: "desc" },
    include: {
      // Cartões ocultos só contam pro narrador.
      _count: { select: { cartoes: { where: { apagadoEm: null, ...(acesso.narrador ? {} : { oculto: false }) } } } },
      acessos: { where: { userId: acesso.userId } },
    },
  });

  return linhas.map((q) => {
    const nivel = q.acessos[0] && ehNivelAcesso(q.acessos[0].nivel) ? q.acessos[0].nivel : null;
    return {
      id: q.id,
      tipo: q.tipo as TipoQuadro,
      nome: q.nome,
      donoId: q.donoId,
      papel: papelDe(acesso, q, nivel),
      nivel,
      cartoes: q._count.cartoes,
      sincronizar: q.sincronizar,
      fundoUrl: q.fundoUrl,
      atualizadoEm: q.atualizadoEm.toISOString(),
      permissoes: permissoesDoQuadro(acesso, q, nivel),
    };
  });
}

export type QuadroAbertoDTO = QuadroResumoDTO & {
  // Imagem de fundo com o tamanho (o quadro vira mapa).
  fundo: FundoQuadro;
  mesaNome: string;
  meuId: string;
  ehNarrador: boolean;
  // Nome de quem é cada pessoa (dono do quadro, autores dos cartões).
  autores: Record<string, string>;
};

// Um quadro, pra abrir em tela cheia. null = não existe ou a pessoa não pode ver.
export async function carregarQuadro(mesaId: string, quadroId: string, userId: string): Promise<QuadroAbertoDTO | null> {
  const acesso = await acessoAoDiario(mesaId, userId);
  if (!acesso) return null;
  const q = await prisma.diarioQuadro.findFirst({
    where: { id: quadroId, mesaId },
    include: {
      _count: { select: { cartoes: { where: { apagadoEm: null, ...(acesso.narrador ? {} : { oculto: false }) } } } },
      acessos: { where: { userId } },
      mesa: { select: { nome: true, userId: true } },
    },
  });
  if (!q) return null;
  const nivel = q.acessos[0] && ehNivelAcesso(q.acessos[0].nivel) ? q.acessos[0].nivel : null;
  const permissoes = permissoesDoQuadro(acesso, q, nivel);
  if (!permissoes.ver) return null;

  const membros = await prisma.personagem.findMany({
    where: { OR: [{ mesaId }, { dono: { mesaId } }], donoPersonagemId: null },
    select: { userId: true, nome: true },
  });
  const autores: Record<string, string> = {};
  for (const m of membros) autores[m.userId] = autores[m.userId] ? `${autores[m.userId]}, ${m.nome}` : m.nome;
  autores[q.mesa.userId] = "Narrador";

  return {
    id: q.id,
    tipo: q.tipo as TipoQuadro,
    nome: q.nome,
    donoId: q.donoId,
    papel: papelDe(acesso, q, nivel),
    nivel,
    cartoes: q._count.cartoes,
    sincronizar: q.sincronizar,
    fundoUrl: q.fundoUrl,
    atualizadoEm: q.atualizadoEm.toISOString(),
    permissoes,
    fundo: q.fundoUrl && q.fundoLargura && q.fundoAltura ? { url: q.fundoUrl, largura: q.fundoLargura, altura: q.fundoAltura } : null,
    mesaNome: q.mesa.nome,
    meuId: acesso.userId,
    ehNarrador: acesso.narrador,
    autores,
  };
}

// ─── Conteúdo (cartões, ligações e o que eles referenciam) ────────────────

const previa = (texto: string, max: number) => {
  const t = textoPuroRico(texto).replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

const dtoCartao = (
  c: {
    id: string; tipo: string; formato: string; x: number; y: number; largura: number; altura: number; z: number;
    cor: string; texto: string; fonteTamanho: number | null; alinhamento: string; corTexto: string; negrito: boolean;
    italico: boolean; status: string | null; paiId: string | null; dia: number | null;
    refId: string | null; url: string | null; autorId: string; sessaoId: string | null;
    oculto: boolean; reveladoSessaoId: string | null; criadoEm: Date;
    votos?: VotoRegistro[];
  },
  userId = "",
): CartaoDTO => ({
  id: c.id,
  tipo: ehTipoCartao(c.tipo) ? c.tipo : "postit",
  formato: ehFormatoCartao(c.formato) ? c.formato : "cartao",
  x: c.x,
  y: c.y,
  largura: c.largura,
  altura: c.altura,
  z: c.z,
  cor: ehCorCartao(c.cor) ? c.cor : "amarelo",
  texto: c.texto,
  fonte: c.fonteTamanho,
  alinhamento: ehAlinhamento(c.alinhamento) ? c.alinhamento : "esquerda",
  corTexto: ehCorTexto(c.corTexto) ? c.corTexto : "padrao",
  negrito: c.negrito,
  italico: c.italico,
  status: ehStatusTeoria(c.status) ? c.status : null,
  paiId: c.paiId,
  dia: c.dia,
  ...(c.tipo === "teoria" ? { votos: resumirVotos(c.votos ?? [], userId) } : {}),
  refId: c.refId,
  url: c.url,
  autorId: c.autorId,
  sessaoId: c.sessaoId,
  oculto: c.oculto,
  reveladoSessaoId: c.reveladoSessaoId,
  criadoEm: c.criadoEm.toISOString(),
});

export const dtoCartaoDe = dtoCartao;

export const dtoLigacaoDe = (l: {
  id: string; deId: string; paraId: string; rotulo: string; cor: string; traco: string; seta: boolean;
  tipo: string; status: string | null; direcao: string; volta: string | null;
  pontoDe: string | null; pontoPara: string | null; rotuloDx: number; rotuloDy: number;
  autorId: string; oculto: boolean; reveladoSessaoId: string | null;
}): LigacaoDTO => {
  const direcao = direcaoDeSetaLegada(l.direcao, l.seta);
  return {
    id: l.id,
    deId: l.deId,
    paraId: l.paraId,
    rotulo: l.rotulo,
    cor: normalizarCorLigacao(l.cor),
    traco: ehTracoLigacao(l.traco) ? l.traco : "continuo",
    seta: direcao === "ida" || direcao === "ambas",
    tipo: ehTipoLigacao(l.tipo) ? l.tipo : "livre",
    status: ehStatusTeoria(l.status) ? l.status : null,
    direcao,
    volta: l.volta,
    pontoDe: ehPontoEncaixe(l.pontoDe) ? l.pontoDe : null,
    pontoPara: ehPontoEncaixe(l.pontoPara) ? l.pontoPara : null,
    rotuloDx: l.rotuloDx,
    rotuloDy: l.rotuloDy,
    autorId: l.autorId,
    oculto: l.oculto,
    reveladoSessaoId: l.reveladoSessaoId,
  };
};

// Cartões e ligações de um quadro que a pessoa pode ver, e o que eles referenciam (só o que ela pode ler).
export async function carregarConteudoQuadro(
  mesaId: string,
  quadroId: string,
  acesso: AcessoDiario,
): Promise<ConteudoQuadroDTO> {
  const agora = new Date().toISOString();
  // Lixeira: o que passou do prazo some de vez. Falha aqui não impede abrir o quadro.
  const limite = new Date(Date.now() - LIMITES_QUADRO.lixeiraDias * 86_400_000);
  await prisma.diarioCartao.deleteMany({ where: { quadroId, apagadoEm: { lt: limite } } }).catch(() => {});
  await prisma.diarioLigacao.deleteMany({ where: { quadroId, apagadoEm: { lt: limite } } }).catch(() => {});

  const ocultos = acesso.narrador ? {} : { oculto: false };
  const [quadroMeta, cartoes, ligacoes, ajustesFatos] = await Promise.all([
    prisma.diarioQuadro.findUnique({ where: { id: quadroId }, select: { sincronizar: true } }),
    prisma.diarioCartao.findMany({
      where: { quadroId, apagadoEm: null, ...ocultos },
      orderBy: { criadoEm: "asc" },
      include: { votos: { select: { userId: true, valor: true } } },
    }),
    prisma.diarioLigacao.findMany({ where: { quadroId, apagadoEm: null, ...ocultos }, orderBy: { criadoEm: "asc" } }),
    prisma.diarioQuadroFato.findMany({ where: { quadroId } }),
  ]);
  const sincronizar = quadroMeta?.sincronizar ?? false;
  const idsCartao = new Set(cartoes.map((c) => c.id));
  const refNotas = cartoes.filter((c) => c.tipo === "nota" && c.refId).map((c) => c.refId as string);

  const filtro = filtroLeituraDiario(acesso);
  const [fichas, categorias, relacoesRaw, colecoesRaw, notas, sessoes] = await Promise.all([
    prisma.diarioFicha.findMany({
      where: { mesaId, ...filtro },
      orderBy: { nome: "asc" },
      include: { retratos: { orderBy: { ordem: "asc" }, take: 1 } },
    }),
    prisma.diarioCategoria.findMany({
      where: { mesaId },
      orderBy: { ordem: "asc" },
      select: { id: true, nome: true, icone: true, cor: true, campos: true },
    }),
    prisma.diarioRelacao.findMany({ where: { mesaId } }),
    prisma.diarioColecao.findMany({ where: { mesaId }, orderBy: { nome: "asc" } }),
    // Do jogador e públicas, mais as que algum cartão aponta (se ele puder ler).
    prisma.diarioNota.findMany({
      where: { mesaId, OR: [{ autorId: acesso.userId }, { visibilidade: "publica" }, ...(refNotas.length ? [{ id: { in: refNotas } }] : [])] },
      orderBy: { criadaEm: "desc" },
      take: 400,
    }),
    prisma.sessao.findMany({ where: { mesaId }, orderBy: { iniciadaEm: "desc" } }),
  ]);

  const fichasLegiveis = new Set(fichas.map((f) => f.id));
  const relacoesVisiveis: Relacao[] = relacoesRaw
    .filter((r) => fichasLegiveis.has(r.deId) && fichasLegiveis.has(r.paraId))
    .map((r) => ({ id: r.id, deId: r.deId, paraId: r.paraId, ida: r.verbo, volta: r.volta ?? voltaDe(r.verbo) }));

  const paginasNoQuadro = new Set(
    cartoes.filter((c) => c.tipo === "pagina" && c.refId).map((c) => c.refId as string),
  );
  const ajustesPorRelacao = new Map<string, AjusteFatoQuadro>(
    ajustesFatos.map((a) => [
      a.relacaoId,
      {
        relacaoId: a.relacaoId,
        pontoDe: ehPontoEncaixe(a.pontoDe) ? a.pontoDe : null,
        pontoPara: ehPontoEncaixe(a.pontoPara) ? a.pontoPara : null,
        direcao: direcaoDeSetaLegada(a.direcao, true),
        cor: a.cor ? normalizarCorLigacao(a.cor) : null,
        rotuloDx: a.rotuloDx,
        rotuloDy: a.rotuloDy,
        escondido: a.escondido,
      },
    ]),
  );
  const fatos = sincronizar ? projetarFatosNoQuadro(paginasNoQuadro, relacoesVisiveis, ajustesPorRelacao) : [];

  const todosCampos = categorias.flatMap((c) => lerCampos(c.campos));
  const paginasFiltraveis = fichas.map((f) => ({
    id: f.id,
    categoria: f.categoriaId,
    valores: lerValores(f.valores),
  }));
  const indiceCol = indexarColecao(paginasFiltraveis, todosCampos, relacoesVisiveis);
  const colecoes = colecoesRaw.map((col) => ({
    id: col.id,
    nome: col.nome,
    paginaIds: filtrarColecao(paginasFiltraveis, indiceCol, lerFiltros(col.filtros), col.categoriaId).map((p) => p.id),
  }));

  const sessaoAtual = sessoes.find((s) => s.encerradaEm === null) ?? sessoes[0] ?? null;
  return {
    agora,
    cartoes: cartoes.map((c) => dtoCartao(c, acesso.userId)),
    ligacoes: ligacoes.filter((l) => idsCartao.has(l.deId) && idsCartao.has(l.paraId)).map(dtoLigacaoDe),
    paginas: fichas.map((f) => ({
      id: f.id,
      nome: f.nome,
      tipo: normalizarTipoFicha(f.tipo),
      categoriaId: f.categoriaId,
      fotoUrl: f.retratos[0]?.url ?? f.retratoUrl ?? null,
      previa: previa(f.resumo, 220),
      visibilidade: f.visibilidade,
      autorId: f.autorId,
    })),
    categorias: categorias.map((c) => ({ id: c.id, nome: c.nome, icone: c.icone, cor: c.cor })),
    sincronizar,
    fatos,
    relacoes: relacoesVisiveis,
    colecoes,
    notas: notas
      .filter((n) => podeLerDiario(acesso, n))
      .map((n) => ({
        id: n.id,
        titulo: n.titulo,
        previa: previa(n.corpo, 240),
        sessaoId: n.sessaoId,
        autorId: n.autorId,
        visibilidade: n.visibilidade,
        criadaEm: n.criadaEm.toISOString(),
      })),
    sessoes: sessoes.map((s) => ({
      id: s.id,
      numero: s.numero,
      titulo: s.titulo,
      ativa: s.encerradaEm === null,
      iniciadaEm: s.iniciadaEm.toISOString(),
      retroativa: s.retroativa,
    })),
    sessaoAtualId: sessaoAtual?.id ?? null,
  };
}

// ─── Mudanças desde um instante (sincronia entre quem está no quadro) ──────

const dtoPagina = (f: {
  id: string; nome: string; tipo: string; categoriaId: string | null; resumo: string; visibilidade: string; autorId: string; retratoUrl: string | null;
  retratos: { url: string }[];
}): RefPaginaDTO => ({
  id: f.id,
  nome: f.nome,
  tipo: normalizarTipoFicha(f.tipo),
  categoriaId: f.categoriaId,
  fotoUrl: f.retratos[0]?.url ?? f.retratoUrl ?? null,
  previa: previa(f.resumo, 220),
  visibilidade: f.visibilidade,
  autorId: f.autorId,
});

const dtoNota = (n: {
  id: string; titulo: string | null; corpo: string; sessaoId: string | null; autorId: string; visibilidade: string; criadaEm: Date;
}): RefNotaDTO => ({
  id: n.id,
  titulo: n.titulo,
  previa: previa(n.corpo, 240),
  sessaoId: n.sessaoId,
  autorId: n.autorId,
  visibilidade: n.visibilidade,
  criadaEm: n.criadaEm.toISOString(),
});

const dtoSessao = (s: { id: string; numero: number | null; titulo: string | null; encerradaEm: Date | null; iniciadaEm: Date; retroativa: boolean }): RefSessaoDTO => ({
  id: s.id,
  numero: s.numero,
  titulo: s.titulo,
  ativa: s.encerradaEm === null,
  iniciadaEm: s.iniciadaEm.toISOString(),
  retroativa: s.retroativa,
});

// As páginas, anotações e sessões que estes cartões apontam (só o que a pessoa pode ler).
async function referenciasDe(
  mesaId: string,
  acesso: AcessoDiario,
  cartoes: { tipo: string; refId: string | null }[],
): Promise<Pick<MudancasQuadroDTO, "paginas" | "notas" | "sessoes">> {
  const ids = (tipo: string) => [...new Set(cartoes.filter((c) => c.tipo === tipo && c.refId).map((c) => c.refId as string))];
  const [fichaIds, notaIds, sessaoIds] = [ids("pagina"), ids("nota"), ids("sessao")];
  const [fichas, notas, sessoes] = await Promise.all([
    fichaIds.length
      ? prisma.diarioFicha.findMany({
          where: { mesaId, id: { in: fichaIds }, ...filtroLeituraDiario(acesso) },
          include: { retratos: { orderBy: { ordem: "asc" }, take: 1 } },
        })
      : [],
    notaIds.length ? prisma.diarioNota.findMany({ where: { mesaId, id: { in: notaIds } } }) : [],
    sessaoIds.length ? prisma.sessao.findMany({ where: { mesaId, id: { in: sessaoIds } } }) : [],
  ]);
  return {
    paginas: fichas.map(dtoPagina),
    notas: notas.filter((n) => podeLerDiario(acesso, n)).map(dtoNota),
    sessoes: sessoes.map(dtoSessao),
  };
}

// O que mudou no quadro depois de `desde`, já filtrado pelo que esta pessoa pode ver. Cartão apagado, ou que
// virou oculto para quem não é narrador, volta em `removidos`. O cliente pede de novo a partir de `agora`.
export async function mudancasDesde(mesaId: string, quadroId: string, acesso: AcessoDiario, desde: Date): Promise<MudancasQuadroDTO> {
  const agora = new Date();
  const [cs, ls] = await Promise.all([
    prisma.diarioCartao.findMany({
      where: { quadroId, atualizadoEm: { gt: desde } },
      include: { votos: { select: { userId: true, valor: true } } },
    }),
    prisma.diarioLigacao.findMany({ where: { quadroId, atualizadoEm: { gt: desde } } }),
  ]);
  const visivel = (c: { apagadoEm: Date | null; oculto: boolean }) => !c.apagadoEm && (acesso.narrador || !c.oculto);
  const cartoes = cs.filter(visivel);
  const removidos = cs.filter((c) => !visivel(c)).map((c) => c.id);

  // Uma ligação só aparece se as duas pontas aparecem.
  const pontas = new Set(ls.flatMap((l) => [l.deId, l.paraId]));
  const conhecidas = new Map(cs.map((c) => [c.id, visivel(c)]));
  const faltam = [...pontas].filter((id) => !conhecidas.has(id));
  if (faltam.length > 0) {
    const outras = await prisma.diarioCartao.findMany({ where: { quadroId, id: { in: faltam } }, select: { id: true, oculto: true, apagadoEm: true } });
    for (const c of outras) conhecidas.set(c.id, visivel(c));
  }
  const ligacaoVisivel = (l: (typeof ls)[number]) => !l.apagadoEm && (acesso.narrador || !l.oculto) && conhecidas.get(l.deId) === true && conhecidas.get(l.paraId) === true;

  const refs = await referenciasDe(mesaId, acesso, cartoes);
  const q = await prisma.diarioQuadro.findUnique({
    where: { id: quadroId },
    select: { fundoUrl: true, fundoLargura: true, fundoAltura: true, sincronizar: true },
  });

  let fatos: ReturnType<typeof projetarFatosNoQuadro> | undefined;
  if (q?.sincronizar) {
    const [cartoesPag, fichasLegiveis, relacoesRaw, ajustesFatos] = await Promise.all([
      prisma.diarioCartao.findMany({
        where: { quadroId, tipo: "pagina", apagadoEm: null, refId: { not: null }, ...(acesso.narrador ? {} : { oculto: false }) },
        select: { refId: true },
      }),
      prisma.diarioFicha.findMany({ where: { mesaId, ...filtroLeituraDiario(acesso) }, select: { id: true } }),
      prisma.diarioRelacao.findMany({ where: { mesaId } }),
      prisma.diarioQuadroFato.findMany({ where: { quadroId } }),
    ]);
    const legiveis = new Set(fichasLegiveis.map((f) => f.id));
    const relacoesVisiveis: Relacao[] = relacoesRaw
      .filter((r) => legiveis.has(r.deId) && legiveis.has(r.paraId))
      .map((r) => ({ id: r.id, deId: r.deId, paraId: r.paraId, ida: r.verbo, volta: r.volta ?? voltaDe(r.verbo) }));
    const paginasNoQuadro = new Set(cartoesPag.map((c) => c.refId as string));
    const ajustesPorRelacao = new Map<string, AjusteFatoQuadro>(
      ajustesFatos.map((a) => [
        a.relacaoId,
        {
          relacaoId: a.relacaoId,
          pontoDe: ehPontoEncaixe(a.pontoDe) ? a.pontoDe : null,
          pontoPara: ehPontoEncaixe(a.pontoPara) ? a.pontoPara : null,
          direcao: direcaoDeSetaLegada(a.direcao, true),
          cor: a.cor ? normalizarCorLigacao(a.cor) : null,
          rotuloDx: a.rotuloDx,
          rotuloDy: a.rotuloDy,
          escondido: a.escondido,
        },
      ]),
    );
    fatos = projetarFatosNoQuadro(paginasNoQuadro, relacoesVisiveis, ajustesPorRelacao);
  }

  return {
    agora: agora.toISOString(),
    fundo: q?.fundoUrl && q.fundoLargura && q.fundoAltura ? { url: q.fundoUrl, largura: q.fundoLargura, altura: q.fundoAltura } : null,
    sincronizar: q?.sincronizar ?? false,
    ...(fatos !== undefined ? { fatos } : {}),
    cartoes: cartoes.map((c) => dtoCartao(c, acesso.userId)),
    removidos,
    ligacoes: ls.filter(ligacaoVisivel).map(dtoLigacaoDe),
    ligacoesRemovidas: ls.filter((l) => !ligacaoVisivel(l)).map((l) => l.id),
    ...refs,
  };
}

// ─── Lixeira ───────────────────────────────────────────────────────────────

export async function listarLixeira(quadroId: string, acesso: AcessoDiario, q: QuadroPermissao, comp: Compartilhado): Promise<ItemLixeiraDTO[]> {
  const linhas = await prisma.diarioCartao.findMany({
    where: { quadroId, apagadoEm: { not: null }, ...(acesso.narrador ? {} : { oculto: false }) },
    orderBy: { apagadoEm: "desc" },
    take: 200,
  });
  return linhas.map((c) => ({
    cartao: dtoCartao(c),
    apagadoEm: (c.apagadoEm as Date).toISOString(),
    apagadoPor: c.apagadoPor,
    venceEm: new Date((c.apagadoEm as Date).getTime() + LIMITES_QUADRO.lixeiraDias * 86_400_000).toISOString(),
    podeRestaurar: podeRestaurarCartao(acesso, q, c, comp),
  }));
}
