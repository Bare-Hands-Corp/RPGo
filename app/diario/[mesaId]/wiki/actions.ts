"use server";

// Ações da wiki v3: páginas, relações e coleções. As regras ficam em lib/diario/ e são testadas lá;
// aqui só se lê do banco, confere permissão e grava. Retratos, revelar e apagar
// reaproveitam as ações do diário (../actions.ts).

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ErroDeUso } from "@/lib/acoes";
import { recalcularMencoes } from "@/lib/diario";
import { colunasDoTexto } from "@/lib/diario/documento";
import { guardarVersao } from "@/lib/diario-versoes";
import { LIMITES_DIARIO as L } from "@/lib/diario-tipos";
import { LIMITES_EXTRAS, legadoDosValores, lerCampos, lerExtras, lerValores, tipoAntigoDaCategoria, trocarDeModelo } from "@/lib/diario/paginas";
import { valoresPeloModelo } from "@/lib/diario/modelos";
import { canonica, chaveRelacao, validarRelacao, voltaDe } from "@/lib/diario/relacoes";
import { filtrosLimpos } from "@/lib/diario/colecoes";
import { podeMexerNaRelacao } from "@/lib/diario/visibilidade";
import { autorizar, categoriaDaMesa, criarPaginaPublica, executar, paginaEditavel, prepararTexto, revalidar, texto } from "./comum";

// ─── Páginas ───────────────────────────────────────────────────

// Nova página, já pública. Se a mesa já tem uma pública com o mesmo nome, devolve
// essa (página única: ninguém cria uma segunda "Nami").
export async function criarPaginaWiki(mesaId: string, dados: { nome: string; categoriaId: string }) {
  return executar(async (): Promise<{ id: string; existente: boolean }> => {
    const acesso = await autorizar(mesaId);
    const nome = texto(dados.nome, L.nome, "Nome");
    if (!nome) throw new ErroDeUso("Dê um nome à página.");
    const cat = await categoriaDaMesa(mesaId, dados.categoriaId);
    const r = await prisma.$transaction((tx) => criarPaginaPublica(tx, mesaId, acesso.userId, nome, cat));
    if (!r.existente) revalidar(mesaId);
    return r;
  });
}

export async function renomearPaginaWiki(mesaId: string, id: string, dados: { nome: string; apelidos: string[] }) {
  return executar(async () => {
    const acesso = await autorizar(mesaId);
    const nome = texto(dados.nome, L.nome, "Nome");
    if (!nome) throw new ErroDeUso("Dê um nome à página.");
    if (!Array.isArray(dados.apelidos)) throw new ErroDeUso("Apelidos inválidos.");
    const apelidos = [...new Set(dados.apelidos.map((a) => texto(a, L.apelido, "Apelido")).filter((a) => a && a !== nome))];
    if (apelidos.length > L.apelidos) throw new ErroDeUso(`No máximo ${L.apelidos} apelidos.`);
    await prisma.$transaction(async (tx) => {
      const f = await paginaEditavel(acesso, mesaId, id, tx);
      if (f.visibilidade === "publica") await guardarVersao(tx, f, acesso.userId);
      await tx.diarioFicha.update({ where: { id }, data: { nome, apelidos } });
    });
    revalidar(mesaId);
  });
}

// O texto da página (editor rico atual; vira JSON do editor na etapa 2).
export async function salvarTextoWiki(mesaId: string, id: string, resumo: string) {
  return executar(async () => {
    const acesso = await autorizar(mesaId);
    if (typeof resumo !== "string" || resumo.length > L.texto) throw new ErroDeUso(`O texto passa de ${L.texto} caracteres.`);
    await prisma.$transaction(async (tx) => {
      const f = await paginaEditavel(acesso, mesaId, id, tx);
      const t = await prepararTexto(tx, mesaId, acesso.userId, resumo.trim(), f.visibilidade === "publica" ? "publica" : "privada");
      if (f.visibilidade === "publica") await guardarVersao(tx, f, acesso.userId);
      const { doc, texto: puro } = colunasDoTexto(t);
      await tx.diarioFicha.update({ where: { id }, data: { resumo: t, resumoJson: doc as Prisma.InputJsonValue, resumoTexto: puro } });
      await recalcularMencoes(tx, mesaId, "ficha", id, t);
    });
    revalidar(mesaId);
  });
}

