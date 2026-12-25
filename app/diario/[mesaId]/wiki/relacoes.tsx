"use client";

// Relações da página (cada uma guardada uma vez, lida com a ida ou a volta) e a
// família, com avós, tios, irmãos de sangue e netos deduzidos.

import { useState } from "react";
import { DIRECOES, GRUPOS_RELACAO, ehSimetrica, familia, mesmoVerbo, relacoesDaPagina, temFamilia } from "@/lib/diario/relacoes";
import type { PaginaDTO } from "@/lib/diario/paginas";
import { podeMexerNaRelacao } from "@/lib/diario/visibilidade";
import { apagarRelacaoWiki, criarRelacaoWiki } from "./actions";
import { useWiki } from "./contexto";
import { LinkPagina, PilulaPagina, Retrato } from "./partes";

export function Relacoes({ p }: { p: PaginaDTO }) {
  const { mesaId, acesso, paginas, relacoes, setRelacoes, categoria, pagina, acao } = useWiki();
  const [criando, setCriando] = useState(false);
  // O que um campo-relação da ficha já mostra não se repete aqui.
  const naFicha = categoria(p.categoriaId).campos.flatMap((f) => (f.relacao ? [f.relacao.aqui] : []));
  const grupos = relacoesDaPagina(p.id, relacoes)
    .map((g) => ({ ...g, itens: g.itens.filter((v) => !naFicha.some((x) => mesmoVerbo(x, v.verbo)) && pagina(v.outroId)) }))
    .filter((g) => g.itens.length > 0);
  // Basta editar uma das duas páginas para ligar.
  const podeCriar = paginas.some((x) => x.id !== p.id && podeMexerNaRelacao(acesso, p, x));

  return (
    <section className="wv-secao">
      <h3 className="wv-secao-linha">
        <span>Relações</span>
        {podeCriar && (
          <button type="button" className="wv-btn wv-btn--fino" onClick={() => setCriando((v) => !v)} aria-expanded={criando}>
            <i className="fas fa-plus" /> Relação
          </button>
        )}
      </h3>
      {criando && <NovaRelacao p={p} aoFechar={() => setCriando(false)} />}
      {grupos.length === 0 && !criando && <p className="wv-vazio">Nenhuma relação ainda.</p>}
      <dl className="wv-relacoes">
        {grupos.flatMap((g, gi) => {
          // Dentro do grupo, um item por verbo com as páginas daquele verbo.
          const porVerbo = new Map<string, typeof g.itens>();
          for (const v of g.itens) porVerbo.set(v.verbo, [...(porVerbo.get(v.verbo) ?? []), v]);
          return [...porVerbo].map(([verbo, itens], k) => (
            <div key={`${g.grupo}-${verbo}`} className={gi > 0 && k === 0 ? "wv-rel-novo-grupo" : ""}>
              <dt>
                {verbo}
                {g.grupo === "Família" && <i className="fas fa-people-roof wv-dt-rel" title="Família" />}
              </dt>
              <dd>
                {itens.map((v) => {
                  const outra = pagina(v.outroId)!;
                  return (
                    <span key={v.relacaoId} className="wv-rel-item">
                      <PilulaPagina id={v.outroId} />
                      {podeMexerNaRelacao(acesso, p, outra) && (
                        <button
                          type="button"
                          className="wv-rel-x"
                          onClick={async () => {
                            const ok = await acao(apagarRelacaoWiki(mesaId, v.relacaoId));
                            if (ok) setRelacoes?.((l) => l.filter((x) => x.id !== v.relacaoId));
                          }}
                          aria-label={`Remover relação com ${outra.nome}`}
                          title="Remover (dos dois lados)"
                        >
                          ×
                        </button>
                      )}
                    </span>
                  );
                })}
              </dd>
            </div>
          ));
        })}
      </dl>
    </section>
  );
}

const OUTRA = -1;

