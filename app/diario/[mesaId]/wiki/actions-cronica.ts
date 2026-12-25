"use server";

// Ações da linha do tempo (etapa 1c): pedaços da história, resumos,
// acontecimentos, ordem à mão e o nome do separador. A ordem é de
// lib/diario/tempo.ts e cronica.ts.

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ErroDeUso } from "@/lib/acoes";
import { LIMITES_DIARIO as L } from "@/lib/diario-tipos";
import { itensDaLinha, moverAoLadoDe, moverPedaco } from "@/lib/diario/cronica";
import { colunasDoTexto } from "@/lib/diario/documento";
import { CORES_CATEGORIA } from "@/lib/diario/edicao-modelo";
import { PASSO_ORDEM, separadorValido, type Separador } from "@/lib/diario/tempo";
import { autorizar, criarPaginaPublica, executar, paginaEditavel, prepararTexto, revalidar, texto } from "./comum";

const MAX_PEDACOS = 60;
const LIMITE_TITULO = 60;

export type ItemMovido = { tipo: "sessao" | "acontecimento"; id: string };

async function pedacoDaMesa(mesaId: string, id: string) {
  const p = await prisma.diarioPedaco.findFirst({ where: { id, mesaId } });
  if (!p) throw new ErroDeUso("Esse pedaço da história não existe mais.");
  return p;
}

// null é válido: "ainda sem arco".
async function pedacoOuNenhum(mesaId: string, id: string | null) {
  return id ? (await pedacoDaMesa(mesaId, id)).id : null;
}

function diaValido(dia: unknown): number | null {
  if (dia === null || dia === undefined) return null;
  if (!Number.isInteger(dia) || Math.abs(dia as number) > 10_000_000) throw new ErroDeUso("Data inválida.");
  return dia as number;
}

// Os itens (sessões e acontecimentos) de um pedaço, no formato da ordem.
async function itensDoPedaco(tx: Prisma.TransactionClient, mesaId: string, pedacoId: string | null) {
  // "Sem pedaço" junta o nulo; pedaço apagado já virou nulo pelo banco.
  const [sessoes, fichas] = await Promise.all([
    tx.sessao.findMany({ where: { mesaId, pedacoId }, select: { id: true, numero: true, iniciadaEm: true, ordemCronica: true } }),
    tx.diarioFicha.findMany({
      where: { mesaId, pedacoId, categoria: { chave: "acontecimento" } },
      select: { id: true, criadaEm: true, dia: true, ordemCronica: true },
    }),
  ]);
  return itensDaLinha(
    sessoes.map((s) => ({ id: s.id, numero: s.numero, iniciadaEm: s.iniciadaEm.toISOString(), pedacoId, ordem: s.ordemCronica })),
    fichas.map((f) => ({ id: f.id, criadaEm: f.criadaEm.toISOString(), dia: f.dia, pedacoId, ordem: f.ordemCronica })),
  );
}

async function gravarOrdens(tx: Prisma.TransactionClient, mesaId: string, tipos: Map<string, string>, ordens: Map<string, number>) {
  for (const [id, ordemCronica] of ordens) {
    if (tipos.get(id) === "sessao") await tx.sessao.updateMany({ where: { id, mesaId }, data: { ordemCronica } });
    else await tx.diarioFicha.updateMany({ where: { id, mesaId }, data: { ordemCronica } });
  }
}

// Trava por mesa: duas pessoas arrumando juntas não se atropelam.
const travarCronica = (tx: Prisma.TransactionClient, mesaId: string) =>
  tx.$executeRaw`select pg_advisory_xact_lock(hashtext(${"cronica:" + mesaId}))`;

// Põe um item antes/depois de outro do mesmo pedaço.
async function posicionar(tx: Prisma.TransactionClient, mesaId: string, id: string, vizinhoId: string, depois: boolean) {
  await travarCronica(tx, mesaId);
  const sessao = await tx.sessao.findFirst({ where: { id, mesaId }, select: { pedacoId: true } });
  const alvo = sessao ?? (await tx.diarioFicha.findFirst({ where: { id, mesaId }, select: { pedacoId: true } }));
  if (!alvo) throw new ErroDeUso("Não encontrado. Pode ter sido apagado.");
  const itens = await itensDoPedaco(tx, mesaId, alvo.pedacoId);
  await gravarOrdens(tx, mesaId, new Map(itens.map((i) => [i.id, i.tipo])), moverAoLadoDe(itens, id, vizinhoId, depois));
}

