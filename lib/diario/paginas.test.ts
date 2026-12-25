import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buscarPaginas,
  legadoDosValores,
  lerCampos,
  lerExtras,
  lerFiltros,
  lerValores,
  naWiki,
  semeaduraDeFabrica,
  tipoAntigoDaCategoria,
  trocarDeModelo,
  valoresDoLegado,
} from "./paginas.ts";
import { CATEGORIAS_DE_FABRICA, type Campo } from "./modelos.ts";

const personagem = CATEGORIAS_DE_FABRICA.find((c) => c.chave === "personagem")!.campos;
const lugar = CATEGORIAS_DE_FABRICA.find((c) => c.chave === "lugar")!.campos;

describe("naWiki", () => {
  const jog = { userId: "j", narrador: false };
  const nar = { userId: "n", narrador: true };
  it("mostra pública a todos e oculta só ao narrador", () => {
    assert.equal(naWiki(jog, { autorId: "x", visibilidade: "publica" }), true);
    assert.equal(naWiki(jog, { autorId: "n", visibilidade: "oculta" }), false);
    assert.equal(naWiki(nar, { autorId: "n", visibilidade: "oculta" }), true);
  });
  it("privada aparece só para o autor, nem para o narrador", () => {
    assert.equal(naWiki(jog, { autorId: "j", visibilidade: "privada" }), true);
    assert.equal(naWiki(jog, { autorId: "x", visibilidade: "privada" }), false);
    assert.equal(naWiki(nar, { autorId: "j", visibilidade: "privada" }), false);
    assert.equal(naWiki(nar, { autorId: "n", visibilidade: "privada" }), true);
  });
});

describe("leitura do JSON", () => {
  it("lerCampos descarta o que não tem forma de campo", () => {
    const c = lerCampos([
      { id: "a", nome: "A", tipo: "texto" },
      { id: "b", nome: "B", tipo: "foto" },
      { nome: "sem id", tipo: "texto" },
      "lixo",
      { id: "c", nome: "C", tipo: "lista", opcoes: ["x", 1, "y"], multipla: true, condicao: { campo: "a", valor: "v" } },
      { id: "d", nome: "D", tipo: "pagina", relacao: { aqui: "membro de" } },
    ]);
    assert.deepEqual(c.map((x) => x.id), ["a", "c", "d"]);
    assert.deepEqual(c[1].opcoes, ["x", "y"]);
    assert.equal(c[1].multipla, true);
    assert.deepEqual(c[2].relacao, { aqui: "membro de", la: "membro de" });
    assert.deepEqual(lerCampos(null), []);
  });
  it("lerValores aceita texto, número e lista de texto", () => {
    assert.deepEqual(lerValores({ a: "x", b: 2, c: ["y", 3], d: { z: 1 }, e: null }), { a: "x", b: 2, c: ["y"] });
    assert.deepEqual(lerValores([1, 2]), {});
  });
  it("lerExtras limpa vazios e corta nos limites", () => {
    assert.deepEqual(lerExtras([["  apelido ", " Ruivo "], ["", "x"], ["y", ""], "lixo", ["k", 3]]), [
      ["apelido", "Ruivo"],
      ["k", "3"],
    ]);
    assert.equal(lerExtras(Array.from({ length: 80 }, (_, i) => [`k${i}`, "v"])).length, 50);
  });
  it("lerFiltros tira repetidos e listas vazias", () => {
    assert.deepEqual(lerFiltros({ a: ["x", "x", 1], b: [], c: "y" }), { a: ["x"] });
  });
});

