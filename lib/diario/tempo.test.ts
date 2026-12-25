import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  comArtigo,
  extensaoDosDias,
  linhaDoTempo,
  moverNoPedaco,
  noRecorte,
  ordemEntre,
  separadorValido,
  type ItemLinha,
} from "./tempo.ts";

const item = (id: string, extra: Partial<ItemLinha> = {}): ItemLinha => ({
  id,
  tipo: "sessao",
  pedacoId: "a1",
  dia: null,
  ordem: null,
  criadoEm: "2026-01-01T00:00:00Z",
  ...extra,
});

describe("separador da história", () => {
  it("normaliza e completa o plural", () => {
    assert.deepEqual(separadorValido({ singular: "  Saga ", genero: "f" }), { singular: "Saga", plural: "Sagas", genero: "f" });
    assert.deepEqual(separadorValido(null), { singular: "Arco", plural: "Arcos", genero: "m" });
  });

  it("artigo pelo gênero", () => {
    assert.equal(comArtigo({ singular: "Saga", plural: "Sagas", genero: "f" }, "novo"), "nova Saga");
    assert.equal(comArtigo({ singular: "Arco", plural: "Arcos", genero: "m" }, "o", true), "o arco");
  });
});

describe("ordem da linha do tempo", () => {
  it("pedaços na ordem deles; dentro, dia, número e criação", () => {
    const grupos = linhaDoTempo(
      [
        item("s2", { numero: 2 }),
        item("s1", { numero: 1 }),
        item("ev", { tipo: "acontecimento", dia: 10 }),
        item("b", { pedacoId: "a0" }),
        item("solto", { pedacoId: null }),
        item("orfao", { pedacoId: "apagado" }),
      ],
      [
        { id: "a1", ordem: 2 },
        { id: "a0", ordem: 1 },
        { id: "vazio", ordem: 3 },
      ],
    );
    assert.deepEqual(
      grupos.map((g) => [g.pedacoId, g.itens.map((i) => i.id)]),
      [
        ["a0", ["b"]],
        ["a1", ["ev", "s1", "s2"]],
        ["vazio", []],
        [null, ["orfao", "solto"]],
      ],
    );
  });

  it("quem foi posto à mão vem antes dos outros, na ordem escolhida", () => {
    const g = linhaDoTempo([item("x", { numero: 1 }), item("y", { numero: 2, ordem: 5 }), item("z", { numero: 3, ordem: 1 })], [{ id: "a1", ordem: 0 }]);
    assert.deepEqual(g[0].itens.map((i) => i.id), ["z", "y", "x"]);
  });

  it("primeiro arrasto dá ordem a todos (ninguém pula de lugar)", () => {
    const itens = [item("a", { numero: 1 }), item("b", { numero: 2 }), item("c", { numero: 3 })];
    const novas = moverNoPedaco(itens, "c", 0);
    assert.equal(novas.size, 3);
    const ordenados = [...novas].sort((x, y) => x[1] - y[1]).map(([id]) => id);
    assert.deepEqual(ordenados, ["c", "a", "b"]);
  });

  it("com todos já ordenados, só o item movido muda", () => {
    const itens = [item("a", { ordem: 1024 }), item("b", { ordem: 2048 }), item("c", { ordem: 3072 })];
    const novas = moverNoPedaco(itens, "a", 2);
    assert.deepEqual([...novas], [["a", 4096]]);
    const meio = moverNoPedaco(itens, "c", 1);
    assert.deepEqual([...meio], [["c", 1536]]);
  });

  it("sem espaço entre vizinhos, renumera", () => {
    assert.equal(ordemEntre(1, 1 + 1e-9), null);
    const itens = [item("a", { ordem: 1 }), item("b", { ordem: 1 + 1e-9 }), item("c", { ordem: 5 })];
    const novas = moverNoPedaco(itens, "c", 1);
    assert.equal(novas.size, 3);
  });
});

describe("recorte por dia", () => {
  it("limites opcionais e itens sem dia", () => {
    const r = { de: 10, ate: 20, semDia: false };
    assert.equal(noRecorte(15, r), true);
    assert.equal(noRecorte(9, r), false);
    assert.equal(noRecorte(21, r), false);
    assert.equal(noRecorte(null, r), false);
    assert.equal(noRecorte(null, { ...r, semDia: true }), true);
    assert.equal(noRecorte(999, { de: 10, ate: null, semDia: false }), true);
  });

  it("extensão dos dias ignora quem não tem dia", () => {
    assert.deepEqual(extensaoDosDias([5, null, 2, undefined, 9]), { min: 2, max: 9 });
    assert.equal(extensaoDosDias([null]), null);
  });
});
