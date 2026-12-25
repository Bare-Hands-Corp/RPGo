// O que os arquivos de ações da wiki dividem. Só servidor (não é "use server":
// nada daqui vira uma ação chamável pelo navegador).

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import type { DiarioCategoria, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { avisarDiario } from "@/lib/diario-aovivo";
import { usuarioDaRequest } from "@/lib/supabase/server";
import { ErroDeUso, executar as executarEm } from "@/lib/acoes";
import { acessoAoDiario, resolverNovos } from "@/lib/diario";
import { categoriaDoIdNovo } from "@/lib/diario-mencao";
import { tipoAntigoDaCategoria } from "@/lib/diario/paginas";
import { podeEditar, type Acesso } from "@/lib/diario/visibilidade";

export const executar = <T extends object = object>(corpo: () => Promise<T | void>) => executarEm("diario-wiki", corpo);

export async function autorizar(mesaId: string): Promise<Acesso> {
  const user = await usuarioDaRequest();
  if (!user) throw new ErroDeUso("Não autenticado.");
  const acesso = await acessoAoDiario(mesaId, user.id);
  if (!acesso) throw new ErroDeUso("Você não participa desta mesa.");
  return acesso;
}

export const revalidar = (mesaId: string) => {
  // "layout": inclui o diário e a wiki, que é uma rota dentro dele.
  revalidatePath(`/diario/${mesaId}`, "layout");
  after(() => avisarDiario(mesaId, { tipo: "ficha" }));
};

// Uma linha só: espaços juntados e limite de tamanho.
export function texto(v: unknown, max: number, rotulo: string): string {
  if (typeof v !== "string") throw new ErroDeUso(`${rotulo} inválido.`);
  const t = v.replace(/\s+/g, " ").trim();
  if (t.length > max) throw new ErroDeUso(`${rotulo} passa de ${max} caracteres.`);
  return t;
}

// Dentro de uma transação (`tx`), trava a linha: a leitura é a versão que será trocada.
export async function paginaEditavel(acesso: Acesso, mesaId: string, id: string, tx?: Prisma.TransactionClient) {
  if (tx) await tx.$executeRaw`select 1 from diario_fichas where id = ${id} for update`;
  const f = await (tx ?? prisma).diarioFicha.findFirst({ where: { id, mesaId } });
  if (!f || !podeEditar(acesso, f)) throw new ErroDeUso("Página não encontrada.");
  return f;
}

export async function categoriaDaMesa(mesaId: string, id: string, tx: Prisma.TransactionClient = prisma) {
  const c = await tx.diarioCategoria.findFirst({ where: { id, mesaId } });
  if (!c) throw new ErroDeUso("Categoria não encontrada.");
  return c;
}

// Em que sessão a página entrou na wiki: a ativa, ou a última.
async function sessaoAtual(tx: Prisma.TransactionClient, mesaId: string): Promise<string | null> {
  const s = await tx.sessao.findFirst({
    where: { mesaId, retroativa: false },
    orderBy: [{ encerradaEm: { sort: "asc", nulls: "first" } }, { iniciadaEm: "desc" }],
    select: { id: true },
  });
  return s?.id ?? null;
}

// Nova página. Pública é única na mesa (ninguém cria uma segunda "Nami"); a
// privada, que nasce do caderno, reaproveita a pública ou a minha de mesmo nome.
export async function criarPagina(
  tx: Prisma.TransactionClient,
  mesaId: string,
  autorId: string,
  nome: string,
  categoria: Pick<DiarioCategoria, "id" | "chave">,
  visibilidade: "publica" | "privada",
): Promise<{ id: string; existente: boolean }> {
  // Trava por mesa+nome: duas pessoas criando o mesmo nome ao mesmo tempo viram uma página.
  await tx.$executeRaw`select pg_advisory_xact_lock(hashtext(${mesaId + ":" + nome.toLowerCase()}))`;
  const privada = visibilidade === "privada";
  const igual = await tx.diarioFicha.findFirst({
    where: {
      mesaId,
      nome: { equals: nome, mode: "insensitive" },
      OR: [{ visibilidade: "publica" }, ...(privada ? [{ autorId, visibilidade: "privada" }] : [])],
    },
    select: { id: true },
  });
  if (igual) return { id: igual.id, existente: true };
  const f = await tx.diarioFicha.create({
    data: {
      mesaId,
      autorId,
      nome,
      tipo: tipoAntigoDaCategoria(categoria.chave),
      categoriaId: categoria.id,
      visibilidade,
      ...(privada ? {} : { reveladaEm: new Date(), reveladaSessaoId: await sessaoAtual(tx, mesaId) }),
    },
  });
  return { id: f.id, existente: false };
}

export const criarPaginaPublica = (
  tx: Prisma.TransactionClient,
  mesaId: string,
  autorId: string,
  nome: string,
  categoria: Pick<DiarioCategoria, "id" | "chave">,
) => criarPagina(tx, mesaId, autorId, nome, categoria, "publica");

const RE_PAGINA_NOVA = /\[\[ficha:(novo:cat:[^|\]\n]+)\|([^\]\n]*)\]\]/g;

// O texto que vem do editor: cria as páginas pedidas pelo `@` (na categoria
// escolhida) e os marcos, e devolve o texto com os ids de verdade. Texto privado
// cria página privada: o nome não vaza para a mesa.
export async function prepararTexto(
  tx: Prisma.TransactionClient,
  mesaId: string,
  autorId: string,
  bruto: string,
  visibilidade: "publica" | "privada" = "publica",
): Promise<string> {
  const ids = new Map<string, string | null>();
  for (const [, novo, rotulo] of bruto.matchAll(RE_PAGINA_NOVA)) {
    const nome = rotulo.trim().slice(0, 80);
    const categoriaId = categoriaDoIdNovo(novo);
    const cat = nome && categoriaId ? await tx.diarioCategoria.findFirst({ where: { id: categoriaId, mesaId }, select: { id: true, chave: true } }) : null;
    ids.set(novo, cat ? (await criarPagina(tx, mesaId, autorId, nome, cat, visibilidade)).id : null);
  }
  const comPaginas = bruto.replace(RE_PAGINA_NOVA, (_t, novo: string, nome: string) => {
    const id = ids.get(novo);
    return id ? `[[ficha:${id}|${nome}]]` : nome;
  });
  return resolverNovos(tx, mesaId, autorId, comPaginas);
}
