"use client";

// A linha do tempo da mesa (etapa 1c): os pedaços da história (Arco, Saga…), com
// as sessões e os acontecimentos de cada um, na ordem que a mesa escolher.

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Swal from "sweetalert2";
import { DescricaoRica } from "@/components/descricao-rica/descricao-rica";
import { rotuloDia, rotuloSessao } from "@/lib/diario-tipos";
import { montarLinha } from "@/lib/diario/cronica";
import { CORES_CATEGORIA } from "@/lib/diario/edicao-modelo";
import { comArtigo } from "@/lib/diario/tempo";
import type { PaginaDTO } from "@/lib/diario/paginas";
import { podeEditar } from "@/lib/diario/visibilidade";
import type { NotaCitanteDTO, PedacoDTO, ResumoDTO, SessaoCronicaDTO } from "@/lib/diario-wiki";
import { revelarFichaDiario } from "../actions";
import {
  apagarPedacoWiki,
  criarAcontecimentoWiki,
  moverItemWiki,
  moverPedacoWiki,
  mudarPedacoWiki,
  salvarPedacoWiki,
  salvarResumoWiki,
  type ItemMovido,
} from "./actions-cronica";
import { CampoData } from "./campo-data";
import { useWiki } from "./contexto";
import { EditorWiki } from "./texto";

const COR_SOLTOS = "var(--text-sec)";

export function Cronica() {
  const { acesso, dados, paginas, categorias } = useWiki();
  const emPrevia = acesso.userId === "__previa__";
  const { separador: sep, pedacos } = dados;
  const destaque = useSearchParams().get("item");
  const [arrumando, setArrumando] = useState(false);
  const [criando, setCriando] = useState(false);

  const catEvento = categorias.find((c) => c.chave === "acontecimento")?.id;
  const eventos = paginas.filter((p) => p.categoriaId === catEvento);
  const linha = montarLinha(
    pedacos,
    dados.sessoes,
    eventos.map((p) => ({ id: p.id, criadaEm: p.criadaEm, pedacoId: p.pedacoId, dia: p.dia, ordem: p.ordem })),
  );
  // Sem nenhum pedaço ainda, tudo cai num grupo só, sem cabeçalho.
  const grupos = linha.length ? linha : [{ pedacoId: null, itens: [] }];

  // "Ver na linha do tempo": rola até o item e pisca.
  useEffect(() => {
    if (!destaque) return;
    const el = document.getElementById(`cr-${destaque}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("wv-pisca");
    const t = window.setTimeout(() => el.classList.remove("wv-pisca"), 1600);
    return () => window.clearTimeout(t);
  }, [destaque]);

  return (
    <div className="wv-cronica">
      <aside className="wv-sumario" aria-label="Sumário da linha do tempo">
        <span className="wv-rotulo">{sep.plural}</span>
        {pedacos.map((p, i) => (
          <a key={p.id} href={`#pd-${p.id}`} style={{ ["--cor" as string]: p.cor }}>
            <b>{i + 1}</b> {p.titulo}
          </a>
        ))}
        {!emPrevia && (
          <button type="button" className="wv-btn wv-btn--fino" aria-pressed={arrumando} onClick={() => setArrumando((v) => !v)}>
            <i className="fas fa-arrows-up-down" /> {arrumando ? "Pronto" : "Arrumar a ordem"}
          </button>
        )}
        <p className="wv-nota-lateral">A ordem é a da história, não a das sessões. Cada coisa fica onde a mesa a colocar.</p>
      </aside>

      <div className="wv-linha">
        {pedacos.length === 0 && (
          <p className="wv-vazio wv-linha-guia">
            A história ainda não está dividida. Crie {comArtigo(sep, "um", true)} para juntar sessões e acontecimentos; o botão “Arrumar a ordem” leva cada um para o seu lugar.
          </p>
        )}

        {grupos.map((g) => {
          const pedaco = pedacos.find((p) => p.id === g.pedacoId);
          const indice = pedaco ? pedacos.indexOf(pedaco) : -1;
          return (
            <section key={g.pedacoId ?? "soltos"} id={pedaco ? `pd-${pedaco.id}` : undefined} className="wv-pedaco" style={{ ["--cor" as string]: pedaco?.cor ?? COR_SOLTOS }}>
              {pedaco ? (
                <CabecalhoPedaco pedaco={pedaco} indice={indice} total={pedacos.length} arrumando={!emPrevia && arrumando} />
              ) : (
                pedacos.length > 0 && (
                  <header className="wv-pedaco-cab">
                    <h2>Ainda sem {sep.singular.toLocaleLowerCase("pt-BR")}</h2>
                  </header>
                )
              )}

              {pedaco && (
                <Resumo
                  key={pedaco.resumoEm ?? "vazio"}
                  alvo="pedaco"
                  id={pedaco.id}
                  r={pedaco}
                  pergunta={`Do que se trata ${sep.genero === "f" ? "esta" : "este"} ${sep.singular.toLocaleLowerCase("pt-BR")}?`}
                  convite={`Escrever o resumo ${sep.genero === "f" ? "desta" : "deste"} ${sep.singular.toLocaleLowerCase("pt-BR")}`}
                  classe="wv-resumo-pedaco"
                  somenteLeitura={emPrevia}
                />
              )}

              <ItensDoPedaco pedacoId={g.pedacoId} itens={g.itens} arrumando={!emPrevia && arrumando} somenteLeitura={emPrevia} />
            </section>
          );
        })}

        {!emPrevia &&
          (criando ? (
            <FormPedaco aoFechar={() => setCriando(false)} />
          ) : (
            <button type="button" className="wv-btn wv-novo-pedaco" onClick={() => setCriando(true)}>
              <i className="fas fa-plus" /> {comArtigo(sep, "novo").replace(/^n/, "N")}
            </button>
          ))}
      </div>
    </div>
  );
}

