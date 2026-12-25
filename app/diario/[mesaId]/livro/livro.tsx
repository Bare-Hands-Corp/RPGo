"use client";

// O livro na tela: as páginas de base, as folhas que giram, as abas da borda e as
// fitas. Duas páginas: a abertura k mostra L[2k-1] | L[2k]. Uma página: só L[k].

import type { CSSProperties } from "react";
import type { Pagina } from "@/lib/diario/livro";
import type { Faixa } from "@/lib/diario/paginacao";
import { ConteudoSecao } from "./conteudo";
import { useLivro } from "./contexto";

// Eventos de uma seta de folhear (segurar passa várias); o lado vai em `data-dir`.
export type Seta = Pick<React.ButtonHTMLAttributes<HTMLButtonElement>, "onPointerDown" | "onPointerUp" | "onPointerLeave" | "onPointerCancel" | "onClick">;

export type Virada = { de: number; para: number; chave: string; id: number };

export type Aba = { id: string; rotulo: string; titulo: string; cor: string; chave: string; indice: number; mini?: boolean };

// O que a página precisa para desenhar a capa, a guarda e a folha de escrever.
export type PecasDoLivro = {
  fatias: Record<string, Faixa[]>;
  aoAbrir: () => void;
  aoEscrever: () => void;
  // Onde a anotação nova cai ("Sessão 12 · ao vivo" ou "Entre sessões").
  ondeEscreve: string;
};

function Face({ paginas, indice, lado, pecas }: { paginas: Pagina[]; indice: number; lado: "esq" | "dir"; pecas: PecasDoLivro }) {
  const l = useLivro();
  const p = paginas[indice];
  if (!p) return null;
  if (p.k === "capa") {
    return (
      <button type="button" className="cad-capa" onClick={pecas.aoAbrir} aria-label="Abrir o caderno">
        <span className="cad-etiqueta">
          <strong>{l.dono}</strong>
          <small>Diário de bordo</small>
        </span>
        <span className="cad-elastico" />
        <span className="cad-capa-dica">toque para abrir</span>
      </button>
    );
  }
  const numero = indice - 1;
  const fatia = p.k === "secao" ? (pecas.fatias[p.secao.id]?.[p.fatia] ?? null) : null;
  return (
    <div className={`cad-pag cad-pag--${lado} cad-pag--${p.k}`}>
      {p.k === "guarda" && (
        <div className="cad-guarda">
          <p>Este caderno pertence a</p>
          <strong>{l.dono}</strong>
          <small>
            <i className="fas fa-eye" /> Só você e o narrador leem este caderno. O que você compartilhar vai para a wiki da mesa.
          </small>
        </div>
      )}
      {p.k === "escrever" && (
        <button type="button" className="cad-conteudo cad-escrever" onClick={pecas.aoEscrever}>
          <span className="cad-sobre">{pecas.ondeEscreve}</span>
          <span className="cad-escrever-dica">toque para escrever aqui…</span>
        </button>
      )}
      {p.k === "secao" && (
        <div className="cad-conteudo">
          {/* A janela mostra só a fatia desta página da coluna da seção. */}
          <div className="cad-janela" style={fatia ? { height: fatia[1] - fatia[0] } : undefined}>
            <div className="cad-fluxo" style={fatia ? { transform: `translateY(${-fatia[0]}px)` } : undefined}>
              <ConteudoSecao secao={p.secao} />
            </div>
          </div>
        </div>
      )}
      {numero > 0 && p.k !== "branco" && <span className="cad-num">{numero}</span>}
    </div>
  );
}

const MAX_FOLHAS = 4;

