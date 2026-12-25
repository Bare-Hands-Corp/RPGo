// A linha do tempo da wiki: sessões e acontecimentos de cada pedaço da história,
// na ordem da história. Puro: a ordem em si é de lib/diario/tempo.ts.

import { linhaDoTempo, moverNoPedaco, renumerar, type GrupoLinha, type ItemLinha, type PedacoLinha } from "./tempo.ts";

export type SessaoNaLinha = { id: string; numero: number | null; iniciadaEm: string; pedacoId: string | null; ordem: number | null };
export type AcontecimentoNaLinha = { id: string; criadaEm: string; pedacoId: string | null; dia: number | null; ordem: number | null };

export function itensDaLinha(sessoes: SessaoNaLinha[], acontecimentos: AcontecimentoNaLinha[]): ItemLinha[] {
  return [
    ...sessoes.map((s): ItemLinha => ({ id: s.id, tipo: "sessao", pedacoId: s.pedacoId, dia: null, numero: s.numero, ordem: s.ordem, criadoEm: s.iniciadaEm })),
    ...acontecimentos.map((a): ItemLinha => ({ id: a.id, tipo: "acontecimento", pedacoId: a.pedacoId, dia: a.dia, ordem: a.ordem, criadoEm: a.criadaEm })),
  ];
}

export const montarLinha = (pedacos: PedacoLinha[], sessoes: SessaoNaLinha[], acontecimentos: AcontecimentoNaLinha[]): GrupoLinha[] =>
  linhaDoTempo(itensDaLinha(sessoes, acontecimentos), pedacos);

// Pôr `id` antes ou depois de um vizinho do mesmo pedaço. É pelo vizinho, e não
// pelo índice, porque quem arruma pode não ver todos os itens do pedaço.
// Devolve as ordens a gravar (vazio = vizinho não está no pedaço).
export function moverAoLadoDe(itens: ItemLinha[], id: string, vizinhoId: string, depois: boolean): Map<string, number> {
  const resto = linhaDoTempo(itens.filter((i) => i.id !== id).map((i) => ({ ...i, pedacoId: null })), []);
  const posicao = resto[0]?.itens.findIndex((i) => i.id === vizinhoId) ?? -1;
  if (posicao < 0) return new Map();
  return moverNoPedaco(itens, id, posicao + (depois ? 1 : 0));
}

// Trocar um pedaço de lugar com o vizinho (-1 sobe, 1 desce). Poucos itens:
// renumera todos. Vazio = já está na ponta.
export function moverPedaco(pedacos: PedacoLinha[], id: string, direcao: -1 | 1): Map<string, number> {
  const ids = [...pedacos].sort((a, b) => a.ordem - b.ordem || (a.id < b.id ? -1 : 1)).map((p) => p.id);
  const i = ids.indexOf(id);
  const j = i + direcao;
  if (i < 0 || j < 0 || j >= ids.length) return new Map();
  [ids[i], ids[j]] = [ids[j], ids[i]];
  return renumerar(ids);
}
