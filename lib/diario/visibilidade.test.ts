import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  cartoesVisiveis,
  mudancasNaoLidas,
  mudancasPorAutor,
  podeApagar,
  podeEditar,
  podeEditarCamada,
  podeLer,
  podeLerCamada,
  podeLerRelacao,
  podeMexerNaRelacao,
  podeMudarVisibilidade,
  type Linha,
} from "./visibilidade.ts";

const nami = { userId: "nami", narrador: false };
const zoro = { userId: "zoro", narrador: false };
const mestre = { userId: "mestre", narrador: true };

const privada: Linha = { autorId: "nami", visibilidade: "privada" };
const publica: Linha = { autorId: "nami", visibilidade: "publica", editores: ["usopp"] };
const oculta: Linha = { autorId: "mestre", visibilidade: "oculta" };

describe("visibilidade", () => {
  it("privado é o autor e o narrador", () => {
    assert.equal(podeLer(nami, privada), true);
    assert.equal(podeLer(mestre, privada), true);
    assert.equal(podeLer(zoro, privada), false);
    assert.equal(podeEditar(mestre, privada), false, "o narrador lê, mas não reescreve o privado");
  });

  it("pública: todos leem; editam autor, narrador e editores", () => {
    assert.equal(podeLer(zoro, publica), true);
    assert.equal(podeEditar(zoro, publica), false);
    assert.equal(podeEditar({ userId: "usopp", narrador: false }, publica), true);
    assert.equal(podeEditar(mestre, publica), true);
    assert.equal(podeApagar(zoro, publica), false);
    assert.equal(podeApagar(mestre, publica), true);
  });

  it("oculta: só o narrador, mesmo que um jogador seja o autor", () => {
    assert.equal(podeLer(zoro, oculta), false);
    assert.equal(podeLer(nami, { autorId: "nami", visibilidade: "oculta" }), false);
    assert.equal(podeEditar(mestre, oculta), true);
    assert.equal(podeMudarVisibilidade(nami, privada, "oculta"), false);
    assert.equal(podeMudarVisibilidade(mestre, oculta, "publica"), true);
    assert.equal(podeMudarVisibilidade(nami, privada, "publica"), true);
    assert.equal(podeMudarVisibilidade(zoro, privada, "publica"), false);
  });

  it("camada pessoal: o dono escreve; o narrador só lê", () => {
    assert.equal(podeLerCamada(mestre, "nami"), true);
    assert.equal(podeEditarCamada(mestre, "nami"), false);
    assert.equal(podeLerCamada(zoro, "nami"), false);
  });

  it("relação só aparece se as duas páginas são legíveis", () => {
    assert.equal(podeLerRelacao(zoro, publica, privada), false);
    assert.equal(podeLerRelacao(zoro, publica, publica), true);
    assert.equal(podeLerRelacao(zoro, publica, undefined), false);
    assert.equal(podeMexerNaRelacao(zoro, publica, publica), false);
    assert.equal(podeMexerNaRelacao(nami, publica, { autorId: "zoro", visibilidade: "publica" }), true);
  });

  it("cartão de página ilegível some do quadro; os outros ficam", () => {
    const paginas: Record<string, Linha> = { p1: publica, p2: privada };
    const vis = cartoesVisiveis(
      zoro,
      [
        { id: "c1", tipo: "pagina", refId: "p1" },
        { id: "c2", tipo: "pagina", refId: "p2" },
        { id: "c3", tipo: "postit", refId: null },
        { id: "c4", tipo: "pagina", refId: "sumiu" },
      ],
      (id) => paginas[id],
    );
    assert.deepEqual([...vis].sort(), ["c1", "c3"]);
  });
});

describe("leitura do narrador", () => {
  const mudancas = [
    { alvoTipo: "ficha", alvoId: "f1", autorId: "nami", atualizadoEm: "2026-11-20T10:00:00Z" },
    { alvoTipo: "nota", alvoId: "n1", autorId: "nami", atualizadoEm: "2026-11-21T10:00:00Z" },
    { alvoTipo: "nota", alvoId: "n2", autorId: "zoro", atualizadoEm: "2026-11-19T10:00:00Z" },
    { alvoTipo: "nota", alvoId: "n3", autorId: "mestre", atualizadoEm: "2026-11-22T10:00:00Z" },
  ];

  it("novo = sem leitura ou mudou depois; o que o próprio leitor fez não conta", () => {
    const lidas = new Map([
      ["ficha:f1", "2026-11-20T12:00:00Z"],
      ["nota:n2", "2026-11-18T00:00:00Z"],
    ]);
    const novas = mudancasNaoLidas("mestre", mudancas, lidas);
    assert.deepEqual(novas.map((m) => m.alvoId), ["n1", "n2"]);
    assert.deepEqual(Object.fromEntries(mudancasPorAutor(novas)), { nami: 1, zoro: 1 });
  });
});
