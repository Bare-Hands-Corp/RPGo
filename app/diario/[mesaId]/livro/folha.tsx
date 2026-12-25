"use client";

// A folha solta: onde se escreve. Anotação nova, anotação "descolada" do caderno ou
// o "o que eu sei" de uma página. Fechar sem guardar deixa um rascunho no aparelho.

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { exigir } from "@/lib/acoes";
import { EditorDiario } from "@/components/diario-editor/editor-diario";
import { classeDaMencao, type ConfigMencao } from "@/lib/diario-mencao";
import { rotuloSessao } from "@/lib/diario-tipos";
import { apagarNotaDiario } from "../actions";
import { guardarNotaCaderno, salvarCamadaCaderno } from "../caderno-acoes";
import { ENTRE, SeletorSessao, avisar, confirmar, enviarImagem, useSessoesComNovas } from "../diario-partes";
import { FONTES, useLivro, type AlvoFolha } from "./contexto";

// O que foi guardado, para o caderno folhear até lá.
export type Guardado = { k: "nota"; id: string; secaoId: string } | { k: "camada"; paginaId: string } | { k: "apagada" };

type Valor = { titulo: string; texto: string; destino: string; publica: boolean; importante: boolean };

function lerRascunho(chave: string): Valor | null {
  try {
    const v = JSON.parse(window.localStorage.getItem(chave) ?? "null") as Partial<Valor> | null;
    if (!v || typeof v.texto !== "string") return null;
    return { titulo: v.titulo ?? "", texto: v.texto, destino: v.destino ?? ENTRE, publica: !!v.publica, importante: !!v.importante };
  } catch {
    return null;
  }
}

function escreverRascunho(chave: string, v: Valor | null) {
  try {
    if (v) window.localStorage.setItem(chave, JSON.stringify(v));
    else window.localStorage.removeItem(chave);
  } catch {
    /* sem storage: só não guarda o rascunho */
  }
}

