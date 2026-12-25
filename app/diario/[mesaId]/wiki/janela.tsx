"use client";

// A janela da wiki (editor de modelo, preferências): fundo, título, fechar no ×,
// no Esc ou clicando fora. O conteúdo é um formulário (Enter salva).

import { useEffect } from "react";
import Swal from "sweetalert2";

export function Janela({
  titulo,
  fina,
  aoFechar,
  aoEnviar,
  children,
}: {
  titulo: string;
  fina?: boolean; // poucas opções: janela estreita
  aoFechar: () => void;
  aoEnviar: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    // Com um aviso aberto por cima, o Esc é dele.
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && !Swal.isVisible() && aoFechar();
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [aoFechar]);

  return (
    <div className="wv-modal-fundo" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <form
        className={`wv-modal${fina ? " wv-modal--fina" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        onSubmit={(e) => {
          e.preventDefault();
          aoEnviar();
        }}
      >
        <div className="wv-modal-cab">
          <h3>{titulo}</h3>
          <button type="button" className="wv-fechar" onClick={aoFechar} aria-label="Fechar">
            ×
          </button>
        </div>
        {children}
      </form>
    </div>
  );
}
