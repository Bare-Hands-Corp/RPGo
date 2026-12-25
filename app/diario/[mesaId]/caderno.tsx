"use client";

// O Meu caderno: o diário de uma pessoa lido como livro. Capa, guarda, a história
// em pedaços, a agenda com uma página para cada coisa com nome e o índice. O que
// tem aqui é derivado dos dados; o aparelho só lembra onde a pessoa parou.

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useRouter } from "next/navigation";
import { exigir } from "@/lib/acoes";
import { referenciasDeRica, textoPuroRico, type TipoRef } from "@/lib/descricao-rica";
import { rotuloSessao, type CalendarioDiarioDTO, type FichaDiarioDTO, type NotaDiarioDTO, type SessaoDiarioDTO } from "@/lib/diario-tipos";
import type { DadosCaderno } from "@/lib/diario-caderno";
import { sem, type ConfigMencao, type ItemMencao } from "@/lib/diario-mencao";
import { chavePagina, idSecao, indiceDaPagina, indiceDaPosicao, montarPaginas, montarSecoes, posicaoDe, type Pagina } from "@/lib/diario/livro";
import { capitulosDoLivrao, resumirNovidadesNarrador, type RegistroLeitura } from "@/lib/diario/narrador";
import { marcarLeituraNarrador } from "./caderno-acoes";
import type { ContextoRico } from "@/components/descricao-rica/atomos";
import { corDaCapa, corValida, estiloDaCapa } from "@/lib/diario-capa";
import { ENTRE, avisar } from "./diario-partes";
import { definirCapaDiario } from "./actions";
import { BuscaCaderno, type Achado } from "./caderno-busca";
import { CtxLivro, FONTES, type AlvoFolha, type Citacao, type Livro } from "./livro/contexto";
import { letrasDaAgenda, rotuloSecao } from "./livro/conteudo";
import { CorDaCapa } from "./livro/cor-da-capa";
import { FolhaSolta, type Guardado } from "./livro/folha";
import { LivroAberto, type Aba, type Seta, type Virada } from "./livro/livro";
import { MEDIDAS_VAZIAS, Medidor, type Medidas } from "./livro/medidor";
import { PostIt } from "./livro/postit";
import "./caderno.css";

// A partir desta largura, o livro mostra duas páginas.
const LARGURA_DUAS = 860;
const TEMPO_SAIDA_MS = 520;
const MAX_FITAS = 4;

// Onde parei, o marcador e as páginas que abri (o lugar é a chave, não o número).
type Guardada = { chave: string; ultima: string | null; marcador: string | null; abertas: string[] };

const chaveEstado = (mesaId: string, meuId: string) => `rpgo:caderno:${mesaId}:${meuId}`;

function lerEstado(mesaId: string, meuId: string): Guardada | null {
  try {
    const v = JSON.parse(window.localStorage.getItem(chaveEstado(mesaId, meuId)) ?? "null") as Partial<Guardada> | null;
    if (!v) return null;
    const texto = (x: unknown) => (typeof x === "string" ? x : null);
    return {
      chave: texto(v.chave) ?? "capa",
      ultima: texto(v.ultima),
      marcador: texto(v.marcador),
      abertas: Array.isArray(v.abertas) ? v.abertas.filter((x): x is string => typeof x === "string") : [],
    };
  } catch {
    return null;
  }
}

function gravarEstado(mesaId: string, meuId: string, e: Guardada) {
  try {
    window.localStorage.setItem(chaveEstado(mesaId, meuId), JSON.stringify(e));
  } catch {
    /* sem storage: só não lembra onde parou */
  }
}

const reduzMovimento = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// O que ainda precisa acontecer quando o livro tiver a página (dado novo, medida nova).
type Pendente = { k: "pagina"; chave: string; fita: boolean } | { k: "nota"; id: string; secaoId: string };

