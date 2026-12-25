import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { descendentes, molduraDe, paisDosGrupos, profundidade, type Caixa } from "./grupos.ts";

const m = (id: string, x: number, y: number, w: number, h: number): Caixa => ({ id, x, y, w, h, moldura: true });
const c = (id: string, x: number, y: number, w = 100, h = 50): Caixa => ({ id, x, y, w, h, moldura: false });

describe("molduras: quem pertence a quem", () => {
  it("moldura dentro de moldura forma uma árvore e arrastar a de fora leva tudo", () => {
    const caixas = [m("fora", 0, 0, 1000, 800), m("dentro", 100, 100, 400, 300), c("a", 150, 200), c("b", 700, 200)];
    const pais = paisDosGrupos(caixas);
    assert.equal(pais.get("dentro"), "fora");
    assert.equal(pais.get("a"), "dentro");
    assert.equal(pais.get("b"), "fora");
    assert.deepEqual(descendentes("fora", pais).sort(), ["a", "b", "dentro"]);
    assert.deepEqual(descendentes("dentro", pais), ["a"]);
    assert.equal(profundidade("a", pais), 2);
  });

  it("duas molduras sobrepostas: um item na interseção tem um dono só (a menor)", () => {
    // Centro da pequena = (650, 350): fora da grande, então uma não está dentro da outra.
    const caixas = [m("grande", 0, 0, 600, 400), m("pequena", 450, 200, 400, 300), c("meio", 470, 250)];
    const pais = paisDosGrupos(caixas);
    assert.equal(pais.get("pequena"), null);
    assert.equal(pais.get("meio"), "pequena");
    assert.ok(!descendentes("grande", pais).includes("meio"));
  });

  it("moldura meio para fora: pertence se o centro dela estiver dentro", () => {
    const caixas = [m("pai", 0, 0, 600, 400), m("filha", 400, 100, 300, 200)];
    // centro da filha = (550, 200): dentro do pai
    assert.equal(paisDosGrupos(caixas).get("filha"), "pai");
    // arrastada mais para fora: centro (650, 200) fica fora, vira solta
    assert.equal(paisDosGrupos([m("pai", 0, 0, 600, 400), m("filha", 500, 100, 300, 200)]).get("filha"), null);
  });

  it("cartão meio para fora da moldura: conta pelo centro", () => {
    assert.equal(molduraDe(c("x", 550, 100, 100, 50), [m("g", 0, 0, 600, 400)]), "g");
    assert.equal(molduraDe(c("x", 580, 100, 100, 50), [m("g", 0, 0, 600, 400)]), null);
  });

  it("sem ciclo: duas molduras do mesmo tamanho no mesmo lugar não são pai uma da outra", () => {
    const pais = paisDosGrupos([m("a", 0, 0, 300, 300), m("b", 0, 0, 300, 300)]);
    assert.equal(pais.get("a"), null);
    assert.equal(pais.get("b"), null);
  });

  it("ao arrastar, a própria moldura e o que está dentro dela não podem ser destino", () => {
    const caixas = [m("fora", 0, 0, 1000, 800), m("dentro", 100, 100, 400, 300)];
    assert.equal(molduraDe(m("dentro", 100, 100, 400, 300), caixas, new Set(["dentro"])), "fora");
    assert.equal(molduraDe(m("fora", 0, 0, 1000, 800), caixas, new Set(["fora", "dentro"])), null);
  });
});
