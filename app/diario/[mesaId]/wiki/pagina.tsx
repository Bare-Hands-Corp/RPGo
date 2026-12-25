"use client";

// Uma página da wiki: o artigo (texto, relações, família, anotações da mesa,
// mencionada em) e a caixa lateral (imagens, ficha, cita, no seu caderno).

import Link from "next/link";
import { useMemo, useState } from "react";
import Swal from "sweetalert2";
import { DescricaoRica } from "@/components/descricao-rica/descricao-rica";
import { rotuloSessao } from "@/lib/diario-tipos";
import type { PaginaDTO } from "@/lib/diario/paginas";
import { podeApagar, podeEditar } from "@/lib/diario/visibilidade";
import { apagarFichaDiario, publicarFichaDiario, revelarFichaDiario } from "../actions";
import { AdicionarAoQuadro } from "../adicionar-ao-quadro";
import { mudarCategoriaWiki, renomearPaginaWiki } from "./actions";
import { NaLinha, QuemEdita } from "./caixas";
import { useWiki } from "./contexto";
import { FichaPagina } from "./ficha";
import { Imagens } from "./imagens";
import { PilulaPagina, Retrato } from "./partes";
import { Familia, Relacoes } from "./relacoes";
import { Historico, TextoPagina } from "./texto";

