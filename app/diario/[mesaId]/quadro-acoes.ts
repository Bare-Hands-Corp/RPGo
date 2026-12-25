"use server";

// Cartões e ligações de um quadro. Cada ação confere a permissão no servidor
// (lib/diario-quadro-permissao.ts) e o conteúdo chega pelo canal do quadro (etapa 4).

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { usuarioDaRequest } from "@/lib/supabase/server";
import { ErroDeUso, executar as executarEm } from "@/lib/acoes";
import { acessoAoDiario, filtroLeituraDiario, podeLerDiario, type AcessoDiario } from "@/lib/diario";
import { avisarQuadro } from "@/lib/diario-aovivo";
import { dtoCartaoDe, dtoLigacaoDe, listarLixeira, mudancasDesde } from "@/lib/diario-quadros";
import { podeEditarCartao, podeEditarQuadro, podeOcultarNoQuadro, podeRestaurarCartao, podeVerQuadro, type Compartilhado } from "@/lib/diario-quadro-permissao";
import { limitarGeometria } from "@/lib/diario-quadro-geo";
import {
  LIMITES_QUADRO as L,
  TAMANHO_PADRAO,
  ehAlinhamento,
  ehCorCartao,
  ehCorTexto,
  ehCorLigacao,
  ehFormatoCartao,
  ehNivelAcesso,
  ehTipoCartao,
  ehTipoReferencia,
  ehTracoLigacao,
  FONTE_MAX,
  FONTE_MIN,
  type Alinhamento,
  type CartaoDTO,
  type CorCartao,
  type CorTexto,
  type CorLigacao,
  type FormatoCartao,
  type ItemLixeiraDTO,
  type LigacaoDTO,
  type MudancasQuadroDTO,
  type ResumoVotos,
  type StatusTeoria,
  type TipoCartao,
  type TracoLigacao,
} from "@/lib/diario-quadro-tipos";
import {
  ehStatusTeoria,
  ehValorVoto,
  resumirVotos,
  type ValorVoto,
} from "@/lib/diario/quadro-cartoes";
import {
  ehCorLigacaoValida,
  ehDirecaoLigacao,
  ehPontoEncaixe,
  ehTipoLigacao,
  limitarDeslocamentoRotulo,
  normalizarCorLigacao,
  type DirecaoLigacao,
  type PontoEncaixe,
  type TipoLigacao,
} from "@/lib/diario/quadro-ligacoes";
import { classificarFatosLocaisParaWiki } from "@/lib/diario/quadro-sinc";
import { canonica, chaveRelacao, voltaDe } from "@/lib/diario/relacoes";

const executar = <T extends object = object>(corpo: () => Promise<T | void>) => executarEm("diario-quadro", corpo);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_POR_CHAMADA = 200;

async function autorizar(mesaId: string): Promise<AcessoDiario> {
  const user = await usuarioDaRequest();
  if (!user) throw new ErroDeUso("Não autenticado.");
  const acesso = await acessoAoDiario(mesaId, user.id);
  if (!acesso) throw new ErroDeUso("Você não participa desta mesa.");
  return acesso;
}

// O quadro, com a permissão de editar já conferida.
async function quadroEditavel(mesaId: string, quadroId: string, acesso: AcessoDiario) {
  const q = await prisma.diarioQuadro.findFirst({
    where: { id: quadroId, mesaId },
    include: { acessos: { where: { userId: acesso.userId } } },
  });
  if (!q) throw new ErroDeUso("Quadro não encontrado.");
  const nivel = q.acessos[0]?.nivel;
  const comp: Compartilhado = ehNivelAcesso(nivel) ? nivel : null;
  if (!podeEditarQuadro(acesso, q, comp)) throw new ErroDeUso("Você não pode editar este quadro.");
  return { q, comp };
}

// Marca o quadro como mexido e avisa quem está nele (aviso sem conteúdo, depois da resposta).
async function tocar(quadroId: string) {
  await prisma.diarioQuadro.update({ where: { id: quadroId }, data: { atualizadoEm: new Date() } });
  after(() => avisarQuadro(quadroId));
}

function textoCartao(v: unknown): string {
  if (v === undefined || v === null) return "";
  if (typeof v !== "string") throw new ErroDeUso("Texto inválido.");
  if (v.length > L.texto) throw new ErroDeUso(`O texto passa de ${L.texto} caracteres.`);
  return v;
}

// Formatação do texto: valores soltos, cada um validado (fonte nula volta ao tamanho padrão do tipo).
type Formato = { fonte?: number | null; alinhamento?: Alinhamento; corTexto?: CorTexto; negrito?: boolean; italico?: boolean };

function lerFormato(m: Formato): { fonteTamanho?: number | null; alinhamento?: Alinhamento; corTexto?: CorTexto; negrito?: boolean; italico?: boolean } {
  const out: { fonteTamanho?: number | null; alinhamento?: Alinhamento; corTexto?: CorTexto; negrito?: boolean; italico?: boolean } = {};
  if (m.fonte !== undefined) {
    if (m.fonte === null) out.fonteTamanho = null;
    else if (typeof m.fonte === "number" && Number.isFinite(m.fonte)) out.fonteTamanho = Math.max(FONTE_MIN, Math.min(FONTE_MAX, Math.round(m.fonte)));
    else throw new ErroDeUso("Tamanho de fonte inválido.");
  }
  if (m.alinhamento !== undefined) {
    if (!ehAlinhamento(m.alinhamento)) throw new ErroDeUso("Alinhamento inválido.");
    out.alinhamento = m.alinhamento;
  }
  if (m.corTexto !== undefined) {
    if (!ehCorTexto(m.corTexto)) throw new ErroDeUso("Cor de texto inválida.");
    out.corTexto = m.corTexto;
  }
  if (m.negrito !== undefined) out.negrito = m.negrito === true;
  if (m.italico !== undefined) out.italico = m.italico === true;
  return out;
}

