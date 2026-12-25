import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { alfinetesDoMapa, geometriaFundoLegado, mapaSobPonto } from "./quadro-mapas.ts";

describe("quadro-mapas", () => {
  it("escolhe o mapa mais acima que contém o ponto do alfinete", () => {
    const mapas = [
      { id: "m1", x: 0, y: 0, largura: 500, altura: 500, z: 0 },
      { id: "m2", x: 100, y: 100, largura: 200, altura: 200, z: 2 },
    ];
    assert.equal(mapaSobPonto({ x: 150, y: 150 }, mapas), "m2");
    assert.equal(mapaSobPonto({ x: 50, y: 50 }, mapas), "m1");
    assert.equal(mapaSobPonto({ x: 600, y: 600 }, mapas), null);
  });

  it("lista alfinetes vinculados ao mapa e converte fundo legado", () => {
    const cartoes = [
      { id: "a1", paiId: "m1" },
      { id: "a2", paiId: "m2" },
      { id: "a3", paiId: null },
    ];
    assert.deepEqual(alfinetesDoMapa("m1", cartoes), ["a1"]);
    assert.deepEqual(geometriaFundoLegado({ url: "https://ex/m.png", largura: 800, altura: 600 }), {
      tipo: "mapa",
      url: "https://ex/m.png",
      x: -400,
      y: -300,
      largura: 800,
      altura: 600,
      z: -2,
    });
  });
});