// A ficha: valores pelo modelo da categoria e os campos só desta página.
// Também espelha status/relação/visto em `campos`, que as telas antigas leem.
export async function salvarFichaWiki(mesaId: string, id: string, dados: { valores: Record<string, unknown>; extras: unknown }) {
  return executar(async () => {
    const acesso = await autorizar(mesaId);
    await prisma.$transaction(async (tx) => {
      const f = await paginaEditavel(acesso, mesaId, id, tx);
      if (!f.categoriaId) throw new ErroDeUso("Escolha a categoria da página antes.");
      const cat = await categoriaDaMesa(mesaId, f.categoriaId, tx);
      const modelo = lerCampos(cat.campos);
      const brutos = dados.valores && typeof dados.valores === "object" ? dados.valores : {};
      // Campo que sumiu do modelo, mas tinha valor guardado, continua guardado.
      const antigos = lerValores(f.valores);
      const { valores } = valoresPeloModelo(modelo, brutos);
      for (const [k, v] of Object.entries(antigos)) if (!modelo.some((c) => c.id === k)) valores[k] = v;
      const maximo = Math.max(LIMITES_EXTRAS.itens, lerExtras(f.extras).length);
      if (Array.isArray(dados.extras) && dados.extras.length > maximo) throw new ErroDeUso(`No máximo ${LIMITES_EXTRAS.itens} campos só desta página.`);
      const extras = lerExtras(dados.extras);
      if (f.visibilidade === "publica") await guardarVersao(tx, f, acesso.userId);
      await tx.diarioFicha.update({
        where: { id },
        data: {
          valores: valores as Prisma.InputJsonValue,
          extras: extras as Prisma.InputJsonValue,
          campos: { ...((f.campos ?? {}) as object), ...legadoDosValores(valores) } as Prisma.InputJsonValue,
        },
      });
    });
    revalidar(mesaId);
  });
}

// Trocar a categoria: o que serve no modelo novo fica, o resto vira campo só desta página.
export async function mudarCategoriaWiki(mesaId: string, id: string, categoriaId: string) {
  return executar(async () => {
    const acesso = await autorizar(mesaId);
    await prisma.$transaction(async (tx) => {
      const f = await paginaEditavel(acesso, mesaId, id, tx);
      if (f.categoriaId === categoriaId) return;
      const nova = await categoriaDaMesa(mesaId, categoriaId, tx);
      const antiga = f.categoriaId ? await tx.diarioCategoria.findUnique({ where: { id: f.categoriaId } }) : null;
      const r = trocarDeModelo(lerValores(f.valores), lerExtras(f.extras), lerCampos(antiga?.campos), lerCampos(nova.campos));
      if (f.visibilidade === "publica") await guardarVersao(tx, f, acesso.userId);
      await tx.diarioFicha.update({
        where: { id },
        data: {
          categoriaId: nova.id,
          tipo: tipoAntigoDaCategoria(nova.chave),
          valores: r.valores as Prisma.InputJsonValue,
          extras: r.extras as Prisma.InputJsonValue,
          campos: legadoDosValores(r.valores) as Prisma.InputJsonValue,
        },
      });
    });
    revalidar(mesaId);
  });
}

// ─── Relações (com volta, sem duplicar) ────────────────────────