function urlImagem(v: unknown): string | null {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v !== "string" || v.length > 800 || !/^https?:\/\//i.test(v)) throw new ErroDeUso("Endereço da imagem inválido.");
  return v;
}

function idValido(v: unknown): string {
  if (typeof v !== "string" || !UUID.test(v)) throw new ErroDeUso("Identificador inválido.");
  return v;
}

// A sessão em que as coisas nascem e são reveladas: a ativa, ou a mais recente.
async function sessaoAtual(mesaId: string): Promise<string | null> {
  const s =
    (await prisma.sessao.findFirst({ where: { mesaId, encerradaEm: null }, select: { id: true } })) ??
    (await prisma.sessao.findFirst({ where: { mesaId }, orderBy: { iniciadaEm: "desc" }, select: { id: true } }));
  return s?.id ?? null;
}

// Ocultar guarda só o cadeado; revelar guarda em que sessão a mesa passou a ver ("revelado na Sessão N").
async function dadosDeRevelacao(mesaId: string, oculto: boolean, sessaoId: string | null | undefined) {
  if (oculto) return { oculto: true, reveladoSessaoId: null, reveladoEm: null };
  let id: string | null;
  if (sessaoId) {
    const s = await prisma.sessao.findFirst({ where: { id: sessaoId, mesaId }, select: { id: true } });
    if (!s) throw new ErroDeUso("Sessão não encontrada.");
    id = s.id;
  } else id = await sessaoAtual(mesaId);
  return { oculto: false, reveladoSessaoId: id, reveladoEm: new Date() };
}

// A referência existe nesta mesa e a pessoa pode ler.
async function conferirReferencia(mesaId: string, acesso: AcessoDiario, tipo: TipoCartao, refId: string): Promise<void> {
  if (tipo === "pagina") {
    const f = await prisma.diarioFicha.findFirst({ where: { id: refId, mesaId, ...filtroLeituraDiario(acesso) }, select: { id: true } });
    if (!f) throw new ErroDeUso("Página não encontrada.");
  } else if (tipo === "nota") {
    const n = await prisma.diarioNota.findFirst({ where: { id: refId, mesaId } });
    if (!n || !podeLerDiario(acesso, n)) throw new ErroDeUso("Anotação não encontrada.");
  } else {
    const s = await prisma.sessao.findFirst({ where: { id: refId, mesaId }, select: { id: true } });
    if (!s) throw new ErroDeUso("Sessão não encontrada.");
  }
}

// ─── Cartões ───────────────────────────────────────────────────

export type NovoCartao = {
  // Gerado no navegador: o cartão aparece na hora e o servidor guarda com o mesmo id.
  id: string;
  tipo: TipoCartao;
  x: number;
  y: number;
  largura?: number;
  altura?: number;
  cor?: CorCartao;
  texto?: string;
  refId?: string | null;
  url?: string | null;
  formato?: FormatoCartao;
  status?: StatusTeoria | null;
  paiId?: string | null;
  dia?: number | null;
} & Formato;

export async function criarCartoesQuadro(mesaId: string, quadroId: string, novos: NovoCartao[]) {
  return executar<{ jaExistentes?: Record<string, string> }>(async () => {
    const acesso = await autorizar(mesaId);
    await quadroEditavel(mesaId, quadroId, acesso);
    if (!Array.isArray(novos) || novos.length === 0) return;
    if (novos.length > MAX_POR_CHAMADA) throw new ErroDeUso("Cartões demais de uma vez.");

    const ativos = await prisma.diarioCartao.count({ where: { quadroId, apagadoEm: null } });
    if (ativos + novos.length > L.cartoes) throw new ErroDeUso(`O quadro chegou a ${L.cartoes} cartões. Apague alguns para criar outros.`);

    // Impede página duplicada no mesmo quadro (diario_cartoes_quadro_pagina_key).
    const paginasRefIds = novos
      .filter((n) => n.tipo === "pagina" && typeof n.refId === "string" && UUID.test(n.refId))
      .map((n) => n.refId as string);
    const jaExistentes: Record<string, string> = {};
    const meusIds = new Set(novos.map((n) => n.id));
    const anotarExistentes = async () => {
      if (paginasRefIds.length === 0) return;
      const existentes = await prisma.diarioCartao.findMany({
        where: { quadroId, tipo: "pagina", refId: { in: paginasRefIds }, apagadoEm: null },
        select: { id: true, refId: true },
      });
      for (const e of existentes) {
        if (e.refId && !meusIds.has(e.id)) jaExistentes[e.refId] = e.id;
      }
    };
    await anotarExistentes();

    const sessao =
      (await prisma.sessao.findFirst({ where: { mesaId, encerradaEm: null }, select: { id: true } })) ??
      (await prisma.sessao.findFirst({ where: { mesaId }, orderBy: { iniciadaEm: "desc" }, select: { id: true } }));

    const dados: Prisma.DiarioCartaoCreateManyInput[] = [];
    const vistosNoLote = new Set<string>();
    for (const n of novos) {
      if (!ehTipoCartao(n.tipo)) throw new ErroDeUso("Tipo de cartão inválido.");
      const padrao = TAMANHO_PADRAO[n.tipo];
      const g = limitarGeometria({ x: n.x, y: n.y, largura: n.largura ?? padrao.largura, altura: n.altura ?? padrao.altura });
      let refId: string | null = null;
      if (ehTipoReferencia(n.tipo)) {
        refId = idValido(n.refId);
        if (n.tipo === "pagina") {
          if (jaExistentes[refId] || vistosNoLote.has(refId)) continue;
          vistosNoLote.add(refId);
        }
        await conferirReferencia(mesaId, acesso, n.tipo, refId);
      }
      const status = n.tipo === "teoria" ? (ehStatusTeoria(n.status) ? n.status : "aberta") : null;
      dados.push({
        id: idValido(n.id),
        quadroId,
        autorId: acesso.userId,
        tipo: n.tipo,
        formato: ehFormatoCartao(n.formato) ? n.formato : "cartao",
        x: g.x ?? 0,
        y: g.y ?? 0,
        largura: g.largura ?? padrao.largura,
        altura: g.altura ?? padrao.altura,
        cor: ehCorCartao(n.cor) ? n.cor : n.tipo === "teoria" ? "roxo" : "amarelo",
        texto: n.tipo === "pagina" || n.tipo === "nota" || n.tipo === "sessao" ? "" : textoCartao(n.texto),
        ...lerFormato(n),
        status,
        paiId: typeof n.paiId === "string" && UUID.test(n.paiId) ? n.paiId : null,
        dia: typeof n.dia === "number" && Number.isFinite(n.dia) ? Math.round(n.dia) : null,
        refId,
        url: n.tipo === "imagem" || n.tipo === "mapa" ? urlImagem(n.url) : null,
        sessaoId: sessao?.id ?? null,
      });
    }
    if (dados.length > 0) {
      // Página pendurada por outra pessoa neste instante, ou envio repetido: não duplica.
      const { count } = await prisma.diarioCartao.createMany({ data: dados, skipDuplicates: true });
      if (count < dados.length) await anotarExistentes();
      await tocar(quadroId);
    }
    return Object.keys(jaExistentes).length > 0 ? { jaExistentes } : undefined;
  });
}

