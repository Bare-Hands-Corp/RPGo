// Páginas da wiki v3: o formato que a tela recebe, quem aparece na wiki e a
// convivência com as fichas antigas (`tipo` e `campos`) até a etapa 7. Puro:
// servidor, telas e testes usam as mesmas regras.

import { CATEGORIAS_DE_FABRICA, categoriaDoTipoAntigo, converterValor, valoresPeloModelo, type Campo, type Valor, type Valores } from "./modelos.ts";
import { podeLer, type Acesso, type Linha } from "./visibilidade.ts";

/* ─── O que a tela recebe ───────────────────────────────────── */

export type CategoriaDTO = {
  id: string;
  chave: string;
  nome: string;
  plural: string;
  icone: string;
  cor: string;
  campos: Campo[];
  deFabrica: boolean;
};

export type RetratoDTO = { id: string; url: string; legenda: string };

export type Extra = [string, string];

export type PaginaDTO = {
  id: string;
  autorId: string;
  nome: string;
  apelidos: string[];
  categoriaId: string | null;
  // Tipo antigo (o `@` e o destaque das menções ainda usam).
  tipo: TipoAntigo;
  valores: Valores;
  extras: Extra[];
  retratos: RetratoDTO[];
  resumo: string; // texto rico atual (troca na etapa 2)
  visibilidade: string;
  editores: string[];
  // A página que acompanha um personagem de jogador (não se apaga).
  doPersonagem: boolean;
  // Lugar na linha do tempo (acontecimento): pedaço, dia no mundo e ordem à mão.
  pedacoId: string | null;
  dia: number | null;
  ordem: number | null;
  criadaEm: string;
  atualizadaEm: string;
};

// Relação lida do banco já com a volta resolvida.
export type RelacaoDTO = { id: string; deId: string; paraId: string; ida: string; volta: string };

export type ColecaoDTO = { id: string; autorId: string; nome: string; categoriaId: string | null; filtros: Record<string, string[]> };

/* ─── Quem aparece na wiki ──────────────────────────────────── */

// Públicas, as ocultas (narrador) e as privadas da própria pessoa. Privada de
// outro jogador não aparece nem para o narrador (ele lê isso no livrão, etapa 6).
export function naWiki(a: Acesso, p: Linha): boolean {
  if (!podeLer(a, p)) return false;
  return p.visibilidade === "publica" || p.visibilidade === "oculta" || p.autorId === a.userId;
}

/* ─── Leitura segura do JSON do banco ───────────────────────── */

const TIPOS = new Set(["texto", "numero", "lista", "pagina"]);
const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

// `campos` de uma categoria como veio do banco. O que não tiver forma de campo sai.
export function lerCampos(json: unknown): Campo[] {
  if (!Array.isArray(json)) return [];
  const out: Campo[] = [];
  for (const x of json) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    const id = str(o.id);
    const nome = str(o.nome);
    const tipo = str(o.tipo);
    if (!id || !nome || !tipo || !TIPOS.has(tipo)) continue;
    const campo: Campo = { id, nome, tipo: tipo as Campo["tipo"] };
    if (Array.isArray(o.opcoes)) campo.opcoes = o.opcoes.filter((v): v is string => typeof v === "string");
    if (o.multipla === true) campo.multipla = true;
    if (str(o.alvo)) campo.alvo = str(o.alvo);
    const rel = o.relacao as Record<string, unknown> | undefined;
    if (rel && str(rel.aqui)) campo.relacao = { aqui: str(rel.aqui)!, la: str(rel.la) ?? str(rel.aqui)! };
    const cond = o.condicao as Record<string, unknown> | undefined;
    if (cond && str(cond.campo) && str(cond.valor)) campo.condicao = { campo: str(cond.campo)!, valor: str(cond.valor)! };
    if (str(o.dica)) campo.dica = str(o.dica);
    out.push(campo);
  }
  return out;
}

export function lerValores(json: unknown): Valores {
  if (!json || typeof json !== "object" || Array.isArray(json)) return {};
  const out: Valores = {};
  for (const [k, v] of Object.entries(json as Record<string, unknown>)) {
    if (typeof v === "string" || typeof v === "number") out[k] = v;
    else if (Array.isArray(v)) out[k] = v.filter((x): x is string => typeof x === "string");
  }
  return out;
}

// `itens` é o que a pessoa acrescenta à mão; `guardados` deixa folga para o que
// vem de converter um modelo (nada some por falta de espaço).
export const LIMITES_EXTRAS = { itens: 20, guardados: 50, nome: 40, valor: 200 };

// Campos só desta página: pares [nome, valor], sem vazios, cortados nos limites.
export function lerExtras(json: unknown): Extra[] {
  if (!Array.isArray(json)) return [];
  return json
    .filter((x): x is unknown[] => Array.isArray(x) && x.length >= 2)
    .map((x): Extra => [String(x[0] ?? "").trim().slice(0, LIMITES_EXTRAS.nome), String(x[1] ?? "").trim().slice(0, LIMITES_EXTRAS.valor)])
    .filter(([k, v]) => k && v)
    .slice(0, LIMITES_EXTRAS.guardados);
}

export function lerFiltros(json: unknown): Record<string, string[]> {
  if (!json || typeof json !== "object" || Array.isArray(json)) return {};
  const out: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(json as Record<string, unknown>)) {
    if (Array.isArray(v)) {
      const vs = v.filter((x): x is string => typeof x === "string");
      if (vs.length) out[k] = [...new Set(vs)];
    }
  }
  return out;
}