/* ─── Separador e pedaços ───────────────────────────────────── */

// Como a mesa chama os pedaços (Arco, Saga…): só o narrador muda.
export async function salvarSeparadorWiki(mesaId: string, dados: Separador) {
  return executar(async () => {
    const acesso = await autorizar(mesaId);
    if (!acesso.narrador) throw new ErroDeUso("Só o narrador muda o nome do separador.");
    const s = separadorValido(dados);
    const data = { separadorSingular: s.singular, separadorPlural: s.plural, separadorGenero: s.genero };
    await prisma.diarioConfig.upsert({ where: { mesaId }, create: { mesaId, ...data }, update: data });
    revalidar(mesaId);
  });
}

// `id` null = pedaço novo, no fim da história. A mesa toda cria e renomeia.
export async function salvarPedacoWiki(mesaId: string, id: string | null, dados: { titulo: string; cor?: string }) {
  return executar(async (): Promise<{ id: string }> => {
    await autorizar(mesaId);
    const titulo = texto(dados.titulo, LIMITE_TITULO, "Título");
    if (!titulo) throw new ErroDeUso("Dê um título.");
    const cor = dados.cor && CORES_CATEGORIA.includes(dados.cor) ? dados.cor : undefined;
    if (id) {
      await pedacoDaMesa(mesaId, id);
      await prisma.diarioPedaco.update({ where: { id }, data: { titulo, cor } });
      revalidar(mesaId);
      return { id };
    }
    const p = await prisma.$transaction(async (tx) => {
      await travarCronica(tx, mesaId);
      const atuais = await tx.diarioPedaco.findMany({ where: { mesaId }, select: { ordem: true } });
      if (atuais.length >= MAX_PEDACOS) throw new ErroDeUso("A mesa já tem pedaços demais.");
      return tx.diarioPedaco.create({
        data: {
          mesaId,
          titulo,
          cor: cor ?? CORES_CATEGORIA[atuais.length % CORES_CATEGORIA.length],
          ordem: Math.max(0, ...atuais.map((x) => x.ordem)) + PASSO_ORDEM,
        },
      });
    });
    revalidar(mesaId);
    return { id: p.id };
  });
}

export async function moverPedacoWiki(mesaId: string, id: string, direcao: -1 | 1) {
  return executar(async () => {
    await autorizar(mesaId);
    await prisma.$transaction(async (tx) => {
      await travarCronica(tx, mesaId);
      const pedacos = await tx.diarioPedaco.findMany({ where: { mesaId }, select: { id: true, ordem: true } });
      const ordens = moverPedaco(pedacos, id, direcao === -1 ? -1 : 1);
      for (const [pid, ordem] of ordens) await tx.diarioPedaco.update({ where: { id: pid }, data: { ordem } });
    });
    revalidar(mesaId);
  });
}

// O que estava nele volta para "sem pedaço" (o banco zera o vínculo).
export async function apagarPedacoWiki(mesaId: string, id: string) {
  return executar(async () => {
    const acesso = await autorizar(mesaId);
    if (!acesso.narrador) throw new ErroDeUso("Só o narrador apaga um pedaço da história.");
    await prisma.diarioPedaco.deleteMany({ where: { id, mesaId } });
    revalidar(mesaId);
  });
}

/* ─── Resumos ───────────────────────────────────────────────── */

