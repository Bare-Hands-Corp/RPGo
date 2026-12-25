// Molduras (grupos) do quadro: quem pertence a quem. Puro, sem React.
//
// Regra: cada item pertence no máximo a UMA moldura, a menor que contém o CENTRO
// do item e é maior que ele. Isso forma uma árvore (moldura dentro de moldura),
// sem dono duplo quando duas molduras se sobrepõem e sem ciclos (o pai é sempre
// maior que o filho).

export type Caixa = { id: string; x: number; y: number; w: number; h: number; moldura: boolean };

const area = (c: Caixa) => c.w * c.h;
const contemCentro = (m: Caixa, c: Caixa) => {
  const cx = c.x + c.w / 2;
  const cy = c.y + c.h / 2;
  return cx >= m.x && cx <= m.x + m.w && cy >= m.y && cy <= m.y + m.h;
};

// Moldura que receberia a caixa (a menor que contém o centro dela e é maior que ela).
export function molduraDe(c: Caixa, caixas: Caixa[], excluir: Set<string> = new Set()): string | null {
  let melhor: Caixa | null = null;
  for (const m of caixas) {
    if (!m.moldura || m.id === c.id || excluir.has(m.id)) continue;
    if (area(m) <= area(c) || !contemCentro(m, c)) continue;
    if (!melhor || area(m) < area(melhor) || (area(m) === area(melhor) && m.id < melhor.id)) melhor = m;
  }
  return melhor?.id ?? null;
}

// Pai de cada caixa (null = solta no quadro).
export function paisDosGrupos(caixas: Caixa[]): Map<string, string | null> {
  return new Map(caixas.map((c) => [c.id, molduraDe(c, caixas)]));
}

// Tudo o que está dentro da moldura, em todos os níveis.
export function descendentes(id: string, pais: Map<string, string | null>): string[] {
  const filhos = new Map<string, string[]>();
  for (const [f, p] of pais) if (p) filhos.set(p, [...(filhos.get(p) ?? []), f]);
  const out: string[] = [];
  const fila = [...(filhos.get(id) ?? [])];
  const visto = new Set<string>([id]);
  while (fila.length) {
    const f = fila.shift()!;
    if (visto.has(f)) continue;
    visto.add(f);
    out.push(f);
    fila.push(...(filhos.get(f) ?? []));
  }
  return out;
}

// Quantos níveis de moldura há acima (0 = solta).
export function profundidade(id: string, pais: Map<string, string | null>): number {
  let n = 0;
  let p = pais.get(id) ?? null;
  const visto = new Set<string>();
  while (p && !visto.has(p)) {
    visto.add(p);
    n++;
    p = pais.get(p) ?? null;
  }
  return n;
}
