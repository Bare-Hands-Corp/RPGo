"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { exigir } from "@/lib/acoes";
import { itensDeEntidades, itensDeTempo, sem, type ConfigMencao, type ItemMencao } from "@/lib/diario-mencao";
import { avisar } from "./diario-partes";
import { criarPaginaCaderno } from "./caderno-acoes";
import { useLivro } from "./livro/contexto";

// Um trecho achado no texto das anotações.
export type Achado = { chave: string; texto: string; onde: string; numero: number };

// A busca do caderno (Ctrl+K): páginas (com apelidos), sessões, datas, trechos das
// anotações, e "Criar página «x»" quando o nome ainda não existe.
export function BuscaCaderno({
  mesaId,
  cfg,
  contagem,
  podeCriar,
  trechos,
  aoAbrirPagina,
  aoIrTempo,
  aoIr,
  aoCriou,
}: {
  mesaId: string;
  cfg: ConfigMencao;
  // Quantas anotações minhas citam cada página.
  contagem: Record<string, number>;
  podeCriar: boolean;
  trechos: (q: string) => Achado[];
  aoAbrirPagina: (id: string) => void;
  aoIrTempo: (item: ItemMencao) => void;
  aoIr: (chave: string) => void;
  // Criou a página: recebe o id pra abrir a folha dela.
  aoCriou: (id: string) => void;
}) {
  const { dados, categoriaDe } = useLivro();
  const [busca, setBusca] = useState("");
  const [foco, setFoco] = useState(false);
  const [escolhendo, setEscolhendo] = useState(false);
  const [criando, setCriando] = useState(false);
  const [ativo, setAtivo] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "k" || !inputRef.current?.offsetParent) return;
      e.preventDefault();
      inputRef.current.focus();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);

  const q = busca.trim();
  const paginas = useMemo(() => itensDeEntidades(q, cfg.entidades), [q, cfg.entidades]);
  // O "Criar marco" do menu do editor não é busca.
  const tempo = useMemo(() => (q ? itensDeTempo(q, cfg).filter((i) => i.ref.tipo !== "marco") : []), [q, cfg]);
  const notas = useMemo(() => trechos(q), [q, trechos]);
  // Uma data da campanha ou o nome de uma sessão/evento não vira página nova.
  const exato =
    tempo.some((t) => sem(t.rotulo) === sem(q)) ||
    cfg.entidades.some((e) => [e.nome, ...e.apelidos].some((n) => sem(n) === sem(q)));
  const total = paginas.length + tempo.length + notas.length;

  function fechar() {
    setBusca("");
    setFoco(false);
    setEscolhendo(false);
    setAtivo(0);
    inputRef.current?.blur();
  }

  function escolher(n: number) {
    fechar();
    if (n < paginas.length) aoAbrirPagina(paginas[n].ref.id);
    else if (n < paginas.length + tempo.length) aoIrTempo(tempo[n - paginas.length]);
    else aoIr(notas[n - paginas.length - tempo.length].chave);
  }

  async function criar(categoriaId: string) {
    if (criando) return;
    setCriando(true);
    try {
      const r = exigir(await criarPaginaCaderno(mesaId, { categoriaId, nome: q }));
      fechar();
      aoCriou(r.id);
    } catch (e) {
      avisar(e instanceof Error ? e.message : "Falha ao criar a página.");
    } finally {
      setCriando(false);
    }
  }

  function teclas(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      fechar();
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!total) return;
      e.preventDefault();
      setAtivo((a) => (a + (e.key === "ArrowDown" ? 1 : total - 1)) % total);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (total) escolher(Math.min(ativo, total - 1));
      else if (q && podeCriar && !exato) setEscolhendo(true);
    }
  }

  const item = (n: number) => ({
    type: "button" as const,
    role: "option",
    "aria-selected": n === ativo,
    className: "cad-busca-item",
    onClick: () => escolher(n),
  });

  return (
    <div className="cad-busca">
      <i className="fas fa-magnifying-glass" aria-hidden />
      <input
        ref={inputRef}
        type="search"
        value={busca}
        placeholder="Filtrar neste diário…"
        aria-label="Filtrar neste diário"
        onChange={(e) => {
          setBusca(e.target.value);
          setFoco(true);
          setEscolhendo(false);
          setAtivo(0);
        }}
        onFocus={() => setFoco(true)}
        onBlur={() => window.setTimeout(() => setFoco(false), 150)}
        onKeyDown={teclas}
      />
      {foco && (
        <div className="cad-busca-res" role="listbox" onMouseDown={(e) => e.preventDefault()}>
          {paginas.length > 0 && <div className="cad-busca-sec">Páginas</div>}
          {paginas.map((p, n) => {
            const c = dados.paginas[p.ref.id] ? categoriaDe(p.ref.id) : null;
            const qtd = contagem[p.ref.id];
            return (
              <button key={p.chave} {...item(n)}>
                <span className="cad-busca-ico" style={{ background: c?.cor ?? p.cor }}>
                  <i className={`fas ${c?.icone ?? p.icone}`} />
                </span>
                <span>{p.rotulo}</span>
                <small>
                  {p.detalhe?.startsWith("apelido:") ? p.detalhe : (c?.nome ?? p.detalhe)}
                  {qtd ? ` · ${qtd} ${qtd === 1 ? "anotação" : "anotações"}` : ""}
                </small>
              </button>
            );
          })}
          {tempo.length > 0 && <div className="cad-busca-sec">Tempo</div>}
          {tempo.map((t, n) => (
            <button key={t.chave} {...item(paginas.length + n)}>
              <span className="cad-busca-ico cad-busca-ico--tempo">
                <i className={`fas ${t.icone}`} />
              </span>
              <span>{t.rotulo}</span>
              <small>{t.detalhe}</small>
            </button>
          ))}
          {notas.length > 0 && <div className="cad-busca-sec">Nas anotações</div>}
          {notas.map((a, n) => (
            <button key={`${a.chave}-${n}`} {...item(paginas.length + tempo.length + n)}>
              <span className="cad-busca-ico cad-busca-ico--tempo">
                <i className="fas fa-note-sticky" />
              </span>
              <span>{a.texto}</span>
              <small>
                {a.onde} · p. {a.numero}
              </small>
            </button>
          ))}
          {q && podeCriar && !exato && !escolhendo && (
            <button type="button" className="cad-busca-item cad-busca-item--criar" onClick={() => setEscolhendo(true)}>
              <span className="cad-busca-ico cad-busca-ico--criar">+</span>
              <span>Criar página “{q}”</span>
              <small>só no meu caderno</small>
            </button>
          )}
          {escolhendo && (
            <div className="cad-busca-tipos">
              <span>“{q}” como:</span>
              <div>
                {dados.categorias.map((c) => (
                  <button key={c.id} type="button" disabled={criando} onClick={() => void criar(c.id)}>
                    <i className={`fas ${c.icone}`} style={{ color: c.cor }} /> {c.nome}
                  </button>
                ))}
              </div>
            </div>
          )}
          {!q && <div className="cad-busca-dica">Comece a digitar. Os apelidos também valem.</div>}
          {q && total === 0 && (!podeCriar || exato) && <div className="cad-busca-dica">Nada encontrado.</div>}
        </div>
      )}
    </div>
  );
}
