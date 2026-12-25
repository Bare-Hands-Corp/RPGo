"use client";

// O que está escrito em cada seção do caderno. Cada seção é uma coluna contínua; o
// medidor descobre onde cortar. `data-inteiro` não se corta; `data-junto` não fica
// sozinho no pé da página; `data-nota` diz em que página a anotação caiu.

import type { CSSProperties, MouseEvent } from "react";
import { DescricaoRica } from "@/components/descricao-rica/descricao-rica";
import { dataDaSessao, rotuloDia, rotuloSessao, type NotaDiarioDTO } from "@/lib/diario-tipos";
import { chavePagina, idSecao, type Secao } from "@/lib/diario/livro";
import { chaveNovidade } from "@/lib/diario/narrador";
import type { Separador } from "@/lib/diario/tempo";
import { ENTRE } from "../diario-partes";
import { useLivro, type Livro } from "./contexto";

const COR_PEDACO = "#7a5a3a";

const este = (s: Separador) => (s.genero === "f" ? "esta" : "este");
export const sobreOPedaco = (s: Separador) => `${este(s)} ${s.singular.toLocaleLowerCase("pt-BR")}`;

export function rotuloSecao(l: Pick<Livro, "dados" | "fichas" | "sessoes">, s: Secao): string {
  switch (s.k) {
    case "pedaco": {
      const p = l.dados.pedacos.find((x) => x.id === s.pedacoId);
      return `${l.dados.separador.singular} ${s.numero}${p ? ` · ${p.titulo}` : ""}`;
    }
    case "sessao": {
      const x = l.sessoes.get(s.sessaoId);
      return !x ? "Sessão" : x.numero != null ? `Sessão ${x.numero}` : rotuloSessao(x);
    }
    case "entre":
      return "Entre sessões";
    case "agenda":
      return "Agenda";
    case "entidade":
      return l.fichas.get(s.paginaId)?.nome ?? "Página";
    case "indice":
      return "Índice";
  }
}

const inicial = (nome: string) => (nome.normalize("NFD").replace(/\p{Diacritic}/gu, "")[0] ?? "#").toUpperCase();

export function letrasDaAgenda(l: Pick<Livro, "fichas" | "secoes">): { letra: string; chave: string }[] {
  const vistas = new Set<string>();
  const out: { letra: string; chave: string }[] = [];
  for (const s of l.secoes) {
    if (s.k !== "entidade") continue;
    const letra = inicial(l.fichas.get(s.paginaId)?.nome ?? "#");
    if (vistas.has(letra)) continue;
    vistas.add(letra);
    out.push({ letra, chave: chavePagina(s.id) });
  }
  return out;
}

export function ConteudoSecao({ secao }: { secao: Secao }) {
  switch (secao.k) {
    case "pedaco":
      return <Pedaco secao={secao} />;
    case "sessao":
      return <Sessao secao={secao} />;
    case "entre":
      return <Entre secao={secao} />;
    case "agenda":
      return <Agenda />;
    case "entidade":
      return <Entidade id={secao.paginaId} />;
    case "indice":
      return <Indice />;
  }
}

/* ─── Anotações ─────────────────────────────────────────────── */

function Nota({ id }: { id: string }) {
  const { notas, contexto, calendario, escrever, somenteLeitura } = useLivro();
  const n = notas.get(id);
  if (!n) return null;

  function abrir(e: MouseEvent, nota: NotaDiarioDTO) {
    // Menção, link e imagem fazem o que fazem; o resto "descola" a folha.
    if (somenteLeitura || (e.target as HTMLElement).closest("[data-no], a, button, img")) return;
    if (window.getSelection()?.toString()) return;
    escrever({ k: "nota", notaId: nota.id, destino: "" });
  }

  return (
    <article
      className={`cad-nota${n.importante ? " cad-nota--importante" : ""}${somenteLeitura ? " cad-nota--leitura" : ""}`}
      data-nota={n.id}
      onClick={(e) => abrir(e, n)}
      title={somenteLeitura ? undefined : "Clique para descolar e editar"}
    >
      {n.visibilidade === "publica" && <span className="cad-carimbo">MESA</span>}
      {(n.titulo || n.importante) && (
        <h4 className="cad-nota-tit" data-junto>
          {n.importante && <i className="fas fa-star" title="Importante" />} {n.titulo}
        </h4>
      )}
      <DescricaoRica texto={n.corpo} contexto={contexto} />
      {(calendario && n.diaJogo != null) || !somenteLeitura ? (
        <div className="cad-nota-pe">
          <span>{calendario && n.diaJogo != null ? rotuloDia(n.diaJogo, calendario.config) : ""}</span>
          {!somenteLeitura && (
            <button type="button" onClick={() => escrever({ k: "nota", notaId: n.id, destino: "" })} aria-label="Editar anotação">
              <i className="fas fa-pen" />
            </button>
          )}
        </div>
      ) : null}
    </article>
  );
}

