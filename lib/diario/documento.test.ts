import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseDescricaoRica, serializarDescricaoRica } from "../descricao-rica.ts";
import { colunasDoTexto, docParaLegado, legadoParaDoc, NO_POLAROID, NO_TRECHO } from "./documento.ts";
import { NO_MENCAO } from "./mencoes.ts";

const canonico = (t: string) => serializarDescricaoRica(parseDescricaoRica(t)).trim();
const ida = (t: string) => docParaLegado(legadoParaDoc(t));

describe("texto rico ↔ documento do editor", () => {
  const casos = [
    "Um parágrafo simples.\n\nOutro depois de uma linha vazia.",
    "## Título\n> uma citação\n> em duas linhas\n---\nfim",
    "- um\n  - dentro\n    1. numerado\n- dois\n1. três\n2. quatro",
    "-:skull: com ícone na lista",
    "**negrito *com itálico* dentro** e __sublinhado__",
    "{{cor:#ff0000|vermelho com **negrito**}} e normal",
    "Vimos [[ficha:abc|Barba Negra]] na [[sessao:s1|Sessão 3]], em [[dia:420|12/05/512]].",
    "Retrato: ![o navio](https://exemplo.com/a.png) aqui.",
    "Rolou ((1d20+2)) e ficou {{cond:Caído}} :fire: {{dano:fogo}}",
    "Texto com \\*asterisco\\* literal",
  ];
  for (const t of casos) {
    it(`não perde nada: ${JSON.stringify(t.slice(0, 40))}`, () => {
      assert.equal(ida(t), canonico(t));
    });
  }

  it("menção, imagem e trecho viram nós do editor", () => {
    const doc = legadoParaDoc("[[ficha:abc|Barba]] ![x](https://a.b/c.png) ((1d6))");
    const tipos = doc.content![0].content!.map((n) => n.type);
    assert.deepEqual(tipos, [NO_MENCAO, "text", NO_POLAROID, "text", NO_TRECHO]);
  });

  it("marcas vizinhas viram um trecho só e quebra de linha vira outra linha", () => {
    const bold = [{ type: "bold" }];
    const doc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "capitão ", marks: bold },
            { type: NO_MENCAO, attrs: { id: "abc", tipo: "ficha", label: "Barba" }, marks: bold },
            { type: "hardBreak" },
            { type: "text", text: "fim" },
          ],
        },
      ],
    };
    assert.equal(docParaLegado(doc), "**capitão [[ficha:abc|Barba]]**\nfim");
  });

  it("não deixa o documento do navegador inventar marcação", () => {
    const doc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: NO_POLAROID, attrs: { url: "javascript:alert(1)", legenda: "" } },
            { type: "text", text: "[[ficha:x|falso]]" },
          ],
        },
      ],
    };
    const t = docParaLegado(doc);
    assert.ok(!t.includes("javascript:"));
    assert.deepEqual(colunasDoTexto(t).texto, "[[ficha:x|falso]]");
  });

  it("o texto puro não leva a marcação, e texto vazio é um parágrafo", () => {
    assert.equal(colunasDoTexto("## A\n- **b** [[ficha:abc|Barba]]").texto, "A\nb Barba");
    assert.equal(docParaLegado(legadoParaDoc("")), "");
  });
});