export type MudancaCartao = {
  id: string;
  tipo?: "imagem" | "mapa";
  x?: number;
  y?: number;
  largura?: number;
  altura?: number;
  z?: number;
  cor?: CorCartao;
  texto?: string;
  formato?: FormatoCartao;
  status?: StatusTeoria | null;
  paiId?: string | null;
  dia?: number | null;
  // Só o narrador, no quadro da mesa.
  oculto?: boolean;
  reveladoSessaoId?: string | null;
} & Formato;

export async function atualizarCartoesQuadro(mesaId: string, quadroId: string, mudancas: MudancaCartao[]) {
  return executar(async () => {
    const acesso = await autorizar(mesaId);
    const { q, comp } = await quadroEditavel(mesaId, quadroId, acesso);
    if (!Array.isArray(mudancas) || mudancas.length === 0) return;
    if (mudancas.length > MAX_POR_CHAMADA) throw new ErroDeUso("Mudanças demais de uma vez.");

    const existentes = await prisma.diarioCartao.findMany({
      where: { quadroId, apagadoEm: null, id: { in: mudancas.map((m) => m.id).filter((i) => typeof i === "string") } },
      select: { id: true, oculto: true, tipo: true },
    });
    const porId = new Map(existentes.map((c) => [c.id, c]));

    const ops: Prisma.PrismaPromise<unknown>[] = [];
    for (const m of mudancas) {
      const c = porId.get(m.id);
      // Cartão que sumiu (apagado por outra pessoa) ou que ela não pode mexer: ignora, sem derrubar o resto.
      if (!c || !podeEditarCartao(acesso, q, c, comp)) continue;
      const g = limitarGeometria({ x: m.x, y: m.y, largura: m.largura, altura: m.altura });
      const data: Prisma.DiarioCartaoUpdateInput = { ...g, ...lerFormato(m) };
      if (typeof m.z === "number" && Number.isFinite(m.z)) data.z = Math.max(-1000, Math.min(100000, Math.round(m.z)));
      if (m.cor !== undefined) {
        if (!ehCorCartao(m.cor)) throw new ErroDeUso("Cor inválida.");
        data.cor = m.cor;
      }
      if (m.formato !== undefined) {
        if (!ehFormatoCartao(m.formato)) throw new ErroDeUso("Formato inválido.");
        data.formato = m.formato;
      }
      if (m.tipo !== undefined) {
        if ((c.tipo === "imagem" || c.tipo === "mapa") && (m.tipo === "imagem" || m.tipo === "mapa")) {
          data.tipo = m.tipo;
        }
      }
      if (m.status !== undefined) {
        if (m.status !== null && !ehStatusTeoria(m.status)) throw new ErroDeUso("Status inválido.");
        data.status = m.status;
      }
      if (m.paiId !== undefined) {
        data.paiId = m.paiId === null ? null : idValido(m.paiId);
      }
      if (m.dia !== undefined) {
        data.dia = m.dia === null ? null : (typeof m.dia === "number" && Number.isFinite(m.dia) ? Math.round(m.dia) : null);
      }
      if (m.oculto !== undefined) {
        if (!podeOcultarNoQuadro(acesso, q)) throw new ErroDeUso("Só o narrador oculta e revela no quadro da mesa.");
        Object.assign(data, await dadosDeRevelacao(mesaId, m.oculto === true, m.reveladoSessaoId));
      }
      if (m.texto !== undefined && !ehTipoReferencia(c.tipo)) data.texto = textoCartao(m.texto);
      ops.push(prisma.diarioCartao.update({ where: { id: c.id }, data }));
    }
    if (ops.length === 0) return;
    await prisma.$transaction(ops);
    await tocar(quadroId);
  });
}