function Anotar({ destino, rotulo }: { destino: string; rotulo: string }) {
  const { escrever, somenteLeitura } = useLivro();
  if (somenteLeitura) return null;
  return (
    <button type="button" className="cad-anotar" onClick={() => escrever({ k: "nota", notaId: null, destino })}>
      + {rotulo}
    </button>
  );
}

/* ─── História ──────────────────────────────────────────────── */

// Linha de sumário com pontilhado e número da página.
function Linha({ rotulo, chave, sub, novidade }: { rotulo: string; chave: string; sub?: boolean; novidade?: boolean }) {
  const { numeroDe, irPara } = useLivro();
  return (
    <button type="button" className={`cad-sum${sub ? " cad-sum--sub" : ""}`} onClick={() => irPara(chave, true)} data-inteiro>
      <span>
        {rotulo}
        {novidade && <span className="cad-novidade-ponto" title="Novo ou alterado" aria-label="Novo" />}
      </span>
      <span className="cad-sum-pontos" />
      <span>{numeroDe(chave) ?? ""}</span>
    </button>
  );
}

const tituloDaSessao = (l: Livro, id: string) => {
  const s = l.sessoes.get(id);
  if (!s) return "Sessão";
  return s.numero != null ? `Sessão ${s.numero}${s.titulo ? ` · ${s.titulo}` : ""}` : rotuloSessao(s);
};

function Pedaco({ secao }: { secao: Extract<Secao, { k: "pedaco" }> }) {
  const l = useLivro();
  const p = l.dados.pedacos.find((x) => x.id === secao.pedacoId);
  const sep = l.dados.separador;
  return (
    <>
      <header className="cad-pedaco" style={{ "--cor": p?.cor ?? COR_PEDACO } as CSSProperties} data-inteiro data-junto>
        <span>
          {sep.singular} {secao.numero}
        </span>
        <h2>{p?.titulo}</h2>
      </header>
      {secao.sessoes.length > 0 && (
        <div className="cad-sumario">
          {secao.sessoes.map((id) => (
            <Linha key={id} rotulo={tituloDaSessao(l, id)} chave={chavePagina(idSecao.sessao(id))} />
          ))}
        </div>
      )}
      {secao.notas.length > 0 && (
        <p className="cad-rotulo" data-junto>
          Escrito depois
        </p>
      )}
      {secao.notas.map((id) => (
        <Nota key={id} id={id} />
      ))}
      <Anotar destino={`pedaco:${secao.pedacoId}`} rotulo={`escrever sobre ${sobreOPedaco(sep)}`} />
    </>
  );
}

function Sessao({ secao }: { secao: Extract<Secao, { k: "sessao" }> }) {
  const l = useLivro();
  const s = l.sessoes.get(secao.sessaoId);
  const p = l.dados.pedacos.find((x) => x.id === secao.pedacoId);
  const numero = l.secoes.find((x) => x.k === "pedaco" && x.pedacoId === secao.pedacoId);
  return (
    <>
      <header className="cad-sessao-cab" data-inteiro data-junto>
        {p && (
          <span className="cad-sobre" style={{ color: p.cor ?? COR_PEDACO }}>
            {l.dados.separador.singular} {numero?.k === "pedaco" ? numero.numero : ""} · {p.titulo}
          </span>
        )}
        <h3>{tituloDaSessao(l, secao.sessaoId)}</h3>
        <span className="cad-data">{s?.ativa ? <b className="cad-ao-vivo">● ao vivo</b> : s ? (dataDaSessao(s) ?? "antes do diário") : ""}</span>
      </header>
      {secao.notas.length === 0 && <p className="cad-lapis">Nada anotado ainda.</p>}
      {secao.notas.map((id) => (
        <Nota key={id} id={id} />
      ))}
      <Anotar destino={secao.sessaoId} rotulo="anotar nesta sessão" />
    </>
  );
}

