import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { converterFicha, erroDoModelo, fichaDaVersao, limparModelo } from "./edicao-modelo.ts";
import type { Campo } from "./modelos.ts";

const texto: Campo = { id: "origem", nome: "origem", tipo: "texto" };
const lista: Campo = { id: "faccao", nome: "facção", tipo: "lista", multipla: true, opcoes: ["pirata", "Marinha", "civil"] };
const base: Campo = { id: "base", nome: "base", tipo: "pagina" };
const comRelacao: Campo = { ...base, relacao: { aqui: "mora em", la: "casa de" } };
const paginas = [
  { id: "nami", nome: "Nami" },
  { id: "arlong", nome: "Arlong Park" },
];

const converter = (valores: Parameters<typeof converterFicha>[1], antigos: Campo[], novos: Campo[]) =>
  converterFicha("nami", valores, [], antigos, novos, paginas);

describe("limparModelo", () => {
  it("dá id aos campos novos e religa a condição neles", () => {
    const campos: Campo[] = [
      { id: "novo-1", nome: " Facção ", tipo: "lista", opcoes: [" pirata ", "pirata", ""] },
      { id: "novo-2", nome: "Recompensa", tipo: "texto", condicao: { campo: "novo-1", valor: "pirata" } },
      { id: "novo-3", nome: "  ", tipo: "texto" },
    ];
    assert.deepEqual(limparModelo(campos, []), [
      { id: "faccao", nome: "Facção", tipo: "lista", opcoes: ["pirata"] },
      { id: "recompensa", nome: "Recompensa", tipo: "texto", condicao: { campo: "faccao", valor: "pirata" } },
    ]);
  });

  it("não reaproveita o id de um campo que já existe", () => {
    const campos: Campo[] = [texto, { id: "novo-1", nome: "origem", tipo: "texto" }];
    assert.deepEqual(limparModelo(campos, []).map((f) => f.id), ["origem", "origem-2"]);
  });

  it("solta condição e alvo que não existem mais", () => {
    const campos: Campo[] = [
      { ...texto, condicao: { campo: "sumiu", valor: "x" } },
      { ...base, alvo: "navio" },
    ];
    assert.deepEqual(limparModelo(campos, ["lugar"]), [texto, base]);
  });

  it("aponta o erro com o nome do campo", () => {
    assert.equal(erroDoModelo([{ id: "a", nome: "raça", tipo: "lista", opcoes: [] }]), "raça: Lista sem opções.");
    assert.equal(erroDoModelo([texto, lista]), null);
  });
});

describe("converterFicha", () => {
  it("não mexe em campo que não mudou de forma", () => {
    const r = converter({ origem: "East Blue" }, [texto], [{ ...texto, nome: "veio de" }]);
    assert.equal(r.mudou, false);
    assert.deepEqual(r.valores, { origem: "East Blue" });
  });

  it("opção tirada vira campo só da página", () => {
    const r = converter({ faccao: ["pirata", "civil"] }, [lista], [{ ...lista, opcoes: ["pirata"] }]);
    assert.deepEqual(r.valores, { faccao: ["pirata"] });
    assert.deepEqual(r.extras, [["facção", "civil"]]);
    assert.equal(r.sobras, 1);
  });

  it("deixar de aceitar várias não joga fora as outras escolhas", () => {
    const r = converter({ faccao: ["pirata", "civil"] }, [lista], [{ ...lista, multipla: false }]);
    assert.deepEqual(r.valores, { faccao: "pirata" });
    assert.deepEqual(r.extras, [["facção", "civil"]]);
  });

  it("texto que não é número fica guardado", () => {
    const r = converter({ origem: "East Blue" }, [texto], [{ ...texto, tipo: "numero" }]);
    assert.deepEqual(r.valores, {});
    assert.deepEqual(r.extras, [["origem", "East Blue"]]);
  });

  it("página que vira texto leva o nome, não o código", () => {
    const r = converter({ base: "arlong" }, [base], [{ ...base, tipo: "texto" }]);
    assert.deepEqual(r.valores, { base: "Arlong Park" });
  });

  it("texto que vira página acha a página pelo nome", () => {
    const antigo: Campo = { id: "base", nome: "base", tipo: "texto" };
    assert.deepEqual(converter({ base: "arlong park" }, [antigo], [base]).valores, { base: "arlong" });
    assert.deepEqual(converter({ base: "Baratie" }, [antigo], [base]).extras, [["base", "Baratie"]]);
  });

  it("campo que passa a ser relação devolve a relação a criar", () => {
    const r = converter({ base: "arlong" }, [base], [comRelacao]);
    assert.deepEqual(r.valores, {});
    assert.deepEqual(r.relacoes, [{ outraId: "arlong", ida: "mora em", volta: "casa de" }]);
    assert.equal(r.sobras, 0);
    assert.equal(r.mudou, true);
  });

  it("valor de campo tirado continua guardado", () => {
    const r = converter({ origem: "East Blue" }, [texto], []);
    assert.deepEqual(r.valores, { origem: "East Blue" });
    assert.equal(r.mudou, false);
  });
});

describe("fichaDaVersao", () => {
  it("ajusta ao modelo de agora e mantém o que está fora dele", () => {
    const r = fichaDaVersao({ origem: "East Blue", antigo: "x" }, [["apelido", "gata"]], [{ ...texto, tipo: "numero" }]);
    assert.deepEqual(r.valores, { antigo: "x" });
    assert.deepEqual(r.extras, [
      ["apelido", "gata"],
      ["origem", "East Blue"],
    ]);
  });
});
