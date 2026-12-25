import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { itensDaLinha, montarLinha, moverAoLadoDe, moverPedaco, type AcontecimentoNaLinha, type SessaoNaLinha } from "./cronica.ts";

const sessao = (id: string, numero: number, pedacoId: string | null = "a"): SessaoNaLinha => ({
  id,
  numero,
  iniciadaEm: `2026-01-0${numero}T00:00:00Z`,
  pedacoId,
  ordem: null,
});
const acontecimento = (id: string, dia: number | null, ordem: number | null = null): AcontecimentoNaLinha => ({
  id,
  dia,
  ordem,
  pedacoId: "a",
  criadaEm: "2026-02-01T00:00:00Z",
});
const pedacos = [
  { id: "b", ordem: 2 },
  { id: "a", ordem: 1 },
];
const idsDe = (itens: { id: string }[]) => itens.map((i) => i.id);

describe("linha do tempo", () => {
  it("agrupa por pedaço, na ordem dos pedaços, com o que ficou sem pedaço no fim", () => {
    const grupos = montarLinha(pedacos, [sessao("s2", 2), sessao("s1", 1), sessao("s3", 3, null)], []);
    assert.deepEqual(grupos.map((g) => g.pedacoId), ["a", "b", null]);
    assert.deepEqual(idsDe(grupos[0].itens), ["s1", "s2"]);
    assert.deepEqual(idsDe(grupos[2].itens), ["s3"]);
  });

  it("põe um acontecimento entre duas sessões", () => {
    const itens = itensDaLinha([sessao("s1", 1), sessao("s2", 2)], [acontecimento("e", null)]);
    const ordens = moverAoLadoDe(itens, "e", "s1", true);
    const depois = itens.map((i) => ({ ...i, ordem: ordens.get(i.id) ?? i.ordem }));
    assert.deepEqual([...depois].sort((a, b) => a.ordem! - b.ordem!).map((i) => i.id), ["s1", "e", "s2"]);
  });

  it("não move para o lado de quem não está no pedaço", () => {
    assert.equal(moverAoLadoDe(itensDaLinha([sessao("s1", 1)], []), "s1", "outro", false).size, 0);
  });

  it("troca pedaços de lugar e para nas pontas", () => {
    assert.deepEqual([...moverPedaco(pedacos, "b", -1)], [["b", 1024], ["a", 2048]]);
    assert.equal(moverPedaco(pedacos, "a", -1).size, 0);
  });
});