export function PaginaView({ p }: { p: PaginaDTO }) {
  const { mesaId, acesso, categoria, dados, notas, pagina, abrir, acao, nomeAutor, rico, endereco } = useWiki();
  const naLinha = endereco.busca.get("aba") === "linha";
  const c = categoria(p.categoriaId);
  const editavel = podeEditar(acesso, p);
  const [historico, setHistorico] = useState(false);

  // Notas públicas que citam a página, mais as marcadas à mão no sistema antigo.
  const marcadas = new Set(dados.notasMarcadas[p.id] ?? []);
  const daMesa = notas.filter((n) => n.publica && (n.citam.includes(p.id) || marcadas.has(n.id)));
  const minhas = notas.filter((n) => n.autorId === acesso.userId && n.citam.includes(p.id)).length;
  const temCamada = (dados.minhasCamadas ?? []).includes(p.id);
  const citadaPor = (dados.citadaPor[p.id] ?? []).filter((id) => id !== p.id);
  const cita = useMemo(
    () => Object.entries(dados.citadaPor).filter(([alvo, origens]) => alvo !== p.id && origens.includes(p.id)).map(([alvo]) => alvo),
    [dados.citadaPor, p.id],
  );
  const sessaoDe = (id: string | null) => (id ? dados.sessoes.find((s) => s.id === id) : undefined);

  async function apagar() {
    const r = await Swal.fire({
      icon: "warning",
      title: `Apagar “${p.nome}”?`,
      text: "As relações saem junto. Os textos que citavam a página ficam com o nome tracejado.",
      showCancelButton: true,
      confirmButtonText: "Apagar",
      cancelButtonText: "Cancelar",
      background: "var(--bg-card)",
      color: "var(--text-main)",
    });
    if (r.isConfirmed && (await acao(apagarFichaDiario(mesaId, p.id)))) abrir(null);
  }

  return (
    <article className="wv-pagina">
      <nav className="wv-migalha">
        <button type="button" onClick={() => abrir(null)}>
          <i className="fas fa-arrow-left" /> {naLinha ? "Linha do tempo" : "Páginas"}
        </button>
        <span>
          Páginas › {c.plural} › <b>{p.nome}</b>
        </span>
      </nav>

      {p.visibilidade === "oculta" && (
        <div className="wv-faixa-oculta">
          <i className="fas fa-lock" /> Oculta para os jogadores. Só o narrador vê, até revelar.
          {acesso.narrador && (
            <button type="button" className="wv-btn" onClick={() => void acao(revelarFichaDiario(mesaId, p.id))}>
              Revelar à mesa
            </button>
          )}
        </div>
      )}
      {p.visibilidade === "publica" && acesso.narrador && p.autorId === acesso.userId && !p.doPersonagem && c.chave === "acontecimento" && (
        <div className="wv-faixa-oculta">
          <i className="fas fa-eye" /> Visível para toda a mesa na wiki e na linha do tempo.
          <button type="button" className="wv-btn" onClick={() => void acao(publicarFichaDiario(mesaId, p.id, "oculta"))}>
            Ocultar da mesa
          </button>
        </div>
      )}
      {p.visibilidade === "privada" && (
        <div className="wv-faixa-oculta wv-faixa-oculta--privada">
          <i className="fas fa-user-lock" /> Privada: só você e o narrador veem. Para mostrar à mesa, publique pelo seu caderno.
        </div>
      )}

      <div className="wv-pagina-grade">
        <div className="wv-artigo">
          <Cabecalho key={`cab-${p.id}`} p={p} editavel={editavel} historico={historico} aoHistorico={() => setHistorico((v) => !v)} aoApagar={podeApagar(acesso, p) && !p.doPersonagem ? apagar : undefined} />

          {historico && <Historico p={p} />}

          <TextoPagina key={`txt-${p.id}`} p={p} editavel={editavel} />

          <Relacoes p={p} />
          <Familia p={p} />

          <section className="wv-secao">
            <h3>Anotações da mesa</h3>
            {daMesa.length === 0 ? (
              <p className="wv-vazio">Ninguém compartilhou anotações que citam {p.nome}. Anotações públicas que usam @{p.nome} aparecem aqui sozinhas.</p>
            ) : (
              <ul className="wv-notas">
                {daMesa.map((n) => {
                  const s = sessaoDe(n.sessaoId);
                  return (
                    <li key={n.id} className="wv-nota">
                      <div className="wv-nota-tit">
                        <b>{nomeAutor(n.autorId)}</b>
                        <small>
                          {s ? rotuloSessao(s) : "entre sessões"}
                          {n.titulo ? ` · ${n.titulo}` : ""}
                        </small>
                      </div>
                      <DescricaoRica texto={n.corpo} contexto={rico.contexto} />
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {citadaPor.length > 0 && (
            <section className="wv-secao">
              <h3>Mencionada em</h3>
              <div className="wv-pilulas">
                {citadaPor.map((id) => (
                  <PilulaPagina key={id} id={id} />
                ))}
              </div>
            </section>
          )}
        </div>

        <aside className="wv-infobox">
          <Imagens p={p} editavel={editavel} />
          {editavel && <EscolherCategoria p={p} aoMudar={(id) => void acao(mudarCategoriaWiki(mesaId, p.id, id))} />}
          <FichaPagina key={`${p.id}-${p.categoriaId}`} p={p} editavel={editavel} />
          {c.chave === "acontecimento" && <NaLinha key={`linha-${p.id}`} p={p} editavel={editavel} />}
          {cita.length > 0 && (
            <div className="wv-ligacoes">
              <span className="wv-rotulo">Cita</span>
              {cita.map((id) => {
                const q = pagina(id);
                return q ? (
                  <button key={id} type="button" onClick={() => abrir(id)}>
                    <Retrato p={q} tamanho={22} /> {q.nome}
                  </button>
                ) : null;
              })}
            </div>
          )}
          {p.visibilidade === "publica" && <QuemEdita p={p} />}
          <div className="wv-meu-caderno">
            <span className="wv-rotulo">No seu caderno</span>
            <p>
              {minhas
                ? `Você tem ${minhas} ${minhas === 1 ? "anotação" : "anotações"} que citam ${p.nome}${temCamada ? " e notas pessoais (“o que eu sei”)" : ""}.`
                : temCamada
                  ? `Você tem notas pessoais (“o que eu sei”) sobre ${p.nome}.`
                  : `Você ainda não escreveu sobre ${p.nome}.`}
            </p>
            <Link href={`/diario/${mesaId}?pagina=${p.id}`} className="wv-btn-texto">
              <i className="fas fa-book" /> Abrir a minha página
            </Link>
          </div>
        </aside>
      </div>
    </article>
  );
}

function Cabecalho({
  p,
  editavel,
  historico,
  aoHistorico,
  aoApagar,
}: {
  p: PaginaDTO;
  editavel: boolean;
  historico: boolean;
  aoHistorico: () => void;
  aoApagar?: () => void;
}) {
  const { mesaId, dados, categoria, acao, nomeAutor } = useWiki();
  const c = categoria(p.categoriaId);
  const [editando, setEditando] = useState(false);
  const [nome, setNome] = useState(p.nome);
  const [apelidos, setApelidos] = useState(p.apelidos.join(", "));
  // O que acabou de ser salvo, até a página voltar do servidor.
  const [salvo, setSalvo] = useState<{ nome: string; apelidos: string[]; em: string } | null>(null);
  const mostrado = salvo?.em === p.atualizadaEm ? salvo : { nome: p.nome, apelidos: p.apelidos };

  function editar() {
    setNome(mostrado.nome);
    setApelidos(mostrado.apelidos.join(", "));
    setEditando(true);
  }

  async function salvar() {
    const lista = apelidos.split(",").map((a) => a.trim()).filter(Boolean);
    if (await acao(renomearPaginaWiki(mesaId, p.id, { nome, apelidos: lista }))) {
      setSalvo({ nome: nome.trim(), apelidos: lista, em: p.atualizadaEm });
      setEditando(false);
    }
  }

  return (
    <header className="wv-artigo-cab">
      <span className="wv-cat" style={{ color: c.cor, borderColor: c.cor }}>
        <i className={`fas ${c.icone}`} /> {c.nome}
      </span>
      {editando ? (
        <form
          className="wv-renomear"
          onSubmit={(e) => {
            e.preventDefault();
            void salvar();
          }}
        >
          <input autoFocus maxLength={80} value={nome} onChange={(e) => setNome(e.target.value)} aria-label="Nome da página" />
          <input value={apelidos} onChange={(e) => setApelidos(e.target.value)} placeholder="Apelidos, separados por vírgula" aria-label="Apelidos" />
          <div>
            <button type="button" className="wv-btn" onClick={() => setEditando(false)}>
              Cancelar
            </button>
            <button type="submit" className="wv-btn wv-btn--primario" disabled={!nome.trim()}>
              Salvar
            </button>
          </div>
        </form>
      ) : (
        <>
          <h2>{mostrado.nome}</h2>
          {mostrado.apelidos.length > 0 && <p className="wv-apelidos">também chamado de {mostrado.apelidos.map((a) => `“${a}”`).join(", ")}</p>}
        </>
      )}
      <div className="wv-artigo-acoes">
        {editavel && !editando && (
          <button type="button" className="wv-btn" onClick={editar}>
            <i className="fas fa-pen" /> Nome e apelidos
          </button>
        )}
        {p.visibilidade !== "oculta" && dados.quadros && <AdicionarAoQuadro mesaId={mesaId} fichaId={p.id} quadros={dados.quadros} />}
        <button type="button" className="wv-btn" aria-expanded={historico} onClick={aoHistorico}>
          <i className="fas fa-clock-rotate-left" /> Histórico
        </button>
        {aoApagar && (
          <button type="button" className="wv-btn wv-btn-texto--perigo" onClick={aoApagar}>
            <i className="fas fa-trash" /> Apagar
          </button>
        )}
        <span className="wv-editada">
          criada por {nomeAutor(p.autorId)} · atualizada em {new Date(p.atualizadaEm).toLocaleDateString("pt-BR")}
        </span>
      </div>
    </header>
  );
}

function EscolherCategoria({ p, aoMudar }: { p: PaginaDTO; aoMudar: (id: string) => void }) {
  const { categorias, categoria } = useWiki();
  return (
    <label className="wv-campo wv-campo--categoria">
      <span>Categoria</span>
      <select
        value={p.categoriaId ?? ""}
        onChange={async (e) => {
          const id = e.target.value;
          if (!id) return;
          const r = await Swal.fire({
            icon: "question",
            title: `Mudar para ${categoria(id).nome}?`,
            text: "Os campos que não existem na categoria nova viram campos só desta página. Nada se perde.",
            showCancelButton: true,
            confirmButtonText: "Mudar",
            cancelButtonText: "Cancelar",
            background: "var(--bg-card)",
            color: "var(--text-main)",
          });
          if (r.isConfirmed) aoMudar(id);
        }}
      >
        {!p.categoriaId && <option value="">escolha…</option>}
        {categorias.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nome}
          </option>
        ))}
      </select>
    </label>
  );
}
