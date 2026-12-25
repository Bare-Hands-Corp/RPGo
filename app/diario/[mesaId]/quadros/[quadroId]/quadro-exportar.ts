"use client";

import type { CartaoDTO, LigacaoDTO } from "@/lib/diario-quadro-tipos";

export type ItemExportavel = {
  cartao: CartaoDTO;
  rotulo: string;
};

/**
 * Renderiza os cartões e ligações visíveis em um canvas 2D e baixa como PNG.
 * Desacoplado do DOM do React Flow para funcionar de forma determinística em qualquer zoom.
 */
export function exportarQuadroPNG(
  nomeQuadro: string,
  itens: readonly ItemExportavel[],
  ligacoes: readonly Pick<LigacaoDTO, "deId" | "paraId" | "rotulo">[],
) {
  if (itens.length === 0) return;

  const padding = 48;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const porId = new Map<string, ItemExportavel>();
  for (const item of itens) {
    porId.set(item.cartao.id, item);
    minX = Math.min(minX, item.cartao.x);
    minY = Math.min(minY, item.cartao.y);
    maxX = Math.max(maxX, item.cartao.x + item.cartao.largura);
    maxY = Math.max(maxY, item.cartao.y + item.cartao.altura);
  }

  const largura = Math.min(4096, Math.max(600, Math.ceil(maxX - minX + padding * 2)));
  const altura = Math.min(4096, Math.max(400, Math.ceil(maxY - minY + padding * 2)));
  const escala = Math.min(1, 4096 / Math.max(maxX - minX + padding * 2, maxY - minY + padding * 2, 1));

  const canvas = document.createElement("canvas");
  canvas.width = largura;
  canvas.height = altura;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const cs = getComputedStyle(document.documentElement);
  const bg = cs.getPropertyValue("--bg-page").trim() || "#141418";
  const cardBg = cs.getPropertyValue("--bg-card").trim() || "#1e1e24";
  const border = cs.getPropertyValue("--border").trim() || "#3a3a45";
  const textMain = cs.getPropertyValue("--text-main").trim() || "#f1f1f4";
  const textSec = cs.getPropertyValue("--text-sec").trim() || "#a1a1b5";

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, largura, altura);
  ctx.save();
  ctx.scale(escala, escala);
  ctx.translate(-minX + padding, -minY + padding);

  // Ligações
  ctx.strokeStyle = textSec;
  ctx.lineWidth = 2;
  ctx.font = "12px Inter, sans-serif";
  for (const l of ligacoes) {
    const de = porId.get(l.deId)?.cartao;
    const para = porId.get(l.paraId)?.cartao;
    if (!de || !para) continue;
    const x1 = de.x + de.largura / 2;
    const y1 = de.y + de.altura / 2;
    const x2 = para.x + para.largura / 2;
    const y2 = para.y + para.altura / 2;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    if (l.rotulo) {
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      const w = ctx.measureText(l.rotulo).width + 14;
      ctx.fillStyle = cardBg;
      ctx.fillRect(mx - w / 2, my - 10, w, 20);
      ctx.strokeRect(mx - w / 2, my - 10, w, 20);
      ctx.fillStyle = textMain;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(l.rotulo, mx, my);
    }
  }

  // Cartões (molduras primeiro)
  const ordenados = [...itens].sort((a, b) => (a.cartao.tipo === "moldura" ? -1 : b.cartao.tipo === "moldura" ? 1 : 0));
  for (const { cartao: c, rotulo } of ordenados) {
    ctx.fillStyle = c.tipo === "moldura" ? "transparent" : cardBg;
    ctx.strokeStyle = border;
    ctx.lineWidth = c.tipo === "moldura" ? 2 : 1.5;
    ctx.fillRect(c.x, c.y, c.largura, c.altura);
    ctx.strokeRect(c.x, c.y, c.largura, c.altura);

    ctx.fillStyle = textMain;
    ctx.font = "600 13px Inter, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    const texto = rotulo.slice(0, 64);
    ctx.fillText(texto, c.x + 10, c.y + 10, Math.max(20, c.largura - 20));
  }

  ctx.restore();
  const link = document.createElement("a");
  link.download = `${nomeQuadro.replace(/[^a-z0-9-_]+/gi, "-").toLowerCase() || "quadro"}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

/** Dispara a impressão do navegador configurada para salvar o quadro em PDF. */
export function exportarQuadroPDF() {
  window.print();
}