// `votado`: como o voto deve ficar (repetir o envio não desfaz). Sem ele, alterna.
export async function alternarVotoCartaoQuadro(mesaId: string, quadroId: string, cartaoId: string, valor: ValorVoto, votado?: boolean) {
  return executar<{ votos: ResumoVotos }>(async () => {
    const acesso = await autorizar(mesaId);
    const { q, comp } = await quadroEditavel(mesaId, quadroId, acesso);
    if (!ehValorVoto(valor)) throw new ErroDeUso("Voto inválido.");
    const c = await prisma.diarioCartao.findFirst({
      where: { id: idValido(cartaoId), quadroId, apagadoEm: null },
      select: { id: true, tipo: true, oculto: true },
    });
    if (!c || c.tipo !== "teoria" || !podeEditarCartao(acesso, q, c, comp)) {
      throw new ErroDeUso("Cartão de teoria não encontrado.");
    }

    const chave = { cartaoId_userId: { cartaoId: c.id, userId: acesso.userId } };
    const atual = await prisma.diarioVoto.findUnique({ where: chave, select: { valor: true } });
    if (votado === undefined ? atual?.valor === valor : !votado) {
      await prisma.diarioVoto.deleteMany({ where: { cartaoId: c.id, userId: acesso.userId } });
    } else {
      await prisma.diarioVoto.upsert({
        where: chave,
        create: { cartaoId: c.id, userId: acesso.userId, valor },
        update: { valor },
      });
    }

    // Atualiza atualizadoEm do cartão para aparecer em mudancasDesde.
    await prisma.diarioCartao.update({ where: { id: c.id }, data: { atualizadoEm: new Date() } });
    await tocar(quadroId);

    const todos = await prisma.diarioVoto.findMany({ where: { cartaoId: c.id }, select: { userId: true, valor: true } });
    return { votos: resumirVotos(todos, acesso.userId) };
  });
}

// Vai pra lixeira (volta em alguns dias), junto com as ligações dos cartões.
export async function apagarCartoesQuadro(mesaId: string, quadroId: string, ids: string[]) {
  return executar(async () => {
    const acesso = await autorizar(mesaId);
    const { q, comp } = await quadroEditavel(mesaId, quadroId, acesso);
    if (!Array.isArray(ids) || ids.length === 0) return;
    if (ids.length > MAX_POR_CHAMADA * 5) throw new ErroDeUso("Cartões demais de uma vez.");

    const cartoes = await prisma.diarioCartao.findMany({
      where: { quadroId, apagadoEm: null, id: { in: ids.filter((i) => typeof i === "string") } },
      select: { id: true, oculto: true },
    });
    const permitidos = cartoes.filter((c) => podeEditarCartao(acesso, q, c, comp)).map((c) => c.id);
    if (permitidos.length === 0) return;
    const agora = new Date();
    await prisma.$transaction([
      prisma.diarioCartao.updateMany({ where: { id: { in: permitidos } }, data: { apagadoEm: agora, apagadoPor: acesso.userId } }),
      prisma.diarioLigacao.updateMany({
        where: { quadroId, apagadoEm: null, OR: [{ deId: { in: permitidos } }, { paraId: { in: permitidos } }] },
        data: { apagadoEm: agora },
      }),
    ]);
    await tocar(quadroId);
    revalidatePath(`/diario/${mesaId}`);
  });
}

// ─── Ligações ──────────────────────────────────────────────────

export type DadosLigacao = {
  rotulo?: string;
  cor?: string;
  traco?: TracoLigacao;
  seta?: boolean;
  tipo?: TipoLigacao;
  status?: StatusTeoria | null;
  direcao?: DirecaoLigacao;
  volta?: string | null;
  pontoDe?: PontoEncaixe | null;
  pontoPara?: PontoEncaixe | null;
  rotuloDx?: number;
  rotuloDy?: number;
  // Só o narrador, no quadro da mesa.
  oculto?: boolean;
  reveladoSessaoId?: string | null;
};

