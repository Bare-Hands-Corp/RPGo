import assert from "node:assert/strict";
import { test } from "node:test";
import { indiceDaPagina, indiceDaPosicao, montarPaginas, montarSecoes, posicaoDe, type NotaLivro, type SessaoLivro } from "./livro.ts";

const sessao = (id: string, numero: number, pedacoId: string | null = null, ativa = false): SessaoLivro => ({
  id,
  numero,
  iniciadaEm: `2026-01-0${numero}T00:00:00Z`,
  pedacoId,
  ordem: null,
  ativa,
});
const nota = (id: string, sessaoId: string | null, pedacoId: string | null = null, dia = 1): NotaLivro => ({ id, sessaoId, pedacoId, criadaEm: `2026-02-0${dia}` });

const base = {
  pedacos: [
    { id: "alabasta", ordem: 2 },
    { id: "east", ordem: 1 },
  ],
  sessoes: [sessao("s3", 3, "alabasta", true), sessao("s2", 2, "alabasta"), sessao("s1", 1, "alabasta"), sessao("s4", 4)],
  notas: [nota("b", "s2", null, 2), nota("a", "s2"), nota("depois", null, "east"), nota("solta", null), nota("c", "s4")],
  entidades: [
    { id: "z", nome: "Zoro" },
    { id: "n", nome: "Nami" },
  ],
};

test("história por pedaço, sem arco no fim, depois agenda A–Z e índice", () => {
  const ids = montarSecoes(base).map((s) => s.id);
  assert.deepEqual(ids, ["pedaco-east", "pedaco-alabasta", "sessao-s2", "sessao-s3", "sessao-s4", "entre", "agenda", "ent-n", "ent-z", "indice"]);
});

test("sessão sem anotação não ganha página; as notas vão para o lugar certo", () => {
  const secoes = montarSecoes(base);
  const de = (id: string) => secoes.find((s) => s.id === id);
  assert.equal(de("sessao-s1"), undefined);
  assert.deepEqual((de("sessao-s2") as { notas: string[] }).notas, ["a", "b"]);
  assert.deepEqual((de("pedaco-east") as { notas: string[] }).notas, ["depois"]);
  assert.deepEqual((de("entre") as { notas: string[] }).notas, ["solta"]);
});

test("páginas: capa, guarda, fatias, página de escrever e abertura cheia", () => {
  const secoes = montarSecoes(base);
  const paginas = montarPaginas(secoes, { "sessao-s2": 3 }, true);
  assert.deepEqual(paginas.slice(0, 2).map((p) => p.chave), ["capa", "guarda"]);
  assert.equal(paginas.filter((p) => p.chave.startsWith("sessao-s2#")).length, 3);
  assert.equal(paginas.length % 2, 1);
  assert.ok(paginas.some((p) => p.chave === "escrever"));
  assert.ok(!montarPaginas(secoes, {}, false).some((p) => p.chave === "escrever"));
});

test("o lugar guardado sobrevive a fatias que somem", () => {
  const paginas = montarPaginas(montarSecoes(base), { "sessao-s2": 2 }, true);
  assert.equal(indiceDaPagina(paginas, "sessao-s2#5"), indiceDaPagina(paginas, "sessao-s2#1"));
  assert.equal(indiceDaPagina(paginas, "sessao-sumiu#0"), -1);
});

test("aberturas: a capa sozinha, depois pares", () => {
  assert.equal(posicaoDe(0, true), 0);
  assert.equal(posicaoDe(1, true), 1);
  assert.equal(posicaoDe(2, true), 1);
  assert.equal(posicaoDe(3, true), 2);
  assert.equal(indiceDaPosicao(2, true), 3);
  assert.equal(indiceDaPosicao(0, true), 0);
  assert.equal(posicaoDe(3, false), 3);
});
