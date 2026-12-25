import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  direcaoDeSetaLegada,
  ehCorLigacaoValida,
  limitarDeslocamentoRotulo,
  normalizarCorLigacao,
  pontoDoLado,
  proximaDirecao,
  proximoPontoEncaixe,
} from "./quadro-ligacoes.ts";

describe("quadro-ligacoes: cores e direções", () => {
  it("aceita cores nomeadas e hexadecimais #rrggbb", () => {
    assert.equal(ehCorLigacaoValida("vermelho"), true);
    assert.equal(ehCorLigacaoValida("#FF5500"), true);
    assert.equal(ehCorLigacaoValida("#123"), false);
    assert.equal(normalizarCorLigacao("#AABBCC"), "#aabbcc");
    assert.equal(normalizarCorLigacao("roxo"), "cinza");
  });

  it("cicla direções e converte seta legada", () => {
    assert.equal(proximaDirecao("nenhuma"), "ida");
    assert.equal(proximaDirecao("ida"), "volta");
    assert.equal(proximaDirecao("volta"), "ambas");
    assert.equal(proximaDirecao("ambas"), "nenhuma");
    assert.equal(direcaoDeSetaLegada(undefined, true), "ida");
    assert.equal(direcaoDeSetaLegada("volta", true), "volta");
  });
});

describe("quadro-ligacoes: encaixes e rótulo", () => {
  const rect = { x: 100, y: 200, largura: 80, altura: 40 };

  it("calcula ponto exato nos 4 lados e automático quando null", () => {
    assert.deepEqual(pontoDoLado(rect, "t", { x: 0, y: 0 }), { x: 140, y: 200 });
    assert.deepEqual(pontoDoLado(rect, "r", { x: 0, y: 0 }), { x: 180, y: 220 });
    assert.deepEqual(pontoDoLado(rect, "b", { x: 0, y: 0 }), { x: 140, y: 240 });
    assert.deepEqual(pontoDoLado(rect, "l", { x: 0, y: 0 }), { x: 100, y: 220 });
    // Automático para alvo à direita
    assert.deepEqual(pontoDoLado(rect, null, { x: 400, y: 220 }), { x: 180, y: 220 });
  });

  it("cicla pontos de encaixe incluindo automático (null)", () => {
    assert.equal(proximoPontoEncaixe(null), "t");
    assert.equal(proximoPontoEncaixe("t"), "r");
    assert.equal(proximoPontoEncaixe("l"), null);
  });

  it("limita deslocamento do rótulo dentro da faixa segura", () => {
    assert.deepEqual(limitarDeslocamentoRotulo(999, -999), { rotuloDx: 400, rotuloDy: -400 });
    assert.deepEqual(limitarDeslocamentoRotulo(12.6, Number.NaN), { rotuloDx: 13, rotuloDy: 0 });
  });
});
