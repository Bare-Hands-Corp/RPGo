// Tempo do diário: o separador da história (Arco, Saga…), a ordem da linha do
// tempo e o recorte por dia no mundo. Puro: servidor, telas e testes usam igual.
//
// O dia no mundo é sempre `dataDias` (o mesmo número do Calendario da mesa);
// mostrar como data é com `rotuloDia` de lib/diario-tipos.ts.

/* ─── Separador ─────────────────────────────────────────────── */

export type Separador = { singular: string; plural: string; genero: "m" | "f" };

export const SEPARADOR_PADRAO: Separador = { singular: "Arco", plural: "Arcos", genero: "m" };

export const SEPARADORES_SUGERIDOS: Separador[] = [
  SEPARADOR_PADRAO,
  { singular: "Saga", plural: "Sagas", genero: "f" },
  { singular: "Capítulo", plural: "Capítulos", genero: "m" },
  { singular: "Temporada", plural: "Temporadas", genero: "f" },
  { singular: "Livro", plural: "Livros", genero: "m" },
];

const LIMITE_SEPARADOR = 24;

// Normaliza o que veio do banco ou do formulário. Plural vazio = singular + "s".
export function separadorValido(s: Partial<Separador> | null | undefined): Separador {
  const singular = (s?.singular ?? "").trim().slice(0, LIMITE_SEPARADOR) || SEPARADOR_PADRAO.singular;
  const plural = (s?.plural ?? "").trim().slice(0, LIMITE_SEPARADOR) || `${singular}s`;
  const genero = s?.genero === "f" ? "f" : "m";
  return { singular, plural, genero };
}

// "o Arco", "a Saga", "um Capítulo", "nova Saga"…
export function comArtigo(s: Separador, tipo: "o" | "um" | "novo", minusculo = false): string {
  const nome = minusculo ? s.singular.toLocaleLowerCase("pt-BR") : s.singular;
  const art = { o: s.genero === "f" ? "a" : "o", um: s.genero === "f" ? "uma" : "um", novo: s.genero === "f" ? "nova" : "novo" }[tipo];
  return `${art} ${nome}`;
}

/* ─── Ordem da linha do tempo ───────────────────────────────── */

export type ItemLinha = {
  id: string;
  tipo: "sessao" | "acontecimento" | "nota";
  pedacoId: string | null;
  dia: number | null; // dataDias
  numero?: number | null; // sessão
  ordem: number | null; // ordem manual (null = ainda não arrastado)
  criadoEm: string; // ISO, desempate final
};

export type PedacoLinha = { id: string; ordem: number };