function NovaRelacao({ p, aoFechar }: { p: PaginaDTO; aoFechar: () => void }) {
  const { mesaId, acesso, paginas, pagina, acao, setRelacoes } = useWiki();
  const [tipo, setTipo] = useState(0);
  const [ida, setIda] = useState("");
  const [volta, setVolta] = useState("");
  const [alvo, setAlvo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const outra = tipo === OUTRA;
  const t = outra ? { ida: ida.trim(), volta: volta.trim() || ida.trim() } : DIRECOES[tipo];
  const opcoes = paginas.filter((x) => x.id !== p.id && podeMexerNaRelacao(acesso, p, x));
  const alvoP = pagina(alvo);
  const pronto = !!alvoP && !!t.ida && !enviando;

  return (
    <form
      className="wv-nova-rel"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!pronto) return;
        setEnviando(true);
        const r = await acao(criarRelacaoWiki(mesaId, { deId: p.id, paraId: alvo, ida: t.ida, volta: t.volta }));
        setEnviando(false);
        if (r) {
          setRelacoes?.((l) =>
            l.some((x) => x.id === r.id)
              ? l
              : [...l, { id: r.id, deId: p.id, paraId: alvo, ida: t.ida, volta: t.volta }],
          );
          aoFechar();
        }
      }}
    >
      <div className="wv-nova-rel-linha">
        <b>{p.nome}</b>
        <select value={tipo} onChange={(e) => setTipo(Number(e.target.value))} aria-label="Tipo de relação">
          {GRUPOS_RELACAO.map((g) => (
            <optgroup key={g} label={g}>
              {DIRECOES.map((r, i) =>
                r.grupo === g ? (
                  <option key={`${r.ida}-${i}`} value={i}>
                    {r.ida}
                  </option>
                ) : null,
              )}
            </optgroup>
          ))}
          <option value={OUTRA}>outra…</option>
        </select>
        <select value={alvo} onChange={(e) => setAlvo(e.target.value)} aria-label="Página relacionada">
          <option value="">escolha a página…</option>
          {opcoes.map((x) => (
            <option key={x.id} value={x.id}>
              {x.nome}
            </option>
          ))}
        </select>
      </div>
      {outra && (
        <div className="wv-nova-rel-linha">
          <input value={ida} maxLength={40} onChange={(e) => setIda(e.target.value)} placeholder="verbo de ida (ex.: deve dinheiro a)" aria-label="Verbo de ida" />
          <input value={volta} maxLength={40} onChange={(e) => setVolta(e.target.value)} placeholder="verbo de volta (ex.: credor de)" aria-label="Verbo de volta" />
        </div>
      )}
      <p className="wv-nova-rel-previa">
        <i className="fas fa-arrow-right" /> Aqui: <b>{t.ida || "…"}</b> {alvoP?.nome ?? "…"}
        <br />
        <i className="fas fa-arrow-left" /> Na página de {alvoP?.nome ?? "…"}: <b>{t.volta || "…"}</b> {p.nome}
        {t.ida && ehSimetrica(t.ida, t.volta) && <small> (vale igual dos dois lados)</small>}
      </p>
      <div className="wv-nova-rel-linha">
        <span className="wv-espaco" />
        <button type="button" className="wv-btn" onClick={aoFechar}>
          Cancelar
        </button>
        <button type="submit" className="wv-btn wv-btn--primario" disabled={!pronto}>
          {enviando ? "Criando…" : "Criar relação"}
        </button>
      </div>
    </form>
  );
}

/* ─── Família ───────────────────────────────────────────────── */

type Pessoa = { id: string; papel: string; deduzido?: boolean };

export function Familia({ p }: { p: PaginaDTO }) {
  const { relacoes, pagina } = useWiki();
  const f = familia(p.id, relacoes);
  if (!temFamilia(f)) return null;
  const de = (ids: string[], papel: string, deduzido = false): Pessoa[] => ids.map((id) => ({ id, papel, deduzido }));
  const geracoes: { rotulo: string; gente: Pessoa[] }[] = [
    { rotulo: "avós", gente: de(f.avos, "avô/avó", true) },
    { rotulo: "pais e tios", gente: [...de(f.pais, "pai/mãe"), ...de(f.tios, "tio(a)", true)] },
    {
      rotulo: "",
      gente: [{ id: p.id, papel: "esta página" }, ...de(f.conjuges, "cônjuge"), ...de(f.irmaos, "irmão(ã)"), ...de(f.irmaosDeSangue, "irmão(ã) de sangue", true)],
    },
    { rotulo: "filhos", gente: de(f.filhos, "filho(a)") },
    { rotulo: "netos", gente: de(f.netos, "neto(a)", true) },
  ]
    .map((g) => ({ ...g, gente: g.gente.filter((x) => pagina(x.id)) }))
    .filter((g) => g.gente.length > 0);
  const algumDeduzido = geracoes.some((g) => g.gente.some((x) => x.deduzido));

  return (
    <section className="wv-secao">
      <h3>Família</h3>
      <div className="wv-arvore">
        {geracoes.map((g, i) => (
          <div key={i} className="wv-geracao">
            {g.rotulo && <span className="wv-geracao-rotulo">{g.rotulo}</span>}
            <div className="wv-geracao-gente">
              {g.gente.map(({ id, papel, deduzido }) => (
                <span key={id} className={`wv-pessoa${id === p.id ? " wv-pessoa--eu" : ""}${deduzido ? " wv-pessoa--deduzida" : ""}`} title={deduzido ? "Deduzido das outras relações" : undefined}>
                  <Retrato p={pagina(id)!} tamanho={34} />
                  <span>
                    {id === p.id ? <b>{p.nome}</b> : <LinkPagina id={id} />}
                    <small>{papel}</small>
                  </span>
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
      {algumDeduzido && <p className="wv-vazio">Tracejado: deduzido das outras relações (por exemplo, avô vem de “pai/mãe de” duas vezes).</p>}
    </section>
  );
}
