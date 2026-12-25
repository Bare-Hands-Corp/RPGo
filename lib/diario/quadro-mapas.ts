// Regras puras para cartões de mapa e alfinetes (Subetapa 4d).

import type { Ponto, Retangulo } from "../diario-quadro-geo.ts";

export type MapaRetangulo = Retangulo & { id: string; z: number };

/** Encontra o cartão de mapa mais acima (maior z) que contém a ponta do alfinete. */
export function mapaSobPonto(ponto: Ponto, mapas: readonly MapaRetangulo[]): string | null {
  let melhor: MapaRetangulo | null = null;
  for (const m of mapas) {
    if (ponto.x >= m.x && ponto.x <= m.x + m.largura && ponto.y >= m.y && ponto.y <= m.y + m.altura) {
      if (!melhor || m.z >= melhor.z) melhor = m;
    }
  }
  return melhor?.id ?? null;
}

/** Retorna os IDs de cartões vinculados a um mapa via `paiId`. */
export function alfinetesDoMapa(
  mapaId: string,
  cartoes: readonly { id: string; paiId: string | null }[],
): string[] {
  return cartoes.filter((c) => c.paiId === mapaId).map((c) => c.id);
}

/** Converte um fundo legado (`fundo_*`) em geometria de cartão de mapa centrada na origem. */
export function geometriaFundoLegado(fundo: { url: string; largura: number; altura: number }) {
  return {
    tipo: "mapa" as const,
    url: fundo.url,
    x: Math.round(-fundo.largura / 2),
    y: Math.round(-fundo.altura / 2),
    largura: fundo.largura,
    altura: fundo.altura,
    z: -2,
  };
}
