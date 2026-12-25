"use client";

// Mede, fora da tela, cada seção como uma coluna contínua e devolve onde cada
// página começa e termina (lib/diario/paginacao.ts).

import { memo, useCallback, useEffect, useLayoutEffect, useRef } from "react";
import type { Secao } from "@/lib/diario/livro";
import { comProximo, fatiaDe, paginar, type Faixa } from "@/lib/diario/paginacao";
import { ConteudoSecao } from "./conteudo";
import { useLivro } from "./contexto";

export type Medidas = {
  // Por seção, o [de, ate] de cada página.
  fatias: Record<string, Faixa[]>;
  // Onde cada anotação começa.
  notas: Record<string, { secaoId: string; fatia: number }>;
  // Em que página cada anotação cita cada página ("notaId:fichaId" → fatia).
  mencoes: Record<string, number>;
};

export const MEDIDAS_VAZIAS: Medidas = { fatias: {}, notas: {}, mencoes: {} };

function medirColuna(raiz: HTMLElement, linha: number, altura: number) {
  const base = raiz.getBoundingClientRect();
  const total = Math.ceil(base.height);
  const ocupado: Faixa[] = [];
  const caixa = (el: Element): Faixa => {
    const r = el.getBoundingClientRect();
    return [r.top - base.top, r.bottom - base.top];
  };

  // Linhas de texto: o centro de cada caixa ± metade da entrelinha (as caixas das
  // letras de mão se sobrepõem de uma linha para a outra).
  const andar = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
  const faixa = document.createRange();
  let no: Node | null;
  while ((no = andar.nextNode())) {
    const pai = no.parentElement;
    if (!pai || !no.textContent?.trim() || pai.closest("[data-inteiro]")) continue;
    const estilo = getComputedStyle(pai);
    const entrelinha = parseFloat(estilo.lineHeight) || parseFloat(estilo.fontSize) * 1.2;
    faixa.selectNodeContents(no);
    for (const r of faixa.getClientRects()) {
      const centro = (r.top + r.bottom) / 2 - base.top;
      ocupado.push([centro - entrelinha / 2, centro + entrelinha / 2]);
    }
  }
  raiz.querySelectorAll("img, hr, figure, [data-inteiro]").forEach((el) => ocupado.push(caixa(el)));
  // Título leva junto as duas linhas seguintes.
  raiz.querySelectorAll("[data-junto]").forEach((el) => ocupado.push(comProximo(caixa(el), linha * 2, total)));

  const fatias = paginar(total, ocupado, altura);
  const notas: [string, number][] = [];
  const mencoes: [string, number][] = [];
  raiz.querySelectorAll<HTMLElement>("[data-nota]").forEach((el) => {
    notas.push([el.dataset.nota!, fatiaDe(fatias, caixa(el)[0] + 4)]);
    el.querySelectorAll<HTMLElement>("[data-no]").forEach((m) => {
      const id = /"tipo":"ficha","id":"([^"]+)"/.exec(m.dataset.no ?? "")?.[1];
      if (id) mencoes.push([`${el.dataset.nota}:${id}`, fatiaDe(fatias, caixa(m)[0] + 4)]);
    });
  });
  return { fatias, notas, mencoes };
}

export const Medidor = memo(function Medidor({
  largura,
  altura,
  linha,
  aoMedir,
}: {
  // Tamanho útil de uma página.
  largura: number;
  altura: number;
  linha: number;
  aoMedir: (m: Medidas) => void;
}) {
  // Relê o contexto: texto novo, nova medida.
  const { secoes } = useLivro();
  const raiz = useRef<HTMLDivElement>(null);
  const anterior = useRef("");

  const medir = useCallback(() => {
    const el = raiz.current;
    // Sem caixa (diário escondido numa aba): mede quando aparecer.
    if (!el || !(el.firstElementChild as HTMLElement | null)?.offsetWidth) return;
    const m: Medidas = { fatias: {}, notas: {}, mencoes: {} };
    el.querySelectorAll<HTMLElement>("[data-medir]").forEach((col) => {
      const id = col.dataset.medir!;
      const r = medirColuna(col, linha, altura);
      m.fatias[id] = r.fatias.map(([a, b]) => [Math.floor(a), Math.ceil(b)]);
      for (const [nota, fatia] of r.notas) m.notas[nota] = { secaoId: id, fatia };
      // A primeira vez que a anotação cita a página.
      for (const [par, fatia] of r.mencoes) m.mencoes[par] ??= fatia;
    });
    const marca = JSON.stringify(m);
    if (marca === anterior.current) return;
    anterior.current = marca;
    aoMedir(m);
  }, [altura, linha, aoMedir]);

  const agendado = useRef(0);
  const agendar = useCallback(() => {
    window.clearTimeout(agendado.current);
    agendado.current = window.setTimeout(medir, 30);
  }, [medir]);

  useLayoutEffect(() => {
    medir();
  });

  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    // Imagem carregando e letra chegando mudam a altura depois.
    const ro = new ResizeObserver(agendar);
    el.querySelectorAll("[data-medir]").forEach((c) => ro.observe(c));
    ro.observe(el);
    void document.fonts?.ready.then(agendar);
    return () => {
      ro.disconnect();
      window.clearTimeout(agendado.current);
    };
  }, [agendar, secoes]);

  return (
    <div className="cad-medida" ref={raiz} aria-hidden inert>
      {secoes.map((s: Secao) => (
        <div key={s.id} className="cad-conteudo" style={{ width: largura }}>
          <div className="cad-fluxo" data-medir={s.id}>
            <ConteudoSecao secao={s} />
          </div>
        </div>
      ))}
    </div>
  );
});
