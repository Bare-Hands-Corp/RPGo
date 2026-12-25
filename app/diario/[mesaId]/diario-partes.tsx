"use client";

import { useMemo, useState } from "react";
import Swal from "sweetalert2";
import { createClient } from "@/lib/supabase/client";
import { exigir } from "@/lib/acoes";
import { imagensDeRica } from "@/lib/descricao-rica";
import type { ConfigMencao } from "@/lib/diario-mencao";
import { numeroSugerido } from "@/lib/diario-sessao";
import {
  RELACAO_FICHA,
  STATUS_FICHA,
  TIPOS_FICHA,
  extrairAtalhos,
  rotuloSessao,
  type CamposFicha,
  type FichaDiarioDTO,
  type MencaoDiarioDTO,
  type NotaDiarioDTO,
  type RelacaoDTO,
  type SessaoDiarioDTO,
  type TipoFichaDiario,
} from "@/lib/diario-tipos";
import { DescricaoRica } from "@/components/descricao-rica/descricao-rica";
import { NovaRelacao } from "./relacao-editor";
import { EditorRico } from "@/components/descricao-rica/editor-rico";
import type { ContextoRico, OpcaoRef } from "@/components/descricao-rica/atomos";
import {
  apagarFichaDiario,
  apagarNotaDiario,
  criarFichaDiario,
  criarSessaoAnteriorDiario,
  criarNotaDiario,
  editarFichaDiario,
  definirEditoresFichaDiario,
  editarNotaDiario,
  mesclarFichaDiario,
  adicionarRetratoDiario,
  atualizarRetratoDiario,
  nomearSessaoDiario,
  publicarFichaDiario,
  removerRelacaoDiario,
  removerRetratoDiario,
  publicarNotaDiario,
  revelarFichaDiario,
} from "./actions";

export const ENTRE = "entre"; // "Entre sessÃµes" (sessaoId nulo)
const NOVA_SESSAO = "__nova-sessao__";

// Pede número e título de uma sessão jogada antes do sistema e a registra. Erros do servidor
// (ex.: "a sessão 7 já está registrada") aparecem dentro do próprio diálogo, sem fechá-lo.
export async function registrarSessaoAnterior(mesaId: string, sessoes: SessaoDiarioDTO[]): Promise<SessaoDiarioDTO | null> {
  const sugerido = numeroSugerido(sessoes.map((s) => s.numero));
  const r = await Swal.fire<SessaoDiarioDTO>({
    title: "Registrar sessão anterior",
    html:
      `<p style="margin:0 0 12px;font-size:14px;opacity:.8">Uma sessão que vocês jogaram antes de usar o diário. ` +
      `Ela entra na ordem pelo número, e qualquer um da mesa pode anotar nela.</p>` +
      `<input id="sa-numero" class="swal2-input" type="number" min="1" max="9999" placeholder="Número da sessão" value="${sugerido ?? ""}">` +
      `<input id="sa-titulo" class="swal2-input" maxlength="80" placeholder="Título (opcional)">`,
    focusConfirm: false,
    showCancelButton: true,
    confirmButtonText: "Registrar",
    cancelButtonText: "Cancelar",
    background: "var(--bg-card)",
    color: "var(--text-main)",
    didOpen: () => document.getElementById("sa-numero")?.focus(),
    preConfirm: async () => {
      const numero = Number((document.getElementById("sa-numero") as HTMLInputElement | null)?.value);
      const titulo = (document.getElementById("sa-titulo") as HTMLInputElement | null)?.value ?? "";
      if (!Number.isInteger(numero) || numero < 1 || numero > 9999) {
        Swal.showValidationMessage("Informe o número da sessão (1 a 9999).");
        return false;
      }
      try {
        return exigir(await criarSessaoAnteriorDiario(mesaId, { numero, titulo })).sessao;
      } catch (e) {
        Swal.showValidationMessage(e instanceof Error ? e.message : "Falha ao registrar a sessão.");
        return false;
      }
    },
  });
  return r.isConfirmed && r.value ? r.value : null;
}

