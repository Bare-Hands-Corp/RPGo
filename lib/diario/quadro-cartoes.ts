// Regras puras para cartões do quadro (Subetapa 4a):
// unicidade de página por quadro, agregação de votos em teorias e resolução de categoria.

export const STATUS_TEORIA = ["aberta", "confirmada", "descartada"] as const;
export type StatusTeoria = (typeof STATUS_TEORIA)[number];

export const ehStatusTeoria = (v: unknown): v is StatusTeoria =>
  (STATUS_TEORIA as readonly unknown[]).includes(v);

export type ValorVoto = 1 | -1;

export const ehValorVoto = (v: unknown): v is ValorVoto => v === 1 || v === -1;

export type VotoRegistro = {
  userId: string;
  valor: number;
};

export type ResumoVotos = {
  saldo: number;
  positivos: number;
  negativos: number;
  meuVoto: -1 | 0 | 1;
};

/** Agrega os votos de um cartão de teoria para um usuário específico. */
export function resumirVotos(votos: readonly VotoRegistro[], userId: string): ResumoVotos {
  let positivos = 0;
  let negativos = 0;
  let meuVoto: -1 | 0 | 1 = 0;

  for (const v of votos) {
    if (v.valor > 0) positivos++;
    else if (v.valor < 0) negativos++;
    if (v.userId === userId) {
      meuVoto = v.valor > 0 ? 1 : v.valor < 0 ? -1 : 0;
    }
  }

  return {
    saldo: positivos - negativos,
    positivos,
    negativos,
    meuVoto,
  };
}

/** Alterna o voto do usuário em memória: clicar no mesmo valor remove o voto. */
export function alternarVotoLocal(
  atual: ResumoVotos | undefined,
  valor: ValorVoto,
): ResumoVotos {
  const base: ResumoVotos = atual ?? { saldo: 0, positivos: 0, negativos: 0, meuVoto: 0 };
  let { positivos, negativos, meuVoto } = base;

  if (meuVoto === 1) positivos = Math.max(0, positivos - 1);
  if (meuVoto === -1) negativos = Math.max(0, negativos - 1);

  if (meuVoto === valor) {
    meuVoto = 0;
  } else {
    meuVoto = valor;
    if (valor === 1) positivos++;
    else negativos++;
  }

  return {
    saldo: positivos - negativos,
    positivos,
    negativos,
    meuVoto,
  };
}

export type CartaoIndexavel = {
  id: string;
  tipo: string;
  refId: string | null;
};

/** Constrói índice O(1) de refId -> cartaoId para páginas já presentes no quadro. */
export function indicePaginasNoQuadro(cartoes: readonly CartaoIndexavel[]): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const c of cartoes) {
    if (c.tipo === "pagina" && c.refId && !mapa.has(c.refId)) {
      mapa.set(c.refId, c.id);
    }
  }
  return mapa;
}

/** Retorna o ID do cartão existente caso a página já esteja no quadro. */
export function encontrarCartaoDaPagina(
  cartoes: readonly CartaoIndexavel[],
  refId: string,
): string | null {
  for (const c of cartoes) {
    if (c.tipo === "pagina" && c.refId === refId) return c.id;
  }
  return null;
}

export type CategoriaVisual = {
  id: string;
  nome: string;
  icone: string;
  cor: string;
};

/**
 * Resolve nome, ícone e cor da página priorizando a categoria customizada da mesa
 * (diario_categorias) e caindo no catálogo legado apenas quando não há categoriaId.
 */
export function resolverVisualCategoria(
  categoriaId: string | null | undefined,
  categoriasPorId: ReadonlyMap<string, CategoriaVisual>,
  fallback?: { nome: string; icone: string; cor: string },
): { nome: string; icone: string; cor: string } {
  if (categoriaId) {
    const cat = categoriasPorId.get(categoriaId);
    if (cat) return { nome: cat.nome, icone: cat.icone, cor: cat.cor };
  }
  return fallback ?? { nome: "Página", icone: "fa-file-lines", cor: "var(--texto-fraco)" };
}
