"use server";

// Ações do caderno (etapa 3): a folha solta, o "o que eu sei" e a página criada
// pela busca. O que sai daqui é privado até a pessoa compartilhar.

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ErroDeUso } from "@/lib/acoes";
import { recalcularMencoes } from "@/lib/diario";
import { colunasDoTexto } from "@/lib/diario/documento";
import { naWiki } from "@/lib/diario/paginas";
import { LIMITES_DIARIO as L, extrairAtalhos } from "@/lib/diario-tipos";
import { autorizar, categoriaDaMesa, criarPagina, executar, prepararTexto, revalidar, texto } from "./wiki/comum";

function corpoValido(v: unknown): string {
  if (typeof v !== "string") throw new ErroDeUso("Texto inválido.");
  const t = v.trim();
  if (t.length > L.texto) throw new ErroDeUso(`O texto passa de ${L.texto} caracteres.`);
  return t;
}

export type NotaDoCaderno = {
  // Sem id = anotação nova.
  id?: string;
  titulo: string;
  texto: string;
  // Sessão, ou (sem sessão) o pedaço da história sobre o qual se escreve depois.
  sessaoId: string | null;
  pedacoId: string | null;
  compartilhada: boolean;
  importante: boolean;
};

export async function guardarNotaCaderno(mesaId: string, dados: NotaDoCaderno) {
  return executar(async (): Promise<{ id: string }> => {
    const acesso = await autorizar(mesaId);
    const bruto = corpoValido(dados.texto);
    if (!bruto) throw new ErroDeUso("Escreva alguma coisa.");
    const titulo = texto(dados.titulo ?? "", L.titulo, "Título") || null;
    const visibilidade = dados.compartilhada === true ? "publica" : "privada";

    const atual = dados.id ? await prisma.diarioNota.findFirst({ where: { id: dados.id, mesaId, autorId: acesso.userId } }) : null;
    if (dados.id && !atual) throw new ErroDeUso("Anotação não encontrada.");

    let sessaoId: string | null = null;
    let pedacoId: string | null = null;
    if (dados.sessaoId) {
      const s = await prisma.sessao.findFirst({ where: { id: dados.sessaoId, mesaId }, select: { id: true } });
      if (!s) throw new ErroDeUso("Sessão não encontrada.");
      sessaoId = s.id;
    } else if (dados.pedacoId) {
      const p = await prisma.diarioPedaco.findFirst({ where: { id: dados.pedacoId, mesaId }, select: { id: true } });
      if (!p) throw new ErroDeUso("Essa parte da história não existe mais.");
      pedacoId = p.id;
    }
    // Data do jogo no calendário da mesa, só ao criar.
    const cal = atual ? null : await prisma.calendario.findUnique({ where: { mesaId }, select: { dataAtualDias: true } });

    const id = await prisma.$transaction(async (tx) => {
      const corpo = await prepararTexto(tx, mesaId, acesso.userId, bruto, visibilidade);
      const { doc, texto: puro } = colunasDoTexto(corpo);
      const tags = [...new Set([...(atual?.tags ?? []), ...extrairAtalhos(puro).tags])].slice(0, L.tags);
      const data = {
        titulo,
        corpo,
        corpoJson: doc as Prisma.InputJsonValue,
        textoPuro: puro,
        tags,
        importante: dados.importante === true,
        visibilidade,
        sessaoId,
        pedacoId,
      };
      const n = atual
        ? await tx.diarioNota.update({ where: { id: atual.id }, data })
        : await tx.diarioNota.create({ data: { ...data, mesaId, autorId: acesso.userId, diaJogo: cal?.dataAtualDias ?? null } });
      await recalcularMencoes(tx, mesaId, "nota", n.id, corpo);
      return n.id;
    });
    revalidar(mesaId);
    return { id };
  });
}

// "O que eu sei": a camada pessoal de uma página. Só o dono escreve; vazio apaga.
export async function salvarCamadaCaderno(mesaId: string, fichaId: string, bruto: string) {
  return executar(async () => {
    const acesso = await autorizar(mesaId);
    const entrada = corpoValido(bruto);
    const f = await prisma.diarioFicha.findFirst({ where: { id: fichaId, mesaId } });
    if (!f || !naWiki(acesso, f)) throw new ErroDeUso("Página não encontrada.");
    const chave = { fichaId_userId: { fichaId, userId: acesso.userId } };
    if (!entrada) {
      await prisma.diarioCamadaPessoal.deleteMany({ where: { fichaId, userId: acesso.userId } });
    } else {
      await prisma.$transaction(async (tx) => {
        const t = await prepararTexto(tx, mesaId, acesso.userId, entrada, "privada");
        const { doc, texto: puro } = colunasDoTexto(t);
        const data = { texto: doc as Prisma.InputJsonValue, textoPuro: puro };
        await tx.diarioCamadaPessoal.upsert({ where: chave, create: { fichaId, userId: acesso.userId, ...data }, update: data });
      });
    }
    revalidar(mesaId);
  });
}

// Página criada pela busca do caderno: nasce privada (ou abre a que já existe).
export async function criarPaginaCaderno(mesaId: string, dados: { nome: string; categoriaId: string }) {
  return executar(async (): Promise<{ id: string }> => {
    const acesso = await autorizar(mesaId);
    const nome = texto(dados.nome, L.nome, "Nome");
    if (!nome) throw new ErroDeUso("Dê um nome à página.");
    const cat = await categoriaDaMesa(mesaId, dados.categoriaId);
    const r = await prisma.$transaction((tx) => criarPagina(tx, mesaId, acesso.userId, nome, cat, "privada"));
    revalidar(mesaId);
    return { id: r.id };
  });
}

// Marca que o narrador leu uma página, nota, camada pessoal ou capítulo (diario_leituras).
export async function marcarLeituraNarrador(
  mesaId: string,
  alvoTipo: "ficha" | "nota" | "camada" | "caderno",
  alvoId: string,
) {
  return executar(async () => {
    const acesso = await autorizar(mesaId);
    if (!acesso.narrador) throw new ErroDeUso("Apenas o narrador registra leitura.");
    if (!["ficha", "nota", "camada", "caderno"].includes(alvoTipo) || !alvoId) {
      throw new ErroDeUso("Alvo de leitura inválido.");
    }
    const chave = { userId_alvoTipo_alvoId: { userId: acesso.userId, alvoTipo, alvoId } };
    const agora = new Date();
    await prisma.diarioLeitura.upsert({
      where: chave,
      create: { userId: acesso.userId, alvoTipo, alvoId, lidoEm: agora },
      update: { lidoEm: agora },
    });
    return { lidoEm: agora.toISOString() };
  });
}
