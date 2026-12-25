"use client";

import { useRef, useState } from "react";
import { BaseEdge, EdgeLabelRenderer, useInternalNode, useStore, type EdgeProps, type InternalNode } from "@xyflow/react";
import { centroDe, type Retangulo } from "@/lib/diario-quadro-geo";
import { CORES_LIGACAO, LIMITES_QUADRO, TRACOS_LIGACAO, type DirecaoLigacao, type PontoEncaixe, type TipoLigacao, type TracoLigacao } from "@/lib/diario-quadro-tipos";
import { TIPOS_LIGACAO, limitarDeslocamentoRotulo, pontoDoLado, proximaDirecao, proximoPontoEncaixe } from "@/lib/diario/quadro-ligacoes";
import { TIPOS_RELACAO } from "@/lib/diario/relacoes";
import { useQuadro, type ArestaLigacao } from "./quadro-contexto";

const COR_VAR: Record<string, string> = {
  vermelho: "var(--danger)",
  azul: "var(--info)",
  verde: "var(--success)",
  cinza: "var(--text-sec)",
};
const NOME_COR: Record<string, string> = { vermelho: "Vermelho", azul: "Azul", verde: "Verde", cinza: "Cinza" };
const NOME_TRACO: Record<TracoLigacao, string> = { continuo: "Contínuo", tracejado: "Tracejado", pontilhado: "Pontilhado" };
const DASH: Record<TracoLigacao, string | undefined> = { continuo: undefined, tracejado: "11 8", pontilhado: "1 9" };

const retDe = (n: InternalNode): Retangulo => ({
  x: n.internals.positionAbsolute.x,
  y: n.internals.positionAbsolute.y,
  largura: n.measured.width ?? n.width ?? 0,
  altura: n.measured.height ?? n.height ?? 0,
});

const NOME_DIRECAO: Record<DirecaoLigacao, string> = {
  nenhuma: "Sem seta",
  ida: "Seta ida",
  volta: "Seta volta",
  ambas: "Seta dupla",
};
const ICONE_DIRECAO: Record<DirecaoLigacao, string> = {
  nenhuma: "fa-minus",
  ida: "fa-arrow-right-long",
  volta: "fa-arrow-left-long",
  ambas: "fa-arrows-left-right",
};
const NOME_TIPO_LIGACAO: Record<TipoLigacao, string> = {
  livre: "Livre",
  teoria: "Teoria",
  fato: "Fato",
};
const ROTULO_PONTO: Record<string, string> = {
  auto: "Auto",
  t: "Cima",
  r: "Dir",
  b: "Baixo",
  l: "Esq",
};

function pontosSeta(ponta: { x: number; y: number }, controle: { x: number; y: number }, tam = 13): string {
  const ax = ponta.x - controle.x;
  const ay = ponta.y - controle.y;
  const am = Math.hypot(ax, ay) || 1;
  const ux = ax / am;
  const uy = ay / am;
  return `${ponta.x},${ponta.y} ${ponta.x - ux * tam - uy * tam * 0.5},${ponta.y - uy * tam + ux * tam * 0.5} ${ponta.x - ux * tam + uy * tam * 0.5},${ponta.y - uy * tam - ux * tam * 0.5}`;
}