function lerLigacao(d: DadosLigacao) {
  const out: {
    rotulo?: string;
    cor?: string;
    traco?: TracoLigacao;
    seta?: boolean;
    tipo?: TipoLigacao;
    status?: StatusTeoria | null;
    direcao?: DirecaoLigacao;
    volta?: string | null;
    pontoDe?: PontoEncaixe | null;
    pontoPara?: PontoEncaixe | null;
    rotuloDx?: number;
    rotuloDy?: number;
  } = {};
  if (d.rotulo !== undefined) {
    if (typeof d.rotulo !== "string" || d.rotulo.length > L.rotulo) throw new ErroDeUso(`O rótulo passa de ${L.rotulo} caracteres.`);
    out.rotulo = d.rotulo.trim();
  }
  if (d.cor !== undefined) {
    if (!ehCorLigacaoValida(d.cor)) throw new ErroDeUso("Cor inválida.");
    out.cor = normalizarCorLigacao(d.cor);
  }
  if (d.traco !== undefined) {
    if (!ehTracoLigacao(d.traco)) throw new ErroDeUso("Traço inválido.");
    out.traco = d.traco;
  }
  if (d.direcao !== undefined) {
    if (!ehDirecaoLigacao(d.direcao)) throw new ErroDeUso("Direção inválida.");
    out.direcao = d.direcao;
    out.seta = d.direcao === "ida" || d.direcao === "ambas";
  } else if (d.seta !== undefined) {
    out.seta = d.seta === true;
    out.direcao = out.seta ? "ida" : "nenhuma";
  }
  if (d.tipo !== undefined) {
    if (!ehTipoLigacao(d.tipo)) throw new ErroDeUso("Tipo de ligação inválido.");
    out.tipo = d.tipo;
  }
  if (d.status !== undefined) {
    if (d.status !== null && !ehStatusTeoria(d.status)) throw new ErroDeUso("Status inválido.");
    out.status = d.status;
  }
  if (d.volta !== undefined) {
    if (d.volta !== null && (typeof d.volta !== "string" || d.volta.length > L.rotulo)) throw new ErroDeUso(`O rótulo de volta passa de ${L.rotulo} caracteres.`);
    out.volta = d.volta ? d.volta.trim() : null;
  }
  if (d.pontoDe !== undefined) {
    if (d.pontoDe !== null && !ehPontoEncaixe(d.pontoDe)) throw new ErroDeUso("Ponto de encaixe inválido.");
    out.pontoDe = d.pontoDe;
  }
  if (d.pontoPara !== undefined) {
    if (d.pontoPara !== null && !ehPontoEncaixe(d.pontoPara)) throw new ErroDeUso("Ponto de encaixe inválido.");
    out.pontoPara = d.pontoPara;
  }
  if (d.rotuloDx !== undefined || d.rotuloDy !== undefined) {
    const clamped = limitarDeslocamentoRotulo(d.rotuloDx ?? 0, d.rotuloDy ?? 0);
    if (d.rotuloDx !== undefined) out.rotuloDx = clamped.rotuloDx;
    if (d.rotuloDy !== undefined) out.rotuloDy = clamped.rotuloDy;
  }
  return out;
}

export async function criarLigacaoQuadro(mesaId: string, quadroId: string, id: string, deId: string, paraId: string, dados: DadosLigacao = {}) {
  return executar(async () => {
    const acesso = await autorizar(mesaId);
    const { q, comp } = await quadroEditavel(mesaId, quadroId, acesso);
    idValido(id);
    if (deId === paraId) throw new ErroDeUso("Um cartão não se liga a ele mesmo.");
    const campos = lerLigacao(dados);
    await prisma.$transaction(async (tx) => {
      // Trava os dois cartões: apagar um deles espera a ligação nascer (e a leva junto).
      await tx.$executeRaw`select 1 from diario_cartoes where id in (${deId}, ${paraId}) order by id for share`;
      const pontas = await tx.diarioCartao.findMany({
        where: { quadroId, apagadoEm: null, id: { in: [deId, paraId] } },
        select: { id: true, oculto: true },
      });
      if (pontas.length !== 2 || pontas.some((c) => !podeEditarCartao(acesso, q, c, comp))) throw new ErroDeUso("Cartão não encontrado.");
      const total = await tx.diarioLigacao.count({ where: { quadroId, apagadoEm: null } });
      if (total >= L.ligacoes) throw new ErroDeUso(`O quadro chegou a ${L.ligacoes} ligações.`);
      await tx.diarioLigacao.createMany({ data: [{ id, quadroId, deId, paraId, autorId: acesso.userId, ...campos }], skipDuplicates: true });
    });
    await tocar(quadroId);
  });
}

export async function atualizarLigacaoQuadro(mesaId: string, quadroId: string, id: string, dados: DadosLigacao) {
  return executar(async () => {
    const acesso = await autorizar(mesaId);
    const { q, comp } = await quadroEditavel(mesaId, quadroId, acesso);
    const l = await prisma.diarioLigacao.findFirst({ where: { id, quadroId, apagadoEm: null } });
    if (!l || !podeEditarCartao(acesso, q, l, comp)) throw new ErroDeUso("Ligação não encontrada.");
    let revelacao = {};
    if (dados.oculto !== undefined) {
      if (!podeOcultarNoQuadro(acesso, q)) throw new ErroDeUso("Só o narrador oculta e revela no quadro da mesa.");
      revelacao = await dadosDeRevelacao(mesaId, dados.oculto === true, dados.reveladoSessaoId);
    }
    await prisma.diarioLigacao.update({ where: { id }, data: { ...lerLigacao(dados), ...revelacao } });
    await tocar(quadroId);
  });
}

export async function apagarLigacaoQuadro(mesaId: string, quadroId: string, id: string) {
  return executar(async () => {
    const acesso = await autorizar(mesaId);
    const { q, comp } = await quadroEditavel(mesaId, quadroId, acesso);
    const l = await prisma.diarioLigacao.findFirst({ where: { id, quadroId } });
    if (!l || !podeEditarCartao(acesso, q, l, comp)) throw new ErroDeUso("Ligação não encontrada.");
    // Outra pessoa já apagou: o resultado é o mesmo.
    if (l.apagadoEm) return;
    await prisma.diarioLigacao.update({ where: { id }, data: { apagadoEm: new Date() } });
    await tocar(quadroId);
  });
}

// ─── Sincronia, lixeira e restaurar ────────────────────────────

// Página pendurada por outra pessoa no mesmo instante (índice único do quadro).
function jaNoQuadro(e: unknown): never {
  if ((e as { code?: unknown })?.code === "P2002") throw new ErroDeUso("Esta página já está no quadro.");
  throw e;
}