/* ─── Pedaço ────────────────────────────────────────────────── */

function CabecalhoPedaco({ pedaco, indice, total, arrumando }: { pedaco: PedacoDTO; indice: number; total: number; arrumando: boolean }) {
  const { mesaId, acesso, dados, acao } = useWiki();
  const sep = dados.separador;
  const [editando, setEditando] = useState(false);

  async function apagar() {
    const r = await Swal.fire({
      icon: "warning",
      title: `Apagar “${pedaco.titulo}”?`,
      text: `As sessões e os acontecimentos ficam sem ${sep.singular.toLocaleLowerCase("pt-BR")}. O resumo se perde.`,
      showCancelButton: true,
      confirmButtonText: "Apagar",
      cancelButtonText: "Cancelar",
      background: "var(--bg-card)",
      color: "var(--text-main)",
    });
    if (r.isConfirmed) await acao(apagarPedacoWiki(mesaId, pedaco.id));
  }

  if (editando) return <FormPedaco pedaco={pedaco} aoFechar={() => setEditando(false)} />;

  return (
    <header className="wv-pedaco-cab">
      <span className="wv-pedaco-num">
        {sep.singular} {indice + 1}
      </span>
      <h2>{pedaco.titulo}</h2>
      {arrumando && (
        <span className="wv-pedaco-ferramentas">
          <button type="button" className="wv-btn wv-btn--fino" disabled={indice === 0} onClick={() => void acao(moverPedacoWiki(mesaId, pedaco.id, -1))} aria-label="Subir">
            <i className="fas fa-chevron-up" />
          </button>
          <button type="button" className="wv-btn wv-btn--fino" disabled={indice === total - 1} onClick={() => void acao(moverPedacoWiki(mesaId, pedaco.id, 1))} aria-label="Descer">
            <i className="fas fa-chevron-down" />
          </button>
          <button type="button" className="wv-btn wv-btn--fino" onClick={() => setEditando(true)}>
            <i className="fas fa-pen" /> Título e cor
          </button>
          {acesso.narrador && (
            <button type="button" className="wv-btn wv-btn--fino wv-btn-texto--perigo" onClick={() => void apagar()}>
              <i className="fas fa-trash" /> Apagar
            </button>
          )}
        </span>
      )}
    </header>
  );
}