// As sessões do servidor mais as que acabaram de ser registradas aqui (a lista do servidor
// só chega com a próxima atualização). Mais recente primeiro, como o servidor manda.
export function useSessoesComNovas(sessoes: SessaoDiarioDTO[]) {
  const [novas, setNovas] = useState<SessaoDiarioDTO[]>([]);
  const todas = useMemo(
    () => [...sessoes, ...novas.filter((n) => !sessoes.some((s) => s.id === n.id))].sort((a, b) => b.iniciadaEm.localeCompare(a.iniciadaEm)),
    [sessoes, novas],
  );
  return { todas, adicionar: (s: SessaoDiarioDTO) => setNovas((l) => [...l, s]) };
}

// Escolhe a sessão de uma anotação: as da mesa, "Entre sessões" ou uma sessão anterior ao
// sistema, que é registrada na hora. `valor` é o id da sessão ou ENTRE.
export function SeletorSessao({
  mesaId,
  sessoes,
  valor,
  aoMudar,
  aoRegistrar,
  className,
  rotulo = "Escolher a sessão da anotação",
  extras = [],
}: {
  mesaId: string;
  // Já com as sessões novas (useSessoesComNovas).
  sessoes: SessaoDiarioDTO[];
  valor: string;
  aoMudar: (valor: string) => void;
  aoRegistrar: (sessao: SessaoDiarioDTO) => void;
  className?: string;
  rotulo?: string;
  // Outros destinos (o caderno oferece "sobre o arco, escrito depois").
  extras?: { valor: string; rotulo: string }[];
}) {
  async function mudou(v: string) {
    if (v !== NOVA_SESSAO) return aoMudar(v);
    const nova = await registrarSessaoAnterior(mesaId, sessoes);
    if (!nova) return;
    aoRegistrar(nova);
    aoMudar(nova.id);
  }
  return (
    <select className={className} value={valor} onChange={(e) => void mudou(e.target.value)} aria-label={rotulo}>
      {sessoes.map((s) => (
        <option key={s.id} value={s.id}>
          {rotuloSessao(s)}
          {s.ativa ? " (ativa)" : ""}
        </option>
      ))}
      {extras.map((x) => (
        <option key={x.valor} value={x.valor}>
          {x.rotulo}
        </option>
      ))}
      <option value={ENTRE}>Entre sessões</option>
      <option value={NOVA_SESSAO}>＋ Registrar sessão anterior…</option>
    </select>
  );
}

export function avisar(texto: string) {
  void Swal.fire({ icon: "error", title: "Erro", text: texto, background: "var(--bg-card)", color: "var(--text-main)" });
}

export async function confirmar(texto: string): Promise<boolean> {
  const r = await Swal.fire({
    icon: "warning",
    title: texto,
    showCancelButton: true,
    confirmButtonText: "Apagar",
    cancelButtonText: "Cancelar",
    background: "var(--bg-card)",
    color: "var(--text-main)",
  });
  return r.isConfirmed;
}

export const iconeDoTipo = (t: TipoFichaDiario) => TIPOS_FICHA.find((x) => x.id === t)?.icone ?? "fa-address-card";


export function NomearSessao({
  mesaId,
  sessao,
  aoFechar,
  aoSalvar,
}: {
  mesaId: string;
  sessao: SessaoDiarioDTO;
  aoFechar: () => void;
  aoSalvar: () => void;
}) {
  const [numero, setNumero] = useState(sessao.numero?.toString() ?? "");
  const [titulo, setTitulo] = useState(sessao.titulo ?? "");
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    setSalvando(true);
    try {
      exigir(await nomearSessaoDiario(mesaId, sessao.id, numero.trim() ? Number(numero) : null, titulo));
      aoSalvar();
    } catch (e) {
      avisar(e instanceof Error ? e.message : "Falha ao salvar.");
    } finally {
      setSalvando(false);
    }
  }
  return (
    <div className="diario-form diario-nota">
      <div className="diario-form-linha">
        <label style={{ flex: "0 0 110px" }}>
          NÃºmero
          <input type="number" min={1} max={9999} value={numero} onChange={(e) => setNumero(e.target.value)} />
        </label>
        <label>
          TÃ­tulo
          <input type="text" maxLength={80} value={titulo} placeholder="A fuga de Enies Lobby" onChange={(e) => setTitulo(e.target.value)} />
        </label>
      </div>
      <div className="diario-form-acoes">
        <button type="button" className="diario-btn" onClick={aoFechar} disabled={salvando}>
          Cancelar
        </button>
        <button type="button" className="diario-btn diario-btn--primario" onClick={() => void salvar()} disabled={salvando}>
          Salvar
        </button>
      </div>
    </div>
  );
}