// O quadro, só pra ler (quem pode ver; o aviso e a lixeira não pedem poder editar).
async function quadroLegivel(mesaId: string, quadroId: string, acesso: AcessoDiario) {
  const q = await prisma.diarioQuadro.findFirst({
    where: { id: quadroId, mesaId },
    include: { acessos: { where: { userId: acesso.userId } } },
  });
  if (!q) throw new ErroDeUso("Quadro não encontrado.");
  const nivel = q.acessos[0]?.nivel;
  const comp: Compartilhado = ehNivelAcesso(nivel) ? nivel : null;
  if (!podeVerQuadro(acesso, q, comp)) throw new ErroDeUso("Quadro não encontrado.");
  return { q, comp };
}

// O que mudou no quadro desde `desde` (ISO). Chamado ao receber um aviso e ao voltar pra aba.
export async function lerMudancasQuadro(mesaId: string, quadroId: string, desde: string) {
  return executar<{ mudancas: MudancasQuadroDTO }>(async () => {
    const acesso = await autorizar(mesaId);
    await quadroLegivel(mesaId, quadroId, acesso);
    const d = new Date(desde);
    if (Number.isNaN(d.getTime())) throw new ErroDeUso("Data inválida.");
    return { mudancas: await mudancasDesde(mesaId, quadroId, acesso, d) };
  });
}

export async function listarLixeiraQuadro(mesaId: string, quadroId: string) {
  return executar<{ itens: ItemLixeiraDTO[] }>(async () => {
    const acesso = await autorizar(mesaId);
    const { q, comp } = await quadroLegivel(mesaId, quadroId, acesso);
    return { itens: await listarLixeira(quadroId, acesso, q, comp) };
  });
}

// Tira da lixeira (a lixeira e o Ctrl+Z). As ligações que caíram junto com o cartão voltam com ele.
export async function restaurarCartoesQuadro(mesaId: string, quadroId: string, ids: string[], ligacaoIds: string[] = []) {
  return executar<{ cartoes: CartaoDTO[]; ligacoes: LigacaoDTO[]; repetidos: string[] }>(async () => {
    const acesso = await autorizar(mesaId);
    const { q, comp } = await quadroEditavel(mesaId, quadroId, acesso);
    if (!Array.isArray(ids) || ids.length > MAX_POR_CHAMADA) throw new ErroDeUso("Cartões demais de uma vez.");
    const alvo = await prisma.diarioCartao.findMany({ where: { quadroId, apagadoEm: { not: null }, id: { in: ids.filter((i) => typeof i === "string") } } });
    const restauraveis = alvo.filter((c) => podeRestaurarCartao(acesso, q, c, comp));

    // Uma página só aparece uma vez no quadro: a que já voltou, ou foi pendurada de novo, fica na lixeira.
    const paginasDe = (cs: typeof alvo) => cs.flatMap((c) => (c.tipo === "pagina" && c.refId ? [c.refId] : []));
    const noQuadro = new Set(
      (
        await prisma.diarioCartao.findMany({
          where: { quadroId, tipo: "pagina", apagadoEm: null, refId: { in: paginasDe(restauraveis) } },
          select: { refId: true },
        })
      ).map((c) => c.refId as string),
    );
    const repetidos: string[] = [];
    const permitidos = [...restauraveis]
      .sort((a, b) => (b.apagadoEm as Date).getTime() - (a.apagadoEm as Date).getTime())
      .filter((c) => {
        if (c.tipo !== "pagina" || !c.refId) return true;
        if (noQuadro.has(c.refId)) {
          repetidos.push(c.id);
          return false;
        }
        noQuadro.add(c.refId);
        return true;
      });

    const ativos = await prisma.diarioCartao.count({ where: { quadroId, apagadoEm: null } });
    if (ativos + permitidos.length > L.cartoes) throw new ErroDeUso(`O quadro chegou a ${L.cartoes} cartões. Apague alguns para restaurar.`);

    const apagadoEm = new Map(permitidos.map((c) => [c.id, (c.apagadoEm as Date).getTime()]));
    const idsPermitidos = permitidos.map((c) => c.id);
    if (idsPermitidos.length > 0) {
      await prisma.diarioCartao
        .updateMany({ where: { id: { in: idsPermitidos } }, data: { apagadoEm: null, apagadoPor: null } })
        .catch(jaNoQuadro);
    }

    // Ligações: as que caíram junto (mesmo instante) e as pedidas, desde que as duas pontas estejam no quadro.
    const candidatas = await prisma.diarioLigacao.findMany({
      where: {
        quadroId,
        apagadoEm: { not: null },
        OR: [{ deId: { in: idsPermitidos } }, { paraId: { in: idsPermitidos } }, { id: { in: ligacaoIds.filter((i) => typeof i === "string") } }],
      },
    });
    const pontasAtivas = new Set(
      (await prisma.diarioCartao.findMany({ where: { quadroId, apagadoEm: null, id: { in: [...new Set(candidatas.flatMap((l) => [l.deId, l.paraId]))] } }, select: { id: true } })).map((c) => c.id),
    );
    const pedidas = new Set(ligacaoIds);
    const voltam = candidatas.filter((l) => {
      if (!pontasAtivas.has(l.deId) || !pontasAtivas.has(l.paraId)) return false;
      const junto = [l.deId, l.paraId].some((p) => apagadoEm.get(p) === (l.apagadoEm as Date).getTime());
      return junto || pedidas.has(l.id);
    });
    if (voltam.length > 0) await prisma.diarioLigacao.updateMany({ where: { id: { in: voltam.map((l) => l.id) } }, data: { apagadoEm: null } });

    await tocar(quadroId);
    revalidatePath(`/diario/${mesaId}`);
    const cartoes = await prisma.diarioCartao.findMany({
      where: { id: { in: idsPermitidos } },
      include: { votos: { select: { userId: true, valor: true } } },
    });
    const ligacoes = voltam.length ? await prisma.diarioLigacao.findMany({ where: { id: { in: voltam.map((l) => l.id) } } }) : [];
    return { cartoes: cartoes.map((c) => dtoCartaoDe(c, acesso.userId)), ligacoes: ligacoes.map(dtoLigacaoDe), repetidos };
  });
}

