"use client";

// A prévia em post-it ao passar o mouse num nome. Ouve o documento inteiro, então
// vale para o texto das páginas sem cada menção saber disso.

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { textoPuroRico } from "@/lib/descricao-rica";
import { chavePagina, idSecao } from "@/lib/diario/livro";
import { FONTES, useLivro } from "./contexto";

export function PostIt({ raiz }: { raiz: React.RefObject<HTMLElement | null> }) {
  const l = useLivro();
  const [alvo, setAlvo] = useState<{ id: string; x: number; y: number } | null>(null);
  const timer = useRef(0);

  useEffect(() => {
    const el = raiz.current;
    // Só com mouse: no toque, o clique já leva à página.
    if (!el || !window.matchMedia("(hover: hover)").matches) return;
    const mencaoDe = (t: EventTarget | null) => (t as HTMLElement | null)?.closest?.<HTMLElement>("[data-no]") ?? null;
    const entrar = (e: Event) => {
      const m = mencaoDe(e.target);
      if (!m) return;
      let no: { tipo?: string; id?: string };
      try {
        no = JSON.parse(m.dataset.no ?? "{}");
      } catch {
        return;
      }
      if (no.tipo !== "ficha" || !no.id) return;
      const id = no.id;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        const r = m.getBoundingClientRect();
        setAlvo({ id, x: Math.max(8, Math.min(window.innerWidth - 250, r.left - 20)), y: Math.min(r.bottom + 8, window.innerHeight - 170) });
      }, 260);
    };
    const sair = (e: Event) => {
      if (!mencaoDe(e.target)) return;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setAlvo(null), 180);
    };
    const fechar = () => {
      window.clearTimeout(timer.current);
      setAlvo(null);
    };
    el.addEventListener("pointerover", entrar);
    el.addEventListener("pointerout", sair);
    el.addEventListener("pointerdown", fechar);
    return () => {
      window.clearTimeout(timer.current);
      el.removeEventListener("pointerover", entrar);
      el.removeEventListener("pointerout", sair);
      el.removeEventListener("pointerdown", fechar);
    };
  }, [raiz]);

  const f = alvo ? l.fichas.get(alvo.id) : null;
  if (!alvo || !f || !l.dados.paginas[alvo.id]) return null;
  const c = l.categoriaDe(alvo.id);
  const texto = textoPuroRico(f.resumo || l.dados.camada[alvo.id] || "").replace(/\s+/g, " ").trim();
  const numero = l.numeroDe(chavePagina(idSecao.entidade(alvo.id)));
  const retrato = f.retratos[0]?.url ?? f.retratoUrl;

  return createPortal(
    <div
      className={`cad-postit ${FONTES}`}
      style={{ left: alvo.x, top: alvo.y }}
      onPointerEnter={() => window.clearTimeout(timer.current)}
      onPointerLeave={() => setAlvo(null)}
      onClick={() => {
        setAlvo(null);
        l.abrirPagina(alvo.id);
      }}
    >
      <div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {retrato && <img src={retrato} alt="" />}
        <span>
          <b>{f.nome}</b>
          <small style={{ color: c?.cor }}>
            <i className={`fas ${c?.icone ?? "fa-file"}`} /> {c?.nome ?? "Página"}
          </small>
        </span>
      </div>
      <p>{texto.length > 120 ? `${texto.slice(0, 119)}…` : texto || "Página em branco."}</p>
      <small>{numero ? `clique para ir à página ${numero} →` : "clique para abrir a página →"}</small>
    </div>,
    document.body,
  );
}