function Entre({ secao }: { secao: Extract<Secao, { k: "entre" }> }) {
  return (
    <>
      <header className="cad-sessao-cab" data-inteiro data-junto>
        <h3>Entre sessões</h3>
      </header>
      {secao.notas.map((id) => (
        <Nota key={id} id={id} />
      ))}
      <Anotar destino={ENTRE} rotulo="anotar entre sessões" />
    </>
  );
}

/* ─── Agenda e página de entidade ───────────────────────────── */

function Agenda() {
  const l = useLivro();
  const ids = l.secoes.flatMap((s) => (s.k === "entidade" ? [s.paginaId] : []));
  const porCategoria = l.dados.categorias
    .map((c) => ({ c, n: ids.filter((id) => l.dados.paginas[id]?.categoriaId === c.id).length }))
    .filter((x) => x.n > 0);
  return (
    <>
      <h2 className="cad-grande" data-junto>
        Agenda
      </h2>
      <p className="cad-lapis">
        {ids.length ? "Tudo o que tem nome, em ordem alfabética." : "Cada @ novo ganha uma página aqui."}
      </p>
      <ul className="cad-cats">
        {porCategoria.map(({ c, n }) => (
          <li key={c.id} data-inteiro>
            <span style={{ background: `color-mix(in srgb, ${c.cor} 20%, transparent)` }}>
              <i className={`fas ${c.icone}`} style={{ color: c.cor }} /> {c.plural}
            </span>
            <small>{n}</small>
          </li>
        ))}
      </ul>
      <div className="cad-letras">
        {letrasDaAgenda(l).map((x) => (
          <button key={x.letra} type="button" onClick={() => l.irPara(x.chave, true)} data-inteiro>
            {x.letra}
          </button>
        ))}
      </div>
    </>
  );
}