export async function esvaziarLixeiraQuadro(mesaId: string, quadroId: string) {
  return executar<{ apagados: number }>(async () => {
    const acesso = await autorizar(mesaId);
    const { q, comp } = await quadroEditavel(mesaId, quadroId, acesso);
    const naLixeira = await prisma.diarioCartao.findMany({
      where: { quadroId, apagadoEm: { not: null }, ...(acesso.narrador ? {} : { oculto: false }) },
      select: { id: true, oculto: true, apagadoPor: true },
    });
    const ids = naLixeira.filter((c) => podeRestaurarCartao(acesso, q, c, comp)).map((c) => c.id);
    if (ids.length === 0) return { apagados: 0 };

    await prisma.$transaction([
      prisma.diarioLigacao.deleteMany({
        where: { quadroId, OR: [{ deId: { in: ids } }, { paraId: { in: ids } }] },
      }),
      prisma.diarioCartao.deleteMany({ where: { id: { in: ids } } }),
    ]);
    await tocar(quadroId);
    revalidatePath(`/diario/${mesaId}`);
    return { apagados: ids.length };
  });
}

// ─── Sincronização com a Wiki (Subetapa 4c) ─────────────────────────────────

export async function promoverLigacaoParaFatoQuadro(mesaId: string, quadroId: string, ligacaoId: string) {
  return executar<{ relacaoId: string; sincronizado: boolean }>(async () => {
    const acesso = await autorizar(mesaId);
    const { q, comp } = await quadroEditavel(mesaId, quadroId, acesso);
    const l = await prisma.diarioLigacao.findFirst({ where: { id: idValido(ligacaoId), quadroId } });
    if (!l || !podeEditarCartao(acesso, q, l, comp)) throw new ErroDeUso("Ligação não encontrada.");

    const pontas = await prisma.diarioCartao.findMany({
      where: { id: { in: [l.deId, l.paraId] }, quadroId, apagadoEm: null },
      select: { id: true, tipo: true, refId: true },
    });
    const cDe = pontas.find((p) => p.id === l.deId);
    const cPara = pontas.find((p) => p.id === l.paraId);
    if (!cDe || !cPara || cDe.tipo !== "pagina" || cPara.tipo !== "pagina" || !cDe.refId || !cPara.refId) {
      throw new ErroDeUso("Só ligações entre duas páginas podem virar fato na wiki.");
    }
    const rotulo = l.rotulo.trim();
    if (!rotulo) throw new ErroDeUso("Dê um rótulo à ligação antes de transformar em fato.");

    const norm = canonica({ deId: cDe.refId, paraId: cPara.refId, ida: rotulo, volta: l.volta });
    const chave = chaveRelacao(norm);
    const existentes = await prisma.diarioRelacao.findMany({
      where: {
        mesaId,
        OR: [
          { deId: norm.deId, paraId: norm.paraId },
          { deId: norm.paraId, paraId: norm.deId },
        ],
      },
    });
    let relacao = existentes.find((r) => chaveRelacao({ deId: r.deId, paraId: r.paraId, ida: r.verbo, volta: r.volta ?? voltaDe(r.verbo) }) === chave) ?? null;
    if (!relacao && !l.apagadoEm) {
      const nova = { mesaId, deId: norm.deId, paraId: norm.paraId, verbo: norm.ida };
      // Duas pessoas ao mesmo tempo: as duas ficam com a mesma relação.
      await prisma.diarioRelacao.createMany({ data: [{ ...nova, volta: norm.volta, autorId: acesso.userId }], skipDuplicates: true });
      relacao = await prisma.diarioRelacao.findFirst({ where: nova });
    }
    if (!relacao) throw new ErroDeUso("Ligação não encontrada.");
    // Outra pessoa já virou esta ligação em fato.
    if (l.apagadoEm) return { relacaoId: relacao.id, sincronizado: q.sincronizar };

    if (q.sincronizar) {
      await prisma.$transaction([
        prisma.diarioLigacao.update({ where: { id: l.id }, data: { apagadoEm: new Date() } }),
        prisma.diarioQuadroFato.upsert({
          where: { quadroId_relacaoId: { quadroId, relacaoId: relacao.id } },
          create: {
            quadroId,
            relacaoId: relacao.id,
            pontoDe: l.pontoDe,
            pontoPara: l.pontoPara,
            direcao: l.direcao,
            cor: l.cor,
            rotuloDx: l.rotuloDx,
            rotuloDy: l.rotuloDy,
            escondido: false,
          },
          update: { escondido: false },
        }),
      ]);
    } else {
      await prisma.diarioLigacao.update({ where: { id: l.id }, data: { tipo: "fato" } });
    }

    await tocar(quadroId);
    revalidatePath(`/diario/${mesaId}`);
    return { relacaoId: relacao.id, sincronizado: q.sincronizar };
  });
}

