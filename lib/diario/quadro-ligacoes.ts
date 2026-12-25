// Regras puras para ligações do quadro (Subetapa 4b):
// tipos (livre/teoria/fato), direção (ida/volta/ambas), pontos de encaixe e rótulo arrastável.

import { pontoNaBorda, type Ponto, type Retangulo } from "../diario-quadro-geo.ts";

export const TIPOS_LIGACAO = ["livre", "teoria", "fato"] as const;
export type TipoLigacao = (typeof TIPOS_LIGACAO)[number];
export const ehTipoLigacao = (v: unknown): v is TipoLigacao =>
  (TIPOS_LIGACAO as readonly unknown[]).includes(v);

export const DIRECOES_LIGACAO = ["nenhuma", "ida", "volta", "ambas"] as const;
export type DirecaoLigacao = (typeof DIRECOES_LIGACAO)[number];
export const ehDirecaoLigacao = (v: unknown): v is DirecaoLigacao =>
  (DIRECOES_LIGACAO as readonly unknown[]).includes(v);

export const PONTOS_ENCAIXE = ["t", "r", "b", "l"] as const;
export type PontoEncaixe = (typeof PONTOS_ENCAIXE)[number];
export const ehPontoEncaixe = (v: unknown): v is PontoEncaixe =>
  (PONTOS_ENCAIXE as readonly unknown[]).includes(v);

const HEX_COR = /^#[0-9a-f]{6}$/i;
const CORES_NOMEADAS = new Set(["vermelho", "azul", "verde", "cinza"]);

export function ehCorLigacaoValida(v: unknown): v is string {
  return typeof v === "string" && (CORES_NOMEADAS.has(v) || HEX_COR.test(v));
}

export function normalizarCorLigacao(v: unknown): string {
  if (typeof v !== "string") return "cinza";
  if (CORES_NOMEADAS.has(v)) return v;
  if (HEX_COR.test(v)) return v.toLowerCase();
  return "cinza";
}

/** Calcula o ponto exato na borda do retângulo dado um encaixe explícito (t/r/b/l) ou automático. */
export function pontoDoLado(
  rect: Retangulo,
  lado: PontoEncaixe | null | undefined,
  outroCentro: Ponto,
): Ponto {
  if (lado === "t") return { x: rect.x + rect.largura / 2, y: rect.y };
  if (lado === "r") return { x: rect.x + rect.largura, y: rect.y + rect.altura / 2 };
  if (lado === "b") return { x: rect.x + rect.largura / 2, y: rect.y + rect.altura };
  if (lado === "l") return { x: rect.x, y: rect.y + rect.altura / 2 };
  return pontoNaBorda(rect, outroCentro);
}

export const LIMITE_DESLOCAMENTO_ROTULO = 400;

export function limitarDeslocamentoRotulo(dx: unknown, dy: unknown): { rotuloDx: number; rotuloDy: number } {
  const clamp = (n: unknown) => {
    const v = typeof n === "number" && Number.isFinite(n) ? n : 0;
    return Math.round(Math.max(-LIMITE_DESLOCAMENTO_ROTULO, Math.min(LIMITE_DESLOCAMENTO_ROTULO, v)));
  };
  return { rotuloDx: clamp(dx), rotuloDy: clamp(dy) };
}

export function proximaDirecao(atual: DirecaoLigacao): DirecaoLigacao {
  const idx = DIRECOES_LIGACAO.indexOf(atual);
  return DIRECOES_LIGACAO[(idx + 1) % DIRECOES_LIGACAO.length];
}

export function proximoPontoEncaixe(atual: PontoEncaixe | null): PontoEncaixe | null {
  if (atual === null) return "t";
  const idx = PONTOS_ENCAIXE.indexOf(atual);
  if (idx === -1 || idx === PONTOS_ENCAIXE.length - 1) return null;
  return PONTOS_ENCAIXE[idx + 1];
}

export function direcaoDeSetaLegada(direcao: unknown, seta: boolean): DirecaoLigacao {
  if (ehDirecaoLigacao(direcao)) return direcao;
  return seta ? "ida" : "nenhuma";
}
