"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type TipoRef } from "@/lib/descricao-rica";
import {
  rotuloSessao,
  rotuloDia,
  type CalendarioDiarioDTO,
  type FichaDiarioDTO,
  type MarcoDiarioDTO,
  type MencaoDiarioDTO,
  type RelacaoDTO,
  type NotaDiarioDTO,
  type SessaoDiarioDTO,
} from "@/lib/diario-tipos";
import { montarConfigMencao, montarInfoMencao } from "@/lib/diario-mencao";
import type { ContextoRico, OpcaoRef } from "@/components/descricao-rica/atomos";
import {
  NotaCard,
  NotaForm,
  alternarVisibilidadeNota,
  avisar,
  confirmar,
} from "./diario-partes";
import { apagarNotaDiario, publicarFichaDiario } from "./actions";
import { CapturaRapida } from "./captura-rapida";
import { DiarioAoVivo } from "./ao-vivo";
import { Caderno } from "./caderno";
import type { DadosCaderno } from "@/lib/diario-caderno";
import { Quadros } from "./quadros";
import { WikiApp } from "./wiki/wiki-app";
import type { DadosWiki } from "@/lib/diario-wiki";
import { BuscaGlobalDiario, type ItemBuscaGlobal } from "./diario-busca-global";
import type { QuadroResumoDTO } from "@/lib/diario-quadro-tipos";
import { exigir } from "@/lib/acoes";

type Props = {
  mesaId: string;
  meuId: string;
  ehNarrador: boolean;
  fichas: FichaDiarioDTO[];
  notas: NotaDiarioDTO[];
  sessoes: SessaoDiarioDTO[];
  capaCor: string;
  caderno: DadosCaderno;
  mencoes: MencaoDiarioDTO[];
  relacoes: RelacaoDTO[];
  marcos: MarcoDiarioDTO[];
  autores: Record<string, string>;
  calendario: CalendarioDiarioDTO | null;
  quadros?: QuadroResumoDTO[];
  wikiDados?: DadosWiki | null;
  embutido?: boolean;
  areaInicial?: "quadros";
  escopoInicial?: "tudo" | "meu" | "publico";
  atalho?: boolean;
  somenteLeitura?: boolean;
  avisoLeitura?: string;
};

type Modo = "caderno" | "wiki" | "linha" | "quadros";

type Gaveta =
  | { m: "nota"; id: string }
  | { m: "editNota"; id: string };

