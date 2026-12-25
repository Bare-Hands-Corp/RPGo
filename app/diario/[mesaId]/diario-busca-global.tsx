"use client";

import { useEffect, useMemo, useRef, useState } from "react";

export type ItemBuscaGlobal = {
  id: string;
  grupo: "Página" | "Anotação" | "Sessão" | "Quadro";
  titulo: string;
  detalhe?: string;
  icone: string;
  aoAbrir: () => void;
};

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Paleta de busca rápida unificada (Ctrl+K) para saltar entre Caderno, Wiki, Linha do tempo e Quadros. */
export function BuscaGlobalDiario({ itens }: { itens: ItemBuscaGlobal[] }) {
  const [aberta, setAberta] = useState(false);
  const [termo, setTermo] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setAberta((v) => !v);
      } else if (e.key === "Escape" && aberta) {
        setAberta(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [aberta]);

  useEffect(() => {
    if (aberta) {
      setTermo("");
      window.setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [aberta]);

  const resultados = useMemo(() => {
    const q = norm(termo.trim());
    const filtrados = q
      ? itens.filter((i) => norm(`${i.grupo} ${i.titulo} ${i.detalhe ?? ""}`).includes(q))
      : itens;
    return filtrados.slice(0, 24);
  }, [itens, termo]);

  return (
    <>
      <button
        type="button"
        className="diario-aba diario-busca-atalho"
        onClick={() => setAberta(true)}
        title="Buscar em todo o diário (Ctrl+K)"
      >
        <i className="fas fa-magnifying-glass" />
        <span>Buscar</span>
        <kbd>Ctrl+K</kbd>
      </button>

      {aberta && (
        <div
          className="diario-paleta-fundo"
          role="dialog"
          aria-modal="true"
          aria-label="Busca global do diário"
          onPointerDown={(e) => e.target === e.currentTarget && setAberta(false)}
        >
          <div className="diario-paleta">
            <div className="diario-paleta-topo">
              <i className="fas fa-magnifying-glass" aria-hidden />
              <input
                ref={inputRef}
                type="search"
                value={termo}
                placeholder="Ir para página, anotação, sessão ou quadro…"
                aria-label="Buscar no diário"
                onChange={(e) => setTermo(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && resultados[0]) {
                    e.preventDefault();
                    setAberta(false);
                    resultados[0].aoAbrir();
                  }
                }}
              />
              <button type="button" onClick={() => setAberta(false)} aria-label="Fechar busca">
                Esc
              </button>
            </div>
            <ul className="diario-paleta-lista">
              {resultados.map((r) => (
                <li key={`${r.grupo}-${r.id}`}>
                  <button
                    type="button"
                    onClick={() => {
                      setAberta(false);
                      r.aoAbrir();
                    }}
                  >
                    <i className={`fas ${r.icone}`} aria-hidden />
                    <span className="diario-paleta-tit">{r.titulo}</span>
                    {r.detalhe && <small className="diario-paleta-det">{r.detalhe}</small>}
                    <span className="diario-paleta-grupo">{r.grupo}</span>
                  </button>
                </li>
              ))}
              {resultados.length === 0 && (
                <li className="diario-paleta-vazio">Nada encontrado para “{termo}”.</li>
              )}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
