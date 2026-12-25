import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { contagens, filtrar, filtrosValidos, indexar, type PaginaFiltravel } from "./colecoes.ts";
import type { Campo } from "./modelos.ts";
import { canonica, type Relacao } from "./relacoes.ts";

const campos: Campo[] = [
  { id: "faccao", nome: "facção", tipo: "lista", multipla: true, opcoes: ["pirata", "Marinha", "civil"] },
  { id: "raca", nome: "raça", tipo: "lista", opcoes: ["humano", "gigante"] },
  { id: "afiliacao", nome: "afiliação", tipo: "pagina", relacao: { aqui: "membro de", la: "tem como membro" } },
];

const p = (id: string, valores: PaginaFiltravel["valores"], categoria = "personagem"): PaginaFiltravel => ({ id, categoria, valores });
const paginas = [
  p("luffy", { faccao: ["pirata"], raca: "humano" }),
  p("brogy", { faccao: ["pirata"], raca: "gigante" }),
  p("smoker", { faccao: ["Marinha"], raca: "humano" }),
  p("agente", { faccao: ["Marinha", "pirata"], raca: "humano" }),
  p("merry", {}, "navio"),
];
const rels: Relacao[] = [{ id: "r1", ...canonica({ deId: "luffy", paraId: "chapeu", ida: "membro de" }) }];
const indice = indexar(paginas, campos, rels);

describe("coleções e filtros", () => {
  it("OU dentro do campo, E entre campos, e só da categoria", () => {
    assert.deepEqual(filtrar(paginas, indice, { faccao: ["pirata"], raca: ["gigante"] }, "personagem").map((x) => x.id), ["brogy"]);
    assert.deepEqual(filtrar(paginas, indice, { faccao: ["pirata", "Marinha"] }, "personagem").length, 4);
    assert.deepEqual(filtrar(paginas, indice, {}, "navio").map((x) => x.id), ["merry"]);
  });

  it("campo-relação filtra pelo id da outra página", () => {
    assert.deepEqual(filtrar(paginas, indice, { afiliacao: ["chapeu"] }).map((x) => x.id), ["luffy"]);
  });

  it("contagem de cada opção mantém os outros filtros", () => {
    const c = contagens(paginas, indice, { faccao: ["Marinha"], raca: ["humano"] }, "raca");
    assert.equal(c.get("humano"), 2);
    assert.equal(c.get("gigante"), undefined);
    const f = contagens(paginas, indice, { raca: ["humano"] }, "faccao");
    assert.deepEqual(Object.fromEntries(f), { pirata: 2, Marinha: 2 });
  });

  it("depois de editar o modelo, filtros quebrados saem", () => {
    const r = filtrosValidos({ faccao: ["pirata", "sumiu"], velho: ["x"] }, campos);
    assert.deepEqual(r.filtros, { faccao: ["pirata"] });
    assert.deepEqual(r.removidos.sort(), ["faccao", "velho"]);
  });
});