export function DiarioView({
  mesaId,
  meuId,
  ehNarrador,
  fichas,
  notas,
  sessoes,
  capaCor,
  caderno,
  marcos,
  autores,
  calendario,
  quadros,
  wikiDados,
  embutido = false,
  areaInicial,
  atalho = true,
  somenteLeitura = false,
  avisoLeitura,
}: Props) {
  const router = useRouter();
  const [gaveta, setGaveta] = useState<Gaveta | null>(null);
  const [pedidoPagina, setPedidoPagina] = useState<{ id: string; n: number } | null>(null);
  const pedirPagina = useCallback((id: string) => setPedidoPagina((p) => ({ id, n: (p?.n ?? 0) + 1 })), []);
  const [modo, setModoEstado] = useState<Modo>(areaInicial ?? "caderno");
  const [wikiPaginaId, setWikiPaginaId] = useState<string | null>(null);
  const [pedidoSair, setPedidoSair] = useState(0);

  const setModo = useCallback(
    (m: Modo) => {
      setModoEstado(m);
      setPedidoPagina(null);
      if (m !== "wiki") setWikiPaginaId(null);
      if (embutido) return;
      try {
        const url = new URL(window.location.href);
        if (m === "quadros") url.searchParams.set("area", "quadros");
        else url.searchParams.delete("area");
        if (url.href !== window.location.href) {
          window.history.pushState(window.history.state, "", url);
        }
      } catch {
        /* sem history */
      }
    },
    [embutido],
  );

  useEffect(() => {
    if (embutido) return;
    const aoVoltar = () => {
      const area = new URLSearchParams(window.location.search).get("area");
      setModoEstado(area === "quadros" && quadros ? "quadros" : "caderno");
    };
    window.addEventListener("popstate", aoVoltar);
    return () => window.removeEventListener("popstate", aoVoltar);
  }, [quadros, embutido]);

  useEffect(() => {
    if (areaInicial) return;
    const t = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      if (params.get("abrir") || params.get("pagina")) return;
      if (quadros && params.get("area") === "quadros") setModoEstado("quadros");
    }, 0);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só na montagem
  }, [areaInicial]);

  const [capturando, setCapturando] = useState(false);
  const abrirCaptura = useCallback(() => setCapturando(true), []);
  const fecharCaptura = useCallback(() => setCapturando(false), []);

  const rotaWiki = `/diario/${mesaId}/wiki`;
  const abrirNaWiki = useCallback(
    (id: string) => {
      if (wikiDados) {
        setWikiPaginaId(id);
        setModoEstado("wiki");
        return;
      }
      router.push(`${rotaWiki}?pagina=${id}`);
    },
    [router, rotaWiki, wikiDados],
  );

  function abrirDeFora(alvo: string) {
    const [tipo, id] = alvo.split(":");
    const url = new URL(window.location.href);
    url.searchParams.delete("abrir");
    window.history.replaceState(window.history.state, "", url);
    if (!id) return;
    if (tipo === "ficha") {
      const f = fichas.find((x) => x.id === id);
      if (!f) return;
      if (f.visibilidade === "privada") {
        setModoEstado("caderno");
        pedirPagina(f.id);
      } else {
        abrirNaWiki(f.id);
      }
    } else if (tipo === "nota") {
      setModoEstado("caderno");
      setGaveta({ m: "nota", id });
    } else if (tipo === "sessao") {
      router.push(`${rotaWiki}?aba=linha`);
    }
  }

  useEffect(() => {
    const t = window.setTimeout(() => {
      const url = new URL(window.location.href);
      const abrir = url.searchParams.get("abrir");
      if (abrir) return abrirDeFora(abrir);
      const pagina = url.searchParams.get("pagina");
      if (!pagina) return;
      url.searchParams.delete("pagina");
      window.history.replaceState(window.history.state, "", url);
      setModoEstado("caderno");
      pedirPagina(pagina);
    }, 0);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só na montagem
  }, []);

  const atualizar = useCallback(() => router.refresh(), [router]);
  const abrirCompleta = useCallback((id: string) => abrirNaWiki(id), [abrirNaWiki]);
  const publicarPagina = useCallback(
    (id: string) => {
      void (async () => {
        try {
          exigir(await publicarFichaDiario(mesaId, id, "publica"));
          atualizar();
        } catch (e) {
          avisar(e instanceof Error ? e.message : "Não foi possível publicar.");
        }
      })();
    },
    [mesaId, atualizar],
  );
  const sairDoCaderno = useCallback(() => setModo("caderno"), [setModo]);
  const nomeAutor = (id: string) => (id === meuId ? "Você" : (autores[id] ?? "Jogador"));

  const refsOpcoes = useMemo<OpcaoRef[]>(
    () => [
      ...fichas.map((f): OpcaoRef => ({ tipo: "ficha", id: f.id, nome: f.nome })),
      ...sessoes.map((s): OpcaoRef => ({ tipo: "sessao", id: s.id, nome: rotuloSessao(s) })),
      ...(calendario?.eventos ?? []).map((e): OpcaoRef => ({ tipo: "evento", id: e.id, nome: e.titulo })),
    ],
    [fichas, sessoes, calendario],
  );

  const abrirRef = useCallback(
    (tipo: TipoRef, id: string) => {
      if (tipo === "ficha") {
        setGaveta(null);
        pedirPagina(id);
      } else if (tipo === "dia" || tipo === "evento") {
        router.push(`/calendario/${mesaId}`);
      } else if (tipo === "sessao") {
        router.push(`${rotaWiki}?aba=linha`);
      }
    },
    [router, mesaId, rotaWiki, pedirPagina],
  );

  const cfg = useMemo(() => montarConfigMencao(fichas, sessoes, calendario), [fichas, sessoes, calendario]);
  const contexto = useMemo<ContextoRico>(
    () => ({
      refs: montarInfoMencao(fichas, sessoes, calendario, marcos),
      aoAbrirRef: abrirRef,
      ...(calendario ? { calendario: { config: calendario.config, hoje: calendario.hoje } } : {}),
    }),
    [fichas, sessoes, calendario, marcos, abrirRef],
  );

  useEffect(() => {
    if (!gaveta) return;
    const fechar = (e: KeyboardEvent) => e.key === "Escape" && setGaveta(null);
    window.addEventListener("keydown", fechar);
    return () => window.removeEventListener("keydown", fechar);
  }, [gaveta]);

  const sessaoAtiva = sessoes.find((s) => s.ativa) ?? null;
  const notaDe = (id: string) => notas.find((n) => n.id === id) ?? null;

  async function apagarNota(id: string) {
    if (!(await confirmar("Apagar esta anotação?"))) return;
    try {
      exigir(await apagarNotaDiario(mesaId, id));
      setGaveta(null);
      atualizar();
    } catch (e) {
      avisar(e instanceof Error ? e.message : "Falha ao apagar.");
    }
  }

  const itensBuscaGlobal = useMemo<ItemBuscaGlobal[]>(() => {
    const out: ItemBuscaGlobal[] = [];
    for (const f of fichas) {
      out.push({
        id: f.id,
        grupo: "Página",
        titulo: f.nome,
        detalhe: f.visibilidade === "privada" ? "Privada (Caderno)" : f.visibilidade === "oculta" ? "Oculta (Wiki)" : "Wiki",
        icone: "fa-address-card",
        aoAbrir: () => (f.visibilidade === "privada" ? (setModo("caderno"), pedirPagina(f.id)) : abrirNaWiki(f.id)),
      });
    }
    for (const n of notas) {
      out.push({
        id: n.id,
        grupo: "Anotação",
        titulo: n.titulo ?? "Anotação",
        detalhe: nomeAutor(n.autorId),
        icone: "fa-note-sticky",
        aoAbrir: () => {
          setModo("caderno");
          setGaveta({ m: "nota", id: n.id });
        },
      });
    }
    for (const s of sessoes) {
      out.push({
        id: s.id,
        grupo: "Sessão",
        titulo: rotuloSessao(s),
        detalhe: s.ativa ? "Ao vivo" : undefined,
        icone: "fa-flag",
        aoAbrir: () => (wikiDados ? setModo("linha") : router.push(`${rotaWiki}?aba=linha`)),
      });
    }
    for (const q of quadros ?? []) {
      out.push({
        id: q.id,
        grupo: "Quadro",
        titulo: q.nome,
        detalhe: `${q.cartoes} ${q.cartoes === 1 ? "cartão" : "cartões"}`,
        icone: "fa-diagram-project",
        aoAbrir: () => router.push(`/diario/${mesaId}/quadros/${q.id}`),
      });
    }
    return out;
  }, [fichas, notas, sessoes, quadros, mesaId, rotaWiki, router, abrirNaWiki, pedirPagina]);

  return (
    <>
      <DiarioAoVivo mesaId={mesaId} />
      <div className="diario-barra">
        <button
          type="button"
          className="diario-aba"
          aria-pressed={modo === "caderno"}
          onClick={() => setModo("caderno")}
        >
          <i className="fas fa-book" /> Diário
        </button>
        {wikiDados ? (
          <>
            <button
              type="button"
              className="diario-aba"
              aria-pressed={modo === "wiki"}
              onClick={() => {
                setWikiPaginaId(null);
                setModo("wiki");
              }}
            >
              <i className="fas fa-earth-americas" /> Wiki da mesa
            </button>
            <button
              type="button"
              className="diario-aba"
              aria-pressed={modo === "linha"}
              onClick={() => setModo("linha")}
            >
              <i className="fas fa-timeline" /> Linha do tempo
            </button>
          </>
        ) : (
          <>
            <Link href={rotaWiki} className="diario-aba">
              <i className="fas fa-earth-americas" /> Wiki da mesa
            </Link>
            <Link href={`${rotaWiki}?aba=linha`} className="diario-aba">
              <i className="fas fa-timeline" /> Linha do tempo
            </Link>
          </>
        )}
        {quadros && (
          <button type="button" className="diario-aba" aria-pressed={modo === "quadros"} onClick={() => setModo("quadros")}>
            <i className="fas fa-diagram-project" /> Quadros
          </button>
        )}
        <BuscaGlobalDiario itens={itensBuscaGlobal} />
      </div>

      {modo !== "caderno" ? null : (
        <p className="diario-aviso">
          {avisoLeitura ??
            (ehNarrador
              ? "Você vê o diário de todos os jogadores."
              : "Suas anotações são privadas, mas o narrador também pode lê-las.")}
        </p>
      )}

      {modo === "quadros" && quadros ? (
        <Quadros mesaId={mesaId} meuId={meuId} quadros={quadros} autores={autores} somenteLeitura={somenteLeitura} />
      ) : (modo === "wiki" || modo === "linha") && wikiDados ? (
        <WikiApp
          mesaId={mesaId}
          dados={wikiDados}
          embutido
          abaInicial={modo === "linha" ? "linha" : "paginas"}
          paginaInicial={wikiPaginaId}
        />
      ) : (
        <Caderno
          mesaId={mesaId}
          meuId={meuId}
          ehNarrador={ehNarrador}
          titulo={autores[meuId] ?? "Meu caderno"}
          capaCor={capaCor}
          dados={caderno}
          autores={autores}
          fichas={fichas}
          notas={notas}
          sessoes={sessoes}
          calendario={calendario}
          contexto={contexto}
          cfg={cfg}
          somenteLeitura={somenteLeitura}
          atalho={atalho}
          pedidoPagina={pedidoPagina}
          pedidoSair={pedidoSair}
          aoAbrirCompleta={abrirCompleta}
          aoVerNaWiki={abrirNaWiki}
          aoPublicar={publicarPagina}
          aoSalvou={atualizar}
          aoSair={sairDoCaderno}
        />
      )}

      {!somenteLeitura && (
        <CapturaRapida
          mesaId={mesaId}
          meuId={meuId}
          refs={refsOpcoes}
          cfg={cfg}
          contexto={contexto}
          rotuloSessao={sessaoAtiva ? rotuloSessao(sessaoAtiva) : "Entre sessões"}
          aberta={capturando}
          atalho={atalho && modo !== "caderno"}
          teclaN
          aoAbrir={abrirCaptura}
          aoFechar={fecharCaptura}
          aoSalvou={atualizar}
        />
      )}

      {gaveta && (
        <>
          <div className="diario-fundo" onClick={() => setGaveta(null)} aria-hidden />
          <aside className="diario-gaveta" role="dialog" aria-label="Detalhe do diário">
            <div className="diario-gaveta-topo">
              <button type="button" className="diario-btn" onClick={() => setGaveta(null)} aria-label="Fechar painel">
                <i className="fas fa-xmark" /> Fechar
              </button>
            </div>
            {gaveta.m === "nota" &&
              (() => {
                const n = notaDe(gaveta.id);
                if (!n) return <p className="diario-vazio">Anotação não encontrada.</p>;
                const sessao = sessoes.find((s) => s.id === n.sessaoId);
                return (
                  <>
                    <h2>{sessao ? rotuloSessao(sessao) : "Entre sessões"}</h2>
                    <NotaCard
                      nota={n}
                      contexto={contexto}
                      autor={ehNarrador || n.autorId !== meuId ? nomeAutor(n.autorId) : null}
                      dataJogo={calendario && n.diaJogo != null ? rotuloDia(n.diaJogo, calendario.config) : null}
                      podeEditar={!somenteLeitura && n.autorId === meuId}
                      aoEditar={() => setGaveta({ m: "editNota", id: n.id })}
                      aoApagar={() => void apagarNota(n.id)}
                      aoAlternarVisibilidade={!somenteLeitura && n.autorId === meuId ? () => void alternarVisibilidadeNota(mesaId, n, atualizar) : undefined}
                    />
                  </>
                );
              })()}
            {gaveta.m === "editNota" && (
              <NotaForm
                key={gaveta.id}
                mesaId={mesaId}
                meuId={meuId}
                inicial={notaDe(gaveta.id)}
                sessaoPadrao={null}
                sessoes={sessoes}
                refs={refsOpcoes}
                cfg={cfg}
                contexto={contexto}
                aoFechar={() => setGaveta(null)}
                aoSalvar={() => {
                  setGaveta(null);
                  atualizar();
                }}
              />
            )}
          </aside>
        </>
      )}
    </>
  );
}