function FormPedaco({ pedaco, aoFechar }: { pedaco?: PedacoDTO; aoFechar: () => void }) {
  const { mesaId, dados, acao } = useWiki();
  const sep = dados.separador;
  const [titulo, setTitulo] = useState(pedaco?.titulo ?? "");
  const [cor, setCor] = useState(pedaco?.cor ?? CORES_CATEGORIA[dados.pedacos.length % CORES_CATEGORIA.length]);
  const [enviando, setEnviando] = useState(false);

  return (
    <form
      className="wv-criar wv-form-pedaco"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!titulo.trim()) return;
        setEnviando(true);
        const r = await acao(salvarPedacoWiki(mesaId, pedaco?.id ?? null, { titulo, cor }));
        setEnviando(false);
        if (r) aoFechar();
      }}
    >
      <input autoFocus maxLength={60} value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder={`Nome ${sep.genero === "f" ? "da" : "do"} ${sep.singular.toLocaleLowerCase("pt-BR")}`} aria-label="Título" />
      <span className="wv-cores" role="group" aria-label="Cor">
        {CORES_CATEGORIA.map((k) => (
          <button key={k} type="button" className={`wv-cor${k === cor ? " on" : ""}`} aria-pressed={k === cor} onClick={() => setCor(k)} style={{ background: k }} aria-label={`Cor ${k}`} />
        ))}
      </span>
      <span className="wv-espaco" />
      <button type="button" className="wv-btn" onClick={aoFechar}>
        Cancelar
      </button>
      <button type="submit" className="wv-btn wv-btn--primario" disabled={!titulo.trim() || enviando}>
        {enviando ? "Salvando…" : pedaco ? "Salvar" : "Criar"}
      </button>
    </form>
  );
}

/* ─── Resumos ───────────────────────────────────────────────── */

// Remonta quando o resumo muda no servidor (key com resumoEm em quem chama).
function Resumo({
  alvo,
  id,
  r,
  pergunta,
  convite,
  classe,
  somenteLeitura = false,
}: {
  alvo: "pedaco" | "sessao";
  id: string;
  r: ResumoDTO;
  pergunta: string;
  convite: string;
  classe: string;
  somenteLeitura?: boolean;
}) {
  const { mesaId, nomeAutor, acao, rico } = useWiki();
  const [editando, setEditando] = useState(false);

  if (editando && !somenteLeitura)
    return (
      <EditorWiki
        inicial={r.resumo}
        placeholder={pergunta}
        rotuloSalvar="Salvar resumo"
        nota="Qualquer pessoa da mesa pode escrever."
        aoCancelar={() => setEditando(false)}
        aoSalvar={async (texto) => {
          const ok = !!(await acao(salvarResumoWiki(mesaId, alvo, id, texto)));
          if (ok) setEditando(false);
          return ok;
        }}
      />
    );

  if (!r.resumo)
    return somenteLeitura ? null : (
      <button type="button" className="wv-vazio-btn" onClick={() => setEditando(true)}>
        <i className="fas fa-pen" /> {convite}
      </button>
    );

  return (
    <div className={classe}>
      <DescricaoRica texto={r.resumo} contexto={rico.contexto} />
      <div className="wv-assinatura">
        <span>
          {r.resumoPor ? nomeAutor(r.resumoPor) : "Alguém da mesa"}
          {r.resumoEm ? ` · ${new Date(r.resumoEm).toLocaleDateString("pt-BR")}` : ""}
        </span>
        {!somenteLeitura && (
          <button type="button" className="wv-btn-texto" onClick={() => setEditando(true)}>
            <i className="fas fa-pen" /> editar
          </button>
        )}
      </div>
    </div>
  );
}

/* ─── Itens ─────────────────────────────────────────────────── */

type Itens = ReturnType<typeof montarLinha>[number]["itens"];

