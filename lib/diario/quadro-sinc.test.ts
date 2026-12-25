import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  classificarFatosLocaisParaWiki,
  projetarFatosNoQuadro,
  vizinhosFaltantes,
} from "./quadro-sinc.ts";

describe("quadro-sinc: deduplicação de fatos", () => {
  const paginaPorCartao = new Map([
    ["c1", "p-nami"],
    ["c2", "p-luffy"],
    ["c3", "p-zoro"],
  ]);

  it("evita duplicar relação já existente na wiki ou repetida no lote", () => {
    const wiki = [
      { id: "r1", deId: "p-nami", paraId: "p-luffy", ida: "aliado(a) de", volta: "aliado(a) de" },
    ];
    const locais = [
      { id: "l1", deId: "c2", paraId: "c1", rotulo: "aliado(a) de", tipo: "fato" }, // já existe (simétrica)
      { id: "l2", deId: "c1", paraId: "c3", rotulo: "pai/mãe de", tipo: "fato" }, // nova
      { id: "l3", deId: "c3", paraId: "c1", rotulo: "filho(a) de", tipo: "fato" }, // canônica igual à l2!
      { id: "l4", deId: "c1", paraId: "c3", rotulo: "suspeita", tipo: "livre" }, // não é fato
    ];

    const res = classificarFatosLocaisParaWiki(locais, paginaPorCartao, wiki);
    assert.deepEqual(res.jaExistemIds, ["l1", "l3"]);
    assert.equal(res.novas.length, 1);
    assert.equal(res.novas[0].ligacaoId, "l2");
  });
});

describe("quadro-sinc: vizinhos e projeção", () => {
  const relacoes = [
    { id: "r1", deId: "p1", paraId: "p2", ida: "irmão de", volta: "irmão de" },
    { id: "r2", deId: "p2", paraId: "p3", ida: "chefe de", volta: "subordinado de" },
  ];

  it("encontra apenas vizinhos faltantes a 1 salto", () => {
    const noQuadro = new Set(["p1", "p2"]);
    assert.deepEqual(vizinhosFaltantes(noQuadro, relacoes), ["p3"]);
    assert.deepEqual(vizinhosFaltantes(noQuadro, relacoes, new Set(["p1"])), []);
  });

  it("projeta fatos entre páginas presentes e omite fatos escondidos", () => {
    const noQuadro = new Set(["p1", "p2", "p3"]);
    const ajustes = new Map([
      ["r2", { relacaoId: "r2", pontoDe: "r" as const, pontoPara: "l" as const, direcao: "ambas" as const, cor: "#112233", rotuloDx: 10, rotuloDy: -5, escondido: true }],
    ]);
    const fatos = projetarFatosNoQuadro(noQuadro, relacoes, ajustes);
    assert.equal(fatos.length, 1);
    assert.equal(fatos[0].relacaoId, "r1");
  });
});