/* â”€â”€â”€ Visibilidade â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

export function SeloVisibilidade({ visibilidade }: { visibilidade: string }) {
  const publica = visibilidade === "publica";
  const oculta = visibilidade === "oculta";
  return (
    <span
      className={`diario-selo${publica ? " diario-selo--publica" : ""}`}
      title={publica ? "VisÃ­vel para toda a mesa" : oculta ? "Na wiki, mas sÃ³ o narrador vÃª, atÃ© revelar" : "SÃ³ vocÃª e o narrador"}
    >
      <i className={`fas ${publica ? "fa-earth-americas" : "fa-lock"}`} /> {publica ? "PÃºblica" : oculta ? "Oculta" : "Privada"}
    </span>
  );
}

// Publica ou volta a privada. Publicar uma ficha com o nome de uma pÃºblica que jÃ¡
// existe pergunta se Ã© pra mesclar (as menÃ§Ãµes passam pra pÃºblica) ou publicar assim mesmo.
export async function alternarVisibilidadeFicha(
  mesaId: string,
  f: FichaDiarioDTO,
  aoMudou: (abrirId?: string) => void,
) {
  try {
    if (f.visibilidade === "oculta") {
      exigir(await publicarFichaDiario(mesaId, f.id, "privada"));
      return aoMudou();
    }
    if (f.visibilidade === "publica") {
      const r = await Swal.fire({
        icon: "question",
        title: "Tornar a ficha privada?",
        text: "Os outros jogadores deixam de vÃª-la e os editores extras sÃ£o removidos.",
        showCancelButton: true,
        confirmButtonText: "Tornar privada",
        cancelButtonText: "Cancelar",
        background: "var(--bg-card)",
        color: "var(--text-main)",
      });
      if (!r.isConfirmed) return;
      exigir(await publicarFichaDiario(mesaId, f.id, "privada"));
      return aoMudou();
    }
    const r = exigir(await publicarFichaDiario(mesaId, f.id, "publica"));
    if (!r.conflito) return aoMudou();
    const c = r.conflito;
    const resp = await Swal.fire({
      icon: "question",
      title: `JÃ¡ existe â€œ${c.nome}â€ na Ã¡rea pÃºblica`,
      text: "Mesclar liga as suas menÃ§Ãµes Ã  ficha pÃºblica e guarda o que vocÃª sabia como anotaÃ§Ã£o privada. Publicar assim mesmo cria uma segunda ficha.",
      showCancelButton: true,
      showDenyButton: true,
      confirmButtonText: "Mesclar",
      denyButtonText: "Publicar assim mesmo",
      cancelButtonText: "Cancelar",
      background: "var(--bg-card)",
      color: "var(--text-main)",
    });
    if (resp.isConfirmed) {
      const m = exigir(await mesclarFichaDiario(mesaId, f.id, c.id));
      return aoMudou(m.destinoId);
    }
    if (resp.isDenied) {
      exigir(await publicarFichaDiario(mesaId, f.id, "publica", true));
      return aoMudou();
    }
  } catch (e) {
    avisar(e instanceof Error ? e.message : "Falha ao mudar a visibilidade.");
  }
}

export async function alternarVisibilidadeNota(mesaId: string, n: NotaDiarioDTO, aoMudou: () => void) {
  try {
    exigir(await publicarNotaDiario(mesaId, n.id, n.visibilidade === "publica" ? "privada" : "publica"));
    aoMudou();
  } catch (e) {
    avisar(e instanceof Error ? e.message : "Falha ao mudar a visibilidade.");
  }
}

export function EditoresFicha({
  mesaId,
  ficha,
  membros,
  aoSalvar,
}: {
  mesaId: string;
  ficha: FichaDiarioDTO;
  membros: { id: string; nome: string }[];
  aoSalvar: () => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [sel, setSel] = useState<string[]>(ficha.editores);
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    setSalvando(true);
    try {
      exigir(await definirEditoresFichaDiario(mesaId, ficha.id, sel));
      setAberto(false);
      aoSalvar();
    } catch (e) {
      avisar(e instanceof Error ? e.message : "Falha ao salvar.");
    } finally {
      setSalvando(false);
    }
  }
  return (
    <div className="diario-editores">
      <button type="button" className="diario-btn" onClick={() => setAberto((v) => !v)} aria-expanded={aberto}>
        <i className="fas fa-user-pen" /> Editores{ficha.editores.length > 0 ? ` (${ficha.editores.length})` : ""}
      </button>
      {aberto && (
        <div className="diario-editores-painel">
          <p className="diario-aviso">AlÃ©m de vocÃª e do narrador, quem pode editar esta ficha:</p>
          {membros.length === 0 && <p className="diario-aviso">NinguÃ©m mais na mesa.</p>}
          {membros.map((m) => (
            <label key={m.id} className="diario-check">
              <input
                type="checkbox"
                checked={sel.includes(m.id)}
                onChange={(e) => setSel(e.target.checked ? [...sel, m.id] : sel.filter((x) => x !== m.id))}
              />{" "}
              {m.nome}
            </label>
          ))}
          <div className="diario-form-acoes">
            <button type="button" className="diario-btn" onClick={() => setAberto(false)} disabled={salvando}>
              Cancelar
            </button>
            <button type="button" className="diario-btn diario-btn--primario" onClick={() => void salvar()} disabled={salvando}>
              Salvar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function NotaCard({
  nota,
  contexto,
  autor,
  dataJogo,
  podeEditar,
  aoEditar,
  aoApagar,
  aoAlternarVisibilidade,
}: {
  nota: NotaDiarioDTO;
  contexto: ContextoRico;
  autor: string | null;
  // A data do jogo em que foi anotada (calendÃ¡rio da mesa).
  dataJogo?: string | null;
  podeEditar: boolean;
  aoEditar: () => void;
  aoApagar: () => void;
  // SÃ³ o autor: publica ou volta a privada.
  aoAlternarVisibilidade?: () => void;
}) {
  return (
    <article className={`diario-nota${nota.importante ? " diario-nota--importante" : ""}`}>
      <div className="diario-nota-meta">
        {nota.importante && <i className="fas fa-star" style={{ color: "var(--warning)" }} title="Importante" />}
        <span>{new Date(nota.criadaEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span>
        {dataJogo && (
          <span title="Data no jogo">
            <i className="fas fa-calendar-day" /> {dataJogo}
          </span>
        )}
        {autor && (
          <span>
            <i className="fas fa-user" /> {autor}
          </span>
        )}
        <SeloVisibilidade visibilidade={nota.visibilidade} />
        {nota.tags.map((t) => (
          <span key={t} className="diario-tag">
            #{t}
          </span>
        ))}
        {podeEditar && (
          <span className="diario-nota-acoes">
            {aoAlternarVisibilidade && (
              <button
                type="button"
                className="diario-btn"
                onClick={aoAlternarVisibilidade}
                title={nota.visibilidade === "publica" ? "Tornar privada" : "Publicar para a mesa"}
                aria-label={nota.visibilidade === "publica" ? "Tornar privada" : "Publicar para a mesa"}
              >
                <i className={`fas ${nota.visibilidade === "publica" ? "fa-lock" : "fa-earth-americas"}`} />
              </button>
            )}
            <button type="button" className="diario-btn" onClick={aoEditar} aria-label="Editar anotaÃ§Ã£o">
              <i className="fas fa-pen" />
            </button>
            <button type="button" className="diario-btn diario-btn--perigo" onClick={aoApagar} aria-label="Apagar anotaÃ§Ã£o">
              <i className="fas fa-trash" />
            </button>
          </span>
        )}
      </div>
      {nota.titulo && <h4 className="diario-nota-titulo">{nota.titulo}</h4>}
      <DescricaoRica texto={nota.corpo} contexto={contexto} />
    </article>
  );
}

/* â”€â”€â”€ Editor com imagem â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

// Envia a imagem pro Storage (caminho difÃ­cil de adivinhar, como os retratos).
export async function enviarImagem(mesaId: string, meuId: string, arquivo: File): Promise<string> {
  if (!arquivo.type.startsWith("image/")) throw new Error("SÃ³ imagens.");
  if (arquivo.size > 8 * 1024 * 1024) throw new Error("Imagem passa de 8 MB.");
  const ext = (arquivo.type.split("/")[1] ?? "png").replace(/[^a-z0-9]/gi, "").slice(0, 5) || "png";
  const caminho = `diario/${mesaId}/${meuId}/${crypto.randomUUID()}.${ext}`;
  const supabase = createClient();
  const { error } = await supabase.storage.from("avatars").upload(caminho, arquivo, { contentType: arquivo.type });
  if (error) throw error;
  return supabase.storage.from("avatars").getPublicUrl(caminho).data.publicUrl;
}

// Editor rico com imagem: colar (Ctrl+V), arrastar ou o botÃ£o "Imagem". Ela
// entra no ponto do cursor e aparece no prÃ³prio editor.
export function EditorComImagem({
  mesaId,
  meuId,
  valor,
  onChange,
  refs,
  cfg,
  contexto,
  placeholder,
}: {
  mesaId: string;
  meuId: string;
  valor: string;
  onChange: (v: string) => void;
  refs: OpcaoRef[];
  // O que o `@` e o `[[ ]]` oferecem (pÃ¡ginas, sessÃµes, eventos, calendÃ¡rio).
  cfg: ConfigMencao;
  contexto: ContextoRico;
  placeholder: string;
}) {
  return (
    <div className="diario-editor-caixa">
      <EditorRico
        valor={valor}
        onChange={onChange}
        refs={refs}
        contexto={contexto}
        placeholder={placeholder}
        enviarImagem={(arquivo) => enviarImagem(mesaId, meuId, arquivo)}
        mencoes={cfg}
      />
    </div>
  );
}

/* â”€â”€â”€ FormulÃ¡rio de anotaÃ§Ã£o â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

export function NotaForm({
  mesaId,
  meuId,
  inicial,
  sessaoPadrao,
  sessoes,
  refs,
  cfg,
  contexto,
  aoFechar,
  aoSalvar,
}: {
  mesaId: string;
  meuId: string;
  inicial: NotaDiarioDTO | null;
  sessaoPadrao: string | null;
  sessoes: SessaoDiarioDTO[];
  refs: OpcaoRef[];
  cfg: ConfigMencao;
  contexto: ContextoRico;
  aoFechar: () => void;
  aoSalvar: () => void;
}) {
  const [titulo, setTitulo] = useState(inicial?.titulo ?? "");
  const [corpo, setCorpo] = useState(inicial?.corpo ?? "");
  const [tags, setTags] = useState(inicial?.tags.join(", ") ?? "");
  const [importante, setImportante] = useState(inicial?.importante ?? false);
  const [sessao, setSessao] = useState<string>(inicial ? (inicial.sessaoId ?? ENTRE) : (sessaoPadrao ?? ENTRE));
  const { todas: todasSessoes, adicionar: adicionarSessao } = useSessoesComNovas(sessoes);
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    setSalvando(true);
    try {
      // `#tag` no texto e "! " no comeÃ§o valem como tag e importante.
      const a = extrairAtalhos(corpo);
      const dados = {
        titulo,
        corpo: a.corpo,
        tags: [...new Set([...tags.split(/[,\s]+/).filter(Boolean), ...a.tags])],
        importante: importante || a.importante,
        sessaoId: sessao === ENTRE ? null : sessao,
      };
      if (inicial) exigir(await editarNotaDiario(mesaId, inicial.id, dados));
      else exigir(await criarNotaDiario(mesaId, dados));
      aoSalvar();
    } catch (e) {
      avisar(e instanceof Error ? e.message : "Falha ao salvar.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="diario-form">
      <h2>{inicial ? "Editar anotaÃ§Ã£o" : "Nova anotaÃ§Ã£o"}</h2>
      <label>
        TÃ­tulo (opcional)
        <input type="text" maxLength={80} value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: O mapa de Alabasta" />
      </label>
      <EditorComImagem
        mesaId={mesaId}
        meuId={meuId}
        valor={corpo}
        onChange={setCorpo}
        refs={refs}
        cfg={cfg}
        contexto={contexto}
        placeholder="O que aconteceu? (@ menciona uma pÃ¡gina Â· [[ ]] liga a um tempo)"
      />
      <div className="diario-form-linha">
        <label>
          SessÃ£o
          <SeletorSessao mesaId={mesaId} sessoes={todasSessoes} valor={sessao} aoMudar={setSessao} aoRegistrar={adicionarSessao} />
        </label>
        <label>
          Tags (separadas por vÃ­rgula)
          <input type="text" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="pista, mapa" />
        </label>
      </div>
      <label className="diario-check">
        <input type="checkbox" checked={importante} onChange={(e) => setImportante(e.target.checked)} /> Importante
      </label>
      <div className="diario-form-acoes">
        <button type="button" className="diario-btn" onClick={aoFechar} disabled={salvando}>
          Cancelar
        </button>
        <button
          type="button"
          className="diario-btn diario-btn--primario"
          onClick={() => void salvar()}
          disabled={salvando || !corpo.trim()}
        >
          {salvando ? "Salvando..." : "Salvar"}
        </button>
      </div>
    </div>
  );
}

/* â”€â”€â”€ Fichas â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

// Edita a pÃ¡gina: o autor, ou (na pÃºblica) o narrador e os editores que o autor escolheu.
const souAutorOuEditor = (f: FichaDiarioDTO, meuId: string, ehNarrador: boolean) =>
  f.autorId === meuId || (f.visibilidade === "publica" && (ehNarrador || f.editores.includes(meuId)));

/* â”€â”€â”€ Retratos: vÃ¡rios, com legenda â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

function GaleriaRetratos({
  mesaId,
  meuId,
  ficha,
  podeEditar,
  aoAtualizar,
}: {
  mesaId: string;
  meuId: string;
  ficha: FichaDiarioDTO;
  podeEditar: boolean;
  aoAtualizar: () => void;
}) {
  const lista = ficha.retratos.length > 0 ? ficha.retratos : ficha.retratoUrl ? [{ id: "legado", url: ficha.retratoUrl, legenda: "" }] : [];
  const [sel, setSel] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const atual = lista[Math.min(sel, Math.max(0, lista.length - 1))];

  async function adicionar(arq: File) {
    setEnviando(true);
    try {
      const url = await enviarImagem(mesaId, meuId, arq);
      exigir(await adicionarRetratoDiario(mesaId, ficha.id, url));
      setSel(lista.length);
      aoAtualizar();
    } catch (e) {
      avisar(e instanceof Error ? e.message : "Falha ao enviar a imagem.");
    } finally {
      setEnviando(false);
    }
  }

  async function mudar(id: string, mudanca: { legenda?: string; principal?: boolean }) {
    try {
      exigir(await atualizarRetratoDiario(mesaId, id, mudanca));
      if (mudanca.principal) setSel(0);
      aoAtualizar();
    } catch (e) {
      avisar(e instanceof Error ? e.message : "Falha ao salvar.");
    }
  }

  async function remover(id: string) {
    if (!(await confirmar("Remover este retrato?"))) return;
    try {
      exigir(await removerRetratoDiario(mesaId, id));
      setSel(0);
      aoAtualizar();
    } catch (e) {
      avisar(e instanceof Error ? e.message : "Falha ao remover.");
    }
  }

  return (
    <div className="diario-retratos">
      <div className="diario-polaroid">
        {atual ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={atual.url} alt={atual.legenda} />
        ) : (
          <div className="diario-polaroid-vazio">
            <i className={`fas ${iconeDoTipo(ficha.tipo)}`} />
          </div>
        )}
      </div>
      {atual && podeEditar && atual.id !== "legado" ? (
        <input
          key={atual.id}
          className="diario-legenda"
          type="text"
          maxLength={120}
          defaultValue={atual.legenda}
          placeholder="Legenda (ex.: cartaz Â· SessÃ£o 8)"
          aria-label="Legenda do retrato"
          onBlur={(e) => e.target.value !== atual.legenda && void mudar(atual.id, { legenda: e.target.value })}
        />
      ) : (
        atual?.legenda && <div className="diario-legenda diario-legenda--texto">{atual.legenda}</div>
      )}
      <div className="diario-miniaturas">
        {lista.map((r, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <button key={r.id} type="button" className={i === sel ? "on" : ""} onClick={() => setSel(i)} title={r.legenda || `Retrato ${i + 1}`} aria-label={r.legenda || `Retrato ${i + 1}`}>
            <img src={r.url} alt="" />
          </button>
        ))}
        {podeEditar && (
          <label className="diario-miniatura-mais" title="Adicionar retrato">
            {enviando ? "â€¦" : "+"}
            <input
              type="file"
              accept="image/*"
              hidden
              disabled={enviando}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void adicionar(f);
              }}
            />
          </label>
        )}
      </div>
      {atual && podeEditar && atual.id !== "legado" && (
        <div className="diario-retrato-acoes">
          {sel > 0 && (
            <button type="button" className="diario-link" onClick={() => void mudar(atual.id, { principal: true })}>
              tornar principal
            </button>
          )}
          <button type="button" className="diario-link" onClick={() => void remover(atual.id)}>
            remover
          </button>
        </div>
      )}
    </div>
  );
}

/* â”€â”€â”€ RelaÃ§Ãµes com outras pÃ¡ginas â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

function RelacoesFicha({
  mesaId,
  ficha,
  fichas,
  relacoes,
  podeEditar,
  aoAbrirFicha,
  aoAtualizar,
}: {
  mesaId: string;
  ficha: FichaDiarioDTO;
  fichas: FichaDiarioDTO[];
  relacoes: RelacaoDTO[];
  podeEditar: boolean;
  aoAbrirFicha: (id: string) => void;
  aoAtualizar: () => void;
}) {
  const de = relacoes.filter((r) => r.deId === ficha.id);
  const para = relacoes.filter((r) => r.paraId === ficha.id);
  const nome = (id: string) => fichas.find((f) => f.id === id);
  const membros = para.filter((r) => /membro/i.test(r.verbo)).map((r) => nome(r.deId)).filter((f): f is FichaDiarioDTO => !!f);
  const classe = (f: FichaDiarioDTO) => `desc-mencao desc-mencao--${f.tipo}`;

  async function tirar(id: string) {
    try {
      exigir(await removerRelacaoDiario(mesaId, id));
      aoAtualizar();
    } catch (e) {
      avisar(e instanceof Error ? e.message : "Falha ao remover.");
    }
  }

  if (de.length === 0 && para.length === 0 && !podeEditar) return null;
  return (
    <>
      <h3 className="diario-grupo-titulo">RelaÃ§Ãµes</h3>
      {membros.length > 0 && (
        <p className="diario-aviso">
          Membros:{" "}
          {membros.map((m, i) => (
            <span key={m.id}>
              {i > 0 ? ", " : ""}
              <button type="button" className={`${classe(m)} diario-mencao-botao`} onClick={() => aoAbrirFicha(m.id)}>
                {m.nome}
              </button>
            </span>
          ))}
        </p>
      )}
      <div className="diario-relacoes">
        {de.map((r) => {
          const f = nome(r.paraId);
          return (
            <div key={r.id} className="diario-relacao">
              <span>{r.verbo}</span>
              {f ? (
                <button type="button" className={`${classe(f)} diario-mencao-botao`} onClick={() => aoAbrirFicha(f.id)}>
                  {f.nome}
                </button>
              ) : (
                <span className="desc-mencao desc-mencao--vazia">pÃ¡gina que nÃ£o existe</span>
              )}
              {podeEditar && (
                <button type="button" className="diario-link" onClick={() => void tirar(r.id)} aria-label="Remover relaÃ§Ã£o">
                  Ã—
                </button>
              )}
            </div>
          );
        })}
        {para
          .filter((r) => !/membro/i.test(r.verbo))
          .map((r) => {
            const f = nome(r.deId);
            return f ? (
              <div key={r.id} className="diario-relacao diario-relacao--entrada">
                <button type="button" className={`${classe(f)} diario-mencao-botao`} onClick={() => aoAbrirFicha(f.id)}>
                  {f.nome}
                </button>
                <span>{r.verbo} esta pÃ¡gina</span>
              </div>
            ) : null;
          })}
      </div>
      {podeEditar && <NovaRelacao mesaId={mesaId} ficha={ficha} fichas={fichas} aoErro={avisar} aoAdicionou={aoAtualizar} />}
    </>
  );
}


export function FichaForm({
  mesaId,
  meuId,
  inicial,
  refs,
  cfg,
  contexto,
  aoFechar,
  aoSalvar,
}: {
  mesaId: string;
  meuId: string;
  inicial: FichaDiarioDTO | null;
  refs: OpcaoRef[];
  cfg: ConfigMencao;
  contexto: ContextoRico;
  aoFechar: () => void;
  aoSalvar: (id: string | null) => void;
}) {
  const [tipo, setTipo] = useState<TipoFichaDiario>(inicial?.tipo ?? "personagem");
  const [nome, setNome] = useState(inicial?.nome ?? "");
  const [apelidos, setApelidos] = useState(inicial?.apelidos.join(", ") ?? "");
  const [campos, setCampos] = useState<CamposFicha>(inicial?.campos ?? {});
  const [resumo, setResumo] = useState(inicial?.resumo ?? "");
  const [salvando, setSalvando] = useState(false);
  // O resumo sÃ³ enxerga as outras fichas (nÃ£o ela mesma, que ainda pode nem existir).
  const refsSemEla = useMemo(() => refs.filter((r) => !(r.tipo === "ficha" && r.id === inicial?.id)), [refs, inicial]);

  async function salvar() {
    setSalvando(true);
    try {
      const dados = {
        tipo,
        nome,
        apelidos: apelidos.split(",").map((a) => a.trim()).filter(Boolean),
        retratoUrl: inicial?.retratoUrl ?? null,
        campos,
        resumo,
      };
      if (inicial) {
        exigir(await editarFichaDiario(mesaId, inicial.id, dados));
        aoSalvar(inicial.id);
      } else {
        const r = exigir(await criarFichaDiario(mesaId, dados));
        aoSalvar(r.id);
      }
    } catch (e) {
      avisar(e instanceof Error ? e.message : "Falha ao salvar.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="diario-form">
      <h2>{inicial ? "Editar ficha" : "Nova ficha"}</h2>
      <div className="diario-form-linha">
        <label>
          Tipo
          <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoFichaDiario)}>
            {TIPOS_FICHA.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nome}
              </option>
            ))}
          </select>
        </label>
        <label>
          Nome
          <input type="text" maxLength={80} value={nome} onChange={(e) => setNome(e.target.value)} autoFocus />
        </label>
        <label>
          Apelidos (vÃ­rgula)
          <input type="text" value={apelidos} onChange={(e) => setApelidos(e.target.value)} />
        </label>
      </div>
      <div className="diario-form-linha">
        <label>
          Status
          <select value={campos.status ?? ""} onChange={(e) => setCampos({ ...campos, status: e.target.value || undefined })}>
            <option value="">â€”</option>
            {STATUS_FICHA.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label>
          RelaÃ§Ã£o
          <select value={campos.relacao ?? ""} onChange={(e) => setCampos({ ...campos, relacao: e.target.value || undefined })}>
            <option value="">â€”</option>
            {RELACAO_FICHA.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label>
          Visto em
          <input
            type="text"
            maxLength={120}
            value={campos.visto ?? ""}
            onChange={(e) => setCampos({ ...campos, visto: e.target.value || undefined })}
          />
        </label>
      </div>
      <p className="diario-aviso">Os retratos (vÃ¡rios, com legenda) ficam na pÃ¡gina da pessoa ou do lugar.</p>
      <label>
        Biografia: o que se sabe
        <EditorComImagem
          mesaId={mesaId}
          meuId={meuId}
          valor={resumo}
          onChange={setResumo}
          refs={refsSemEla}
          cfg={cfg}
          contexto={contexto}
          placeholder="Escreva como preferir: quem Ã©, o que jÃ¡ aconteceu, tudo o que se sabe. (@ menciona, cole imagens)"
        />
      </label>
      <div className="diario-form-acoes">
        <button type="button" className="diario-btn" onClick={aoFechar} disabled={salvando}>
          Cancelar
        </button>
        <button
          type="button"
          className="diario-btn diario-btn--primario"
          onClick={() => void salvar()}
          disabled={salvando || !nome.trim()}
        >
          {salvando ? "Salvando..." : "Salvar"}
        </button>
      </div>
    </div>
  );
}