export function LivroAberto({
  paginas,
  duas,
  pw,
  ph,
  indice,
  pos,
  virada,
  fechado,
  abas,
  fitas,
  marcador,
  ultimaPos,
  pecas,
  aoTerminar,
  aoIr,
  aoVoltarFita,
  aoMarcar,
  seta,
}: {
  paginas: Pagina[];
  duas: boolean;
  pw: number;
  ph: number;
  // Página em foco (a que aparece quando há uma só).
  indice: number;
  pos: number;
  virada: Virada | null;
  // Capa fechada (ou fechando).
  fechado: boolean;
  abas: Aba[];
  fitas: { chave: string; rotulo: string }[];
  // O marcador manual: onde está (rótulo) e se é a página aberta.
  marcador: { rotulo: string | null; aqui: boolean };
  ultimaPos: number;
  pecas: PecasDoLivro;
  aoTerminar: () => void;
  aoIr: (chave: string) => void;
  aoVoltarFita: (j: number) => void;
  aoMarcar: () => void;
  seta: Seta;
}) {
  const esq = (k: number) => 2 * k - 1;
  const dir = (k: number) => 2 * k;
  const frente = virada ? virada.para > virada.de : true;
  let iEsq = -1;
  let iDir = -1;
  // -1 numa face = papel em branco.
  let folhas: { frente: number; verso: number }[] = [];

  if (duas) {
    if (!virada) {
      iEsq = esq(pos);
      iDir = dir(pos);
    } else {
      const n = Math.min(Math.abs(virada.para - virada.de), MAX_FOLHAS);
      iEsq = esq(frente ? virada.de : virada.para);
      iDir = dir(frente ? virada.para : virada.de);
      folhas = Array.from({ length: n }, (_, i) =>
        frente
          ? { frente: i === 0 ? dir(virada.de) : -1, verso: i === n - 1 ? esq(virada.para) : -1 }
          : { verso: i === 0 ? esq(virada.de) : -1, frente: i === n - 1 ? dir(virada.para) : -1 },
      );
    }
  } else {
    iDir = virada ? (frente ? virada.para : virada.de) : indice;
    if (virada) folhas = [{ frente: frente ? virada.de : virada.para, verso: -1 }];
  }

  const dur = folhas.length > 1 ? 0.5 : 0.7;
  const face = (i: number, lado: "esq" | "dir") =>
    i >= 0 && paginas[i] ? <Face paginas={paginas} indice={i} lado={lado} pecas={pecas} /> : <div className={`cad-pag cad-pag--${lado} cad-pag--papel`} />;

  // Abas: as que já passaram ficam na borda esquerda; as que vêm, na direita.
  const posFinal = virada ? virada.para : pos;
  const limite = duas ? 2 * posFinal - 1 : posFinal;
  const naturais = abas.reduce((t, a) => t + (a.mini ? 27 : 50), 0);
  const aperto = Math.min(1, (ph - 12) / Math.max(1, naturais));
  const posicoes = abas.reduce<{ aba: Aba; top: number; altura: number }[]>((out, aba) => {
    const ant = out[out.length - 1];
    const top = ant ? ant.top + ant.altura + 3 * aperto : 8;
    out.push({ aba, top, altura: (aba.mini ? 24 : 47) * aperto });
    return out;
  }, []);
  const atual = [...abas].reverse().find((a) => a.indice <= (duas ? 2 * posFinal : posFinal))?.id;

  return (
    <div
      className={`cad-livro${fechado ? " cad-livro--fechado" : ""}${virada ? " cad-livro--virando" : ""}`}
      style={{ "--pw": `${pw}px`, "--ph": `${ph}px` } as CSSProperties}
    >
      <div className="cad-corpo">
        {duas && <div className="cad-moldura cad-moldura--esq" data-on={iEsq >= 0} />}
        <div className="cad-moldura cad-moldura--dir" data-on={iDir > 0} />

        {duas && <div className="cad-lado cad-lado--esq">{iEsq >= 0 && face(iEsq, "esq")}</div>}
        <div className="cad-lado cad-lado--dir">{iDir >= 0 && face(iDir, "dir")}</div>

        {folhas.map((f, i) => (
          <div
            key={`${virada!.id}-${i}`}
            className={`cad-folha ${frente ? "cad-folha--frente" : "cad-folha--tras"}`}
            style={{ animationDuration: `${dur}s`, animationDelay: `${i * 0.09}s`, "--z0": folhas.length - i + 1, "--z1": folhas.length + i + 2 } as CSSProperties}
            onAnimationEnd={i === folhas.length - 1 ? (e) => e.target === e.currentTarget && aoTerminar() : undefined}
          >
            <div className="cad-face">{face(f.frente, "dir")}</div>
            <div className="cad-face cad-face--verso">{face(f.verso, "esq")}</div>
          </div>
        ))}

        {/* Cantos que viram a página. */}
        {!fechado && !virada && (
          <>
            {pos > 0 && <button type="button" className="cad-canto cad-canto--esq" aria-label="Virar para trás" data-dir="-1" {...seta} />}
            {pos < ultimaPos && <button type="button" className="cad-canto cad-canto--dir" aria-label="Virar para a frente" data-dir="1" {...seta} />}
          </>
        )}

        {!fechado && (
          <>
            <button
              type="button"
              className={`cad-marcador${marcador.aqui ? " cad-marcador--aqui" : ""}`}
              onClick={aoMarcar}
              title={marcador.aqui ? "Tirar o marcador" : marcador.rotulo ? `Ir para o marcador (${marcador.rotulo})` : "Marcar esta página"}
              aria-label={marcador.aqui ? "Tirar o marcador" : marcador.rotulo ? "Ir para o marcador" : "Marcar esta página"}
              data-posto={!!marcador.rotulo}
            />
            {/* Fitas: onde eu estava antes de seguir um link. */}
            {fitas.length > 0 && (
              <div className="cad-fitas">
                {fitas.map((f, j) => (
                  <button key={`${f.chave}-${j}`} type="button" className="cad-fita" onClick={() => aoVoltarFita(j)} title={`Voltar para ${f.rotulo}`} aria-label={`Voltar para ${f.rotulo}`} />
                ))}
                <button type="button" className="cad-fitas-rotulo" onClick={() => aoVoltarFita(fitas.length - 1)}>
                  ↩ voltar para {fitas[fitas.length - 1].rotulo}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {duas && !fechado && (
        <div className="cad-abas" aria-label="Abas do caderno">
          {posicoes.map(({ aba, top, altura }) => (
            <button
              key={aba.id}
              type="button"
              className={`cad-aba cad-aba--${aba.indice <= limite ? "esq" : "dir"}${aba.mini ? " cad-aba--mini" : ""}${aba.id === atual ? " cad-aba--atual" : ""}`}
              style={{ top, height: altura, background: aba.cor }}
              onClick={() => aoIr(aba.chave)}
              title={aba.titulo}
              aria-label={aba.titulo}
            >
              <span>{aba.rotulo}</span>
            </button>
          ))}
        </div>
      )}

      {!duas && !fechado && (
        <div className="cad-abas-celular">
          {abas
            .filter((a) => !a.mini)
            .map((a) => (
              <button key={a.id} type="button" style={{ borderColor: a.cor }} className={a.id === atual ? "on" : undefined} onClick={() => aoIr(a.chave)}>
                {a.rotulo}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
