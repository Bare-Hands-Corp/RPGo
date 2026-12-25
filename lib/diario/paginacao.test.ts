import assert from "node:assert/strict";
import { test } from "node:test";
import { comProximo, fatiaDe, juntarFaixas, paginar, type Faixa } from "./paginacao.ts";

const linhas = (n: number, de = 0, h = 28): Faixa[] => Array.from({ length: n }, (_, i) => [de + i * h, de + (i + 1) * h]);

test("o que cabe numa página fica numa só", () => {
  assert.deepEqual(paginar(280, linhas(10), 560), [[0, 280]]);
  assert.deepEqual(paginar(0, [], 560), [[0, 0]]);
});

test("texto longo atravessa várias páginas sem cortar linha nem perder nada", () => {
  const faixas = linhas(100);
  const fatias = paginar(2800, faixas, 560);
  assert.equal(fatias.length, 5);
  assert.deepEqual(fatias[0], [0, 560]);
  assert.deepEqual(fatias[4], [2240, 2800]);
  for (const [a, b] of faixas) assert.ok(fatias.some(([de, ate]) => a >= de && b <= ate), `linha ${a} perdida`);
});

test("página que não é múltipla da linha corta antes da linha que não cabe", () => {
  const fatias = paginar(2800, linhas(100), 100);
  assert.deepEqual(fatias[0], [0, 84]);
  assert.deepEqual(fatias[1], [84, 168]);
});

test("imagem que não cabe no resto da página vai inteira para a seguinte", () => {
  const faixas: Faixa[] = [...linhas(15), [430, 690]];
  assert.deepEqual(paginar(700, faixas, 560), [[0, 430], [430, 700]]);
});

test("o que é mais alto que a página é cortado à força, e nada some", () => {
  const fatias = paginar(1300, [[0, 1300]], 560);
  assert.deepEqual(fatias, [[0, 560], [560, 1120], [1120, 1300]]);
});

test("título não fica no pé da página: leva o começo do texto junto", () => {
  const titulo: Faixa = [532, 560];
  const faixas = [...linhas(19), titulo, ...linhas(10, 560)];
  assert.equal(paginar(840, faixas, 560)[0][1], 560);
  const juntos = [...faixas, comProximo(titulo, 56, 840)];
  assert.equal(paginar(840, juntos, 560)[0][1], 532);
});

test("o respiro entre blocos não vira página em branco", () => {
  const faixas = [...linhas(2), ...linhas(2, 700)];
  assert.deepEqual(paginar(756, faixas, 560), [[0, 560], [700, 756]]);
  // Só espaço depois do corte: não há segunda página.
  assert.deepEqual(paginar(900, linhas(2), 560), [[0, 560]]);
});

test("linhas encostadas não se juntam; sobrepostas, sim", () => {
  assert.equal(juntarFaixas([[0, 28], [28, 56]]).length, 2);
  assert.deepEqual(juntarFaixas([[10, 60], [0, 28]]), [[0, 60]]);
});

test("fatiaDe acha a página de um ponto", () => {
  const fatias: Faixa[] = [[0, 560], [560, 1120], [1120, 1300]];
  assert.equal(fatiaDe(fatias, 0), 0);
  assert.equal(fatiaDe(fatias, 560), 1);
  assert.equal(fatiaDe(fatias, 5000), 2);
});
