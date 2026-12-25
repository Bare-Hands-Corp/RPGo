"use server";

// Ações do editor de modelo (etapa 1b): criar, mudar e apagar categorias. Mudar
// o modelo converte as páginas na mesma transação (lib/diario/edicao-modelo.ts).

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ErroDeUso } from "@/lib/acoes";
import { guardarVersao } from "@/lib/diario-versoes";
import {
  CORES_CATEGORIA,
  ICONES_CATEGORIA,
  MAX_CATEGORIAS,
  converterFicha,
  erroDoModelo,
  limparModelo,
} from "@/lib/diario/edicao-modelo";
import { LIMITES_MODELO, idDeCampo, type Campo } from "@/lib/diario/modelos";
import { legadoDosValores, lerCampos, lerExtras, lerValores } from "@/lib/diario/paginas";
import { canonica, validarRelacao, voltaDe, type RelacaoNova } from "@/lib/diario/relacoes";
import { autorizar, categoriaDaMesa, executar, revalidar, texto } from "./comum";

export type DadosCategoria = { nome: string; plural: string; icone: string; cor: string; campos: Campo[] };

// O que veio do navegador, conferido: lerCampos descarta o que não tem forma de campo.
function conferir(dados: DadosCategoria, chaves: string[]) {
  const nome = texto(dados?.nome, LIMITES_MODELO.nome, "Nome");
  if (!nome) throw new ErroDeUso("Dê um nome à categoria.");
  const plural = texto(dados.plural ?? "", LIMITES_MODELO.nome, "Plural") || `${nome}s`;
  if (!ICONES_CATEGORIA.includes(dados.icone)) throw new ErroDeUso("Ícone inválido.");
  if (!CORES_CATEGORIA.includes(dados.cor)) throw new ErroDeUso("Cor inválida.");
  if (!Array.isArray(dados.campos) || dados.campos.length > LIMITES_MODELO.campos) {
    throw new ErroDeUso(`No máximo ${LIMITES_MODELO.campos} campos.`);
  }
  const campos = limparModelo(lerCampos(dados.campos), chaves);
  const erro = erroDoModelo(campos);
  if (erro) throw new ErroDeUso(erro);
  return { nome, plural, icone: dados.icone, cor: dados.cor, campos };
}

// Aplica o modelo novo nas páginas da categoria. Devolve quantas mudaram.
async function converterPaginas(
  tx: Prisma.TransactionClient,
  mesaId: string,
  editorId: string,
  categoriaId: string,
  antigos: Campo[],
  novos: Campo[],
): Promise<number> {
  const [daCategoria, todas] = await Promise.all([
    tx.diarioFicha.findMany({ where: { mesaId, categoriaId } }),
    tx.diarioFicha.findMany({ where: { mesaId }, select: { id: true, nome: true } }),
  ]);
  const relacoes: RelacaoNova[] = [];
  let mudaram = 0;
  for (const f of daCategoria) {
    const r = converterFicha(f.id, lerValores(f.valores), lerExtras(f.extras), antigos, novos, todas);
    relacoes.push(...r.relacoes.map((x) => ({ deId: f.id, paraId: x.outraId, ida: x.ida, volta: x.volta })));
    if (!r.mudou) continue;
    mudaram++;
    if (f.visibilidade === "publica") await guardarVersao(tx, f, editorId);
    await tx.diarioFicha.update({
      where: { id: f.id },
      data: {
        valores: r.valores as Prisma.InputJsonValue,
        extras: r.extras as Prisma.InputJsonValue,
        campos: legadoDosValores(r.valores) as Prisma.InputJsonValue,
      },
    });
  }
  if (relacoes.length) {
    const atuais = await tx.diarioRelacao.findMany({ where: { mesaId } });
    const existentes = atuais.map((x) => ({ id: x.id, deId: x.deId, paraId: x.paraId, ida: x.verbo, volta: voltaDe(x.verbo, x.volta) }));
    for (const nova of relacoes) {
      if (validarRelacao(nova, existentes)) continue;
      const c = canonica(nova);
      await tx.diarioRelacao.create({ data: { mesaId, deId: c.deId, paraId: c.paraId, verbo: c.ida, volta: c.volta, autorId: editorId } });
      existentes.push({ id: "", ...c });
    }
  }
  return mudaram;
}

// `id` null = categoria nova. A mesa toda cria e muda os modelos.
export async function salvarCategoriaWiki(mesaId: string, id: string | null, dados: DadosCategoria) {
  return executar(async (): Promise<{ id: string; convertidas: number }> => {
    const acesso = await autorizar(mesaId);
    const r = await prisma.$transaction(
      async (tx) => {
        // Uma mudança de modelo por vez na mesa: a conversão parte do modelo gravado.
        await tx.$executeRaw`select pg_advisory_xact_lock(hashtext(${"categorias:" + mesaId}))`;
        const cats = await tx.diarioCategoria.findMany({ where: { mesaId } });
        const chaves = cats.map((c) => c.chave);
        const limpo = conferir(dados, chaves);
        if (cats.some((c) => c.id !== id && c.nome.toLowerCase() === limpo.nome.toLowerCase())) {
          throw new ErroDeUso("A mesa já tem uma categoria com esse nome.");
        }
        const campos = limpo.campos as unknown as Prisma.InputJsonValue;
        if (!id) {
          if (cats.length >= MAX_CATEGORIAS) throw new ErroDeUso("A mesa já tem categorias demais.");
          const c = await tx.diarioCategoria.create({
            data: { ...limpo, campos, mesaId, chave: idDeCampo(limpo.nome, chaves), ordem: Math.max(0, ...cats.map((x) => x.ordem)) + 1 },
          });
          return { id: c.id, convertidas: 0 };
        }
        const atual = cats.find((c) => c.id === id);
        if (!atual) throw new ErroDeUso("Categoria não encontrada.");
        await tx.diarioCategoria.update({ where: { id }, data: { ...limpo, campos } });
        const convertidas = await converterPaginas(tx, mesaId, acesso.userId, id, lerCampos(atual.campos), limpo.campos);
        return { id, convertidas };
      },
      { timeout: 30_000 },
    );
    revalidar(mesaId);
    return r;
  });
}

// Só categoria criada pela mesa e sem nenhuma página (as de fábrica ficam).
export async function apagarCategoriaWiki(mesaId: string, id: string) {
  return executar(async () => {
    await autorizar(mesaId);
    const c = await categoriaDaMesa(mesaId, id);
    if (c.deFabrica) throw new ErroDeUso("As categorias de fábrica não se apagam.");
    // Conta todas, inclusive as privadas que quem apaga não vê.
    const usos = await prisma.diarioFicha.count({ where: { mesaId, categoriaId: id } });
    if (usos > 0) throw new ErroDeUso("Ainda há páginas nesta categoria.");
    await prisma.diarioCategoria.delete({ where: { id } });
    revalidar(mesaId);
  });
}