/* ─── Convivência com as fichas antigas ─────────────────────── */

export type TipoAntigo = "personagem" | "local" | "item" | "grupo" | "pista";

const PARA_TIPO_ANTIGO: Record<string, TipoAntigo> = {
  personagem: "personagem",
  lugar: "local",
  coisa: "item",
  grupo: "grupo",
  misterio: "pista",
  acontecimento: "pista",
};

// O `tipo` que as telas antigas leem, pela chave da categoria. Categoria criada
// pela mesa (fruta, navio…) vira "item".
export const tipoAntigoDaCategoria = (chave: string | null | undefined): TipoAntigo => (chave ? (PARA_TIPO_ANTIGO[chave] ?? "item") : "personagem");

export { categoriaDoTipoAntigo };

// Os três campos da ficha antiga que existem no modelo de Personagem.
const LEGADO = ["status", "relacao", "visto"] as const;
type CamposAntigos = Partial<Record<(typeof LEGADO)[number], string>>;

// Ficha antiga → valores pelo modelo da categoria. O que o modelo não aceita fica de fora.
export function valoresDoLegado(campos: unknown, modelo: Campo[]): Valores {
  const c = (campos && typeof campos === "object" ? campos : {}) as Record<string, unknown>;
  const brutos: Record<string, unknown> = {};
  for (const k of LEGADO) if (typeof c[k] === "string" && (c[k] as string).trim()) brutos[k] = c[k];
  return valoresPeloModelo(modelo, brutos).valores;
}

// Valores → `campos` da ficha antiga (o caderno de hoje ainda mostra status e relação).
export function legadoDosValores(valores: Valores): CamposAntigos {
  const out: CamposAntigos = {};
  for (const k of LEGADO) {
    const v = valores[k];
    if (typeof v === "string" && v.trim()) out[k] = v;
  }
  return out;
}

/* ─── Trocar a categoria de uma página ──────────────────────── */

const textoDoValor = (v: Valor) => (Array.isArray(v) ? v.join(", ") : String(v));

// Os valores que servem no modelo novo ficam; os outros viram campos só desta
// página (extras), com o nome do campo antigo, para ninguém perder o que escreveu.
export function trocarDeModelo(
  valores: Valores,
  extras: Extra[],
  antigo: Campo[],
  novo: Campo[],
): { valores: Valores; extras: Extra[] } {
  const porIdNovo = new Map(novo.map((f) => [f.id, f]));
  const nomeAntigo = new Map(antigo.map((f) => [f.id, f.nome]));
  const out: Valores = {};
  const sobras: Extra[] = [];
  for (const [k, v] of Object.entries(valores)) {
    const destino = porIdNovo.get(k);
    if (destino) {
      const r = converterValor(v, destino);
      if (r.valor !== undefined) {
        out[k] = r.valor;
        continue;
      }
      if (r.extra) sobras.push([nomeAntigo.get(k) ?? destino.nome, r.extra]);
      continue;
    }
    const t = textoDoValor(v).trim();
    if (t) sobras.push([nomeAntigo.get(k) ?? k, t]);
  }
  // Volta de uma troca anterior: extra com o nome de um campo do modelo novo
  // (ainda vazio) volta a ser o valor dele, quando o valor serve.
  const porNome = new Map(novo.map((f) => [normalizar(f.nome), f]));
  const ficam: Extra[] = [];
  for (const [k, v] of extras) {
    const f = porNome.get(normalizar(k));
    const r = f && out[f.id] === undefined ? converterValor(f.tipo === "lista" && f.multipla ? v.split(/\s*,\s*/) : v, f) : null;
    if (f && r?.valor !== undefined) out[f.id] = r.valor;
    else ficam.push([k, v]);
  }
  const ja = new Set(ficam.map(([k, v]) => `${k}\u0000${v}`));
  const juntos = [...ficam, ...sobras.filter(([k, v]) => !ja.has(`${k}\u0000${v}`))];
  return { valores: out, extras: lerExtras(juntos) };
}

/* ─── Categorias de fábrica ─────────────────────────────────── */

// Linhas para semear uma mesa nova (a ordem segue a lista de fábrica).
export const semeaduraDeFabrica = () =>
  CATEGORIAS_DE_FABRICA.map((c, i) => ({ chave: c.chave, nome: c.nome, plural: c.plural, icone: c.icone, cor: c.cor, campos: c.campos, ordem: i, deFabrica: true }));

/* ─── Busca ─────────────────────────────────────────────────── */

export const normalizar = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

// Busca por nome e apelido, sem acento. Começo de palavra vem antes de "contém".
export function buscarPaginas<P extends { nome: string; apelidos: string[] }>(paginas: P[], q: string, limite = 8): P[] {
  const t = normalizar(q);
  if (!t) return [];
  const nota = (p: P) => {
    const nomes = [p.nome, ...p.apelidos].map(normalizar);
    if (nomes.some((n) => n === t)) return 0;
    if (nomes.some((n) => n.startsWith(t))) return 1;
    if (nomes.some((n) => n.split(/\s+/).some((w) => w.startsWith(t)))) return 2;
    if (nomes.some((n) => n.includes(t))) return 3;
    return -1;
  };
  return paginas
    .map((p) => ({ p, n: nota(p) }))
    .filter((x) => x.n >= 0)
    .sort((a, b) => a.n - b.n || a.p.nome.localeCompare(b.p.nome, "pt-BR"))
    .slice(0, limite)
    .map((x) => x.p);
}
