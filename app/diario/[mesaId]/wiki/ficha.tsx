"use client";

// A ficha da página: os campos do modelo da categoria (com condição e
// campo-relação) e os campos só desta página.

import { useState } from "react";
import { camposVisiveis, diferencaDoCampoRelacao, idsDoCampoRelacao, type Campo, type Valor, type Valores } from "@/lib/diario/modelos";
import { LIMITES_EXTRAS, type Extra, type PaginaDTO } from "@/lib/diario/paginas";
import { podeMexerNaRelacao } from "@/lib/diario/visibilidade";
import { apagarRelacaoWiki, criarRelacaoWiki, salvarFichaWiki } from "./actions";
import { useWiki } from "./contexto";
import { LinkPagina } from "./partes";

const comoLista = (v: Valor | undefined): string[] => (v === undefined || v === "" ? [] : Array.isArray(v) ? v : [String(v)]);

// O que acabou de ser salvo aparece até a página voltar do servidor.
export function FichaPagina({ p: doServidor, editavel }: { p: PaginaDTO; editavel: boolean }) {
  const { categoria, relacoes, editarModelo } = useWiki();
  const [salvo, setSalvo] = useState<(Pick<PaginaDTO, "valores" | "extras"> & { em: string }) | null>(null);
  const p = salvo?.em === doServidor.atualizadaEm ? { ...doServidor, valores: salvo.valores, extras: salvo.extras } : doServidor;
  const c = categoria(p.categoriaId);
  const valorDe = (f: Campo, vs: Valores) => (f.tipo === "pagina" && f.relacao ? idsDoCampoRelacao(f, p.id, relacoes) : comoLista(vs[f.id]));
  const visiveis = camposVisiveis(c.campos, p.valores);
  const preenchidos = visiveis.filter((f) => valorDe(f, p.valores).length > 0);
  const vazios = visiveis.filter((f) => valorDe(f, p.valores).length === 0);
  // null = ninguém abriu nem fechou: a ficha vazia já nasce aberta.
  const [escolha, setEditando] = useState<boolean | null>(null);
  const editando = escolha ?? (editavel && preenchidos.length === 0 && p.extras.length === 0 && c.campos.length > 0);

  if (editando)
    return (
      <EditorFicha
        p={p}
        aoMexer={() => setEditando(true)}
        aoFechar={(novo) => {
          if (novo) setSalvo({ ...novo, em: doServidor.atualizadaEm });
          setEditando(false);
        }}
      />
    );
  if (c.campos.length === 0 && p.extras.length === 0 && !editavel) return null;

  return (
    <div className="wv-ficha">
      <div className="wv-ficha-cab">
        <span className="wv-rotulo">Ficha</span>
        <span className="wv-ficha-links">
          {c.id && (
            <button type="button" className="wv-btn-texto wv-btn-texto--sutil" onClick={() => editarModelo(c.id)} title={`Mudar os campos de todas as páginas de ${c.nome}`}>
              <i className="fas fa-sliders" /> modelo
            </button>
          )}
          {editavel && (
            <button type="button" className="wv-btn-texto" onClick={() => setEditando(true)}>
              <i className="fas fa-pen" /> editar
            </button>
          )}
        </span>
      </div>
      <dl className="wv-props">
        {preenchidos.map((f) => (
          <div key={f.id}>
            <dt title={f.relacao ? `Relação: ${f.relacao.aqui} ↔ ${f.relacao.la}` : undefined}>
              {f.nome}
              {f.relacao && <i className="fas fa-link wv-dt-rel" />}
            </dt>
            <dd>
              {f.tipo === "pagina"
                ? valorDe(f, p.valores).map((id, i) => (
                    <span key={id}>
                      {i > 0 && ", "}
                      <LinkPagina id={id} />
                    </span>
                  ))
                : valorDe(f, p.valores).join(", ")}
            </dd>
          </div>
        ))}
        {p.extras.map(([k, v], i) => (
          <div key={`x-${i}`} title="Campo só desta página">
            <dt className="wv-dt-extra">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {editavel && vazios.length > 0 && (
        <button type="button" className="wv-ficha-faltam" onClick={() => setEditando(true)}>
          + {vazios.length} {vazios.length === 1 ? "campo vazio" : "campos vazios"} ({vazios.map((f) => f.nome).join(", ")})
        </button>
      )}
    </div>
  );
}

function EditorFicha({ p, aoMexer, aoFechar }: { p: PaginaDTO; aoMexer: () => void; aoFechar: (salvo?: Pick<PaginaDTO, "valores" | "extras">) => void }) {
  const { mesaId, categoria, acao } = useWiki();
  const c = categoria(p.categoriaId);
  // Só o que foi mexido aqui: o resto acompanha o que os outros salvarem.
  const [mexidos, setMexidos] = useState<Record<string, Valor | undefined>>({});
  const [meusExtras, setMeusExtras] = useState<Extra[] | null>(null);
  const [salvando, setSalvando] = useState(false);
  const extras = meusExtras ?? p.extras;
  const setExtras = (fn: (xs: Extra[]) => Extra[]) => setMeusExtras((xs) => fn(xs ?? p.extras));
  const valores: Valores = {};
  for (const [id, v] of Object.entries({ ...p.valores, ...mexidos })) if (v !== undefined) valores[id] = v;
  const mudar = (id: string, v: Valor | undefined) =>
    setMexidos((ms) => ({ ...ms, [id]: v === "" || (Array.isArray(v) && v.length === 0) ? undefined : v }));

  return (
    <form
      className="wv-ficha wv-ficha--editando"
      onPointerDownCapture={aoMexer}
      onFocusCapture={aoMexer}
      onSubmit={async (e) => {
        e.preventDefault();
        setSalvando(true);
        const limpos = extras.filter(([k, v]) => k.trim() && v.trim());
        const ok = await acao(salvarFichaWiki(mesaId, p.id, { valores, extras: limpos }));
        setSalvando(false);
        if (ok) aoFechar({ valores, extras: limpos });
      }}
    >
      <div className="wv-ficha-cab">
        <span className="wv-rotulo">Ficha de {c.nome}</span>
      </div>
      {c.campos.length === 0 && <p className="wv-vazio">Esta categoria ainda não tem campos. Use os campos só desta página.</p>}
      {camposVisiveis(c.campos, valores).map((f) =>
        f.tipo === "pagina" && f.relacao ? (
          <CampoRelacao key={f.id} p={p} f={f} />
        ) : (
          <CampoValor key={f.id} p={p} f={f} valor={valores[f.id]} mudar={(v) => mudar(f.id, v)} />
        ),
      )}
      {extras.map(([k, v], i) => (
        <div key={i} className="wv-campo wv-campo--extra">
          <input value={k} maxLength={LIMITES_EXTRAS.nome} placeholder="campo" aria-label="Nome do campo" onChange={(e) => setExtras((xs) => xs.map((x, j): Extra => (j === i ? [e.target.value, x[1]] : x)))} />
          <input value={v} maxLength={LIMITES_EXTRAS.valor} placeholder="valor" aria-label="Valor" onChange={(e) => setExtras((xs) => xs.map((x, j): Extra => (j === i ? [x[0], e.target.value] : x)))} />
          <button type="button" className="wv-rel-x" style={{ opacity: 1 }} onClick={() => setExtras((xs) => xs.filter((_, j) => j !== i))} aria-label="Tirar campo">
            ×
          </button>
        </div>
      ))}
      {extras.length < LIMITES_EXTRAS.itens && (
        <button type="button" className="wv-btn-texto" onClick={() => setExtras((xs) => [...xs, ["", ""]])}>
          <i className="fas fa-plus" /> campo só nesta página
        </button>
      )}
      <div className="wv-ficha-acoes">
        <button type="button" className="wv-btn" onClick={() => aoFechar()}>
          Fechar
        </button>
        <button type="submit" className="wv-btn wv-btn--primario" disabled={salvando}>
          {salvando ? "Salvando…" : "Salvar ficha"}
        </button>
      </div>
    </form>
  );
}

function CampoValor({ p, f, valor, mudar }: { p: PaginaDTO; f: Campo; valor: Valor | undefined; mudar: (v: Valor | undefined) => void }) {
  const { paginas, categorias } = useWiki();
  const alvoCat = f.alvo ? categorias.find((c) => c.chave === f.alvo)?.id : undefined;
  const marcados = comoLista(valor);
  return (
    <label className="wv-campo">
      <span>
        {f.nome}
        {f.condicao && <small className="wv-campo-cond"> (porque {f.condicao.valor})</small>}
      </span>
      {f.tipo === "lista" && f.multipla ? (
        <span className="wv-chips">
          {(f.opcoes ?? []).map((o) => {
            const on = marcados.includes(o);
            return (
              <button key={o} type="button" className={`wv-chip wv-chip--opcao${on ? " on" : ""}`} aria-pressed={on} onClick={() => mudar(on ? marcados.filter((x) => x !== o) : [...marcados, o])}>
                {o}
              </button>
            );
          })}
        </span>
      ) : f.tipo === "lista" ? (
        <select value={marcados[0] ?? ""} onChange={(e) => mudar(e.target.value || undefined)}>
          <option value="">—</option>
          {(f.opcoes ?? []).map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : f.tipo === "pagina" ? (
        <select value={marcados[0] ?? ""} onChange={(e) => mudar(e.target.value || undefined)}>
          <option value="">—</option>
          {paginas
            .filter((x) => x.id !== p.id && (!alvoCat || x.categoriaId === alvoCat))
            .map((x) => (
              <option key={x.id} value={x.id}>
                {x.nome}
              </option>
            ))}
        </select>
      ) : (
        <input
          type={f.tipo === "numero" ? "number" : "text"}
          maxLength={500}
          value={marcados[0] ?? ""}
          placeholder={f.dica ?? ""}
          onChange={(e) => mudar(f.tipo === "numero" ? (e.target.value === "" ? undefined : Number(e.target.value)) : e.target.value)}
        />
      )}
    </label>
  );
}

// Campo-relação: liga e desliga na hora (a outra página já mostra a volta).
function CampoRelacao({ p, f }: { p: PaginaDTO; f: Campo }) {
  const { mesaId, acesso, paginas, categorias, relacoes, pagina, acao } = useWiki();
  const rel = f.relacao!;
  const ligados = idsDoCampoRelacao(f, p.id, relacoes);
  const alvoCat = f.alvo ? categorias.find((c) => c.chave === f.alvo)?.id : undefined;
  const opcoes = paginas.filter((x) => x.id !== p.id && !ligados.includes(x.id) && (!alvoCat || x.categoriaId === alvoCat) && podeMexerNaRelacao(acesso, p, x));
  return (
    <div className="wv-campo">
      <span>
        {f.nome} <i className="fas fa-link wv-dt-rel" title={`Relação: ${rel.aqui} ↔ ${rel.la}`} />
      </span>
      <div className="wv-chips">
        {ligados.map((id) => (
          <span key={id} className="wv-chip">
            {pagina(id)?.nome}
            <button
              type="button"
              aria-label={`Desligar ${pagina(id)?.nome}`}
              onClick={async () => {
                const { apagar } = diferencaDoCampoRelacao(f, p.id, ligados.filter((x) => x !== id), relacoes);
                for (const rid of apagar) await acao(apagarRelacaoWiki(mesaId, rid));
              }}
            >
              ×
            </button>
          </span>
        ))}
        <select value="" aria-label={`Ligar ${f.nome}`} onChange={(e) => e.target.value && void acao(criarRelacaoWiki(mesaId, { deId: p.id, paraId: e.target.value, ida: rel.aqui, volta: rel.la }))}>
          <option value="">+ ligar…</option>
          {opcoes.map((x) => (
            <option key={x.id} value={x.id}>
              {x.nome}
            </option>
          ))}
        </select>
      </div>
      <small className="wv-campo-nota">
        salva na hora · lá aparece “{rel.la} {p.nome}”
      </small>
    </div>
  );
}