describe("convivência com a ficha antiga", () => {
  it("leva status, relação e visto em para os valores do Personagem", () => {
    assert.deepEqual(valoresDoLegado({ status: "vivo", relacao: "aliado", visto: "Sessão 3", lixo: "x" }, personagem), {
      status: "vivo",
      relacao: "aliado",
      visto: "Sessão 3",
    });
  });
  it("o que o modelo não aceita fica de fora", () => {
    assert.deepEqual(valoresDoLegado({ status: "zumbi" }, personagem), {});
    assert.deepEqual(valoresDoLegado({ status: "vivo" }, lugar), {});
    assert.deepEqual(valoresDoLegado(null, personagem), {});
  });
  it("espelha os valores de volta em campos", () => {
    assert.deepEqual(legadoDosValores({ status: "morto", idade: 30, relacao: "", visto: "S2" }), { status: "morto", visto: "S2" });
  });
  it("tipo antigo pela categoria", () => {
    assert.equal(tipoAntigoDaCategoria("lugar"), "local");
    assert.equal(tipoAntigoDaCategoria("misterio"), "pista");
    assert.equal(tipoAntigoDaCategoria("fruta"), "item");
    assert.equal(tipoAntigoDaCategoria(null), "personagem");
  });
});

describe("trocarDeModelo", () => {
  const antigo: Campo[] = [
    { id: "status", nome: "status", tipo: "lista", opcoes: ["vivo", "morto"] },
    { id: "idade", nome: "idade", tipo: "numero" },
    { id: "regiao", nome: "região", tipo: "texto" },
  ];
  const novo: Campo[] = [
    { id: "regiao", nome: "região", tipo: "texto" },
    { id: "idade", nome: "idade", tipo: "lista", opcoes: ["jovem", "velho"] },
  ];
  it("mantém o que serve e manda o resto para extras com o nome antigo", () => {
    const r = trocarDeModelo({ status: "vivo", idade: 30, regiao: "Leste" }, [["cor", "azul"]], antigo, novo);
    assert.deepEqual(r.valores, { regiao: "Leste" });
    assert.deepEqual(r.extras, [
      ["cor", "azul"],
      ["status", "vivo"],
      ["idade", "30"],
    ]);
  });
  it("ida e volta: os extras voltam para os campos de mesmo nome", () => {
    const ida = trocarDeModelo({ status: "vivo", idade: 30 }, [["cor", "azul"]], antigo, novo);
    const volta = trocarDeModelo(ida.valores, ida.extras, novo, antigo);
    assert.deepEqual(volta.valores, { status: "vivo", idade: 30 });
    assert.deepEqual(volta.extras, [["cor", "azul"]]);
  });
  it("extra com valor que não serve no campo continua extra", () => {
    const r = trocarDeModelo({}, [["status", "zumbi"]], novo, antigo);
    assert.deepEqual(r.valores, {});
    assert.deepEqual(r.extras, [["status", "zumbi"]]);
  });
  it("não duplica um extra que já existe", () => {
    const r = trocarDeModelo({ status: "vivo" }, [["status", "vivo"]], antigo, novo);
    assert.deepEqual(r.extras, [["status", "vivo"]]);
  });
});

describe("semeadura e busca", () => {
  it("semeia as categorias de fábrica em ordem", () => {
    const s = semeaduraDeFabrica();
    assert.equal(s.length, CATEGORIAS_DE_FABRICA.length);
    assert.deepEqual(s.map((x) => x.ordem), s.map((_, i) => i));
    assert.ok(s.every((x) => x.deFabrica));
  });
  it("busca por nome e apelido, sem acento, começo antes de meio", () => {
    const ps = [
      { nome: "Nami", apelidos: ["Gata Ladra"] },
      { nome: "Ilha de Namimbo", apelidos: [] },
      { nome: "Zoro", apelidos: ["Caçador de Piratas"] },
    ];
    assert.deepEqual(buscarPaginas(ps, "nam").map((p) => p.nome), ["Nami", "Ilha de Namimbo"]);
    assert.deepEqual(buscarPaginas(ps, "cacador").map((p) => p.nome), ["Zoro"]);
    assert.deepEqual(buscarPaginas(ps, "  "), []);
  });
});
