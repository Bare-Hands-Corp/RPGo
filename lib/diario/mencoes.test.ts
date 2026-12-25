import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { acharNomes, documentoDeTexto, intervalosDeFalante, lerDocumento, nomesNovos, termosDasPaginas, NO_MENCAO } from "./mencoes.ts";

const paginas = [
  { id: "barba", nome: "Barba Negra", apelidos: ["Barba"] },
  { id: "nami", nome: "Nami", apelidos: [] },
  { id: "zo", nome: "Zo", apelidos: [] }, // curto demais: nunca sublinha
];

describe("nomes de páginas no texto", () => {
  const termos = termosDasPaginas(paginas);

  it("acha sem diferenciar maiúscula e acento, em palavra inteira", () => {
    const t = "encontramos o barba negra e a NAMI. Namibia não conta.";
    const achados = acharNomes(t, termos);
    assert.deepEqual(
      achados.map((a) => [a.paginaId, a.texto]),
      [
        ["barba", "barba negra"],
        ["nami", "NAMI"],
      ],
    );
    assert.equal(t.slice(achados[0].inicio, achados[0].fim), "barba negra");
  });

  it("o nome mais longo ganha e não há sobreposição", () => {
    const a = acharNomes("Barba Negra fugiu; Barba voltou", termos);
    assert.deepEqual(a.map((x) => x.texto), ["Barba Negra", "Barba"]);
  });

  it("quem falou no chat não conta", () => {
    const t = "Nami: gente, vi o Barba\n[21:03] Nami: e a Nami do passado?";
    const a = acharNomes(t, termos);
    assert.deepEqual(a.map((x) => x.texto), ["Barba", "Nami"]);
  });

  it("cabeçalho do Discord não conta", () => {
    assert.equal(intervalosDeFalante("Nami — 12/03/2024 21:10\noi").length, 1);
  });

  it("nome ignorado não aparece", () => {
    assert.deepEqual(acharNomes("a Nami", termosDasPaginas(paginas, ["nami"])), []);
  });
});

describe("nomes novos", () => {
  it("maiúscula no meio da frase, duas vezes = pode virar página", () => {
    const r = nomesNovos(["Lutamos com Don Krieg no Baratie.", "Depois o Don Krieg voltou.", "Ontem choveu."], paginas);
    assert.deepEqual(r.podem, [{ nome: "Don Krieg", total: 2 }]);
    assert.deepEqual(r.umaVez.map((c) => c.nome), ["Baratie"]);
  });

  it("só começo de frase não conta; página existente e falante também não", () => {
    const r = nomesNovos(["Choveu muito. Choveu de novo.", "Nami: vimos a Nami", "Fomos à Ilha de Arlong Park"], paginas);
    assert.ok(!r.podem.concat(r.umaVez).some((c) => c.nome === "Choveu"));
    assert.ok(!r.podem.concat(r.umaVez).some((c) => c.nome === "Nami"));
    assert.ok(r.umaVez.some((c) => c.nome === "Ilha de Arlong Park"));
  });
});

describe("documento do editor", () => {
  const doc = {
    type: "doc",
    content: [
      { type: "heading", content: [{ type: "text", text: "Sessão 12" }] },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Vimos " },
          { type: NO_MENCAO, attrs: { id: "barba", label: "Barba" } },
          { type: "text", text: " no porto." },
        ],
      },
    ],
  };

  it("texto puro com o nome atual e as menções", () => {
    const r = lerDocumento(doc, (id) => (id === "barba" ? "Barba Negra" : undefined));
    assert.equal(r.texto, "Sessão 12\nVimos Barba Negra no porto.");
    assert.deepEqual(r.mencoes, ["barba"]);
  });

  it("sem nome atual usa o rótulo guardado; documento vazio não quebra", () => {
    assert.equal(lerDocumento(doc).texto, "Sessão 12\nVimos Barba no porto.");
    assert.deepEqual(lerDocumento(null), { texto: "", mencoes: [] });
  });

  it("texto colado vira um parágrafo por linha", () => {
    const d = documentoDeTexto("a\r\n\r\nb");
    assert.equal(d.content?.length, 3);
    assert.equal(lerDocumento(d).texto, "a\n\nb");
  });
});