export function Caderno({
  mesaId,
  meuId,
  ehNarrador = false,
  titulo,
  capaCor,
  dados,
  autores,
  fichas,
  notas,
  sessoes,
  calendario,
  contexto,
  cfg,
  somenteLeitura,
  atalho,
  pedidoPagina,
  pedidoSair,
  aoAbrirCompleta,
  aoVerNaWiki,
  aoPublicar,
  aoSalvou,
  aoSair,
}: {
  mesaId: string;
  meuId: string;
  ehNarrador?: boolean;
  // Quem escreve o caderno (nome na capa).
  titulo: string;
  // Cor da capa (#rrggbb) escolhida por quem escreve o caderno.
  capaCor: string;
  dados: DadosCaderno;
  autores: Record<string, string>;
  fichas: FichaDiarioDTO[];
  notas: NotaDiarioDTO[];
  sessoes: SessaoDiarioDTO[];
  calendario: CalendarioDiarioDTO | null;
  contexto: ContextoRico;
  cfg: ConfigMencao;
  somenteLeitura: boolean;
  // Ctrl+J abre a folha solta (desligado onde já há um atalho global).
  atalho: boolean;
  // Alguém de fora pediu uma página (link da wiki, menção na gaveta).
  pedidoPagina: { id: string; n: number } | null;
  // Quando muda, o caderno desce da tela e chama `aoSair`.
  pedidoSair: number;
  aoAbrirCompleta: (id: string) => void;
  aoVerNaWiki: (id: string) => void;
  aoPublicar: (id: string) => void;
  aoSalvou: () => void;
  aoSair: () => void;
}) {
  const router = useRouter();
  const palcoRef = useRef<HTMLDivElement>(null);
  const [tela, setTela] = useState<{ largura: number; altura: number } | null>(null);
  const [medidas, setMedidas] = useState<Medidas>(MEDIDAS_VAZIAS);
  const [chave, setChave] = useState("capa");
  const [ultima, setUltima] = useState<string | null>(null);
  const [marcador, setMarcador] = useState<string | null>(null);
  const [abertas, setAbertas] = useState<string[]>([]);
  const [fitas, setFitas] = useState<{ chave: string; rotulo: string }[]>([]);
  const [virada, setVirada] = useState<Virada | null>(null);
  const [pendente, setPendente] = useState<Pendente | null>(null);
  const [folha, setFolha] = useState<AlvoFolha | null>(null);
  const [saindo, setSaindo] = useState(false);
  const [pronto, setPronto] = useState(false);
  const [capituloAutorId, setCapituloAutorId] = useState(meuId);
  const autorDoLivro = ehNarrador ? capituloAutorId : meuId;
  const leituraCapitulo = somenteLeitura || autorDoLivro !== meuId;
  const camadaDoCapitulo = useMemo(
    () => (autorDoLivro === meuId ? dados.camada : (dados.camadasPorAutor?.[autorDoLivro] ?? {})),
    [autorDoLivro, meuId, dados.camada, dados.camadasPorAutor],
  );
  const dadosCapitulo = useMemo<DadosCaderno>(
    () => (autorDoLivro === meuId ? dados : { ...dados, camada: camadaDoCapitulo }),
    [autorDoLivro, meuId, dados, camadaDoCapitulo],
  );
  const tituloCapitulo = autorDoLivro === meuId ? titulo : (autores[autorDoLivro] ?? "Jogador");

  /* ─── O que há no caderno ──────────────────────────────── */

  const mapaFichas = useMemo(() => new Map(fichas.map((f) => [f.id, f])), [fichas]);
  const mapaSessoes = useMemo(() => new Map(sessoes.map((s) => [s.id, s])), [sessoes]);
  // No Livrão do Narrador, exibe o capítulo completo do jogador selecionado.
  const minhasNotas = useMemo(() => notas.filter((n) => n.autorId === autorDoLivro), [notas, autorDoLivro]);
  const mapaNotas = useMemo(() => new Map(minhasNotas.map((n) => [n.id, n])), [minhasNotas]);

  // A agenda: o que escrevi, o que citei, o que sei e o que abri.
  const entidades = useMemo(() => {
    const ids = new Set<string>(abertas);
    for (const f of fichas) if (f.autorId === autorDoLivro) ids.add(f.id);
    for (const id of Object.keys(camadaDoCapitulo)) ids.add(id);
    for (const texto of [...minhasNotas.map((n) => n.corpo), ...Object.values(camadaDoCapitulo)]) {
      for (const r of referenciasDeRica(texto)) if (r.tipo === "ficha") ids.add(r.id);
    }
    return [...ids].filter((id) => dados.paginas[id] && mapaFichas.has(id));
  }, [abertas, fichas, autorDoLivro, camadaDoCapitulo, dados.paginas, minhasNotas, mapaFichas]);

  const secoes = useMemo(
    () =>
      montarSecoes({
        pedacos: dados.pedacos,
        sessoes: sessoes.map((s) => ({
          id: s.id,
          numero: s.numero,
          iniciadaEm: s.iniciadaEm,
          ativa: s.ativa,
          pedacoId: dados.sessoes[s.id]?.pedacoId ?? null,
          ordem: dados.sessoes[s.id]?.ordem ?? null,
        })),
        notas: minhasNotas.map((n) => ({ id: n.id, sessaoId: n.sessaoId, pedacoId: dados.notas[n.id]?.pedacoId ?? null, criadaEm: n.criadaEm })),
        entidades: entidades.map((id) => ({ id, nome: mapaFichas.get(id)!.nome })),
      }),
    [dados.pedacos, dados.sessoes, dados.notas, sessoes, minhasNotas, entidades, mapaFichas],
  );
  const paginas = useMemo(
    () => montarPaginas(secoes, Object.fromEntries(Object.entries(medidas.fatias).map(([k, v]) => [k, v.length])), !leituraCapitulo),
    [secoes, medidas.fatias, leituraCapitulo],
  );

  /* ─── Medidas da folha ─────────────────────────────────── */

  useEffect(() => {
    const el = palcoRef.current;
    if (!el) return;
    const medir = () => {
      const largura = el.clientWidth;
      // Escondido numa aba: fica com a última medida.
      if (!largura) return;
      const altura = window.innerHeight;
      setTela((t) => (t && t.largura === largura && t.altura === altura ? t : { largura, altura }));
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    window.addEventListener("resize", medir);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", medir);
    };
  }, []);

  const duas = (tela?.largura ?? 0) >= LARGURA_DUAS;
  const pw = tela ? Math.max(240, Math.min(470, Math.floor(duas ? (tela.largura - 110) / 2 : tela.largura - 28))) : 0;
  const ph = tela ? Math.round(Math.min(pw * 1.42, Math.max(440, tela.altura - 220))) : 0;
  const linha = duas ? 28 : 26;
  // Margem vermelha + respiros: o mesmo que o CSS de `.cad-conteudo`.
  const util = { largura: pw - (duas ? 46 + 12 + 24 : 30 + 10 + 16), altura: Math.floor((ph - 48) / linha) * linha };

  /* ─── Onde estou ───────────────────────────────────────── */

  const achado = indiceDaPagina(paginas, chave);
  const indice = achado >= 0 ? achado : 1;
  const pos = posicaoDe(indice, duas);
  const ultimaPos = posicaoDe(paginas.length - 1, duas);
  const posFinal = virada ? virada.para : pos;
  const fechado = posFinal === 0;

  const rotuloDaPagina = useCallback(
    (p: Pagina | undefined): string => {
      if (!p) return "";
      if (p.k === "secao") return rotuloSecao({ dados, fichas: mapaFichas, sessoes: mapaSessoes }, p.secao);
      return p.k === "guarda" ? "Primeira página" : p.k === "escrever" ? "Escrever" : "Capa";
    },
    [dados, mapaFichas, mapaSessoes],
  );

  // A navegação lê o estado pela ref para não mudar a cada virada (o contexto das
  // páginas, e com ele a medição, não depende de onde estou).
  const nav = useRef({ paginas, pos, duas, chave, ultima, virada, rotuloDaPagina });
  useEffect(() => {
    nav.current = { paginas, pos, duas, chave, ultima, virada, rotuloDaPagina };
  });

  // `fita`: veio de um link, deixa uma fita onde estava. `direto`: sem a folha girar.
  const irPara = useCallback((alvo: string, fita = false, direto = false) => {
    const e = nav.current;
    if (e.virada) return;
    const i = indiceDaPagina(e.paginas, alvo);
    if (i < 0) return;
    const para = posicaoDe(i, e.duas);
    const destino = e.paginas[i].chave;
    if (fita && para !== e.pos && e.pos > 0) {
      const origem = e.paginas[indiceDaPagina(e.paginas, e.chave)];
      if (origem && origem.k !== "guarda") {
        setFitas((f) => [...f.slice(1 - MAX_FITAS), { chave: origem.chave, rotulo: e.rotuloDaPagina(origem) }]);
      }
    }
    // Ao fechar, lembra a página onde parou.
    if (para === 0 && e.pos > 0) setUltima(e.chave);
    if (para === e.pos || direto || reduzMovimento()) {
      e.chave = destino;
      e.pos = para;
      setChave(destino);
    } else {
      setVirada({ de: e.pos, para, chave: destino, id: Date.now() });
    }
  }, []);

  const irPosicao = useCallback(
    (alvo: number, direto = false) => {
      const e = nav.current;
      const p = Math.max(0, Math.min(posicaoDe(e.paginas.length - 1, e.duas), alvo));
      irPara(e.paginas[indiceDaPosicao(p, e.duas)].chave, false, direto);
    },
    [irPara],
  );

  // Da capa, "próxima" abre onde parou.
  const virar = useCallback(
    (dir: 1 | -1) => {
      const e = nav.current;
      if (e.pos === 0 && dir > 0) irPara(e.ultima && indiceDaPagina(e.paginas, e.ultima) > 0 ? e.ultima : "guarda");
      else irPosicao(e.pos + dir);
    },
    [irPara, irPosicao],
  );

  const terminarVirada = useCallback(() => {
    setVirada((v) => {
      if (v) setChave(v.chave);
      return null;
    });
  }, []);
  // Rede de segurança: se o navegador não disparar o fim da animação, termina assim mesmo.
  useEffect(() => {
    if (!virada) return;
    const t = window.setTimeout(terminarVirada, 1600);
    return () => window.clearTimeout(t);
  }, [virada, terminarVirada]);

  /* ─── Lembrar o lugar ──────────────────────────────────── */

  const ativa = sessoes.find((s) => s.ativa) ?? null;
  const iniciou = useRef(false);
  useEffect(() => {
    if (iniciou.current) return;
    const t = window.setTimeout(() => {
      iniciou.current = true;
      const g = lerEstado(mesaId, meuId);
      setChave(g?.chave ?? "capa");
      setUltima(g?.ultima ?? (ativa ? chavePagina(idSecao.sessao(ativa.id)) : null));
      setMarcador(g?.marcador ?? null);
      if (g?.abertas.length) setAbertas((a) => [...new Set([...a, ...g.abertas])]);
      setPronto(true);
    }, 0);
    return () => window.clearTimeout(t);
  }, [mesaId, meuId, ativa]);
  useEffect(() => {
    if (pronto) gravarEstado(mesaId, meuId, { chave, ultima, marcador, abertas });
  }, [pronto, mesaId, meuId, chave, ultima, marcador, abertas]);

  /* ─── Abrir coisas ─────────────────────────────────────── */

  const abrirPagina = useCallback(
    (id: string) => {
      if (!dados.paginas[id]) return avisar("Essa página não está no seu caderno.");
      setAbertas((a) => (a.includes(id) ? a : [...a, id]));
      setPendente({ k: "pagina", chave: chavePagina(idSecao.entidade(id)), fita: true });
    },
    [dados.paginas],
  );

  useEffect(() => {
    if (!pendente || !pronto || virada) return;
    const alvo =
      pendente.k === "pagina"
        ? indiceDaPagina(paginas, pendente.chave) >= 0
          ? pendente.chave
          : null
        : medidas.notas[pendente.id]?.secaoId === pendente.secaoId
          ? chavePagina(pendente.secaoId, medidas.notas[pendente.id].fatia)
          : null;
    if (!alvo) return;
    const t = window.setTimeout(() => {
      setPendente(null);
      irPara(alvo, pendente.k === "pagina" && pendente.fita);
    }, 60);
    return () => window.clearTimeout(t);
  }, [pendente, pronto, virada, paginas, medidas.notas, irPara]);

  const pedidoFeito = useRef(0);
  useEffect(() => {
    if (!pedidoPagina || !pronto || pedidoFeito.current === pedidoPagina.n) return;
    const t = window.setTimeout(() => {
      pedidoFeito.current = pedidoPagina.n;
      abrirPagina(pedidoPagina.id);
    }, 0);
    return () => window.clearTimeout(t);
  }, [pedidoPagina, pronto, abrirPagina]);

  const contextoDoLivro = useMemo<ContextoRico>(
    () => ({
      ...contexto,
      // A prévia aqui é o post-it.
      semDica: true,
      aoAbrirRef: (tipo: TipoRef, id: string) => {
        if (tipo === "ficha") return abrirPagina(id);
        if (tipo === "dia" || tipo === "evento") return router.push(`/calendario/${mesaId}`);
        if (tipo !== "sessao") return;
        const alvo = chavePagina(idSecao.sessao(id));
        if (indiceDaPagina(nav.current.paginas, alvo) < 0) return avisar("Essa sessão não tem anotações suas no caderno.");
        irPara(alvo, true);
      },
    }),
    [contexto, abrirPagina, router, mesaId, irPara],
  );

  const paginaDaNota = useCallback(
    (id: string) => {
      const m = medidas.notas[id];
      return m ? chavePagina(m.secaoId, m.fatia) : null;
    },
    [medidas.notas],
  );

  // "mencionado em": as minhas anotações e o que eu sei que citam cada página.
  const citacoes = useMemo(() => {
    const mapa = new Map<string, Citacao[]>();
    const citar = (texto: string, chaveDe: (fichaId: string) => string, rotulo: string) => {
      const linhas = textoPuroRico(texto).split("\n");
      for (const r of referenciasDeRica(texto)) {
        if (r.tipo !== "ficha") continue;
        const lista = mapa.get(r.id) ?? [];
        const chaveOrigem = chaveDe(r.id);
        if (lista.some((c) => c.chave === chaveOrigem)) continue;
        const nome = mapaFichas.get(r.id)?.nome ?? "";
        const trecho = (linhas.find((l) => nome && l.includes(nome)) ?? linhas[0] ?? "").trim();
        mapa.set(r.id, [...lista, { chave: chaveOrigem, rotulo, trecho: trecho.slice(0, 60) }]);
      }
    };
    const rotulos = new Map(secoes.map((s) => [s.id, rotuloSecao({ dados, fichas: mapaFichas, sessoes: mapaSessoes }, s)]));
    for (const n of minhasNotas) {
      const m = medidas.notas[n.id];
      if (m) citar(n.corpo, (id) => chavePagina(m.secaoId, medidas.mencoes[`${n.id}:${id}`] ?? m.fatia), rotulos.get(m.secaoId) ?? "");
    }
    for (const [id, texto] of Object.entries(dados.camada)) {
      const secaoId = idSecao.entidade(id);
      if (rotulos.has(secaoId)) citar(texto, () => chavePagina(secaoId), rotulos.get(secaoId)!);
    }
    return mapa;
  }, [minhasNotas, medidas.notas, medidas.mencoes, secoes, dados, mapaFichas, mapaSessoes]);

  const numeroDe = useCallback(
    (alvo: string) => {
      const i = indiceDaPagina(paginas, alvo);
      return i > 1 ? i - 1 : null;
    },
    [paginas],
  );

  const categorias = useMemo(() => new Map(dados.categorias.map((c) => [c.id, c])), [dados.categorias]);
  const categoriaDe = useCallback((id: string) => categorias.get(dados.paginas[id]?.categoriaId ?? "") ?? null, [categorias, dados.paginas]);

  const [leiturasLocais, setLeiturasLocais] = useState<RegistroLeitura[]>(() => dados.leiturasNarrador ?? []);
  const resumoNarrador = useMemo(
    () =>
      dados.mudancasNarrador
        ? resumirNovidadesNarrador(meuId, dados.mudancasNarrador, leiturasLocais, autores)
        : null,
    [dados.mudancasNarrador, meuId, leiturasLocais, autores],
  );
  const naoLidos = useMemo(() => resumoNarrador?.naoLidos ?? new Set<string>(), [resumoNarrador]);

  const marcarLido = useCallback(
    (alvoTipo: "ficha" | "nota" | "camada" | "caderno", alvoId: string) => {
      const agora = new Date().toISOString();
      setLeiturasLocais((prev) => [
        ...prev.filter((l) => !(l.alvoTipo === alvoTipo && l.alvoId === alvoId)),
        { alvoTipo, alvoId, lidoEm: agora },
      ]);
      void marcarLeituraNarrador(mesaId, alvoTipo, alvoId);
    },
    [mesaId],
  );

  const capitulos = useMemo(
    () =>
      ehNarrador && resumoNarrador
        ? capitulosDoLivrao(meuId, autores, notas, resumoNarrador.porAutor)
        : [],
    [ehNarrador, resumoNarrador, meuId, autores, notas],
  );

  const livro = useMemo<Livro>(
    () => ({
      meuId,
      dono: tituloCapitulo,
      somenteLeitura: leituraCapitulo,
      dados: dadosCapitulo,
      fichas: mapaFichas,
      notas: mapaNotas,
      sessoes: mapaSessoes,
      autores,
      calendario,
      contexto: contextoDoLivro,
      secoes,
      naoLidos,
      numeroDe,
      categoriaDe,
      citacoes,
      irPara,
      abrirPagina,
      escrever: setFolha,
      verNaWiki: aoVerNaWiki,
      abrirCompleta: aoAbrirCompleta,
      publicar: aoPublicar,
    }),
    [meuId, tituloCapitulo, leituraCapitulo, dadosCapitulo, mapaFichas, mapaNotas, mapaSessoes, autores, calendario, contextoDoLivro, secoes, naoLidos, numeroDe, categoriaDe, citacoes, irPara, abrirPagina, aoVerNaWiki, aoAbrirCompleta, aoPublicar],
  );

  /* ─── Abas, fitas e marcador ───────────────────────────── */

  const abas = useMemo(() => {
    const out: Aba[] = [];
    const aba = (id: string, rotulo: string, nome: string, cor: string, alvo: string, mini?: boolean) => {
      const i = indiceDaPagina(paginas, alvo);
      if (i >= 0) out.push({ id, rotulo, titulo: nome, cor, chave: alvo, indice: i, mini });
    };
    const sep = dados.separador;
    let soltas = false;
    for (const s of secoes) {
      if (s.k === "pedaco") {
        const p = dados.pedacos.find((x) => x.id === s.pedacoId);
        aba(s.id, `${sep.singular} ${s.numero}`, p?.titulo ?? "", p?.cor ?? "#7a5a3a", chavePagina(s.id));
      } else if (!soltas && (s.k === "entre" || (s.k === "sessao" && !s.pedacoId))) {
        soltas = true;
        aba("soltas", "Sessões", "Sessões", "#7a6a52", chavePagina(s.id));
      } else if (s.k === "agenda") {
        aba("agenda", "Agenda", "Agenda", "#6b5b45", chavePagina(s.id));
        for (const x of letrasDaAgenda({ fichas: mapaFichas, secoes })) aba(`l-${x.letra}`, x.letra, `Agenda: ${x.letra}`, "#8b7a5e", x.chave, true);
      } else if (s.k === "indice") aba("indice", "Índice", "Índice", "#4a4a4a", chavePagina(s.id));
    }
    aba("escrever", "✎", "Escrever", "#2f4f6f", "escrever", true);
    return out;
  }, [paginas, secoes, dados.pedacos, dados.separador, mapaFichas]);

  const iMarcador = marcador ? indiceDaPagina(paginas, marcador) : -1;
  const marcadorAqui = iMarcador >= 0 && posicaoDe(iMarcador, duas) === pos;
  function marcar() {
    if (marcadorAqui) setMarcador(null);
    else if (marcador && iMarcador >= 0) irPara(marcador, true);
    else setMarcador(chave);
  }

  function voltarFita(j: number) {
    const f = fitas[j];
    if (!f || virada) return;
    setFitas((fs) => fs.slice(0, j));
    irPara(f.chave);
  }

  /* ─── Folhear rápido ───────────────────────────────────── */

  // Segurar uma seta: depois de um instante, passa as páginas em sequência.
  const seguro = useRef<{ espera: number; passo: number; rapido: boolean } | null>(null);
  const soltarSeta = useCallback(() => {
    const s = seguro.current;
    if (!s) return;
    window.clearTimeout(s.espera);
    window.clearInterval(s.passo);
    // O clique que vem depois de um folheio não vira outra página.
    window.setTimeout(() => (seguro.current = null), 0);
  }, []);
  useEffect(() => soltarSeta, [soltarSeta]);
  // Os mesmos eventos para toda seta; o lado vem de `data-dir`.
  const segurarSeta = useCallback(
    (e: ReactPointerEvent<HTMLButtonElement>) => {
      const dir = Number(e.currentTarget.dataset.dir);
      soltarSeta();
      const s = { espera: 0, passo: 0, rapido: false };
      seguro.current = s;
      const passar = () => irPosicao(Math.max(1, nav.current.pos + dir), true);
      s.espera = window.setTimeout(() => {
        s.rapido = true;
        passar();
        s.passo = window.setInterval(passar, 110);
      }, 450);
    },
    [soltarSeta, irPosicao],
  );
  const clicarSeta = useCallback(
    (e: ReactMouseEvent<HTMLButtonElement>) => {
      if (!seguro.current?.rapido) virar(e.currentTarget.dataset.dir === "1" ? 1 : -1);
    },
    [virar],
  );
  const seta: Seta = {
    onPointerDown: segurarSeta,
    onPointerUp: soltarSeta,
    onPointerLeave: soltarSeta,
    onPointerCancel: soltarSeta,
    onClick: clicarSeta,
  };

  const escreverAgora = useCallback(() => {
    if (!somenteLeitura) setFolha({ k: "nota", notaId: null, destino: ativa?.id ?? ENTRE });
  }, [somenteLeitura, ativa]);

  // Teclado: setas viram (segurar folheia), PageUp/PageDown pulam 10, Ctrl+J escreve.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      // Caderno escondido (outra aba da ficha) ou folha solta aberta: nada.
      if (!palcoRef.current?.offsetParent || folha) return;
      if (atalho && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        return escreverAgora();
      }
      const alvo = e.target as HTMLElement | null;
      const emRange = alvo?.matches?.('input[type="range"]');
      if (!emRange && alvo?.closest?.("input, textarea, select, [contenteditable=true]")) return;
      const aberto = nav.current.pos > 0;
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        const dir = e.key === "ArrowRight" ? 1 : -1;
        if (e.repeat && aberto) irPosicao(Math.max(1, nav.current.pos + dir), true);
        else virar(dir);
      } else if (aberto && (e.key === "PageDown" || e.key === "PageUp")) {
        e.preventDefault();
        irPosicao(Math.max(1, nav.current.pos + (e.key === "PageDown" ? 10 : -10)), true);
      } else if (aberto && (e.key === "Home" || e.key === "End")) {
        e.preventDefault();
        irPosicao(e.key === "Home" ? 1 : Number.MAX_SAFE_INTEGER, true);
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [folha, atalho, escreverAgora, virar, irPosicao]);

  // Arrastar com o dedo vira a página.
  const toque = useRef<{ x: number; y: number; id: number } | null>(null);
  function aoPressionar(e: ReactPointerEvent) {
    if (e.pointerType !== "mouse") toque.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  }
  function aoSoltar(e: ReactPointerEvent) {
    const t = toque.current;
    toque.current = null;
    if (!t || t.id !== e.pointerId || fechado) return;
    const dx = e.clientX - t.x;
    if (Math.abs(dx) > pw * 0.2 && Math.abs(dx) > Math.abs(e.clientY - t.y)) virar(dx < 0 ? 1 : -1);
  }

  /* ─── Sair do caderno e cor da capa ────────────────────── */

  const pedidoAnterior = useRef(pedidoSair);
  useEffect(() => {
    if (pedidoAnterior.current === pedidoSair) return;
    pedidoAnterior.current = pedidoSair;
    const parado = reduzMovimento();
    const t = window.setTimeout(() => {
      if (parado) return aoSair();
      setSaindo(true);
      window.setTimeout(aoSair, TEMPO_SAIDA_MS);
    }, 0);
    return () => window.clearTimeout(t);
  }, [pedidoSair, aoSair]);

  // A cor escolhida aparece na hora; o servidor recebe depois. Falhou: volta à de antes.
  const [corLocal, setCorLocal] = useState<string | null>(null);
  const cor = autorDoLivro === meuId ? (corLocal ?? capaCor) : (dados.capasPorAutor?.[autorDoLivro] ?? corDaCapa(null));
  const timerCor = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timerCor.current), []);
  function escolherCor(nova: string, esperar = 0) {
    if (somenteLeitura || !corValida(nova)) return;
    setCorLocal(nova);
    window.clearTimeout(timerCor.current);
    timerCor.current = window.setTimeout(async () => {
      try {
        exigir(await definirCapaDiario(mesaId, nova));
      } catch (e) {
        setCorLocal(null);
        avisar(e instanceof Error ? e.message : "Falha ao salvar a cor da capa.");
      }
    }, esperar);
  }

  /* ─── Busca ────────────────────────────────────────────── */

  // O `@` e a busca só oferecem o que está no meu caderno ou na wiki.
  const cfgDoLivro = useMemo(() => ({ ...cfg, entidades: cfg.entidades.filter((e) => dados.paginas[e.id]) }), [cfg, dados.paginas]);
  const contagem = useMemo(() => {
    const c: Record<string, number> = {};
    for (const n of minhasNotas) for (const r of referenciasDeRica(n.corpo)) if (r.tipo === "ficha") c[r.id] = (c[r.id] ?? 0) + 1;
    return c;
  }, [minhasNotas]);

  const trechos = useCallback(
    (q: string): Achado[] => {
      const alvo = sem(q);
      if (alvo.length < 3) return [];
      const textos = [
        ...minhasNotas.map((n) => ({ texto: `${n.titulo ?? ""} ${textoPuroRico(n.corpo)}`, chave: paginaDaNota(n.id) })),
        ...Object.entries(dados.camada).map(([id, t]) => ({ texto: textoPuroRico(t), chave: chavePagina(idSecao.entidade(id)) })),
      ];
      const out: Achado[] = [];
      for (const t of textos) {
        const puro = t.texto.replace(/\s+/g, " ").trim();
        const j = sem(puro).indexOf(alvo);
        const i = t.chave ? indiceDaPagina(paginas, t.chave) : -1;
        if (j < 0 || i < 0) continue;
        out.push({ chave: t.chave!, texto: `…${puro.slice(Math.max(0, j - 20), j + 50)}…`, onde: rotuloDaPagina(paginas[i]), numero: i - 1 });
        if (out.length === 6) break;
      }
      return out;
    },
    [minhasNotas, dados.camada, paginaDaNota, paginas, rotuloDaPagina],
  );

  function irParaTempo(item: ItemMencao) {
    if (item.ref.tipo === "sessao") {
      const alvo = chavePagina(idSecao.sessao(item.ref.id));
      if (indiceDaPagina(paginas, alvo) < 0) return avisar("Essa sessão não tem anotações suas no caderno.");
      return irPara(alvo, true);
    }
    const dia = item.ref.tipo === "evento" ? cfg.eventos.find((e) => e.id === item.ref.id)?.dataDias : Number(item.ref.id);
    const alvo = minhasNotas.filter((n) => n.diaJogo === dia).map((n) => paginaDaNota(n.id)).find(Boolean);
    if (!alvo) return avisar(`Você não anotou nada em ${item.detalhe ?? item.rotulo}.`);
    irPara(alvo, true);
  }

  /* ─── Desenho ──────────────────────────────────────────── */

  function guardado(g: Guardado) {
    setFolha(null);
    aoSalvou();
    if (g.k === "nota") setPendente({ k: "nota", id: g.id, secaoId: g.secaoId });
  }

  const estilo = {
    ...estiloDaCapa(cor),
    "--util": `${util.altura}px`,
    "--ph": `${ph}px`,
  } as CSSProperties;

  return (
    <CtxLivro.Provider value={livro}>
      <div className={`caderno ${FONTES}${duas ? "" : " caderno--uma"}`} style={estilo}>
        <div className="cad-topo">
          <BuscaCaderno
            mesaId={mesaId}
            cfg={cfgDoLivro}
            contagem={contagem}
            podeCriar={!somenteLeitura}
            trechos={trechos}
            aoAbrirPagina={abrirPagina}
            aoIrTempo={irParaTempo}
            aoIr={(alvo) => irPara(alvo, true)}
            aoCriou={(id) => {
              aoSalvou();
              setAbertas((a) => (a.includes(id) ? a : [...a, id]));
              setPendente({ k: "pagina", chave: chavePagina(idSecao.entidade(id)), fita: true });
            }}
          />
          {!somenteLeitura && (
            <button type="button" className="cad-btn" onClick={escreverAgora} title={atalho ? "Escrever (Ctrl+J)" : "Escrever"}>
              <i className="fas fa-pen" /> Escrever
            </button>
          )}
        </div>

        {tela && <Medidor largura={util.largura} altura={util.altura} linha={linha} aoMedir={setMedidas} />}

        <div className={`cad-cena ${saindo ? "cad-cena--desce" : "cad-cena--sobe"}`}>
          <div className="cad-palco" ref={palcoRef} onPointerDown={aoPressionar} onPointerUp={aoSoltar} onPointerCancel={() => (toque.current = null)}>
            {tela && (
              <LivroAberto
                paginas={paginas}
                duas={duas}
                pw={pw}
                ph={ph}
                indice={indice}
                pos={pos}
                virada={virada}
                fechado={fechado}
                abas={abas}
                fitas={fitas}
                marcador={{ aqui: marcadorAqui, rotulo: iMarcador >= 0 ? rotuloDaPagina(paginas[iMarcador]) : null }}
                ultimaPos={ultimaPos}
                pecas={{
                  fatias: medidas.fatias,
                  aoAbrir: () => virar(1),
                  aoEscrever: escreverAgora,
                  ondeEscreve: ativa ? `${rotuloSessao(ativa)} · ao vivo` : "Entre sessões",
                }}
                aoTerminar={terminarVirada}
                aoIr={(alvo) => irPara(alvo)}
                aoVoltarFita={voltarFita}
                aoMarcar={marcar}
                seta={seta}
              />
            )}
          </div>

          {!fechado && (
            <div className="cad-regua">
              <button type="button" className="cad-seta" aria-label="Página anterior" data-dir="-1" {...seta}>
                <i className="fas fa-chevron-left" />
              </button>
              <input
                type="range"
                min={1}
                max={ultimaPos}
                value={Math.max(1, posFinal)}
                onChange={(e) => irPosicao(Number(e.target.value), true)}
                aria-label="Folhear o caderno"
                aria-valuetext={`Página ${Math.max(1, indice - 1)} de ${paginas.length - 2}`}
              />
              <button type="button" className="cad-seta" aria-label="Próxima página" disabled={posFinal >= ultimaPos} data-dir="1" {...seta}>
                <i className="fas fa-chevron-right" />
              </button>
              <button type="button" className="cad-btn" onClick={() => irPara("capa")}>
                <i className="fas fa-book" /> Fechar
              </button>
            </div>
          )}

          {!leituraCapitulo && <CorDaCapa cor={cor} aoEscolher={escolherCor} />}
          {ehNarrador && capitulos.length > 1 && (
            <nav className="cad-livrao-caps" aria-label="Capítulos do Livrão do Narrador">
              {capitulos.map((cap) => {
                const corCap = cap.userId === meuId ? (corLocal ?? capaCor) : (dados.capasPorAutor?.[cap.userId] ?? corDaCapa(null));
                return (
                  <button
                    key={cap.userId}
                    type="button"
                    className={`cad-livrao-cap${cap.userId === autorDoLivro ? " is-ativo" : ""}`}
                    onClick={() => setCapituloAutorId(cap.userId)}
                  >
                    <span
                      style={{ width: 9, height: 9, borderRadius: "50%", background: corCap, border: "1px solid rgba(0,0,0,0.25)", flex: "none" }}
                      aria-hidden
                    />
                    <span>{cap.nome}</span>
                    <small>({cap.notas})</small>
                    {cap.novidades > 0 && (
                      <span className="cad-novidade-ponto" title={`${cap.novidades} novidade(s)`} />
                    )}
                  </button>
                );
              })}
            </nav>
          )}
          {resumoNarrador && resumoNarrador.postits.length > 0 && (
            <aside className="cad-postits-narrador" aria-label="Novidades dos jogadores">
              {resumoNarrador.postits.map((p) => (
                <button
                  key={p.autorId}
                  type="button"
                  className="cad-postit-narrador"
                  title="Clique para abrir o capítulo do jogador e marcar como lida"
                  onClick={() => {
                    setCapituloAutorId(p.autorId);
                    const { alvoTipo, alvoId } = p.primeiroAlvo;
                    if (alvoTipo === "ficha") abrirPagina(alvoId);
                    else irPara("indice");
                    if (alvoTipo === "ficha" || alvoTipo === "nota" || alvoTipo === "camada") {
                      marcarLido(alvoTipo, alvoId);
                    }
                  }}
                >
                  <b>{p.nome}</b>
                  <span>
                    {p.total} {p.total === 1 ? "novidade" : "novidades"}
                  </span>
                </button>
              ))}
            </aside>
          )}
        </div>

        <PostIt raiz={palcoRef} />
        {folha && (
          <FolhaSolta
            key={JSON.stringify(folha)}
            mesaId={mesaId}
            alvo={folha}
            cfg={cfgDoLivro}
            aoFechar={() => setFolha(null)}
            aoGuardar={guardado}
          />
        )}
      </div>
    </CtxLivro.Provider>
  );
}
