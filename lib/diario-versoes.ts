// Histórico das páginas do diário: o estado de antes de cada edição de uma página
// pública, para poder desfazer. Só servidor (roda dentro das transações das ações).

import type { Prisma } from "@prisma/client";
import { fichaDaVersao } from "@/lib/diario/edicao-modelo";
import { lerCampos, lerExtras, lerValores, tipoAntigoDaCategoria } from "@/lib/diario/paginas";

export const MAX_VERSOES = 30;

// Guarda o estado atual da página antes de uma edição; mantém só as últimas versões.
export async function guardarVersao(
  tx: Prisma.TransactionClient,
  f: {
    id: string;
    nome: string;
    apelidos: string[];
    campos: Prisma.JsonValue;
    resumo: string;
    categoriaId: string | null;
    valores: Prisma.JsonValue;
    extras: Prisma.JsonValue;
  },
  editorId: string,
) {
  await tx.diarioFichaVersao.create({
    data: {
      fichaId: f.id,
      editorId,
      nome: f.nome,
      apelidos: f.apelidos,
      campos: (f.campos ?? {}) as Prisma.InputJsonValue,
      resumo: f.resumo,
      categoriaId: f.categoriaId,
      valores: (f.valores ?? {}) as Prisma.InputJsonValue,
      extras: (f.extras ?? []) as Prisma.InputJsonValue,
    },
  });
  const velhas = await tx.diarioFichaVersao.findMany({
    where: { fichaId: f.id },
    orderBy: { criadaEm: "desc" },
    skip: MAX_VERSOES,
    select: { id: true },
  });
  if (velhas.length) await tx.diarioFichaVersao.deleteMany({ where: { id: { in: velhas.map((v) => v.id) } } });
}

// O que volta da ficha ao restaurar uma versão: a categoria de então (se ainda
// existe), com os valores ajustados ao modelo de agora. Versão antiga: nada.
export async function fichaRestaurada(
  tx: Prisma.TransactionClient,
  mesaId: string,
  categoriaAtualId: string | null,
  v: { categoriaId: string | null; valores: Prisma.JsonValue; extras: Prisma.JsonValue },
): Promise<Prisma.DiarioFichaUncheckedUpdateInput> {
  if (v.valores === null) return {};
  const buscar = (id: string | null) => (id ? tx.diarioCategoria.findFirst({ where: { id, mesaId } }) : null);
  const cat = (await buscar(v.categoriaId)) ?? (await buscar(categoriaAtualId));
  const ficha = fichaDaVersao(lerValores(v.valores), lerExtras(v.extras), lerCampos(cat?.campos));
  return {
    valores: ficha.valores as Prisma.InputJsonValue,
    extras: ficha.extras as Prisma.InputJsonValue,
    ...(cat ? { categoriaId: cat.id, tipo: tipoAntigoDaCategoria(cat.chave) } : {}),
  };
}