function ItensDoPedaco({ pedacoId, itens, arrumando, somenteLeitura = false }: { pedacoId: string | null; itens: Itens; arrumando: boolean; somenteLeitura?: boolean }) {
  const { mesaId, dados, pagina, acao } = useWiki();
  // Onde está aberto o formulário de acontecimento: no fim (null) ou depois de um item.
  const [novo, setNovo] = useState<{ depoisDeId: string | null } | null>(null);

  const formulario = <NovoAcontecimento pedacoId={pedacoId} depoisDeId={novo?.depoisDeId ?? null} aoFechar={() => setNovo(null)} />;
  const mover = (id: string, vizinhoId: string, depois: boolean) => void acao(moverItemWiki(mesaId, { id, vizinhoId, depois }));

  return (
    <>
      <ol className="wv-itens">
        {itens.length === 0 && <li className="wv-vazio">Nada aqui ainda.</li>}
        {itens.map((it, i) => {
          const sessao = it.tipo === "sessao" ? dados.sessoes.find((s) => s.id === it.id) : undefined;
          const evento = it.tipo === "acontecimento" ? pagina(it.id) : undefined;
          const movido: ItemMovido = { tipo: sessao ? "sessao" : "acontecimento", id: it.id };
          return (
            <li key={it.id} className="wv-item-wrap">
              {sessao && <ItemSessao s={sessao} somenteLeitura={somenteLeitura} />}
              {evento && <ItemAcontecimento p={evento} />}
              {arrumando && (
                <div className="wv-arrumar">
                  <button type="button" className="wv-btn wv-btn--fino" disabled={i === 0} onClick={() => mover(it.id, itens[i - 1].id, false)} aria-label="Subir">
                    <i className="fas fa-chevron-up" />
                  </button>
                  <button type="button" className="wv-btn wv-btn--fino" disabled={i === itens.length - 1} onClick={() => mover(it.id, itens[i + 1].id, true)} aria-label="Descer">
                    <i className="fas fa-chevron-down" />
                  </button>
                  <EscolherPedaco valor={pedacoId} aoMudar={(destino) => void acao(mudarPedacoWiki(mesaId, movido, destino))} />
                  <button type="button" className="wv-btn wv-btn--fino" onClick={() => setNovo({ depoisDeId: it.id })}>
                    <i className="fas fa-plus" /> Acontecimento aqui
                  </button>
                </div>
              )}
              {novo?.depoisDeId === it.id && formulario}
            </li>
          );
        })}
      </ol>

      {!somenteLeitura &&
        (novo && novo.depoisDeId === null ? (
          formulario
        ) : (
          <div className="wv-pedaco-acoes">
            <button type="button" className="wv-btn wv-btn--fino" onClick={() => setNovo({ depoisDeId: null })}>
              <i className="fas fa-bolt" /> Acontecimento
            </button>
          </div>
        ))}
    </>
  );
}

export function EscolherPedaco({ valor, aoMudar }: { valor: string | null; aoMudar: (id: string | null) => void }) {
  const { dados } = useWiki();
  const sep = dados.separador;
  return (
    <select className="wv-select" value={valor ?? ""} onChange={(e) => aoMudar(e.target.value || null)} aria-label={sep.singular}>
      <option value="">sem {sep.singular.toLocaleLowerCase("pt-BR")}</option>
      {dados.pedacos.map((p) => (
        <option key={p.id} value={p.id}>
          {p.titulo}
        </option>
      ))}
    </select>
  );
}

function NovoAcontecimento({ pedacoId, depoisDeId, aoFechar }: { pedacoId: string | null; depoisDeId: string | null; aoFechar: () => void }) {
  const { mesaId, dados, acao, abrir } = useWiki();
  const [nome, setNome] = useState("");
  const [dia, setDia] = useState<number | null>(null);
  const [enviando, setEnviando] = useState(false);

  return (
    <form
      className="wv-novo-evento"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!nome.trim()) return;
        setEnviando(true);
        const r = await acao(criarAcontecimentoWiki(mesaId, { nome, pedacoId, dia, depoisDeId: depoisDeId ?? undefined }));
        setEnviando(false);
        if (!r) return;
        aoFechar();
        // Já havia uma página com esse nome: mostra qual é, em vez de sumir sem dizer nada.
        if (r.existente) abrir(r.id);
      }}
    >
      <i className="fas fa-bolt" />
      <input autoFocus maxLength={80} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="O que aconteceu? (vira uma página)" aria-label="Nome do acontecimento" />
      {dados.calendario && <CampoData calendario={dados.calendario} valor={dia} aoMudar={setDia} />}
      <button type="button" className="wv-btn" onClick={aoFechar}>
        Cancelar
      </button>
      <button type="submit" className="wv-btn wv-btn--primario" disabled={!nome.trim() || enviando}>
        {enviando ? "Criando…" : "Criar"}
      </button>
    </form>
  );
}

