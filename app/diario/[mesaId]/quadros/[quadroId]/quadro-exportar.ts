"use client";

// O quadro inteiro como imagem: o que está desenhado, em tamanho real, sem barras nem alças.

import { toBlob } from "html-to-image";
import { cssDasFontes, nomeDoArquivo } from "@/components/carta/exportar";
import type { Retangulo } from "@/lib/diario-quadro-geo";

const MARGEM = 48;
// Limites de canvas que todo navegador aceita (o do iPhone é o menor).
const LADO_MAXIMO = 8192;
const AREA_MAXIMA = 16_000_000;
const TRANSPARENTE = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

// O que só serve para mexer no quadro.
const FORA = ["react-flow__handle", "react-flow__resize-control", "react-flow__nodesselection", "qn-placeholder", "qc"];
const semControles = (n: Node) => !(n instanceof HTMLElement && FORA.some((c) => n.classList.contains(c)));

const espera = (ms: number) => new Promise<void>((ok) => window.setTimeout(ok, ms));

function fundoDe(el: HTMLElement): string {
  for (let e: HTMLElement | null = el; e; e = e.parentElement) {
    const cor = getComputedStyle(e).backgroundColor;
    if (cor && cor !== "transparent" && !/^rgba\(.*,\s*0\)$/.test(cor)) return cor;
  }
  return "white";
}

// Cartões fora da tela acabaram de entrar no desenho: espera o React Flow medi-los e as imagens chegarem.
async function desenhoPronto(viewport: HTMLElement) {
  for (let i = 0; i < 60; i++) {
    await espera(50);
    const nos = [...viewport.querySelectorAll<HTMLElement>(".react-flow__node")];
    if (nos.every((n) => n.style.visibility !== "hidden")) break;
  }
  const imagens = [...viewport.querySelectorAll("img")].filter((i) => i.getAttribute("src"));
  await Promise.race([Promise.all(imagens.map((i) => i.decode().catch(() => {}))), espera(8000)]);
}

/** Desenha o retângulo `limites` do quadro (em coordenadas dele) e devolve um PNG. */
export async function quadroComoImagem(raiz: HTMLElement, limites: Retangulo): Promise<Blob> {
  const viewport = raiz.querySelector<HTMLElement>(".react-flow__viewport");
  if (!viewport) throw new Error("Quadro não encontrado.");
  await desenhoPronto(viewport);
  const largura = Math.ceil(limites.largura + MARGEM * 2);
  const altura = Math.ceil(limites.altura + MARGEM * 2);
  const blob = await toBlob(viewport, {
    width: largura,
    height: altura,
    pixelRatio: Math.min(2, LADO_MAXIMO / largura, LADO_MAXIMO / altura, Math.sqrt(AREA_MAXIMA / (largura * altura))),
    backgroundColor: fundoDe(raiz),
    style: { width: `${largura}px`, height: `${altura}px`, transform: `translate(${MARGEM - limites.x}px, ${MARGEM - limites.y}px) scale(1)` },
    filter: semControles,
    fontEmbedCSS: await cssDasFontes(),
    // Imagem de site que não deixa copiar: fica o espaço dela, sem derrubar o resto.
    imagePlaceholder: TRANSPARENTE,
    includeQueryParams: true,
  });
  if (!blob) throw new Error("Não foi possível gerar a imagem.");
  return blob;
}

export function baixarImagem(blob: Blob, nomeQuadro: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.download = `${nomeDoArquivo(nomeQuadro)}.png`;
  link.href = url;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Abre a impressão (que também salva em PDF) só com a imagem do quadro, numa página. */
export async function imprimirImagem(blob: Blob) {
  document.querySelector(".qt-impressao")?.remove();
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.src = url;
  await img.decode();
  const folha = document.createElement("div");
  folha.className = "qt-impressao";
  const pagina = document.createElement("style");
  pagina.textContent = `@page { size: ${img.naturalWidth >= img.naturalHeight ? "landscape" : "portrait"}; margin: 8mm; }`;
  folha.append(pagina, img);
  document.body.append(folha);
  window.addEventListener(
    "afterprint",
    () => {
      folha.remove();
      URL.revokeObjectURL(url);
    },
    { once: true },
  );
  window.print();
}
