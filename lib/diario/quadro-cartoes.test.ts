import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  alternarVotoLocal,
  ehStatusTeoria,
  ehValorVoto,
  encontrarCartaoDaPagina,
  indicePaginasNoQuadro,
  resolverVisualCategoria,
  resumirVotos,
} from "./quadro-cartoes.ts";

describe("quadro-cartoes: status e votos", () => {
  it("valida status de teoria e valor de voto", () => {
    assert.equal(ehStatusTeoria("aberta"), true);
    assert.equal(ehStatusTeoria("confirmada"), true);
    assert.equal(ehStatusTeoria("descartada"), true);
    assert.equal(ehStatusTeoria("invalida"), false);
    assert.equal(ehValorVoto(1), true);
    assert.equal(ehValorVoto(-1), true);
    assert.equal(ehValorVoto(0), false);
    assert.equal(ehValorVoto(2), false);
  });

  it("resume votos e identifica o voto do usuário", () => {
    const resumo = resumirVotos(
      [
        { userId: "u1", valor: 1 },
        { userId: "u2", valor: 1 },
        { userId: "u3", valor: -1 },
      ],
      "u3",
    );
    assert.deepEqual(resumo, { saldo: 1, positivos: 2, negativos: 1, meuVoto: -1 });
  });

  it("alterna voto local de forma idempotente (toggle e troca de lado)", () => {
    const v1 = alternarVotoLocal(undefined, 1);
    assert.deepEqual(v1, { saldo: 1, positivos: 1, negativos: 0, meuVoto: 1 });

    // Clicar no mesmo valor remove o voto
    const v2 = alternarVotoLocal(v1, 1);
    assert.deepEqual(v2, { saldo: 0, positivos: 0, negativos: 0, meuVoto: 0 });

    // Trocar de +1 para -1
    const v3 = alternarVotoLocal(v1, -1);
    assert.deepEqual(v3, { saldo: -1, positivos: 0, negativos: 1, meuVoto: -1 });
  });
});

describe("quadro-cartoes: unicidade de página", () => {
  const cartoes = [
    { id: "c1", tipo: "postit", refId: null },
    { id: "c2", tipo: "pagina", refId: "p-nami" },
    { id: "c3", tipo: "nota", refId: "p-nami" },
  ];

  it("indexa apenas cartões do tipo pagina por refId", () => {
    const idx = indicePaginasNoQuadro(cartoes);
    assert.equal(idx.size, 1);
    assert.equal(idx.get("p-nami"), "c2");
  });

  it("encontra cartão existente da página ou devolve null", () => {
    assert.equal(encontrarCartaoDaPagina(cartoes, "p-nami"), "c2");
    assert.equal(encontrarCartaoDaPagina(cartoes, "p-luffy"), null);
  });
});

describe("quadro-cartoes: categoria visual", () => {
  it("prioriza a categoria customizada da mesa sobre o fallback", () => {
    const cats = new Map([
      ["cat-1", { id: "cat-1", nome: "Navio", icone: "fa-ship", cor: "#3b82f6" }],
    ]);
    assert.deepEqual(
      resolverVisualCategoria("cat-1", cats, { nome: "Personagem", icone: "fa-user", cor: "#aaa" }),
      { nome: "Navio", icone: "fa-ship", cor: "#3b82f6" },
    );
    assert.deepEqual(
      resolverVisualCategoria("inexistente", cats, { nome: "Personagem", icone: "fa-user", cor: "#aaa" }),
      { nome: "Personagem", icone: "fa-user", cor: "#aaa" },
    );
  });
});