// Resumo de pedaço ou de sessão: qualquer pessoa da mesa escreve.
export async function salvarResumoWiki(mesaId: string, alvo: "pedaco" | "sessao", id: string, resumo: string) {
  return executar(async () => {
    const acesso = await autorizar(mesaId);
    if (typeof resumo !== "string" || resumo.length > L.texto) throw new ErroDeUso(`O texto passa de ${L.texto} caracteres.`);
    await prisma.$transaction(async (tx) => {
      const t = await prepararTexto(tx, mesaId, acesso.userId, resumo.trim());
      const { doc, texto: puro } = colunasDoTexto(t);
      // Texto vazio apaga o resumo (e a assinatura).
      const data = {
        resumo: t ? (doc as Prisma.InputJsonValue) : Prisma.DbNull,
        resumoTexto: puro,
        resumoPor: t ? acesso.userId : null,
        resumoEm: t ? new Date() : null,
      };
      const r =
        alvo === "pedaco"
          ? await tx.diarioPedaco.updateMany({ where: { id, mesaId }, data })
          : await tx.sessao.updateMany({ where: { id, mesaId }, data });
      if (r.count === 0) throw new ErroDeUso("Não encontrado. Pode ter sido apagado.");
    });
    revalidar(mesaId);
  });
}

/* ─── Acontecimentos e ordem ────────────────────────────────── */

// Um acontecimento é uma página: nasce pública, na categoria Acontecimento.
export async function criarAcontecimentoWiki(
  mesaId: string,
  dados: { nome: string; pedacoId: string | null; dia: number | null; depoisDeId?: string },
) {
  return executar(async (): Promise<{ id: string; existente: boolean }> => {
    const acesso = await autorizar(mesaId);
    const nome = texto(dados.nome, L.nome, "Nome");
    if (!nome) throw new ErroDeUso("Diga o que aconteceu.");
    const dia = diaValido(dados.dia);
    const pedacoId = await pedacoOuNenhum(mesaId, dados.pedacoId);
    const categoria = await prisma.diarioCategoria.findFirst({ where: { mesaId, chave: "acontecimento" } });
    if (!categoria) throw new ErroDeUso("A mesa não tem a categoria Acontecimento.");
    const r = await prisma.$transaction(async (tx) => {
      const p = await criarPaginaPublica(tx, mesaId, acesso.userId, nome, categoria);
      // Página que já existia fica como está (quem quiser movê-la usa a própria página).
      if (p.existente) return p;
      await tx.diarioFicha.update({ where: { id: p.id }, data: { pedacoId, dia } });
      if (dados.depoisDeId) await posicionar(tx, mesaId, p.id, dados.depoisDeId, true);
      return p;
    });
    if (!r.existente) revalidar(mesaId);
    return r;
  });
}

// Pedaço e dia de um acontecimento, pela própria página.
export async function definirTempoWiki(mesaId: string, id: string, dados: { pedacoId: string | null; dia: number | null }) {
  return executar(async () => {
    const acesso = await autorizar(mesaId);
    const f = await paginaEditavel(acesso, mesaId, id);
    const pedacoId = await pedacoOuNenhum(mesaId, dados.pedacoId);
    await prisma.diarioFicha.update({
      where: { id },
      // Mudou de pedaço: a posição posta à mão no antigo não vale no novo.
      data: { pedacoId, dia: diaValido(dados.dia), ...(pedacoId !== f.pedacoId ? { ordemCronica: null } : {}) },
    });
    revalidar(mesaId);
  });
}

// Levar uma sessão ou um acontecimento para outro pedaço (null = nenhum).
export async function mudarPedacoWiki(mesaId: string, item: ItemMovido, pedacoId: string | null) {
  return executar(async () => {
    const acesso = await autorizar(mesaId);
    const destino = await pedacoOuNenhum(mesaId, pedacoId);
    const data = { pedacoId: destino, ordemCronica: null };
    if (item.tipo === "sessao") await prisma.sessao.updateMany({ where: { id: item.id, mesaId }, data });
    else {
      await paginaEditavel(acesso, mesaId, item.id);
      await prisma.diarioFicha.update({ where: { id: item.id }, data });
    }
    revalidar(mesaId);
  });
}

export async function moverItemWiki(mesaId: string, dados: { id: string; vizinhoId: string; depois: boolean }) {
  return executar(async () => {
    await autorizar(mesaId);
    await prisma.$transaction((tx) => posicionar(tx, mesaId, dados.id, dados.vizinhoId, !!dados.depois));
    revalidar(mesaId);
  });
}