export async function alternarSincronizarQuadro(
  mesaId: string,
  quadroId: string,
  sincronizar: boolean,
  enviarFatosLocais = false,
) {
  return executar<{ enviados: number }>(async () => {
    const acesso = await autorizar(mesaId);
    const { q } = await quadroEditavel(mesaId, quadroId, acesso);
    if (q.tipo !== "mesa") throw new ErroDeUso("Apenas o quadro da mesa sincroniza com a wiki.");

    let enviados = 0;
    if (sincronizar && enviarFatosLocais) {
      const [cartoesPag, ligacoesFato, relacoesWiki] = await Promise.all([
        prisma.diarioCartao.findMany({
          where: { quadroId, tipo: "pagina", apagadoEm: null, refId: { not: null } },
          select: { id: true, refId: true },
        }),
        prisma.diarioLigacao.findMany({
          where: { quadroId, tipo: "fato", apagadoEm: null },
          select: { id: true, deId: true, paraId: true, rotulo: true, volta: true, tipo: true },
        }),
        prisma.diarioRelacao.findMany({ where: { mesaId } }),
      ]);
      const paginaPorCartao = new Map(cartoesPag.map((c) => [c.id, c.refId as string]));
      const wikiNorm = relacoesWiki.map((r) => ({
        id: r.id,
        deId: r.deId,
        paraId: r.paraId,
        ida: r.verbo,
        volta: r.volta ?? voltaDe(r.verbo),
      }));
      const { novas, jaExistemIds } = classificarFatosLocaisParaWiki(ligacoesFato, paginaPorCartao, wikiNorm);
      for (const n of novas) {
        await prisma.diarioRelacao.create({
          data: { mesaId, deId: n.deId, paraId: n.paraId, verbo: n.ida, volta: n.volta, autorId: acesso.userId },
        }).catch(() => {});
      }
      enviados = novas.length;
      const paraLimpar = [...novas.map((n) => n.ligacaoId), ...jaExistemIds];
      if (paraLimpar.length > 0) {
        await prisma.diarioLigacao.updateMany({ where: { id: { in: paraLimpar } }, data: { apagadoEm: new Date() } });
      }
    }

    await prisma.diarioQuadro.update({ where: { id: quadroId }, data: { sincronizar: sincronizar === true } });
    await tocar(quadroId);
    revalidatePath(`/diario/${mesaId}`);
    return { enviados };
  });
}

export type DadosFatoQuadro = {
  pontoDe?: PontoEncaixe | null;
  pontoPara?: PontoEncaixe | null;
  direcao?: DirecaoLigacao;
  cor?: string | null;
  rotuloDx?: number;
  rotuloDy?: number;
  escondido?: boolean;
};

export async function atualizarFatoQuadro(mesaId: string, quadroId: string, relacaoId: string, dados: DadosFatoQuadro) {
  return executar(async () => {
    const acesso = await autorizar(mesaId);
    await quadroEditavel(mesaId, quadroId, acesso);
    const relacao = await prisma.diarioRelacao.findFirst({ where: { id: idValido(relacaoId), mesaId }, select: { deId: true, paraId: true } });
    const legiveis = relacao
      ? await prisma.diarioFicha.count({ where: { mesaId, id: { in: [relacao.deId, relacao.paraId] }, ...filtroLeituraDiario(acesso) } })
      : 0;
    if (legiveis < 2) throw new ErroDeUso("Relação não encontrada.");

    const update: Prisma.DiarioQuadroFatoUpdateInput = {};
    if (dados.pontoDe !== undefined) {
      if (dados.pontoDe !== null && !ehPontoEncaixe(dados.pontoDe)) throw new ErroDeUso("Ponto inválido.");
      update.pontoDe = dados.pontoDe;
    }
    if (dados.pontoPara !== undefined) {
      if (dados.pontoPara !== null && !ehPontoEncaixe(dados.pontoPara)) throw new ErroDeUso("Ponto inválido.");
      update.pontoPara = dados.pontoPara;
    }
    if (dados.direcao !== undefined) {
      if (!ehDirecaoLigacao(dados.direcao)) throw new ErroDeUso("Direção inválida.");
      update.direcao = dados.direcao;
    }
    if (dados.cor !== undefined) {
      if (dados.cor !== null && !ehCorLigacaoValida(dados.cor)) throw new ErroDeUso("Cor inválida.");
      update.cor = dados.cor ? normalizarCorLigacao(dados.cor) : null;
    }
    if (dados.rotuloDx !== undefined || dados.rotuloDy !== undefined) {
      const clamped = limitarDeslocamentoRotulo(dados.rotuloDx ?? 0, dados.rotuloDy ?? 0);
      if (dados.rotuloDx !== undefined) update.rotuloDx = clamped.rotuloDx;
      if (dados.rotuloDy !== undefined) update.rotuloDy = clamped.rotuloDy;
    }
    if (dados.escondido !== undefined) update.escondido = dados.escondido === true;

    await prisma.diarioQuadroFato.upsert({
      where: { quadroId_relacaoId: { quadroId, relacaoId } },
      create: {
        quadroId,
        relacaoId,
        pontoDe: (update.pontoDe as string | null | undefined) ?? null,
        pontoPara: (update.pontoPara as string | null | undefined) ?? null,
        direcao: (update.direcao as string | undefined) ?? "ida",
        cor: (update.cor as string | null | undefined) ?? null,
        rotuloDx: (update.rotuloDx as number | undefined) ?? 0,
        rotuloDy: (update.rotuloDy as number | undefined) ?? 0,
        escondido: (update.escondido as boolean | undefined) ?? false,
      },
      update,
    });
    await tocar(quadroId);
  });
}
