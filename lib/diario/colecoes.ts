// Coleções e filtros da galeria de páginas. Uma coleção é um filtro com nome
// dentro de uma categoria: { campoId: [valores aceitos] }. Dentro de um campo,
// qualquer valor serve (OU); entre campos, todos precisam bater (E).
// Campo-relação filtra pelos ids das outras páginas ("membros da Marinha").

import { idsDoCampoRelacao, type Campo, type Valores } from "./modelos.ts";
import type { Relacao } from "./relacoes.ts";

export type Filtros = Record<string, string[]>;

export type PaginaFiltravel = { id: string; categoria: string | null; valores: Valores };

// Os valores de cada campo da página como lista de texto (o que o filtro compara).
export function valoresParaFiltro(p: PaginaFiltravel, campos: Campo[], relacoes: Relacao[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const f of campos) {
    if (f.tipo === "pagina" && f.relacao) {
      out[f.id] = idsDoCampoRelacao(f, p.id, relacoes);
      continue;
    }
    const v = p.valores[f.id];
    out[f.id] = v === undefined || v === "" ? [] : Array.isArray(v) ? v.map(String) : [String(v)];
  }
  return out;
}

export const filtrosLimpos = (f: Filtros): Filtros =>
  Object.fromEntries(Object.entries(f).filter(([, vs]) => vs.length > 0).map(([k, vs]) => [k, [...new Set(vs)]]));

export function bate(valores: Record<string, string[]>, filtros: Filtros): boolean {
  return Object.entries(filtros).every(([campo, aceitos]) => !aceitos.length || (valores[campo] ?? []).some((v) => aceitos.includes(v)));
}

export type Indice = Map<string, Record<string, string[]>>;

// Calcula uma vez os valores de cada página (a galeria filtra e conta muitas vezes).
export function indexar(paginas: PaginaFiltravel[], campos: Campo[], relacoes: Relacao[]): Indice {
  return new Map(paginas.map((p) => [p.id, valoresParaFiltro(p, campos, relacoes)]));
}

export function filtrar<P extends PaginaFiltravel>(paginas: P[], indice: Indice, filtros: Filtros, categoria?: string | null): P[] {
  return paginas.filter((p) => (categoria ? p.categoria === categoria : true) && bate(indice.get(p.id) ?? {}, filtros));
}

// Quantas páginas cada opção de `campoId` daria, mantendo os OUTROS filtros
// (o número ao lado de cada opção no painel de filtros).
export function contagens(paginas: PaginaFiltravel[], indice: Indice, filtros: Filtros, campoId: string): Map<string, number> {
  const outros: Filtros = { ...filtros };
  delete outros[campoId];
  const conta = new Map<string, number>();
  for (const p of paginas) {
    const vs = indice.get(p.id) ?? {};
    if (!bate(vs, outros)) continue;
    for (const v of new Set(vs[campoId] ?? [])) conta.set(v, (conta.get(v) ?? 0) + 1);
  }
  return conta;
}

// Filtros que apontam para campos ou opções que não existem mais (depois de
// editar o modelo): saem, para a coleção não ficar vazia sem explicação.
export function filtrosValidos(filtros: Filtros, campos: Campo[]): { filtros: Filtros; removidos: string[] } {
  const porId = new Map(campos.map((f) => [f.id, f]));
  const removidos: string[] = [];
  const out: Filtros = {};
  for (const [k, vs] of Object.entries(filtros)) {
    const f = porId.get(k);
    if (!f) {
      removidos.push(k);
      continue;
    }
    const ok = f.tipo === "lista" ? vs.filter((v) => (f.opcoes ?? []).includes(v)) : vs;
    if (ok.length !== vs.length) removidos.push(k);
    if (ok.length) out[k] = ok;
  }
  return { filtros: out, removidos };
}
