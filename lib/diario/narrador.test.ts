import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { capitulosDoLivrao, chaveNovidade, resumirNovidadesNarrador } from "./narrador.ts";

describe("narrador: novidades e post-its", () => {
  it("resume mudanças não lidas por autor e marca itens no índice", () => {
    const mudancas = [
      { alvoTipo: "nota", alvoId: "n1", autorId: "nami", atualizadoEm: "2026-12-10T10:00:00Z" },
      { alvoTipo: "ficha", alvoId: "f1", autorId: "nami", atualizadoEm: "2026-12-10T12:00:00Z" },
      { alvoTipo: "nota", alvoId: "n2", autorId: "zoro", atualizadoEm: "2026-12-10T09:00:00Z" },
      // Mudança do próprio narrador não entra
      { alvoTipo: "nota", alvoId: "n3", autorId: "mestre", atualizadoEm: "2026-12-10T15:00:00Z" },
    ];
    const leituras = [
      // Zoro já foi lido depois da atualização
      { alvoTipo: "nota", alvoId: "n2", lidoEm: "2026-12-10T10:00:00Z" },
      // Nami n1 foi lido antes, mas f1 nunca foi lido -> ambos? Não, n1 atualizado às 10h, lido às 11h => lido!
      { alvoTipo: "nota", alvoId: "n1", lidoEm: "2026-12-10T11:00:00Z" },
    ];

    const res = resumirNovidadesNarrador("mestre", mudancas, leituras, { nami: "Nami", zoro: "Zoro" });
    assert.equal(res.naoLidos.has(chaveNovidade("ficha", "f1")), true);
    assert.equal(res.naoLidos.has(chaveNovidade("nota", "n1")), false);
    assert.equal(res.naoLidos.has(chaveNovidade("nota", "n2")), false);
    assert.equal(res.porAutor.get("nami"), 1);
    assert.equal(res.postits.length, 1);
    assert.deepEqual(res.postits[0], {
      autorId: "nami",
      nome: "Nami",
      total: 1,
      primeiroAlvo: { alvoTipo: "ficha", alvoId: "f1" },
    });
  });

  it("ordena capítulos do Livrão com Meu caderno primeiro e quem tem novidades antes", () => {
    const caps = capitulosDoLivrao(
      "mestre",
      { nami: "Nami", zoro: "Zoro", mestre: "Narrador" },
      [{ autorId: "nami" }, { autorId: "nami" }, { autorId: "zoro" }],
      new Map([["zoro", 2]]),
    );
    assert.deepEqual(
      caps.map((c) => [c.userId, c.notas, c.novidades]),
      [
        ["mestre", 0, 0],
        ["zoro", 1, 2],
        ["nami", 2, 0],
      ],
    );
  });
});
