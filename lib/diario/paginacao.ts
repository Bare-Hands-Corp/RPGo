// Motor de paginação do caderno. Cada seção (uma sessão, uma página de entidade…)
// é montada como uma coluna contínua e fora da tela; a tela mede o que não pode ser
// cortado (linhas de texto, imagens, títulos) e aqui se decide onde cada página
// começa e termina. Puro: sem DOM.

// Intervalo [topo, base] em px a partir do começo da seção.
export type Faixa = [number, number];

// Faixas que só se encostam (uma linha termina onde a outra começa) não se juntam:
// é justamente ali que se pode cortar.
const FOLGA = 1.5;

export function juntarFaixas(faixas: Faixa[], folga = FOLGA): Faixa[] {
  const ordem = faixas.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  const out: Faixa[] = [];
  for (const [a, b] of ordem) {
    const ultima = out[out.length - 1];
    if (ultima && a < ultima[1] - folga) ultima[1] = Math.max(ultima[1], b);
    else out.push([a, b]);
  }
  return out;
}

// Título no pé da página: o que é `junto` leva consigo o começo do que vem depois.
export const comProximo = (junto: Faixa, leva: number, total: number): Faixa => [junto[0], Math.min(total, junto[1] + leva)];

// As fatias [de, ate] da seção, uma por página. Sempre devolve ao menos uma.
// O que é mais alto que a página é cortado à força (nada some).
export function paginar(total: number, ocupado: Faixa[], pagina: number): Faixa[] {
  if (!(pagina > 0) || total <= pagina + FOLGA) return [[0, Math.max(0, total)]];
  const faixas = juntarFaixas(ocupado);
  const out: Faixa[] = [];
  let de = 0;
  while (de < total) {
    const limite = de + pagina;
    if (total <= limite + FOLGA) {
      out.push([de, total]);
      break;
    }
    const atravessa = faixas.find(([a, b]) => a < limite - 0.5 && b > limite + FOLGA);
    // Volta ao começo do que atravessa o limite; se ele já começa a página, corta nele.
    const corte = atravessa && atravessa[0] > de + FOLGA ? atravessa[0] : limite;
    out.push([de, corte]);
    // A página seguinte começa no próximo conteúdo (sem o respiro que sobrou).
    const proxima = faixas.find(([, b]) => b > corte + FOLGA);
    if (!proxima) break;
    de = Math.max(corte, proxima[0]);
  }
  return out;
}

// Em que fatia cai um ponto da seção (o começo de uma anotação, por exemplo).
export function fatiaDe(fatias: Faixa[], y: number): number {
  const i = fatias.findIndex(([, ate]) => y < ate - FOLGA);
  return i < 0 ? Math.max(0, fatias.length - 1) : i;
}