function Entidade({ id }: { id: string }) {
  const l = useLivro();
  const f = l.fichas.get(id);
  const dados = l.dados.paginas[id];
  if (!f || !dados) return <p className="cad-lapis">Esta página não está mais aqui.</p>;
  const c = l.categoriaDe(id);
  const meu = f.autorId === l.meuId;
  const retrato = f.retratos[0] ?? (f.retratoUrl ? { url: f.retratoUrl, legenda: "" } : null);
  const valores = (c?.campos ?? []).flatMap((campo): [string, string][] => {
    const v = campo.relacao ? undefined : dados.valores[campo.id];
    const texto = Array.isArray(v) ? v.join(", ") : v === undefined ? "" : String(v);
    return texto ? [[campo.nome, texto]] : [];
  });
  const props = [...valores, ...dados.extras];
  const relacoes = l.dados.relacoes
    .filter((r) => r.deId === id || r.paraId === id)
    .flatMap((r) => {
      const outra = l.fichas.get(r.deId === id ? r.paraId : r.deId);
      return outra ? [{ r, verbo: r.deId === id ? r.ida : r.volta, outra }] : [];
    });
  const camada = l.dados.camada[id];
  const citacoes = (l.citacoes.get(id) ?? []).filter((x) => x.chave.split("#")[0] !== idSecao.entidade(id));
  const editores = [...new Set([f.autorId, ...f.editores])].map((u) => (u === l.meuId ? "você" : (l.autores[u] ?? "Jogador")));

  return (
    <div className="cad-ent">
      <div className="cad-ent-topo" data-inteiro data-junto>
        <div>
          <span className="cad-ent-selo" style={{ color: c?.cor, borderColor: c?.cor }}>
            <i className={`fas ${c?.icone ?? "fa-file"}`} /> {c?.nome ?? "Sem categoria"}
          </span>
          <h2>{f.nome}</h2>
          {f.apelidos.length > 0 && <p className="cad-ent-apelidos">também: {f.apelidos.join(", ")}</p>}
        </div>
        {retrato && (
          <figure className="cad-polaroid">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={retrato.url} alt={retrato.legenda} />
            {retrato.legenda && <figcaption>{retrato.legenda}</figcaption>}
          </figure>
        )}
      </div>

      {(props.length > 0 || relacoes.length > 0) && (
        <dl className="cad-props">
          {props.map(([k, v], i) => (
            <div key={`${k}-${i}`}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
          {relacoes.map(({ r, verbo, outra }) => (
            <div key={r.id}>
              <dt>{verbo}</dt>
              <dd>
                <button type="button" onClick={() => l.abrirPagina(outra.id)}>
                  {outra.nome}
                </button>
              </dd>
            </div>
          ))}
        </dl>
      )}

      {f.visibilidade === "privada" ? (
        <>
          <p className="cad-so-meu">
            <i className="fas fa-lock" /> Só no meu caderno. A mesa ainda não sabe desta página.
          </p>
          {f.resumo && <DescricaoRica texto={f.resumo} contexto={l.contexto} />}
        </>
      ) : (
        <div className="cad-recorte">
          <span className="cad-recorte-fonte">
            {f.visibilidade === "oculta" ? "Escondida da mesa (só o narrador)" : `Da wiki da mesa · editam ${editores.join(", ")}`}
          </span>
          {f.resumo ? <DescricaoRica texto={f.resumo} contexto={l.contexto} /> : <p>Ninguém escreveu sobre {f.nome} ainda.</p>}
        </div>
      )}

      <div className="cad-ent-acoes" data-inteiro>
        {f.visibilidade !== "privada" && (
          <button type="button" onClick={() => l.verNaWiki(id)}>
            <i className="fas fa-earth-americas" /> ver na wiki
          </button>
        )}
        {f.visibilidade === "privada" && meu && !l.somenteLeitura && (
          <>
            <button type="button" onClick={() => l.publicar(id)}>
              <i className="fas fa-earth-americas" /> publicar na wiki
            </button>
            <button type="button" onClick={() => l.abrirCompleta(id)}>
              <i className="fas fa-pen" /> editar a ficha
            </button>
          </>
        )}
      </div>

      <section className="cad-sei">
        <p className="cad-rotulo" data-junto>
          O que eu sei
        </p>
        {camada && <DescricaoRica texto={camada} contexto={l.contexto} />}
        {!camada && l.somenteLeitura && <p className="cad-lapis">Nada escrito.</p>}
        {!l.somenteLeitura && (
          <button type="button" className="cad-anotar" onClick={() => l.escrever({ k: "camada", paginaId: id })}>
            {camada ? "✎ continuar escrevendo" : "+ escrever o que eu sei"}
          </button>
        )}
      </section>

      {citacoes.length > 0 && (
        <div className="cad-margem" data-inteiro>
          <span>mencionado em</span>
          {citacoes.slice(0, 4).map((m) => (
            <button key={m.chave} type="button" onClick={() => l.irPara(m.chave, true)}>
              <b>
                {m.rotulo}, p. {l.numeroDe(m.chave)}
              </b>{" "}
              “{m.trecho}”
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ─── Índice ────────────────────────────────────────────────── */

function Indice() {
  const l = useLivro();
  const secaoTemNovidade = (s: Secao): boolean => {
    if (l.naoLidos.size === 0) return false;
    if (s.k === "sessao" || s.k === "entre") {
      return s.notas.some((id) => l.naoLidos.has(chaveNovidade("nota", id)));
    }
    if (s.k === "entidade") {
      return l.naoLidos.has(chaveNovidade("ficha", s.paginaId));
    }
    return false;
  };
  return (
    <>
      <h2 className="cad-grande" data-junto>
        Índice
      </h2>
      <div className="cad-sumario">
        {l.secoes.map((s) =>
          s.k === "entidade" || s.k === "indice" ? null : (
            <Linha
              key={s.id}
              rotulo={s.k === "sessao" ? tituloDaSessao(l, s.sessaoId) : rotuloSecao(l, s)}
              chave={chavePagina(s.id)}
              sub={s.k === "sessao" && !!s.pedacoId}
              novidade={secaoTemNovidade(s)}
            />
          ),
        )}
      </div>
    </>
  );
}