export async function criarRelacaoWiki(mesaId: string, dados: { deId: string; paraId: string; ida: string; volta?: string }) {
  return executar(async (): Promise<{ id: string }> => {
    const acesso = await autorizar(mesaId);
    const ida = texto(dados.ida, 40, "Relação");
    const volta = dados.volta ? texto(dados.volta, 40, "Volta") : "";
    const [de, para] = await Promise.all([
      prisma.diarioFicha.findFirst({ where: { id: dados.deId, mesaId } }),
      prisma.diarioFicha.findFirst({ where: { id: dados.paraId, mesaId } }),
    ]);
    if (!podeMexerNaRelacao(acesso, de ?? undefined, para ?? undefined)) throw new ErroDeUso("Página não encontrada.");
    const nova = { deId: dados.deId, paraId: dados.paraId, ida, volta: volta || null };
    // As do par (nos dois sentidos), lidas com a volta resolvida.
    const doPar = await prisma.diarioRelacao.findMany({
      where: { mesaId, OR: [{ deId: nova.deId, paraId: nova.paraId }, { deId: nova.paraId, paraId: nova.deId }] },
    });
    const existentes = doPar.map((r) => ({ id: r.id, deId: r.deId, paraId: r.paraId, ida: r.verbo, volta: voltaDe(r.verbo, r.volta) }));
    const erro = validarRelacao(nova, existentes);
    if (erro === "mesma-pagina") throw new ErroDeUso("Uma página não se relaciona consigo mesma.");
    if (erro === "verbo-vazio") throw new ErroDeUso("Diga a relação (ex.: aliado de).");
    const chave = chaveRelacao(nova);
    if (erro === "duplicada") return { id: existentes.find((e) => chaveRelacao(e) === chave)!.id };
    const c = canonica(nova);
    try {
      const r = await prisma.diarioRelacao.create({
        data: { mesaId, deId: c.deId, paraId: c.paraId, verbo: c.ida, volta: c.volta, autorId: acesso.userId },
      });
      revalidar(mesaId);
      return { id: r.id };
    } catch (e) {
      // Outra pessoa gravou a mesma no mesmo instante (índice único).
      if ((e as { code?: string }).code !== "P2002") throw e;
      const igual = await prisma.diarioRelacao.findFirst({ where: { mesaId, deId: c.deId, paraId: c.paraId, verbo: c.ida } });
      if (!igual) throw e;
      return { id: igual.id };
    }
  });
}

export async function apagarRelacaoWiki(mesaId: string, relacaoId: string) {
  return executar(async () => {
    const acesso = await autorizar(mesaId);
    const r = await prisma.diarioRelacao.findFirst({ where: { id: relacaoId, mesaId } });
    if (!r) return; // já apagada
    const [de, para] = await Promise.all([
      prisma.diarioFicha.findFirst({ where: { id: r.deId, mesaId } }),
      prisma.diarioFicha.findFirst({ where: { id: r.paraId, mesaId } }),
    ]);
    if (!podeMexerNaRelacao(acesso, de ?? undefined, para ?? undefined)) throw new ErroDeUso("Relação não encontrada.");
    await prisma.diarioRelacao.deleteMany({ where: { id: relacaoId } });
    revalidar(mesaId);
  });
}

// ─── Coleções (filtros salvos) ─────────────────────────────────

export async function salvarColecaoWiki(mesaId: string, dados: { nome: string; categoriaId: string; filtros: Record<string, string[]> }) {
  return executar(async (): Promise<{ id: string }> => {
    const acesso = await autorizar(mesaId);
    const nome = texto(dados.nome, 40, "Nome da coleção");
    if (!nome) throw new ErroDeUso("Dê um nome à coleção.");
    await categoriaDaMesa(mesaId, dados.categoriaId);
    const bruto = dados.filtros && typeof dados.filtros === "object" ? dados.filtros : {};
    const filtros = filtrosLimpos(
      Object.fromEntries(
        Object.entries(bruto)
          .slice(0, 30)
          .map(([k, vs]) => [String(k).slice(0, 40), (Array.isArray(vs) ? vs : []).slice(0, 60).map((v) => String(v).slice(0, 80))]),
      ),
    );
    if (Object.keys(filtros).length === 0) throw new ErroDeUso("Marque ao menos um filtro.");
    const total = await prisma.diarioColecao.count({ where: { mesaId } });
    if (total >= 60) throw new ErroDeUso("A mesa já tem coleções demais.");
    const c = await prisma.diarioColecao.create({
      data: { mesaId, autorId: acesso.userId, nome, categoriaId: dados.categoriaId, filtros, ordem: total },
    });
    revalidar(mesaId);
    return { id: c.id };
  });
}

// Apaga quem criou ou o narrador.
export async function apagarColecaoWiki(mesaId: string, id: string) {
  return executar(async () => {
    const acesso = await autorizar(mesaId);
    const c = await prisma.diarioColecao.findFirst({ where: { id, mesaId } });
    if (!c) return;
    if (c.autorId !== acesso.userId && !acesso.narrador) throw new ErroDeUso("Só quem criou a coleção (ou o narrador) a apaga.");
    await prisma.diarioColecao.delete({ where: { id } });
    revalidar(mesaId);
  });
}