function ItemSessao({ s, somenteLeitura = false }: { s: SessaoCronicaDTO; somenteLeitura?: boolean }) {
  const { dados } = useWiki();
  const notas = dados.notas.filter((n) => n.publica && n.sessaoId === s.id);
  return (
    <div className={`wv-item${s.ativa ? " wv-item--vivo" : ""}`} id={`cr-${s.id}`}>
      <span className="wv-no wv-no--sessao">{s.numero ?? <i className="fas fa-dice-d20" />}</span>
      <div className="wv-item-corpo">
        <div className="wv-item-cab">
          <h3>{rotuloSessao(s)}</h3>
          <span className="wv-item-meta">
            {s.ativa ? <b className="wv-ao-vivo">● acontecendo agora</b> : s.retroativa ? "jogada antes do Handrolls" : `jogada em ${new Date(s.iniciadaEm).toLocaleDateString("pt-BR")}`}
          </span>
        </div>
        {(!s.ativa || s.resumo) && (
          <Resumo
            key={s.resumoEm ?? "vazio"}
            alvo="sessao"
            id={s.id}
            r={s}
            pergunta="O que aconteceu nesta sessão?"
            convite="Ninguém resumiu esta sessão ainda. Escrever"
            classe="wv-resumo"
            somenteLeitura={somenteLeitura}
          />
        )}
        {notas.length > 0 && <NotasDaSessao notas={notas} />}
        {s.ativa && notas.length === 0 && <p className="wv-vazio">As anotações compartilhadas durante a sessão aparecem aqui.</p>}
      </div>
    </div>
  );
}

function NotasDaSessao({ notas }: { notas: NotaCitanteDTO[] }) {
  const { nomeAutor, rico } = useWiki();
  const [abertas, setAbertas] = useState(notas.length <= 2);
  return (
    <div className="wv-notas">
      <button type="button" className="wv-notas-tit" onClick={() => setAbertas((v) => !v)} aria-expanded={abertas}>
        <i className={`fas fa-chevron-${abertas ? "down" : "right"}`} /> {notas.length} {notas.length === 1 ? "anotação compartilhada" : "anotações compartilhadas"}
      </button>
      {abertas &&
        notas.map((n) => (
          <div key={n.id} className="wv-nota">
            <div className="wv-nota-tit">
              <b>{nomeAutor(n.autorId)}</b>
              {n.titulo && <small>{n.titulo}</small>}
            </div>
            <DescricaoRica texto={n.corpo} contexto={rico.contexto} />
          </div>
        ))}
    </div>
  );
}

function ItemAcontecimento({ p }: { p: PaginaDTO }) {
  const { mesaId, acesso, dados, abrir, acao, rico } = useWiki();
  const oculto = p.visibilidade === "oculta";
  return (
    <div className={`wv-item${oculto ? " wv-item--oculto" : ""}`} id={`cr-${p.id}`}>
      <span className="wv-no wv-no--evento">
        <i className="fas fa-bolt" />
      </span>
      <div className="wv-item-corpo">
        <div className="wv-item-cab">
          <h3>
            <a
              href={`?pagina=${p.id}`}
              onClick={(e) => {
                if (e.ctrlKey || e.metaKey || e.shiftKey) return;
                e.preventDefault();
                abrir(p.id);
              }}
            >
              {p.nome}
            </a>
          </h3>
          {p.dia !== null && dados.calendario ? (
            <span className="wv-item-meta wv-data">{rotuloDia(p.dia, dados.calendario.config)}</span>
          ) : (
            <span className="wv-item-meta">sem data</span>
          )}
        </div>
        {oculto && (
          <p className="wv-oculta-linha">
            <i className="fas fa-lock" /> Oculto para os jogadores.
            {acesso.narrador && (
              <button type="button" className="wv-btn-texto" onClick={() => void acao(revelarFichaDiario(mesaId, p.id))}>
                Revelar à mesa
              </button>
            )}
          </p>
        )}
        {p.visibilidade === "privada" && (
          <p className="wv-oculta-linha">
            <i className="fas fa-user-lock" /> Privada: só você e o narrador veem.
          </p>
        )}
        {p.resumo ? (
          <div className="wv-resumo">
            <DescricaoRica texto={p.resumo} contexto={rico.contexto} />
          </div>
        ) : (
          <p className="wv-vazio">{podeEditar(acesso, p) ? "Abra a página para contar o que houve." : "Ninguém contou o que houve ainda."}</p>
        )}
      </div>
    </div>
  );
}
