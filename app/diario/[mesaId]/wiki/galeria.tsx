"use client";

// A vista principal da wiki: as páginas em cartões, por categoria, com filtros
// pelos campos do modelo e coleções (filtros salvos com nome).

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { textoPuroRico } from "@/lib/descricao-rica";
import { contagens, filtrar, indexar, type Filtros } from "@/lib/diario/colecoes";
import type { Campo } from "@/lib/diario/modelos";
import type { CategoriaDTO, PaginaDTO } from "@/lib/diario/paginas";
import { apagarColecaoWiki, criarPaginaWiki, salvarColecaoWiki } from "./actions";
import { capaDe, useWiki } from "./contexto";
import { Quadro, SeloVisibilidade } from "./partes";

const filtraveis = (c: CategoriaDTO | null) => (c?.campos ?? []).filter((f) => f.tipo === "lista" || f.tipo === "pagina");
const chaveFiltros = (f: Filtros) =>
  JSON.stringify(
    Object.entries(f)
      .filter(([, v]) => v.length)
      .map(([k, v]) => [k, [...v].sort()])
      .sort(),
  );

export function Galeria() {
  const { mesaId, categorias, paginas, relacoes, colecoes, acesso, acao, abrir, pagina, editarModelo } = useWiki();
  const pathname = usePathname();
  const busca = useSearchParams();
  const catId = busca.get("categoria");
  const cat = categorias.find((c) => c.id === catId) ?? null;

  const [filtros, setFiltros] = useState<Filtros>({});
  const [painel, setPainel] = useState(false);
  const [criando, setCriando] = useState(false);

  // Trocar de categoria limpa os filtros (eles são campos de uma categoria).
  const escolherCategoria = (id: string | null, f: Filtros = {}) => {
    setFiltros(f);
    setPainel(false);
    const q = new URLSearchParams(busca.toString());
    if (id) q.set("categoria", id);
    else q.delete("categoria");
    window.history.replaceState(null, "", q.toString() ? `${pathname}?${q}` : pathname);
  };

  const indice = useMemo(() => indexar(paginas.map(paraFiltro), cat?.campos ?? [], relacoes), [paginas, cat, relacoes]);
  const lista = useMemo(() => filtrar(paginas.map(paraFiltro), indice, filtros, cat?.id ?? null), [paginas, indice, filtros, cat]);
  const visiveis = new Set(lista.map((p) => p.id));
  const porCategoria = (id: string) => paginas.filter((p) => p.categoriaId === id).length;
  const semCategoria = paginas.filter((p) => !p.categoriaId || !categorias.some((c) => c.id === p.categoriaId));

  const grupos = categorias
    .filter((c) => !cat || c.id === cat.id)
    .map((c) => ({ c, ps: paginas.filter((p) => p.categoriaId === c.id && visiveis.has(p.id)) }))
    .filter((g) => g.ps.length > 0 || g.c.id === cat?.id);

  const ativos = Object.entries(filtros).filter(([, v]) => v.length > 0);
  const colecaoAtual = colecoes.find((c) => c.categoriaId === cat?.id && chaveFiltros(c.filtros) === chaveFiltros(filtros));
  const alternar = (campo: string, v: string) =>
    setFiltros((m) => {
      const atual = m[campo] ?? [];
      return { ...m, [campo]: atual.includes(v) ? atual.filter((x) => x !== v) : [...atual, v] };
    });
  const campoDe = (id: string) => cat?.campos.find((f) => f.id === id);
  const rotulo = (f: Campo | undefined, v: string) => (f?.tipo === "pagina" ? (pagina(v)?.nome ?? "página fechada") : v);

  return (
    <div className="wv-paginas">
      {colecoes.length > 0 && (
        <div className="wv-colecoes">
          <span className="wv-rotulo" title="Uma coleção é um filtro salvo com nome">
            Coleções
          </span>
          {colecoes.map((c) => (
            <span key={c.id} className={`wv-colecao${colecaoAtual?.id === c.id ? " on" : ""}`}>
              <button type="button" onClick={() => escolherCategoria(c.categoriaId, structuredClone(c.filtros))}>
                <i className="fas fa-bookmark" /> {c.nome}
              </button>
              {(c.autorId === acesso.userId || acesso.narrador) && (
                <button
                  type="button"
                  className="wv-colecao-x"
                  onClick={() => void acao(apagarColecaoWiki(mesaId, c.id))}
                  aria-label={`Apagar coleção ${c.nome}`}
                  title="Apagar coleção"
                >
                  ×
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      <div className="wv-filtros">
        <button type="button" aria-pressed={!cat} onClick={() => escolherCategoria(null)}>
          Tudo <small>{paginas.length}</small>
        </button>
        {categorias.map((c) => (
          <button key={c.id} type="button" aria-pressed={cat?.id === c.id} onClick={() => escolherCategoria(c.id)} style={{ ["--cor" as string]: c.cor }}>
            <i className={`fas ${c.icone}`} /> {c.plural} <small>{porCategoria(c.id)}</small>
          </button>
        ))}
        <button type="button" className="wv-filtro-mais" onClick={() => editarModelo(null)}>
          <i className="fas fa-plus" /> Categoria
        </button>
        <span className="wv-espaco" />
        {cat && (
          <button type="button" className="wv-btn" onClick={() => editarModelo(cat.id)}>
            <i className="fas fa-sliders" /> Modelo
          </button>
        )}
        <button type="button" className="wv-btn wv-btn--primario" onClick={() => setCriando(true)}>
          <i className="fas fa-plus" /> Nova página
        </button>
      </div>

      {cat && filtraveis(cat).length > 0 && (
        <FiltrosAtivos
          cat={cat}
          ativos={ativos}
          total={lista.length}
          painel={painel}
          setPainel={setPainel}
          colecaoAtual={colecaoAtual?.nome ?? null}
          campoDe={campoDe}
          rotulo={rotulo}
          alternar={alternar}
          limpar={() => setFiltros({})}
          salvar={async (nome) => !!(await acao(salvarColecaoWiki(mesaId, { nome, categoriaId: cat.id, filtros })))}
        >
          <PainelFiltros cat={cat} filtros={filtros} alternar={alternar} />
        </FiltrosAtivos>
      )}

      {criando && (
        <NovaPagina
          categoriaInicial={cat?.id ?? categorias[0]?.id ?? ""}
          aoFechar={() => setCriando(false)}
          aoCriar={async (nome, categoriaId) => {
            const r = await acao(criarPaginaWiki(mesaId, { nome, categoriaId }));
            if (!r) return;
            setCriando(false);
            abrir(r.id);
          }}
        />
      )}

      {paginas.length === 0 && <p className="wv-vazio">A wiki ainda está vazia. Crie a primeira página com “Nova página”.</p>}

      {grupos.map(({ c, ps }) => (
        <section key={c.id} className="wv-grupo">
          <h2 style={{ color: c.cor }}>
            <i className={`fas ${c.icone}`} /> {c.plural}
            {!c.deFabrica && <span className="wv-selo-mesa">criada pela mesa</span>}
          </h2>
          <div className="wv-cartoes">
            {ps.map((p) => (
              <Cartao key={p.id} p={p} c={c} />
            ))}
            {ps.length === 0 && <p className="wv-vazio">{ativos.length ? "Nenhuma página com esses filtros." : `Nenhuma página de ${c.nome} ainda.`}</p>}
          </div>
        </section>
      ))}

      {!cat && semCategoria.length > 0 && (
        <section className="wv-grupo">
          <h2>
            <i className="fas fa-file" /> Sem categoria
          </h2>
          <div className="wv-cartoes">
            {semCategoria.map((p) => (
              <Cartao key={p.id} p={p} c={null} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

const paraFiltro = (p: PaginaDTO) => ({ ...p, categoria: p.categoriaId });

function Cartao({ p, c }: { p: PaginaDTO; c: CategoriaDTO | null }) {
  const { abrir, categoria } = useWiki();
  const cc = c ?? categoria(p.categoriaId);
  // Etiquetas rápidas: os valores das listas sem condição (facção, raça…).
  const etiquetas = cc.campos
    .filter((f) => f.tipo === "lista" && !f.condicao)
    .flatMap((f) => {
      const v = p.valores[f.id];
      return v === undefined ? [] : Array.isArray(v) ? v : [String(v)];
    })
    .slice(0, 3);
  const resumo = textoPuroRico(p.resumo).replace(/\s+/g, " ").trim();
  return (
    <a
      href={`?pagina=${p.id}`}
      className={`wv-cartao${p.visibilidade === "oculta" ? " wv-cartao--oculto" : ""}`}
      onClick={(e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey) return;
        e.preventDefault();
        abrir(p.id);
      }}
    >
      <span className="wv-cartao-foto">
        <Quadro img={capaDe(p)} icone={cc.icone} cor={cc.cor} />
        {p.retratos.length > 1 && (
          <span className="wv-cartao-qtd">
            <i className="fas fa-images" /> {p.retratos.length}
          </span>
        )}
        <SeloVisibilidade p={p} />
      </span>
      <span className="wv-cartao-txt">
        <b>{p.nome}</b>
        <small style={{ color: cc.cor }}>
          <i className={`fas ${cc.icone}`} /> {cc.nome}
        </small>
        {etiquetas.length > 0 && (
          <span className="wv-cartao-etiquetas">
            {etiquetas.map((e) => (
              <span key={e}>{e}</span>
            ))}
          </span>
        )}
        <span className="wv-cartao-resumo">{resumo || "Em branco"}</span>
      </span>
    </a>
  );
}

function FiltrosAtivos({
  cat,
  ativos,
  total,
  painel,
  setPainel,
  colecaoAtual,
  campoDe,
  rotulo,
  alternar,
  limpar,
  salvar,
  children,
}: {
  cat: CategoriaDTO;
  ativos: [string, string[]][];
  total: number;
  painel: boolean;
  setPainel: (v: boolean | ((x: boolean) => boolean)) => void;
  colecaoAtual: string | null;
  campoDe: (id: string) => Campo | undefined;
  rotulo: (f: Campo | undefined, v: string) => string;
  alternar: (campo: string, v: string) => void;
  limpar: () => void;
  salvar: (nome: string) => Promise<boolean>;
  children: React.ReactNode;
}) {
  const [nomeColecao, setNomeColecao] = useState<string | null>(null);
  const painelRef = useRef<HTMLDivElement>(null);

  // Esc e clique fora fecham o painel.
  useEffect(() => {
    if (!painel) return;
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && setPainel(false);
    const fora = (e: MouseEvent) => {
      const alvo = e.target as HTMLElement;
      if (painelRef.current && !painelRef.current.contains(alvo) && !alvo.closest(".wv-filtrar-btn")) setPainel(false);
    };
    window.addEventListener("keydown", tecla);
    window.addEventListener("mousedown", fora);
    return () => {
      window.removeEventListener("keydown", tecla);
      window.removeEventListener("mousedown", fora);
    };
  }, [painel, setPainel]);

  const n = ativos.reduce((s, [, v]) => s + v.length, 0);
  const botaoSalvar =
    nomeColecao === null ? (
      ativos.length > 0 &&
      !colecaoAtual && (
        <button type="button" className="wv-btn wv-btn--fino wv-btn--destaque" onClick={() => setNomeColecao("")}>
          <i className="fas fa-bookmark" /> Salvar como coleção
        </button>
      )
    ) : (
      <form
        className="wv-salvar-colecao"
        onSubmit={async (e) => {
          e.preventDefault();
          if (nomeColecao.trim() && (await salvar(nomeColecao.trim()))) {
            setNomeColecao(null);
            setPainel(false);
          }
        }}
      >
        <input autoFocus maxLength={40} value={nomeColecao} onChange={(e) => setNomeColecao(e.target.value)} placeholder="Nome da coleção (ex.: Marinha)" aria-label="Nome da coleção" />
        <button type="submit" className="wv-btn wv-btn--primario wv-btn--fino" disabled={!nomeColecao.trim()}>
          Salvar
        </button>
        <button type="button" className="wv-btn wv-btn--fino" onClick={() => setNomeColecao(null)}>
          Cancelar
        </button>
      </form>
    );

  return (
    <div className="wv-ativos" style={{ ["--cor" as string]: cat.cor }}>
      <button type="button" className={`wv-btn wv-btn--fino wv-filtrar-btn${painel ? " on" : ""}`} aria-expanded={painel} onClick={() => setPainel((v) => !v)}>
        <i className="fas fa-filter" /> Filtrar {cat.plural.toLowerCase()}
        {n > 0 && <b className="wv-filtrar-n">{n}</b>}
        <i className={`fas fa-chevron-${painel ? "up" : "down"}`} />
      </button>
      {colecaoAtual && (
        <span className="wv-ativo-colecao">
          <i className="fas fa-bookmark" /> {colecaoAtual}
        </span>
      )}
      {ativos.flatMap(([campoId, vs]) =>
        vs.map((v) => (
          <span key={`${campoId}-${v}`} className="wv-chip">
            <small>{campoDe(campoId)?.nome ?? campoId}:</small> {rotulo(campoDe(campoId), v)}
            <button type="button" onClick={() => alternar(campoId, v)} aria-label={`Tirar filtro ${v}`}>
              ×
            </button>
          </span>
        )),
      )}
      {ativos.length > 0 && (
        <button type="button" className="wv-btn-texto" onClick={limpar}>
          limpar
        </button>
      )}
      <span className="wv-ativos-n">
        {total} {total === 1 ? "página" : "páginas"}
      </span>
      {!painel && botaoSalvar}
      {painel && (
        <div className="wv-painel" ref={painelRef} role="dialog" aria-label={`Filtrar ${cat.plural}`}>
          <div className="wv-painel-cab">
            <b>Filtrar {cat.plural.toLowerCase()}</b>
            <button type="button" className="wv-rel-x" style={{ opacity: 1 }} onClick={() => setPainel(false)} aria-label="Fechar filtros">
              ×
            </button>
          </div>
          {children}
          <div className="wv-painel-pe">
            <span>
              {total} {total === 1 ? "página" : "páginas"}
            </span>
            <span className="wv-espaco" />
            {botaoSalvar}
            <button type="button" className="wv-btn wv-btn--fino" onClick={() => setPainel(false)}>
              Pronto
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// As opções de cada campo filtrável, com quantas páginas cada uma daria.
function PainelFiltros({ cat, filtros, alternar }: { cat: CategoriaDTO; filtros: Filtros; alternar: (campo: string, v: string) => void }) {
  const { paginas, relacoes, pagina } = useWiki();
  const daCategoria = useMemo(() => paginas.filter((p) => p.categoriaId === cat.id).map(paraFiltro), [paginas, cat.id]);
  const indice = useMemo(() => indexar(daCategoria, cat.campos, relacoes), [daCategoria, cat.campos, relacoes]);
  const campos = filtraveis(cat);
  const blocos = campos.map((f) => {
    const conta = contagens(daCategoria, indice, filtros, f.id);
    const marcados = filtros[f.id] ?? [];
    const base = f.tipo === "lista" ? (f.opcoes ?? []) : [...conta.keys()].filter((id) => pagina(id));
    const ops = base.filter((v) => marcados.includes(v) || (conta.get(v) ?? 0) > 0);
    if (ops.length === 0) return null;
    return (
      <div key={f.id} className="wv-filtro-campo">
        <span>{f.nome}</span>
        <div>
          {ops.map((v) => {
            const on = marcados.includes(v);
            return (
              <button key={v} type="button" className={`wv-chip wv-chip--opcao${on ? " on" : ""}`} aria-pressed={on} onClick={() => alternar(f.id, v)}>
                {f.tipo === "pagina" ? pagina(v)?.nome : v} <small>{conta.get(v) ?? 0}</small>
              </button>
            );
          })}
        </div>
      </div>
    );
  });
  return blocos.some(Boolean) ? <>{blocos}</> : <p className="wv-vazio">Nenhuma página de {cat.nome} tem esses campos preenchidos ainda.</p>;
}

function NovaPagina({ categoriaInicial, aoFechar, aoCriar }: { categoriaInicial: string; aoFechar: () => void; aoCriar: (nome: string, cat: string) => Promise<void> }) {
  const { categorias } = useWiki();
  const [nome, setNome] = useState("");
  const [cat, setCat] = useState(categoriaInicial);
  const [enviando, setEnviando] = useState(false);
  return (
    <form
      className="wv-criar"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!nome.trim() || !cat) return;
        setEnviando(true);
        await aoCriar(nome.trim(), cat);
        setEnviando(false);
      }}
    >
      <input autoFocus maxLength={80} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome da página" aria-label="Nome" />
      <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Categoria">
        {categorias.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nome}
          </option>
        ))}
      </select>
      <button type="button" className="wv-btn" onClick={aoFechar}>
        Cancelar
      </button>
      <button type="submit" className="wv-btn wv-btn--primario" disabled={!nome.trim() || enviando}>
        {enviando ? "Criando…" : "Criar"}
      </button>
      <small>Nasce pública, com os campos do modelo de {categorias.find((x) => x.id === cat)?.nome}. Se a mesa já tem uma página com esse nome, ela abre.</small>
    </form>
  );
}
