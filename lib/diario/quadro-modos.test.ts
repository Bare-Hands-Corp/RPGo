import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  cartaoPassaFiltros,
  corMinimapaPorTipo,
  extensaoDias,
  pontasSoltas,
} from "./quadro-modos.ts";

describe("quadro-modos", () => {
  it("identifica pontas soltas em O(N + E) ignorando molduras e mapas", () => {
    const cartoes = [
      { id: "c1", tipo: "postit", dia: null },
      { id: "c2", tipo: "pagina", dia: 10 },
      { id: "c3", tipo: "teoria", dia: 20 },
      { id: "m1", tipo: "moldura", dia: null },
      { id: "map1", tipo: "mapa", dia: null },
    ];
    const ligacoes = [{ deId: "c1", paraId: "c2" }];
    const soltas = pontasSoltas(cartoes, ligacoes);
    assert.deepEqual([...soltas], ["c3"]);
  });

  it("calcula extensão de dias e filtra por tipo e intervalo de dias", () => {
    const cartoes = [
      { id: "c1", tipo: "postit", dia: 5 },
      { id: "c2", tipo: "teoria", dia: 15 },
      { id: "c3", tipo: "pagina", dia: null },
    ];
    assert.deepEqual(extensaoDias(cartoes), { min: 5, max: 15 });
    assert.equal(
      cartaoPassaFiltros(cartoes[0], { tipos: new Set(["teoria"]), diaMin: null, diaMax: null }),
      false,
    );
    assert.equal(
      cartaoPassaFiltros(cartoes[1], { tipos: new Set(["teoria"]), diaMin: 10, diaMax: 20 }),
      true,
    );
    assert.equal(
      cartaoPassaFiltros(cartoes[2], { tipos: new Set(), diaMin: 10, diaMax: 20 }),
      true,
    );
  });

  it("resolve cor do minimapa por tipo de cartão", () => {
    assert.equal(corMinimapaPorTipo("teoria", "roxo", {}), "var(--color-livre)");
    assert.equal(corMinimapaPorTipo("pagina", "cinza", {}), "var(--primary)");
    assert.equal(corMinimapaPorTipo("postit", "amarelo", { amarelo: "#ff0" }), "#ff0");
  });
});
