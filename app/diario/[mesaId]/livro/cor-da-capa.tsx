"use client";

// Botão "Capa" embaixo do livro: paleta de capas de caderno e um seletor livre.

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { CAPAS } from "@/lib/diario-capa";

export function CorDaCapa({ cor, aoEscolher }: { cor: string; aoEscolher: (cor: string, esperar?: number) => void }) {
  const [aberta, setAberta] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);

  // Clicar fora ou Esc fecha.
  useEffect(() => {
    if (!aberta) return;
    const fora = (e: PointerEvent) => {
      if (!raiz.current?.contains(e.target as Node)) setAberta(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAberta(false);
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [aberta]);

  const amostra = (c: string) => ({ "--amostra": c }) as CSSProperties;
  return (
    <div className="cad-barra cad-barra--capa" ref={raiz}>
      <button type="button" className="cad-capa-botao" aria-expanded={aberta} aria-haspopup="true" onClick={() => setAberta((v) => !v)}>
        <span className="cad-capa-amostra" style={amostra(cor)} />
        Capa
      </button>
      {aberta && (
        <div className="cad-capa-paleta" role="group" aria-label="Cor da capa do caderno">
          {CAPAS.map((c) => (
            <button
              key={c.cor}
              type="button"
              className="cad-capa-opcao"
              style={amostra(c.cor)}
              title={c.nome}
              aria-label={c.nome}
              aria-pressed={c.cor === cor}
              onClick={() => aoEscolher(c.cor)}
            />
          ))}
          <label className="cad-capa-livre">
            Outra cor
            <input type="color" value={cor} onChange={(e) => aoEscolher(e.target.value, 500)} aria-label="Escolher outra cor para a capa" />
          </label>
        </div>
      )}
    </div>
  );
}
