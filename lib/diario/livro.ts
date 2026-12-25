// O caderno como livro: que seções ele tem, em que ordem, e como as páginas se
// agrupam em aberturas. Puro: a tela só desenha o que sai daqui.

import { linhaDoTempo } from "./tempo.ts";

export type SessaoLivro = { id: string; numero: number | null; iniciadaEm: string; pedacoId: string | null; ordem: number | null; ativa: boolean };
export type NotaLivro = { id: string; sessaoId: string | null; pedacoId: string | null; criadaEm: string };

export type Secao =
  | { id: string; k: "pedaco"; pedacoId: string; numero: number; sessoes: string[]; notas: string[] }
  | { id: string; k: "sessao"; sessaoId: string; pedacoId: string | null; notas: string[] }
  | { id: string; k: "entre"; notas: string[] }
  | { id: string; k: "agenda" }
  | { id: string; k: "entidade"; paginaId: string }
  | { id: string; k: "indice" };

export const idSecao = {
  pedaco: (id: string) => `pedaco-${id}`,
  sessao: (id: string) => `sessao-${id}`,
  entidade: (id: string) => `ent-${id}`,
};

// A história primeiro (pedaço a pedaço, depois o que não tem pedaço), então a
// agenda com as páginas de entidade em ordem alfabética, e o índice no fim.
// Sessão sem nada anotado não ganha página (a ao vivo ganha, para escrever nela).
export function montarSecoes({
  pedacos,
  sessoes,
  notas,
  entidades,
}: {
  pedacos: { id: string; ordem: number }[];
  sessoes: SessaoLivro[];
  notas: NotaLivro[];
  entidades: { id: string; nome: string }[];
}): Secao[] {
  const maisAntigas = [...notas].sort((a, b) => a.criadaEm.localeCompare(b.criadaEm));
  const sessaoExiste = new Set(sessoes.map((s) => s.id));
  const pedacoExiste = new Set(pedacos.map((p) => p.id));
  const daSessao = new Map<string, string[]>();
  const doPedaco = new Map<string, string[]>();
  const entre: string[] = [];
  for (const n of maisAntigas) {
    // A sessão manda; sem ela, o pedaço; sem nenhum, "Entre sessões".
    const [mapa, chave] =
      n.sessaoId && sessaoExiste.has(n.sessaoId)
        ? [daSessao, n.sessaoId]
        : n.pedacoId && pedacoExiste.has(n.pedacoId)
          ? [doPedaco, n.pedacoId]
          : [null, ""];
    if (mapa) mapa.set(chave, [...(mapa.get(chave) ?? []), n.id]);
    else entre.push(n.id);
  }

  const escritas = sessoes.filter((s) => s.ativa || daSessao.has(s.id));
  const grupos = linhaDoTempo(
    escritas.map((s) => ({ id: s.id, tipo: "sessao" as const, pedacoId: s.pedacoId, dia: null, numero: s.numero, ordem: s.ordem, criadoEm: s.iniciadaEm })),
    pedacos,
  );

  const out: Secao[] = [];
  let numero = 0;
  for (const g of grupos) {
    const ids = g.itens.map((i) => i.id);
    if (g.pedacoId) {
      numero++;
      out.push({ id: idSecao.pedaco(g.pedacoId), k: "pedaco", pedacoId: g.pedacoId, numero, sessoes: ids, notas: doPedaco.get(g.pedacoId) ?? [] });
    }
    for (const id of ids) out.push({ id: idSecao.sessao(id), k: "sessao", sessaoId: id, pedacoId: g.pedacoId, notas: daSessao.get(id) ?? [] });
  }
  if (entre.length) out.push({ id: "entre", k: "entre", notas: entre });
  out.push({ id: "agenda", k: "agenda" });
  for (const e of [...entidades].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))) {
    out.push({ id: idSecao.entidade(e.id), k: "entidade", paginaId: e.id });
  }
  out.push({ id: "indice", k: "indice" });
  return out;
}

/* ─── Páginas e aberturas ───────────────────────────────────── */

export type Pagina =
  | { chave: string; k: "capa" | "guarda" | "escrever" | "branco" }
  | { chave: string; k: "secao"; secao: Secao; fatia: number };

export const chavePagina = (secaoId: string, fatia = 0) => `${secaoId}#${fatia}`;

// `fatias[id]` = quantas páginas a seção ocupa (sem medida ainda: uma).
export function montarPaginas(secoes: Secao[], fatias: Record<string, number>, escrever: boolean): Pagina[] {
  const out: Pagina[] = [
    { chave: "capa", k: "capa" },
    { chave: "guarda", k: "guarda" },
  ];
  for (const secao of secoes) {
    const n = Math.max(1, fatias[secao.id] ?? 1);
    for (let fatia = 0; fatia < n; fatia++) out.push({ chave: chavePagina(secao.id, fatia), k: "secao", secao, fatia });
  }
  if (escrever) out.push({ chave: "escrever", k: "escrever" });
  // Toda abertura de duas páginas fica cheia: L[2k-1] | L[2k].
  if (out.length % 2 === 0) out.push({ chave: "branco", k: "branco" });
  return out;
}

// O lugar é guardado pela chave, não pelo número: escrever uma anotação antes não
// desloca quem está lendo. Se a fatia sumiu (texto encurtou), fica a última da seção.
export function indiceDaPagina(paginas: Pagina[], chave: string): number {
  const i = paginas.findIndex((p) => p.chave === chave);
  if (i >= 0) return i;
  const [secaoId, fatia] = chave.split("#");
  let perto = -1;
  paginas.forEach((p, j) => {
    if (p.k === "secao" && p.secao.id === secaoId && p.fatia <= Number(fatia ?? 0)) perto = j;
  });
  return perto;
}

// Posição = abertura (duas páginas) ou página (uma).
export const posicaoDe = (indice: number, duas: boolean) => (duas ? Math.ceil(indice / 2) : indice);
export const indiceDaPosicao = (posicao: number, duas: boolean) => (duas ? Math.max(0, 2 * posicao - 1) : posicao);
