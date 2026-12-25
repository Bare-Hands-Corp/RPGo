import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  CATEGORIAS_DE_FABRICA,
  camposVisiveis,
  categoriaDoTipoAntigo,
  converterValor,
  diferencaDoCampoRelacao,
  idDeCampo,
  idsDoCampoRelacao,
  validarCampos,
  valorDoCampo,
  valoresPeloModelo,
  type Campo,
} from "./modelos.ts";
import { canonica, type Relacao } from "./relacoes.ts";

const faccao: Campo = { id: "faccao", nome: "facção", tipo: "lista", multipla: true, opcoes: ["pirata", "Marinha"] };
const grau: Campo = { id: "grau", nome: "grau", tipo: "lista", opcoes: ["capitão", "almirante"], condicao: { campo: "faccao", valor: "Marinha" } };
const sub: Campo = { id: "sub", nome: "divisão", tipo: "texto", condicao: { campo: "grau", valor: "almirante" } };
const afiliacao: Campo = { id: "afiliacao", nome: "afiliação", tipo: "pagina", alvo: "grupo", relacao: { aqui: "membro de", la: "tem como membro" } };
const lider: Campo = { id: "lider", nome: "líder", tipo: "pagina", relacao: { aqui: "liderado por", la: "líder de" } };
const aliado: Campo = { id: "aliado", nome: "aliado", tipo: "pagina", relacao: { aqui: "aliado de", la: "aliado de" } };

const rel = (id: string, deId: string, ida: string, paraId: string, volta?: string): Relacao => ({ id, ...canonica({ deId, paraId, ida, volta }) });

describe("modelos de categoria", () => {
  it("os de fábrica são válidos e cobrem os tipos antigos", () => {
    for (const c of CATEGORIAS_DE_FABRICA) assert.deepEqual(validarCampos(c.campos), [], c.chave);
    const chaves = new Set(CATEGORIAS_DE_FABRICA.map((c) => c.chave));
    for (const t of ["personagem", "local", "item", "grupo", "pista", "faccao"]) assert.ok(chaves.has(categoriaDoTipoAntigo(t)), t);
  });

  it("campo condicional aparece só com o valor, em cadeia", () => {
    const campos = [faccao, grau, sub];
    assert.deepEqual(camposVisiveis(campos, { faccao: ["pirata"] }).map((f) => f.id), ["faccao"]);
    assert.deepEqual(camposVisiveis(campos, { faccao: ["Marinha"], grau: "capitão" }).map((f) => f.id), ["faccao", "grau"]);
    assert.deepEqual(camposVisiveis(campos, { faccao: ["Marinha"], grau: "almirante" }).map((f) => f.id), ["faccao", "grau", "sub"]);
    // O avô sumiu: o neto some junto, mesmo com o valor do pai guardado.
    assert.deepEqual(camposVisiveis(campos, { faccao: ["pirata"], grau: "almirante" }).map((f) => f.id), ["faccao"]);
  });

  it("condição em círculo não trava e esconde", () => {
    const a: Campo = { id: "a", nome: "a", tipo: "lista", opcoes: ["x"], condicao: { campo: "b", valor: "x" } };
    const b: Campo = { id: "b", nome: "b", tipo: "lista", opcoes: ["x"], condicao: { campo: "a", valor: "x" } };
    assert.deepEqual(camposVisiveis([a, b], { a: "x", b: "x" }), []);
    assert.ok(validarCampos([a, b]).some((e) => e.mensagem.includes("círculo")));
  });

  it("valores limpos pelo tipo", () => {
    assert.equal(valorDoCampo({ id: "i", nome: "i", tipo: "numero" }, "1,5"), 1.5);
    assert.equal(valorDoCampo({ id: "i", nome: "i", tipo: "numero" }, "muitos"), undefined);
    assert.deepEqual(valorDoCampo(faccao, ["pirata", "inventada", "pirata"]), ["pirata"]);
    assert.equal(valorDoCampo(grau, "comodoro"), undefined);
    assert.equal(valorDoCampo(afiliacao, "chapeu"), undefined, "campo-relação mora nas relações");
  });

  it("valor de campo escondido fica; campo apagado vai para a sobra", () => {
    const { valores, sobra } = valoresPeloModelo([faccao, grau], { faccao: ["pirata"], grau: "capitão", velho: "x" });
    assert.deepEqual(valores, { faccao: ["pirata"], grau: "capitão" });
    assert.deepEqual(sobra, { velho: "x" });
  });

  it("trocar o tipo do campo converte ou guarda como extra", () => {
    assert.deepEqual(converterValor("36", { id: "i", nome: "idade", tipo: "numero" }), { valor: 36 });
    assert.deepEqual(converterValor("uns 40", { id: "i", nome: "idade", tipo: "numero" }), { extra: "uns 40" });
    assert.deepEqual(converterValor(["pirata", "Marinha"], { id: "t", nome: "t", tipo: "texto" }), { valor: "pirata, Marinha" });
    assert.deepEqual(converterValor(undefined, faccao), {});
  });

  it("validação pega lista sem opção, condição quebrada e campo repetido", () => {
    const erros = validarCampos([
      { id: "x", nome: "x", tipo: "lista", opcoes: [] },
      { id: "x", nome: "", tipo: "texto" },
      { id: "z", nome: "z", tipo: "lista", opcoes: ["a"] },
      { id: "y", nome: "y", tipo: "texto", condicao: { campo: "z", valor: "nada" } },
    ]);
    const msgs = erros.map((e) => e.mensagem);
    assert.ok(msgs.includes("Lista sem opções."));
    assert.ok(msgs.includes("Campo repetido."));
    assert.ok(msgs.includes("Campo sem nome."));
    assert.ok(msgs.includes("A condição usa uma opção que não existe."));
  });

  it("id de campo a partir do nome, sem repetir", () => {
    assert.equal(idDeCampo("Grau na Marinha", []), "grau-na-marinha");
    assert.equal(idDeCampo("Raça", ["raca"]), "raca-2");
    assert.equal(idDeCampo("???", []), "campo");
  });
});

describe("campo-relação", () => {
  const rels = [
    rel("r1", "zoro", "membro de", "chapeu"),
    rel("r2", "chapeu", "liderado por", "luffy"),
    rel("r3", "usopp", "aliado de", "kaya"),
  ];

  it("lê a relação do lado certo do verbo", () => {
    assert.deepEqual(idsDoCampoRelacao(afiliacao, "zoro", rels), ["chapeu"]);
    assert.deepEqual(idsDoCampoRelacao(afiliacao, "chapeu", rels), [], "o grupo não é 'membro de' si mesmo");
    assert.deepEqual(idsDoCampoRelacao(lider, "chapeu", rels), ["luffy"]);
  });

  it("verbo simétrico vale dos dois lados", () => {
    assert.deepEqual(idsDoCampoRelacao(aliado, "kaya", rels), ["usopp"]);
    assert.deepEqual(idsDoCampoRelacao(aliado, "usopp", rels), ["kaya"]);
  });

  it("preencher cria o que falta e apaga o que saiu", () => {
    const d = diferencaDoCampoRelacao(afiliacao, "zoro", ["marinha"], rels);
    assert.deepEqual(d.apagar, ["r1"]);
    assert.deepEqual(d.criar, [{ deId: "zoro", paraId: "marinha", ida: "membro de", volta: "tem como membro" }]);
    assert.deepEqual(diferencaDoCampoRelacao(afiliacao, "zoro", ["chapeu"], rels), { criar: [], apagar: [] });
  });
});
