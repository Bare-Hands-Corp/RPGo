"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Swal from "sweetalert2";
import { exigir, type Resultado } from "@/lib/acoes";
import { buscarPaginas } from "@/lib/diario/paginas";
import { montarConfigMencao, montarInfoMencao } from "@/lib/diario-mencao";
import { naWiki } from "@/lib/diario/paginas";
import type { DadosWiki } from "@/lib/diario-wiki";
import type { ContextoRico } from "@/components/descricao-rica/atomos";
import type { TipoRef } from "@/lib/descricao-rica";
import { ThemeButton } from "@/components/temas/theme-button";
import { BotaoVoltar } from "@/components/botao-voltar";
import { CtxWiki, SEM_CATEGORIA, useWiki, type Wiki } from "./contexto";
import { Cronica } from "./cronica";
import { EditorModelo } from "./editor-modelo";
import { Galeria } from "./galeria";
import { PaginaView } from "./pagina";
import { Preferencias } from "./preferencias";
import { Retrato } from "./partes";
import "./wiki.css";

export function WikiApp({
  mesaId,
  dados,
  embutido = false,
  abaInicial = "paginas",
  paginaInicial = null,
}: {
  mesaId: string;
  dados: DadosWiki;
  embutido?: boolean;
  abaInicial?: "paginas" | "linha";
  paginaInicial?: string | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const busca = useSearchParams();
  const [abertaLocal, setAbertaLocal] = useState<string | null>(paginaInicial);
  const [naLinhaLocal, setNaLinhaLocal] = useState(abaInicial === "linha");

  useEffect(() => {
    if (!embutido) return;
    setNaLinhaLocal(abaInicial === "linha");
  }, [embutido, abaInicial]);

  useEffect(() => {
    if (!embutido) return;
    if (paginaInicial !== undefined) setAbertaLocal(paginaInicial);
  }, [embutido, paginaInicial]);

  const abertaId = embutido ? abertaLocal : busca.get("pagina");
  const naLinha = embutido ? naLinhaLocal : busca.get("aba") === "linha";
  // Editor de modelo aberto: o id da categoria, ou null para uma nova.
  const [modelo, setModelo] = useState<{ id: string | null } | null>(null);

  const [preferencias, setPreferencias] = useState(false);
  const [relacoesLocais, setRelacoesLocais] = useState(dados.relacoes);
  useEffect(() => {
    setRelacoesLocais(dados.relacoes);
  }, [dados.relacoes]);
  const [previaJogador, setPreviaJogador] = useState(false);
  const [aguardandoId, setAguardandoId] = useState<string | null>(null);

  useEffect(() => {
    if (aguardandoId && dados.paginas.some((p) => p.id === aguardandoId)) {
      setAguardandoId(null);
    }
  }, [aguardandoId, dados.paginas]);

  useEffect(() => {
    if (!aguardandoId) return;
    const t = window.setTimeout(() => setAguardandoId(null), 5000);
    return () => window.clearTimeout(t);
  }, [aguardandoId]);

  const wiki = useMemo<Wiki>(() => {
    const acesso = previaJogador
      ? { userId: "__previa__", narrador: false }
      : { userId: dados.meuId, narrador: dados.ehNarrador };
    const paginasVisiveis = previaJogador
      ? dados.paginas.filter((p) => naWiki(acesso, p))
      : dados.paginas;
    const idsVisiveis = new Set(paginasVisiveis.map((p) => p.id));
    const relacoesVisiveis = previaJogador
      ? relacoesLocais.filter((r) => idsVisiveis.has(r.deId) && idsVisiveis.has(r.paraId))
      : relacoesLocais;
    const porId = new Map(paginasVisiveis.map((p) => [p.id, p]));
    const catPorId = new Map(dados.categorias.map((c) => [c.id, c]));
    // Só o endereço muda: os dados já estão aqui, então sem ida ao servidor
    // (o Next sincroniza pushState com useSearchParams; o voltar funciona).
    const ir = (mudar: (q: URLSearchParams) => void) => {
      if (embutido) return;
      const q = new URLSearchParams(window.location.search);
      q.delete("item");
      mudar(q);
      const s = q.toString();
      window.history.pushState(null, "", s ? `${pathname}?${s}` : pathname);
      window.scrollTo({ top: 0 });
    };
    const abrir = (id: string | null) => {
      if (id && !porId.has(id)) setAguardandoId(id);
      if (embutido) {
        setAbertaLocal(id);
        return;
      }
      ir((q) => {
        if (id) q.set("pagina", id);
        else q.delete("pagina");
      });
    };
    const verNaLinha = (id: string) => {
      if (embutido) {
        setAbertaLocal(null);
        setNaLinhaLocal(true);
        return;
      }
      ir((q) => {
        q.delete("pagina");
        q.set("aba", "linha");
        q.set("item", id);
      });
    };
    const avisar = (erro: string) =>
      void Swal.fire({ icon: "error", title: "Erro", text: erro, background: "var(--bg-card)", color: "var(--text-main)" });
    const acao = async <T extends object>(r: Promise<Resultado<T>>, falha = "Não deu certo.") => {
      try {
        const res = exigir(await r);
        router.refresh();
        return res;
      } catch (e) {
        avisar(e instanceof Error ? e.message : falha);
        return null;
      }
    };
    // As referências do texto: @ cita páginas, [[ ]] sessões e datas.
    const abrirRef = (tipo: TipoRef, id: string) => {
      if (tipo === "ficha") abrir(id);
      else if (tipo === "dia" || tipo === "evento") router.push(`/calendario/${mesaId}`);
      else if (tipo === "sessao") verNaLinha(id);
    };
    const marcos: { id: string; nome: string }[] = [];
    const contexto: ContextoRico = {
      refs: montarInfoMencao(paginasVisiveis, dados.sessoes, dados.calendario, marcos),
      aoAbrirRef: abrirRef,
      ...(dados.calendario ? { calendario: { config: dados.calendario.config, hoje: dados.calendario.hoje } } : {}),
    };
    return {
      mesaId,
      acesso,
      categorias: dados.categorias,
      paginas: paginasVisiveis,
      relacoes: relacoesVisiveis,
      setRelacoes: setRelacoesLocais,
      colecoes: dados.colecoes,
      notas: dados.notas,
      dados: previaJogador ? { ...dados, paginas: paginasVisiveis, relacoes: relacoesVisiveis } : { ...dados, relacoes: relacoesLocais },
      pagina: (id) => porId.get(id),
      categoria: (id) => (id ? (catPorId.get(id) ?? SEM_CATEGORIA) : SEM_CATEGORIA),
      nomeAutor: (id) => (id === dados.meuId ? "Você" : (dados.autores[id] ?? "Alguém da mesa")),
      abrir,
      verNaLinha,
      editarModelo: (id) => setModelo({ id }),
      acao,
      avisar,
      rico: { contexto, cfg: montarConfigMencao(paginasVisiveis, dados.sessoes, dados.calendario) },
    };
  }, [dados, relacoesLocais, mesaId, pathname, router, setModelo, previaJogador]);

  const aberta = abertaId ? wiki.pagina(abertaId) : undefined;
  const mudarAba = (linha: boolean) => {
    if (embutido) {
      setAbertaLocal(null);
      setNaLinhaLocal(linha);
      return;
    }
    const q = new URLSearchParams(window.location.search);
    q.delete("pagina");
    q.delete("item");
    if (linha) q.set("aba", "linha");
    else q.delete("aba");
    const s = q.toString();
    window.history.pushState(null, "", s ? `${pathname}?${s}` : pathname);
  };

  return (
    <CtxWiki.Provider value={wiki}>
      <div className={`wv${embutido ? " wv--embutido" : ""}`}>
        {!embutido ? (
          <>
            <header className="wv-topo">
              <BotaoVoltar fallbackHref={`/diario/${mesaId}`} className="wv-voltar" title="Voltar">
                <i className="fas fa-arrow-left" />
              </BotaoVoltar>
              <div className="wv-marca">
                <span className="wv-kicker">Diário de bordo</span>
                <h1>{dados.mesaNome}</h1>
              </div>
              <div className="wv-topo-acoes">
                {dados.ehNarrador && (
                  <>
                    <button
                      type="button"
                      className={`btn-paleta wv-btn-previa${previaJogador ? " is-ativo" : ""}`}
                      onClick={() => setPreviaJogador((v) => !v)}
                      aria-pressed={previaJogador}
                      title={previaJogador ? "Sair da prévia de jogador" : "Ver como jogador (oculta páginas e acontecimentos ocultos)"}
                    >
                      <i className={`fas ${previaJogador ? "fa-eye-slash" : "fa-eye"}`} />
                      <span>{previaJogador ? "Sair da prévia" : "Ver como jogador"}</span>
                    </button>
                    <button type="button" className="btn-paleta" onClick={() => setPreferencias(true)} title="Preferências da wiki" aria-label="Preferências da wiki">
                      <i className="fas fa-gear" />
                    </button>
                  </>
                )}
                <ThemeButton />
              </div>
            </header>

            <div className="wv-barra">
              <nav className="wv-abas" aria-label="Diário">
                <Link href={`/diario/${mesaId}`} className="wv-aba-link">
                  <i className="fas fa-book" /> Diário
                </Link>
                <button type="button" aria-pressed={!naLinha} onClick={() => (naLinha ? mudarAba(false) : wiki.abrir(null))}>
                  <i className="fas fa-earth-americas" /> Wiki da mesa
                </button>
                <button type="button" aria-pressed={naLinha} onClick={() => mudarAba(true)}>
                  <i className="fas fa-timeline" /> Linha do tempo
                </button>
                <Link href={`/diario/${mesaId}?area=quadros`} className="wv-aba-link">
                  <i className="fas fa-diagram-project" /> Quadros
                </Link>
              </nav>
              <div className="wv-barra-busca">
                <BuscaWiki />
              </div>
            </div>
          </>
        ) : (
          <div className="wv-embutido-acoes">
            <BuscaWiki />
            {dados.ehNarrador && (
              <>
                <button
                  type="button"
                  className={`btn-paleta wv-btn-previa${previaJogador ? " is-ativo" : ""}`}
                  onClick={() => setPreviaJogador((v) => !v)}
                  aria-pressed={previaJogador}
                >
                  <i className={`fas ${previaJogador ? "fa-eye-slash" : "fa-eye"}`} />
                  <span>{previaJogador ? "Sair da prévia" : "Ver como jogador"}</span>
                </button>
                <button type="button" className="btn-paleta" onClick={() => setPreferencias(true)} title="Preferências da wiki" aria-label="Preferências da wiki">
                  <i className="fas fa-gear" />
                </button>
              </>
            )}
          </div>
        )}

        {previaJogador && (
          <div className="wv-faixa-previa" role="status">
            <span>
              <i className="fas fa-eye" aria-hidden /> Prévia: vendo a wiki como jogador (itens ocultos e privados não aparecem).
            </span>
            <button type="button" className="wv-btn" onClick={() => setPreviaJogador(false)}>
              Voltar à visão do narrador
            </button>
          </div>
        )}

        {abertaId && !aberta ? (
          abertaId === aguardandoId ? (
            <div className="wv-vazio wv-vazio--bloco">
              <p>Abrindo página…</p>
            </div>
          ) : (
            <div className="wv-vazio wv-vazio--bloco">
              <p>Esta página não está na sua wiki: foi apagada, é privada de outra pessoa ou ainda está oculta.</p>
              <button type="button" className="wv-btn" onClick={() => wiki.abrir(null)}>
                Ver todas as páginas
              </button>
            </div>
          )
        ) : aberta ? (
          <PaginaView key={aberta.id} p={aberta} />
        ) : (
          naLinha ? <Cronica /> : <Galeria />
        )}

        {preferencias && <Preferencias aoFechar={() => setPreferencias(false)} />}

        {modelo && (
          <EditorModelo
            inicial={modelo.id ? wiki.categoria(modelo.id) : null}
            aoFechar={() => setModelo(null)}
            aoSalvar={(id) => {
              setModelo(null);
              // Categoria nova (ou apagada): a galeria passa a mostrá-la (ou tudo).
              if (modelo.id && id) return;
              const q = new URLSearchParams(window.location.search);
              if (id) q.set("categoria", id);
              else q.delete("categoria");
              window.history.replaceState(null, "", `${pathname}?${q}`);
            }}
          />
        )}
      </div>
    </CtxWiki.Provider>
  );
}

function BuscaWiki() {
  const { paginas, abrir, categoria } = useWiki();
  const [q, setQ] = useState("");
  const res = useMemo(() => buscarPaginas(paginas, q), [paginas, q]);
  const escolher = useCallback(
    (id: string) => {
      setQ("");
      abrir(id);
    },
    [abrir],
  );
  return (
    <div className="wv-busca">
      <i className="fas fa-magnifying-glass" aria-hidden />
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && res[0]) escolher(res[0].id);
          if (e.key === "Escape") setQ("");
        }}
        placeholder="Buscar página…"
        aria-label="Buscar página"
      />
      {q.trim() && (
        <div className="wv-busca-res" role="listbox">
          {res.length === 0 && <p className="wv-vazio">Nenhuma página com esse nome.</p>}
          {res.map((p) => {
            const c = categoria(p.categoriaId);
            return (
              <button key={p.id} type="button" role="option" aria-selected={false} onClick={() => escolher(p.id)}>
                <Retrato p={p} tamanho={26} />
                <span>
                  <b>{p.nome}</b>
                  <small style={{ color: c.cor }}>
                    <i className={`fas ${c.icone}`} /> {c.nome}
                  </small>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