// Barbante: curva suave entre as bordas dos dois cartões (com encaixe opcional), rótulo arrastável,
// cor (tema ou hex), traço, tipo e direção (ida/volta/ambas).
export function BarbanteAresta({ id, source, target, selected, data }: EdgeProps<ArestaLigacao>) {
  const ctx = useQuadro();
  const de = useInternalNode(source);
  const para = useInternalNode(target);
  const zoom = useStore((s) => s.transform[2]);
  const [arrastoRotulo, setArrastoRotulo] = useState<{ dx: number; dy: number } | null>(null);
  const inicioArrasto = useRef<{ px: number; py: number; dx: number; dy: number; moveu: boolean } | null>(null);
  const l = data?.ligacao;

  if (!de || !para || !l) return null;
  const r1 = retDe(de);
  const r2 = retDe(para);
  const p1 = pontoDoLado(r1, l.pontoDe, centroDe(r2));
  const p2 = pontoDoLado(r2, l.pontoPara, centroDe(r1));

  // Ponto de controle ao lado do meio da reta: a curva "pende" como um barbante frouxo.
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const dist = Math.hypot(dx, dy) || 1;
  const pende = Math.min(70, Math.max(14, dist * 0.12));
  const c = { x: (p1.x + p2.x) / 2 - (dy / dist) * pende, y: (p1.y + p2.y) / 2 + (dx / dist) * pende };
  const caminho = `M ${p1.x} ${p1.y} Q ${c.x} ${c.y} ${p2.x} ${p2.y}`;
  const meio = { x: 0.25 * p1.x + 0.5 * c.x + 0.25 * p2.x, y: 0.25 * p1.y + 0.5 * c.y + 0.25 * p2.y };
  const offDx = arrastoRotulo ? arrastoRotulo.dx : l.rotuloDx;
  const offDy = arrastoRotulo ? arrastoRotulo.dy : l.rotuloDy;
  const posRotulo = { x: meio.x + offDx, y: meio.y + offDy };

  const setaIda = l.direcao === "ida" || l.direcao === "ambas" ? pontosSeta(p2, c) : null;
  const setaVolta = l.direcao === "volta" || l.direcao === "ambas" ? pontosSeta(p1, c) : null;

  const esmaecida = ctx.ligacaoEsmaecida(id);
  const cor = COR_VAR[l.cor] ?? l.cor ?? COR_VAR.cinza;
  const dash = l.tipo === "teoria" && l.traco === "continuo" ? "7 6" : DASH[l.traco];

  function salvarRotulo(valor: string) {
    const novo = valor.trim();
    if (novo !== (l?.rotulo ?? "")) ctx.atualizarLigacao(id, { rotulo: novo });
  }

  const aoIniciarArrastoRotulo = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!ctx.podeEditar || e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    inicioArrasto.current = { px: e.clientX, py: e.clientY, dx: l.rotuloDx, dy: l.rotuloDy, moveu: false };
  };

  const aoMoverRotulo = (e: React.PointerEvent<HTMLButtonElement>) => {
    const ini = inicioArrasto.current;
    if (!ini) return;
    const deltaX = (e.clientX - ini.px) / (zoom || 1);
    const deltaY = (e.clientY - ini.py) / (zoom || 1);
    if (!ini.moveu && Math.hypot(deltaX, deltaY) > 4) ini.moveu = true;
    if (ini.moveu) {
      const clamped = limitarDeslocamentoRotulo(ini.dx + deltaX, ini.dy + deltaY);
      setArrastoRotulo({ dx: clamped.rotuloDx, dy: clamped.rotuloDy });
    }
  };

  const aoSoltarRotulo = (e: React.PointerEvent<HTMLButtonElement>) => {
    const ini = inicioArrasto.current;
    if (!ini) return;
    inicioArrasto.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (ini.moveu && arrastoRotulo) {
      ctx.atualizarLigacao(id, { rotuloDx: arrastoRotulo.dx, rotuloDy: arrastoRotulo.dy });
      setArrastoRotulo(null);
    } else {
      setArrastoRotulo(null);
      ctx.selecionarLigacao(id);
    }
  };

  const listaSugestoesId = `qa-sugestoes-${id}`;

  return (
    <>
      <BaseEdge
        id={id}
        path={caminho}
        interactionWidth={22}
        style={{ stroke: cor, strokeWidth: selected ? 3.5 : 2.5, strokeDasharray: l.oculto ? "3 8" : dash, strokeLinecap: "round", opacity: l.oculto ? 0.55 : 1 }}
      />
      {setaIda && <polygon points={setaIda} style={{ fill: cor, pointerEvents: "none" }} />}
      {setaVolta && <polygon points={setaVolta} style={{ fill: cor, pointerEvents: "none" }} />}
      <EdgeLabelRenderer>
        {!selected && l.rotulo && !esmaecida && (
          <button
            type="button"
            className={`qa-rotulo qa-rotulo--${l.tipo} nodrag nopan`}
            style={{ transform: `translate(-50%, -50%) translate(${posRotulo.x}px, ${posRotulo.y}px)`, borderColor: cor }}
            title={ctx.podeEditar ? "Clique para editar ou arraste para mover o rótulo" : undefined}
            onPointerDown={aoIniciarArrastoRotulo}
            onPointerMove={aoMoverRotulo}
            onPointerUp={aoSoltarRotulo}
          >
            {l.rotulo}
          </button>
        )}
        {selected && (
          <div className="qa-barra nodrag nopan" style={{ transform: `translate(-50%, -100%) translate(${posRotulo.x}px, ${posRotulo.y - 12}px)` }}>
            {ctx.podeEditar ? (
              <>
                {ctx.ehFatoWiki(id) ? (
                  <span className="qa-selo-wiki" title="A direção da seta muda só o desenho neste quadro; a relação na wiki não muda.">
                    <i className="fas fa-book" aria-hidden /> Fato da wiki (seta só visual)
                  </span>
                ) : (
                  <>
                    <input
                      className="qa-rotulo-campo"
                      key={l.rotulo}
                      defaultValue={l.rotulo}
                      list={listaSugestoesId}
                      maxLength={LIMITES_QUADRO.rotulo}
                      placeholder="Rótulo (ex.: aliado de)"
                      aria-label="Rótulo da ligação"
                      onBlur={(e) => salvarRotulo(e.target.value)}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                        if (e.key === "Enter") e.currentTarget.blur();
                      }}
                    />
                    <datalist id={listaSugestoesId}>
                      {TIPOS_RELACAO.map((r) => (
                        <option key={r.ida} value={r.ida} />
                      ))}
                    </datalist>
                    <span className="qa-grupo" role="group" aria-label="Tipo">
                      <button
                        type="button"
                        className={`qa-btn qa-btn--texto${l.tipo !== "livre" ? " qa-btn--on" : ""}`}
                        title={`Tipo: ${NOME_TIPO_LIGACAO[l.tipo]} (clique para alternar)`}
                        onClick={() => {
                          const prox = TIPOS_LIGACAO[(TIPOS_LIGACAO.indexOf(l.tipo) + 1) % TIPOS_LIGACAO.length];
                          ctx.atualizarLigacao(id, { tipo: prox });
                        }}
                      >
                        {NOME_TIPO_LIGACAO[l.tipo]}
                      </button>
                    </span>
                    {ctx.podePromoverParaFato(source, target) && l.rotulo.trim() !== "" && (
                      <button
                        type="button"
                        className="qa-btn qa-btn--texto"
                        title="Registrar esta ligação como fato na wiki (sem duplicar)"
                        onClick={() => ctx.promoverParaFato(id)}
                      >
                        Virar fato
                      </button>
                    )}
                  </>
                )}
                <span className="qa-grupo" role="group" aria-label="Cor">
                  {CORES_LIGACAO.map((k) => (
                    <button
                      key={k}
                      type="button"
                      className={`qa-cor${l.cor === k ? " qa-cor--on" : ""}`}
                      style={{ background: COR_VAR[k] }}
                      title={NOME_COR[k]}
                      aria-label={NOME_COR[k]}
                      aria-pressed={l.cor === k}
                      onClick={() => ctx.atualizarLigacao(id, { cor: k })}
                    />
                  ))}
                  <input
                    type="color"
                    className="qa-cor-hex"
                    value={l.cor.startsWith("#") ? l.cor : "#888888"}
                    title="Cor personalizada"
                    aria-label="Cor personalizada"
                    onChange={(e) => ctx.atualizarLigacao(id, { cor: e.target.value })}
                  />
                </span>
                <span className="qa-grupo" role="group" aria-label="Traço">
                  {TRACOS_LIGACAO.map((k) => (
                    <button
                      key={k}
                      type="button"
                      className={`qa-traco${l.traco === k ? " qa-traco--on" : ""}`}
                      title={NOME_TRACO[k]}
                      aria-label={NOME_TRACO[k]}
                      aria-pressed={l.traco === k}
                      onClick={() => ctx.atualizarLigacao(id, { traco: k })}
                    >
                      <svg width="26" height="8" viewBox="0 0 26 8" aria-hidden>
                        <line x1="2" y1="4" x2="24" y2="4" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeDasharray={DASH[k] ? (k === "tracejado" ? "5 4" : "0.5 5") : undefined} />
                      </svg>
                    </button>
                  ))}
                </span>
                <button
                  type="button"
                  className={`qa-btn${l.direcao !== "nenhuma" ? " qa-btn--on" : ""}`}
                  title={`Direção: ${NOME_DIRECAO[l.direcao]}`}
                  aria-label={NOME_DIRECAO[l.direcao]}
                  onClick={() => ctx.atualizarLigacao(id, { direcao: proximaDirecao(l.direcao) })}
                >
                  <i className={`fas ${ICONE_DIRECAO[l.direcao]}`} />
                </button>
                <span className="qa-grupo" role="group" aria-label="Pontos de encaixe">
                  <button
                    type="button"
                    className="qa-btn qa-btn--texto"
                    title={`Encaixe origem: ${ROTULO_PONTO[l.pontoDe ?? "auto"]}`}
                    onClick={() => ctx.atualizarLigacao(id, { pontoDe: proximoPontoEncaixe(l.pontoDe) as PontoEncaixe | null })}
                  >
                    De:{ROTULO_PONTO[l.pontoDe ?? "auto"]}
                  </button>
                  <button
                    type="button"
                    className="qa-btn qa-btn--texto"
                    title={`Encaixe destino: ${ROTULO_PONTO[l.pontoPara ?? "auto"]}`}
                    onClick={() => ctx.atualizarLigacao(id, { pontoPara: proximoPontoEncaixe(l.pontoPara) as PontoEncaixe | null })}
                  >
                    Para:{ROTULO_PONTO[l.pontoPara ?? "auto"]}
                  </button>
                </span>
                {ctx.podeOcultar && (
                  <button
                    type="button"
                    className={`qa-btn${l.oculto ? " qa-btn--on" : ""}`}
                    title={l.oculto ? "Revelar à mesa (registra a sessão)" : "Ocultar da mesa (só o narrador vê)"}
                    aria-label={l.oculto ? "Revelar à mesa" : "Ocultar da mesa"}
                    aria-pressed={l.oculto}
                    onClick={() => ctx.ocultarLigacao(id, !l.oculto)}
                  >
                    <i className={`fas ${l.oculto ? "fa-lock" : "fa-lock-open"}`} />
                  </button>
                )}
                <button type="button" className="qa-btn qa-btn--perigo" title="Apagar ligação" aria-label="Apagar ligação" onClick={() => ctx.apagarLigacao(id)}>
                  <i className="fas fa-trash" />
                </button>
              </>
            ) : (
              <span className="qa-leitura">{l.rotulo || "Sem rótulo"}</span>
            )}
          </div>
        )}
      </EdgeLabelRenderer>
    </>
  );
}