// Dentro de um pedaço: quem já foi posto à mão (ordem) vem primeiro, na ordem
// escolhida; o resto segue a ordem natural (dia, número da sessão, criação).
// Fora de pedaço ("sem arco") vai para o fim.
export function compararNatural(a: ItemLinha, b: ItemLinha): number {
  if (a.dia !== b.dia) {
    if (a.dia === null) return 1;
    if (b.dia === null) return -1;
    return a.dia - b.dia;
  }
  const na = a.numero ?? null;
  const nb = b.numero ?? null;
  if (na !== nb) {
    if (na === null) return 1;
    if (nb === null) return -1;
    return na - nb;
  }
  if (a.criadoEm !== b.criadoEm) return a.criadoEm < b.criadoEm ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function ordenarNoPedaco(itens: ItemLinha[]): ItemLinha[] {
  const postos = itens.filter((i) => i.ordem !== null).sort((a, b) => a.ordem! - b.ordem! || compararNatural(a, b));
  const resto = itens.filter((i) => i.ordem === null).sort(compararNatural);
  return [...postos, ...resto];
}

export type GrupoLinha = { pedacoId: string | null; itens: ItemLinha[] };

// A linha do tempo inteira, agrupada por pedaço na ordem dos pedaços. Pedaço
// sem itens aparece vazio (é onde o resgate começa). Item de pedaço que não
// existe mais cai em "sem arco".
export function linhaDoTempo(itens: ItemLinha[], pedacos: PedacoLinha[]): GrupoLinha[] {
  const ordem = [...pedacos].sort((a, b) => a.ordem - b.ordem || (a.id < b.id ? -1 : 1));
  const existe = new Set(ordem.map((p) => p.id));
  const por = new Map<string | null, ItemLinha[]>();
  for (const i of itens) {
    const k = i.pedacoId && existe.has(i.pedacoId) ? i.pedacoId : null;
    por.set(k, [...(por.get(k) ?? []), i]);
  }
  const grupos: GrupoLinha[] = ordem.map((p) => ({ pedacoId: p.id, itens: ordenarNoPedaco(por.get(p.id) ?? []) }));
  const soltos = por.get(null);
  if (soltos?.length) grupos.push({ pedacoId: null, itens: ordenarNoPedaco(soltos) });
  return grupos;
}

/* ─── Ordem manual: posição entre vizinhos ──────────────────── */

export const PASSO_ORDEM = 1024;
const FOLGA_MINIMA = 1e-6;

// Valor de `ordem` para quem foi solto entre `antes` e `depois` (null = ponta).
// Devolve null quando não há mais espaço: aí é hora de `renumerar`.
export function ordemEntre(antes: number | null, depois: number | null): number | null {
  if (antes === null && depois === null) return PASSO_ORDEM;
  if (antes === null) return depois! - PASSO_ORDEM;
  if (depois === null) return antes + PASSO_ORDEM;
  if (depois - antes <= FOLGA_MINIMA) return null;
  return (antes + depois) / 2;
}

// Reparte a ordem de uma lista já ordenada (id → nova ordem).
export function renumerar(ids: string[]): Map<string, number> {
  return new Map(ids.map((id, i) => [id, (i + 1) * PASSO_ORDEM]));
}

// Ao arrastar o primeiro item de um pedaço, todos ganham ordem: assim os que
// não foram tocados não "pulam" de lugar depois. Devolve as ordens a gravar.
export function moverNoPedaco(itens: ItemLinha[], id: string, paraIndice: number): Map<string, number> {
  const atual = ordenarNoPedaco(itens).map((i) => i.id);
  const de = atual.indexOf(id);
  if (de < 0) return new Map();
  atual.splice(de, 1);
  const alvo = Math.max(0, Math.min(paraIndice, atual.length));
  atual.splice(alvo, 0, id);
  const jaTodos = itens.every((i) => i.ordem !== null);
  if (jaTodos) {
    const ordemDe = new Map(itens.map((i) => [i.id, i.ordem!]));
    const antes = alvo > 0 ? ordemDe.get(atual[alvo - 1])! : null;
    const depois = alvo < atual.length - 1 ? ordemDe.get(atual[alvo + 1])! : null;
    const nova = ordemEntre(antes, depois);
    if (nova !== null) return new Map([[id, nova]]);
  }
  return renumerar(atual);
}

/* ─── Recorte por dia (linha do tempo do quadro) ────────────── */

export type Recorte = { de: number | null; ate: number | null; semDia: boolean };

// Dentro do intervalo [de, ate] (limites opcionais). Sem dia: só com `semDia`.
export function noRecorte(dia: number | null | undefined, r: Recorte): boolean {
  if (dia === null || dia === undefined) return r.semDia;
  if (r.de !== null && dia < r.de) return false;
  if (r.ate !== null && dia > r.ate) return false;
  return true;
}

// Limites do controle deslizante a partir dos dias que existem (null = nenhum dia).
export function extensaoDosDias(dias: (number | null | undefined)[]): { min: number; max: number } | null {
  let min = Infinity;
  let max = -Infinity;
  for (const d of dias) {
    if (d === null || d === undefined) continue;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return min === Infinity ? null : { min, max };
}
