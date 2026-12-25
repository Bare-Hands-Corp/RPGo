"use client";

// O texto da página (editor do diário) e o histórico de edições.

import { useEffect, useMemo, useState } from "react";
import Swal from "sweetalert2";
import { textoPuroRico } from "@/lib/descricao-rica";
import type { VersaoFichaDTO } from "@/lib/diario-tipos";
import type { PaginaDTO } from "@/lib/diario/paginas";
import { podeEditar } from "@/lib/diario/visibilidade";
import { DescricaoRica } from "@/components/descricao-rica/descricao-rica";
import { EditorDiario } from "@/components/diario-editor/editor-diario";
import { classeDaMencao } from "@/lib/diario-mencao";
import { listarVersoesFichaDiario, restaurarVersaoFichaDiario } from "../actions";
import { enviarImagem } from "../diario-partes";
import { salvarTextoWiki } from "./actions";
import { useWiki } from "./contexto";

// O editor com os botões de salvar e cancelar: texto da página e resumos da linha do tempo.
export function EditorWiki({
  inicial,
  placeholder,
  rotuloSalvar,
  nota,
  aviso,
  semPagina,
  aoSalvar,
  aoCancelar,
}: {
  inicial: string;
  placeholder: string;
  rotuloSalvar: string;
  nota?: string;
  aviso?: string;
  // A página que está sendo escrita não aparece no próprio @.
  semPagina?: string;
  aoSalvar: (texto: string) => Promise<boolean>;
  aoCancelar: () => void;
}) {
  const { mesaId, acesso, rico, paginas, categorias, pagina, categoria } = useWiki();
  const [texto, setTexto] = useState(inicial);
  const [salvando, setSalvando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const citaveis = useMemo(() => paginas.filter((p) => p.id !== semPagina), [paginas, semPagina]);
  const cfg = useMemo(() => ({ ...rico.cfg, entidades: rico.cfg.entidades.filter((e) => e.id !== semPagina) }), [rico.cfg, semPagina]);

  return (
    <div className="wv-editor">
      <EditorDiario
        valor={inicial}
        aoMudar={setTexto}
        placeholder={placeholder}
        cfg={cfg}
        paginas={citaveis}
        categorias={categorias}
        visual={(id) => {
          const p = pagina(id);
          const c = p && categoria(p.categoriaId);
          return c && { icone: c.icone, cor: c.cor, detalhe: c.nome };
        }}
        classe={(tipo, id) => rico.contexto.refs?.[`${tipo}:${id}`]?.classe ?? (tipo === "ficha" ? "desc-mencao--vazia" : classeDaMencao(tipo))}
        enviarImagem={(arquivo) => enviarImagem(mesaId, acesso.userId, arquivo)}
        aoOcupar={setEnviando}
      />
      {aviso && (
        <p className="wv-editor-aviso" role="status">
          <i className="fas fa-triangle-exclamation" /> {aviso}
        </p>
      )}
      <div className="wv-editor-pe">
        {nota && <small>{nota}</small>}
        <span className="wv-espaco" />
        <button type="button" className="wv-btn" disabled={salvando} onClick={aoCancelar}>
          Cancelar
        </button>
        <button
          type="button"
          className="wv-btn wv-btn--primario"
          disabled={salvando || enviando}
          onClick={async () => {
            setSalvando(true);
            await aoSalvar(texto);
            setSalvando(false);
          }}
        >
          {salvando ? "Salvando…" : enviando ? "Enviando imagem…" : rotuloSalvar}
        </button>
      </div>
    </div>
  );
}

// O editor aberto não perde o que foi escrito quando a página muda no servidor.
export function TextoPagina({ p, editavel }: { p: PaginaDTO; editavel: boolean }) {
  const { mesaId, acao, rico } = useWiki();
  // O texto de quando o editor abriu (null = fechado).
  const [partida, setPartida] = useState<string | null>(null);
  // O texto salvo, até a página voltar do servidor.
  const [salvo, setSalvo] = useState<{ texto: string; em: string } | null>(null);
  const atual = salvo?.em === p.atualizadaEm ? salvo.texto : p.resumo;

  if (partida !== null)
    return (
      <EditorWiki
        inicial={partida}
        aviso={
          atual !== partida
            ? `Alguém mudou este texto enquanto você escrevia.${p.visibilidade === "publica" ? " Se você salvar, a outra versão fica no histórico." : ""}`
            : undefined
        }
        placeholder={`O que a mesa sabe sobre ${p.nome}? Use @ para citar outras páginas.`}
        rotuloSalvar="Salvar texto"
        nota="Cada edição fica no histórico."
        semPagina={p.id}
        aoCancelar={() => setPartida(null)}
        aoSalvar={async (texto) => {
          const ok = !!(await acao(salvarTextoWiki(mesaId, p.id, texto)));
          if (ok) {
            setSalvo({ texto: texto.trim(), em: p.atualizadaEm });
            setPartida(null);
          }
          return ok;
        }}
      />
    );

  return (
    <div className="wv-corpo">
      {atual.trim() ? (
        <DescricaoRica texto={atual} contexto={rico.contexto} />
      ) : (
        <p className="wv-vazio">Ninguém escreveu sobre {p.nome} ainda.</p>
      )}
      {editavel && (
        <button type="button" className="wv-btn-texto" onClick={() => setPartida(atual)}>
          <i className="fas fa-pen" /> {atual.trim() ? "Editar texto" : "Escrever"}
        </button>
      )}
    </div>
  );
}

// As versões de antes de cada edição (página pública). Voltar também vira versão.
export function Historico({ p }: { p: PaginaDTO }) {
  const { mesaId, acesso, nomeAutor, acao } = useWiki();
  const [versoes, setVersoes] = useState<VersaoFichaDTO[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aberta, setAberta] = useState<string | null>(null);

  // Recarrega quando a página muda (edição de alguém, ou depois de voltar a uma versão).
  useEffect(() => {
    let vivo = true;
    void listarVersoesFichaDiario(mesaId, p.id).then((r) => {
      if (!vivo) return;
      if (r.ok) setVersoes(r.versoes);
      else setErro(r.erro);
    });
    return () => {
      vivo = false;
    };
  }, [mesaId, p.id, p.atualizadaEm]);

  async function voltar(v: VersaoFichaDTO) {
    const r = await Swal.fire({
      icon: "question",
      title: "Voltar a esta versão?",
      text: v.ficha
        ? "O nome, os apelidos, o texto e a ficha voltam. O de agora também fica no histórico, então dá para refazer."
        : "O nome, os apelidos e o texto voltam (esta versão é de antes de o histórico guardar a ficha). O de agora também fica no histórico.",
      showCancelButton: true,
      confirmButtonText: "Voltar a esta versão",
      cancelButtonText: "Cancelar",
      background: "var(--bg-card)",
      color: "var(--text-main)",
    });
    if (r.isConfirmed) await acao(restaurarVersaoFichaDiario(mesaId, v.id));
  }

  return (
    <div className="wv-historico">
      {erro && <p className="wv-vazio">{erro}</p>}
      {!erro && versoes === null && <p className="wv-vazio">Carregando…</p>}
      {versoes?.length === 0 && <p className="wv-vazio">Ninguém editou esta página ainda{p.visibilidade !== "publica" ? " (o histórico só guarda páginas públicas)" : ""}.</p>}
      <ol>
        {versoes?.map((v) => (
          <li key={v.id}>
            <span>
              {new Date(v.criadaEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} · {nomeAutor(v.editorId)} editou
            </span>
            <button type="button" className="wv-btn-texto" onClick={() => setAberta(aberta === v.id ? null : v.id)}>
              {aberta === v.id ? "ocultar" : "ver como era"}
            </button>
            {podeEditar(acesso, p) && (
              <button type="button" className="wv-btn-texto" onClick={() => void voltar(v)}>
                <i className="fas fa-rotate-left" /> voltar a esta
              </button>
            )}
            {aberta === v.id && (
              <div className="wv-hist-texto">
                <p>
                  <b>{v.nome}</b> · {textoPuroRico(v.resumo) || "(sem texto)"}
                </p>
                {v.ficha && <FichaDaVersao ficha={v.ficha} />}
              </div>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

// A ficha como era: os valores com o nome do campo (campos-relação não se guardam aqui).
function FichaDaVersao({ ficha }: { ficha: NonNullable<VersaoFichaDTO["ficha"]> }) {
  const { categorias, pagina } = useWiki();
  const cat = categorias.find((c) => c.id === ficha.categoriaId);
  const linhas: [string, string][] = [
    ...(cat?.campos ?? []).flatMap((f): [string, string][] => {
      const v = ficha.valores[f.id];
      if (v === undefined) return [];
      const lido = Array.isArray(v) ? v.join(", ") : String(v);
      return [[f.nome, f.tipo === "pagina" ? (pagina(lido)?.nome ?? "página fechada") : lido]];
    }),
    ...ficha.extras,
  ];
  if (!cat && linhas.length === 0) return null;
  return (
    <p className="wv-hist-ficha">
      {cat && <span>{cat.nome}</span>}
      {linhas.map(([k, v], i) => (
        <span key={`${k}-${i}`}>
          {k}: <b>{v}</b>
        </span>
      ))}
    </p>
  );
}
