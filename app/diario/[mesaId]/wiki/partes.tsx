"use client";

// Peças pequenas reusadas por toda a wiki: retrato, imagem grande, link e pílula de página.

import type { PaginaDTO, RetratoDTO } from "@/lib/diario/paginas";
import { capaDe, useWiki } from "./contexto";

export function Retrato({ p, tamanho }: { p: PaginaDTO; tamanho: number }) {
  const { categoria } = useWiki();
  const c = categoria(p.categoriaId);
  const img = capaDe(p);
  return (
    <span className="wv-retrato" style={{ width: tamanho, height: tamanho, background: c.cor, fontSize: tamanho * 0.4 }}>
      {img ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={img.url} alt="" loading="lazy" />
      ) : (
        <i className={`fas ${c.icone}`} />
      )}
    </span>
  );
}

// A imagem grande (cartão, galeria): a foto, ou a cor da categoria com o ícone.
export function Quadro({ img, icone, cor }: { img?: RetratoDTO; icone: string; cor: string }) {
  return img ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="wv-quadro" src={img.url} alt={img.legenda} loading="lazy" />
  ) : (
    <span className="wv-quadro" style={{ background: cor }}>
      <i className={`fas ${icone}`} />
    </span>
  );
}

// Link para uma página. Página fora da wiki desta pessoa: o nome sem link.
export function LinkPagina({ id, nome }: { id: string; nome?: string }) {
  const { pagina, categoria, abrir } = useWiki();
  const p = pagina(id);
  if (!p)
    return (
      <span className="wv-link wv-link--fechado" title="Esta página não está na sua wiki">
        {nome ?? "página fechada"}
      </span>
    );
  const c = categoria(p.categoriaId);
  return (
    <a
      href={`?pagina=${id}`}
      className={`wv-link${p.visibilidade === "oculta" ? " wv-link--oculto" : ""}`}
      style={{ ["--cor" as string]: c.cor }}
      onClick={(e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey) return; // nova aba
        e.preventDefault();
        abrir(id);
      }}
    >
      {p.nome}
    </a>
  );
}

export function PilulaPagina({ id }: { id: string }) {
  const { pagina } = useWiki();
  const p = pagina(id);
  if (!p) return null;
  return (
    <span className="wv-pilula">
      <Retrato p={p} tamanho={20} />
      <LinkPagina id={id} />
    </span>
  );
}

// Selo de quem vê a página, quando ela não é da mesa toda.
export function SeloVisibilidade({ p }: { p: PaginaDTO }) {
  if (p.visibilidade === "oculta")
    return (
      <span className="wv-cartao-cadeado">
        <i className="fas fa-lock" /> só narrador
      </span>
    );
  if (p.visibilidade === "privada")
    return (
      <span className="wv-cartao-cadeado wv-cartao-cadeado--privada">
        <i className="fas fa-user-lock" /> privada
      </span>
    );
  return null;
}
