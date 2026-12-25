// Regras puras para modos de visualização e desempenho O(N) do quadro (Subetapa 4e):
// pontas soltas, linha do tempo por dia, filtros por tipo e cores do minimapa.

export type CartaoModo = {
  id: string;
  tipo: string;
  dia: number | null;
};

export type ArestaModo = {
  deId: string;
  paraId: string;
};

/**
 * Retorna em O(N + E) os IDs de cartões sem nenhuma ligação (exceto molduras e mapas).
 */
export function pontasSoltas(
  cartoes: readonly CartaoModo[],
  ligacoes: readonly ArestaModo[],
): Set<string> {
  const conectados = new Set<string>();
  for (const l of ligacoes) {
    conectados.add(l.deId);
    conectados.add(l.paraId);
  }
  const soltas = new Set<string>();
  for (const c of cartoes) {
    if (c.tipo === "moldura" || c.tipo === "mapa") continue;
    if (!conectados.has(c.id)) soltas.add(c.id);
  }
  return soltas;
}

/** Calcula o menor e maior `dia` (dataDias) presente nos cartões do quadro. */
export function extensaoDias(cartoes: readonly { dia: number | null }[]): { min: number; max: number } | null {
  let min = Infinity;
  let max = -Infinity;
  for (const c of cartoes) {
    if (c.dia === null || !Number.isFinite(c.dia)) continue;
    if (c.dia < min) min = c.dia;
    if (c.dia > max) max = c.dia;
  }
  return min <= max ? { min, max } : null;
}

export type FiltrosQuadro = {
  tipos: ReadonlySet<string>; // vazio = todos
  diaMin: number | null;
  diaMax: number | null;
};

export function cartaoPassaFiltros(c: CartaoModo, f: FiltrosQuadro): boolean {
  if (f.tipos.size > 0 && !f.tipos.has(c.tipo)) return false;
  if (f.diaMin !== null && c.dia !== null && c.dia < f.diaMin) return false;
  if (f.diaMax !== null && c.dia !== null && c.dia > f.diaMax) return false;
  return true;
}

export function corMinimapaPorTipo(
  tipo: string,
  corCartao: string,
  coresPostit: Readonly<Record<string, string>>,
): string {
  switch (tipo) {
    case "mapa":
      return "transparent";
    case "moldura":
      return "var(--border)";
    case "teoria":
      return "var(--color-livre)";
    case "pagina":
      return "var(--primary)";
    case "nota":
      return "var(--info)";
    case "sessao":
      return "var(--color-bonus)";
    case "imagem":
      return "var(--color-success)";
    default:
      return coresPostit[corCartao] ?? "var(--primary)";
  }
}