export function FolhaSolta({
  mesaId,
  alvo,
  cfg,
  aoFechar,
  aoGuardar,
}: {
  mesaId: string;
  alvo: AlvoFolha;
  // Só o que está no meu caderno ou na wiki.
  cfg: ConfigMencao;
  aoFechar: () => void;
  aoGuardar: (g: Guardado) => void;
}) {
  const l = useLivro();
  const nota = alvo.k === "nota" && alvo.notaId ? l.notas.get(alvo.notaId) : undefined;
  const ficha = alvo.k === "camada" ? l.fichas.get(alvo.paginaId) : undefined;
  const ativa = [...l.sessoes.values()].find((s) => s.ativa) ?? null;

  const [original] = useState<Valor>(() => {
    if (alvo.k === "camada") return { titulo: "", texto: l.dados.camada[alvo.paginaId] ?? "", destino: ENTRE, publica: false, importante: false };
    if (nota) {
      const pedacoId = l.dados.notas[nota.id]?.pedacoId;
      return {
        titulo: nota.titulo ?? "",
        texto: nota.corpo,
        destino: nota.sessaoId ?? (pedacoId ? `pedaco:${pedacoId}` : ENTRE),
        publica: nota.visibilidade === "publica",
        importante: nota.importante,
      };
    }
    return { titulo: "", texto: "", destino: alvo.destino || ativa?.id || ENTRE, publica: false, importante: false };
  });
  const chave = `rpgo:caderno:rascunho:${mesaId}:${l.meuId}:${
    alvo.k === "camada" ? `camada:${alvo.paginaId}` : alvo.notaId ? `nota:${alvo.notaId}` : `nova:${original.destino}`
  }`;
  const [rascunho] = useState(() => lerRascunho(chave));
  const [valor, setValor] = useState<Valor>(rascunho ?? original);
  const [salvando, setSalvando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const mudar = (v: Partial<Valor>) => setValor((x) => ({ ...x, ...v }));

  useEffect(() => {
    const mudou = (Object.keys(original) as (keyof Valor)[]).some((k) => valor[k] !== original[k]);
    escreverRascunho(chave, mudou ? valor : null);
  }, [valor, original, chave]);

  // Já abre escrevendo, com o cursor no fim. O editor monta um instante depois.
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let tentativas = 0;
    const timer = window.setInterval(() => {
      const el = caixa.current?.querySelector<HTMLElement>("[contenteditable=true]");
      if (!el && ++tentativas < 40) return;
      window.clearInterval(timer);
      if (!el) return;
      el.focus();
      window.getSelection()?.selectAllChildren(el);
      window.getSelection()?.collapseToEnd();
    }, 50);
    return () => window.clearInterval(timer);
  }, []);

  const { todas: sessoes, adicionar } = useSessoesComNovas(useMemo(() => [...l.sessoes.values()], [l.sessoes]));
  const sep = l.dados.separador;
  const arcos = l.dados.pedacos.map((p, i) => ({ valor: `pedaco:${p.id}`, rotulo: `${sep.singular} ${i + 1} · ${p.titulo} · escrito depois` }));

  const paginas = useMemo(
    () =>
      Object.keys(l.dados.paginas)
        .filter((id) => id !== ficha?.id)
        .flatMap((id) => {
          const f = l.fichas.get(id);
          return f ? [{ id, nome: f.nome, apelidos: f.apelidos }] : [];
        }),
    [l.dados.paginas, l.fichas, ficha?.id],
  );
  const cfgDoTexto = useMemo(() => ({ ...cfg, entidades: cfg.entidades.filter((e) => e.id !== ficha?.id) }), [cfg, ficha?.id]);

  async function guardar() {
    if (salvando || enviando) return;
    if (alvo.k === "nota" && !valor.texto.trim()) return avisar("Escreva alguma coisa.");
    setSalvando(true);
    try {
      if (alvo.k === "camada") {
        exigir(await salvarCamadaCaderno(mesaId, alvo.paginaId, valor.texto));
        escreverRascunho(chave, null);
        aoGuardar({ k: "camada", paginaId: alvo.paginaId });
        return;
      }
      const pedacoId = valor.destino.startsWith("pedaco:") ? valor.destino.slice("pedaco:".length) : null;
      const sessaoId = pedacoId || valor.destino === ENTRE ? null : valor.destino;
      const r = exigir(
        await guardarNotaCaderno(mesaId, {
          id: nota?.id,
          titulo: valor.titulo,
          texto: valor.texto,
          sessaoId,
          pedacoId,
          compartilhada: valor.publica,
          importante: valor.importante,
        }),
      );
      escreverRascunho(chave, null);
      aoGuardar({ k: "nota", id: r.id, secaoId: pedacoId ? `pedaco-${pedacoId}` : sessaoId ? `sessao-${sessaoId}` : "entre" });
    } catch (e) {
      avisar(e instanceof Error ? e.message : "Falha ao guardar.");
      setSalvando(false);
    }
  }

  async function apagar() {
    if (!nota || !(await confirmar("Apagar esta anotação?"))) return;
    try {
      exigir(await apagarNotaDiario(mesaId, nota.id));
      escreverRascunho(chave, null);
      aoGuardar({ k: "apagada" });
    } catch (e) {
      avisar(e instanceof Error ? e.message : "Falha ao apagar.");
    }
  }

  const descartar = () => {
    escreverRascunho(chave, null);
    aoFechar();
  };

  const destino =
    alvo.k === "camada"
      ? `${ficha?.nome ?? "Página"} · o que eu sei`
      : valor.destino.startsWith("pedaco:")
        ? (arcos.find((a) => a.valor === valor.destino)?.rotulo ?? "")
        : valor.destino === ENTRE
          ? "Entre sessões"
          : rotuloSessao(sessoes.find((s) => s.id === valor.destino) ?? sessoes[0]);

  return createPortal(
    <div
      className={`cad-solta-fundo ${FONTES}`}
      onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          aoFechar();
        }
      }}
      onKeyDownCapture={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
          e.preventDefault();
          e.stopPropagation();
          void guardar();
        }
      }}
    >
      <div className="cad-solta" role="dialog" aria-modal="true" aria-label="Folha solta">
        <span className="cad-solta-fita" aria-hidden />
        <div className="cad-solta-cab">
          {alvo.k === "camada" ? (
            <span className="cad-sobre">{destino}</span>
          ) : (
            <SeletorSessao mesaId={mesaId} sessoes={sessoes} valor={valor.destino} aoMudar={(v) => mudar({ destino: v })} aoRegistrar={adicionar} className="cad-destino" extras={arcos} />
          )}
          {valor.publica && <span className="cad-carimbo cad-carimbo--solta">MESA</span>}
        </div>
        {alvo.k === "nota" && (
          <input
            className="cad-solta-titulo"
            value={valor.titulo}
            maxLength={80}
            onChange={(e) => mudar({ titulo: e.target.value })}
            placeholder="Título (opcional)"
            aria-label="Título"
          />
        )}
        <div className="cad-solta-texto" ref={caixa}>
          <EditorDiario
            valor={valor.texto}
            aoMudar={(texto) => mudar({ texto })}
            placeholder="Escreva… @ liga uma página"
            cfg={cfgDoTexto}
            paginas={paginas}
            categorias={l.dados.categorias}
            visual={(id) => {
              const c = l.categoriaDe(id);
              return c ? { icone: c.icone, cor: c.cor, detalhe: c.nome } : undefined;
            }}
            classe={(tipo, id) => l.contexto.refs?.[`${tipo}:${id}`]?.classe ?? (tipo === "ficha" ? "desc-mencao--vazia" : classeDaMencao(tipo))}
            enviarImagem={(arquivo) => enviarImagem(mesaId, l.meuId, arquivo)}
            aoOcupar={setEnviando}
          />
        </div>
        {rascunho && <p className="cad-solta-aviso">Rascunho recuperado deste aparelho.</p>}
        {alvo.k === "camada" && <p className="cad-solta-aviso">O recorte da mesa se edita na wiki; aqui é só o que você sabe. O narrador também pode ler.</p>}
        {alvo.k === "nota" && !valor.publica && (
          <p className="cad-solta-aviso">Privado: visível apenas para você e o narrador.</p>
        )}
        <div className="cad-solta-acoes">
          {alvo.k === "nota" && (
            <>
              <button type="button" className={`cad-lapis-btn${valor.publica ? " on" : ""}`} onClick={() => mudar({ publica: !valor.publica })} aria-pressed={valor.publica}>
                <i className="fas fa-earth-americas" /> {valor.publica ? "Compartilhada com a mesa" : "Compartilhar com a mesa"}
              </button>
              <button type="button" className={`cad-lapis-btn${valor.importante ? " on" : ""}`} onClick={() => mudar({ importante: !valor.importante })} aria-pressed={valor.importante}>
                <i className="fas fa-star" /> Importante
              </button>
            </>
          )}
          <span className="cad-espaco" />
          {nota && (
            <button type="button" className="cad-lapis-btn" onClick={() => void apagar()}>
              <i className="fas fa-trash" /> Apagar
            </button>
          )}
          <button type="button" className="cad-lapis-btn" onClick={descartar}>
            Descartar
          </button>
          <button type="button" className="cad-lapis-btn cad-lapis-btn--forte" onClick={() => void guardar()} disabled={salvando || enviando} title="Ctrl+Enter">
            {salvando ? "Guardando…" : enviando ? "Enviando imagem…" : "Guardar no caderno"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
