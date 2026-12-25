"use client";

// O editor de modelo (etapa 1b): nome, ícone, cor e os campos que toda página da
// categoria responde, com a prévia da ficha ao lado.

import { useRef, useState } from "react";
import Swal from "sweetalert2";
import { CORES_CATEGORIA, ICONES_CATEGORIA, converterFicha, erroDoModelo, limparModelo } from "@/lib/diario/edicao-modelo";
import { LIMITES_MODELO, TIPOS_CAMPO, type Campo, type TipoCampo } from "@/lib/diario/modelos";
import type { CategoriaDTO } from "@/lib/diario/paginas";
import { DIRECOES, GRUPOS_RELACAO } from "@/lib/diario/relacoes";
import { apagarCategoriaWiki, salvarCategoriaWiki } from "./actions-categorias";
import { useWiki } from "./contexto";
import { Janela } from "./janela";

type Mudar = (m: Partial<Campo>) => void;

export function EditorModelo({ inicial, aoFechar, aoSalvar }: { inicial: CategoriaDTO | null; aoFechar: () => void; aoSalvar: (id: string) => void }) {
  const { mesaId, categorias, paginas, acao, avisar } = useWiki();
  const [nome, setNome] = useState(inicial?.nome ?? "");
  const [plural, setPlural] = useState(inicial?.plural ?? "");
  const [icone, setIcone] = useState(inicial?.icone ?? "fa-tag");
  const [cor, setCor] = useState(inicial?.cor ?? CORES_CATEGORIA[8]);
  const [campos, setCampos] = useState<Campo[]>(() => structuredClone(inicial?.campos ?? []));
  const [enviando, setEnviando] = useState(false);
  const proximo = useRef(1);
  const novoId = () => `novo-${proximo.current++}`;

  const daCategoria = inicial ? paginas.filter((p) => p.categoriaId === inicial.id) : [];
  const pronto = !!nome.trim() && !enviando;

  const mover = (i: number, d: -1 | 1) =>
    setCampos((cs) => {
      const j = i + d;
      if (j < 0 || j >= cs.length) return cs;
      const n = [...cs];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });

  // Copiar os campos de outra categoria (ids novos, com a condição religada).
  const copiarDe = (id: string) => {
    const origem = categorias.find((c) => c.id === id)?.campos ?? [];
    const ids = new Map(origem.map((f) => [f.id, novoId()]));
    setCampos(
      origem.map((f) => ({
        ...structuredClone(f),
        id: ids.get(f.id)!,
        ...(f.condicao ? { condicao: { campo: ids.get(f.condicao.campo) ?? f.condicao.campo, valor: f.condicao.valor } } : {}),
      })),
    );
  };

  async function salvar() {
    if (!pronto) return;
    const limpos = limparModelo(campos, categorias.map((c) => c.chave));
    const erro = erroDoModelo(limpos);
    if (erro) return avisar(erro);
    // Aviso antes de gravar: quantas páginas têm algo que não cabe no modelo novo.
    const afetadas = daCategoria.filter((p) => converterFicha(p.id, p.valores, p.extras, inicial!.campos, limpos, paginas).sobras > 0).length;
    if (afetadas > 0) {
      const r = await Swal.fire({
        icon: "warning",
        title: "Alguns valores não cabem no modelo novo",
        text: `Em ${afetadas} ${afetadas === 1 ? "página" : "páginas"}, o que não couber vira campo só daquela página. Nada se apaga, e o histórico guarda a versão anterior.`,
        showCancelButton: true,
        confirmButtonText: "Salvar assim",
        cancelButtonText: "Voltar",
        background: "var(--bg-card)",
        color: "var(--text-main)",
      });
      if (!r.isConfirmed) return;
    }
    setEnviando(true);
    const r = await acao(salvarCategoriaWiki(mesaId, inicial?.id ?? null, { nome, plural, icone, cor, campos: limpos }));
    setEnviando(false);
    if (r) aoSalvar(r.id);
  }

  async function apagar() {
    const r = await Swal.fire({
      icon: "warning",
      title: `Apagar a categoria “${inicial!.nome}”?`,
      text: "Ela não tem páginas. As coleções salvas dela saem junto.",
      showCancelButton: true,
      confirmButtonText: "Apagar",
      cancelButtonText: "Cancelar",
      background: "var(--bg-card)",
      color: "var(--text-main)",
    });
    if (r.isConfirmed && (await acao(apagarCategoriaWiki(mesaId, inicial!.id)))) aoSalvar("");
  }

  return (
    <Janela titulo={inicial ? `Modelo de ${inicial.nome}` : "Nova categoria"} aoFechar={aoFechar} aoEnviar={() => void salvar()}>
      <div className="wv-modelo">
        <div className="wv-modelo-form">
          <div className="wv-modelo-linha">
            <label className="wv-campo">
              <span>nome</span>
              <input autoFocus={!inicial} maxLength={LIMITES_MODELO.nome} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Navio" />
            </label>
            <label className="wv-campo">
              <span>plural</span>
              <input maxLength={LIMITES_MODELO.nome} value={plural} onChange={(e) => setPlural(e.target.value)} placeholder={nome.trim() ? `${nome.trim()}s` : "Navios"} />
            </label>
          </div>
          {!inicial && (
            <label className="wv-campo">
              <span>começar de</span>
              <select defaultValue="" onChange={(e) => copiarDe(e.target.value)}>
                <option value="">modelo em branco</option>
                {categorias.map((c) => (
                  <option key={c.id} value={c.id}>
                    copiar os campos de {c.nome}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="wv-modelo-escolhas">
            <span className="wv-rotulo">ícone</span>
            <div>
              {ICONES_CATEGORIA.map((ic) => (
                <button key={ic} type="button" className={ic === icone ? "on" : ""} aria-pressed={ic === icone} onClick={() => setIcone(ic)} aria-label={ic.replace("fa-", "")} style={{ color: cor }}>
                  <i className={`fas ${ic}`} />
                </button>
              ))}
            </div>
            <span className="wv-rotulo">cor</span>
            <div>
              {CORES_CATEGORIA.map((k) => (
                <button key={k} type="button" className={`wv-cor${k === cor ? " on" : ""}`} aria-pressed={k === cor} onClick={() => setCor(k)} style={{ background: k }} aria-label={`Cor ${k}`} />
              ))}
            </div>
          </div>

          <span className="wv-rotulo">campos da ficha</span>
          <p className="wv-modelo-regra">
            Um campo é uma pergunta que <b>toda</b> página de {nome.trim() || "esta categoria"} responde. Ligações soltas (família, aliados) ficam nas Relações.
          </p>
          <ol className="wv-modelo-campos">
            {campos.map((f, i) => (
              <CampoDoModelo
                key={f.id}
                f={f}
                campos={campos}
                mudar={(m) => setCampos((cs) => cs.map((x) => (x.id === f.id ? { ...x, ...m } : x)))}
                subir={i > 0 ? () => mover(i, -1) : undefined}
                descer={i < campos.length - 1 ? () => mover(i, 1) : undefined}
                tirar={() => setCampos((cs) => cs.filter((x) => x.id !== f.id))}
              />
            ))}
          </ol>
          {campos.length < LIMITES_MODELO.campos && (
            <button type="button" className="wv-btn wv-btn--fino" onClick={() => setCampos((cs) => [...cs, { id: novoId(), nome: "", tipo: "texto" }])}>
              <i className="fas fa-plus" /> Campo
            </button>
          )}
        </div>

        <Previa nome={nome.trim()} icone={icone} cor={cor} campos={campos} />
      </div>

      <div className="wv-modal-pe">
        {inicial && daCategoria.length > 0 && (
          <small>
            {daCategoria.length} {daCategoria.length === 1 ? "página usa" : "páginas usam"} este modelo. Tirar um campo só o esconde da ficha: o valor fica guardado.
          </small>
        )}
        {inicial && !inicial.deFabrica && daCategoria.length === 0 && (
          <button type="button" className="wv-btn-texto wv-btn-texto--perigo" onClick={() => void apagar()}>
            <i className="fas fa-trash" /> Apagar categoria
          </button>
        )}
        <span className="wv-espaco" />
        <button type="button" className="wv-btn" onClick={aoFechar}>
          Cancelar
        </button>
        <button type="submit" className="wv-btn wv-btn--primario" disabled={!pronto}>
          {enviando ? "Salvando…" : inicial ? "Salvar modelo" : "Criar categoria"}
        </button>
      </div>
    </Janela>
  );
}

function CampoDoModelo({
  f,
  campos,
  mudar,
  subir,
  descer,
  tirar,
}: {
  f: Campo;
  campos: Campo[];
  mudar: Mudar;
  subir?: () => void;
  descer?: () => void;
  tirar: () => void;
}) {
  const { categorias } = useWiki();
  // O texto das opções é guardado à parte: separar a cada tecla comeria a vírgula.
  const [opcoes, setOpcoes] = useState(() => (f.opcoes ?? []).join(", "));
  const rel = f.relacao;
  const direcao = rel ? DIRECOES.findIndex((d) => d.ida === rel.aqui && d.volta === rel.la) : -1;
  // "Quando <campo de lista> inclui <opção>".
  const condicoes = campos
    .filter((x) => x.id !== f.id && x.tipo === "lista" && x.nome.trim())
    .flatMap((x) => (x.opcoes ?? []).map((o) => ({ chave: JSON.stringify([x.id, o]), rotulo: `${x.nome} inclui ${o}` })));

  return (
    <li>
      <div className="wv-modelo-campo">
        <input value={f.nome} maxLength={LIMITES_MODELO.nome} onChange={(e) => mudar({ nome: e.target.value })} placeholder="nome do campo" aria-label="Nome do campo" />
        <select value={f.tipo} onChange={(e) => mudar({ tipo: e.target.value as TipoCampo, relacao: undefined, multipla: undefined, alvo: undefined })} aria-label="Tipo do campo">
          {TIPOS_CAMPO.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nome}
            </option>
          ))}
        </select>
        <span className="wv-modelo-mover">
          <button type="button" onClick={subir} disabled={!subir} aria-label="Subir campo">
            <i className="fas fa-chevron-up" />
          </button>
          <button type="button" onClick={descer} disabled={!descer} aria-label="Descer campo">
            <i className="fas fa-chevron-down" />
          </button>
          <button type="button" onClick={tirar} aria-label="Tirar campo">
            <i className="fas fa-trash" />
          </button>
        </span>
      </div>

      {f.tipo === "lista" && (
        <>
          <input
            className="wv-modelo-sub"
            value={opcoes}
            onChange={(e) => {
              setOpcoes(e.target.value);
              mudar({ opcoes: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) });
            }}
            placeholder="opções separadas por vírgula: mercante, pirata, Marinha"
            aria-label="Opções"
          />
          <label className="wv-check">
            <input type="checkbox" checked={!!f.multipla} onChange={(e) => mudar({ multipla: e.target.checked || undefined })} /> deixa marcar várias
          </label>
        </>
      )}

      {f.tipo === "pagina" && (
        <>
          <select className="wv-modelo-sub" value={f.alvo ?? ""} onChange={(e) => mudar({ alvo: e.target.value || undefined })} aria-label="Que páginas">
            <option value="">qualquer página</option>
            {categorias.map((c) => (
              <option key={c.id} value={c.chave}>
                só {c.plural}
              </option>
            ))}
          </select>
          <label className="wv-check">
            <input
              type="checkbox"
              checked={!!rel}
              onChange={(e) => mudar({ relacao: e.target.checked ? { aqui: DIRECOES[0].ida, la: DIRECOES[0].volta } : undefined })}
            />{" "}
            é uma relação (a outra página mostra a volta)
          </label>
          {rel && (
            <>
              <select
                className="wv-modelo-sub"
                value={direcao}
                onChange={(e) => {
                  const d = DIRECOES[Number(e.target.value)];
                  if (d) mudar({ relacao: { aqui: d.ida, la: d.volta } });
                }}
                aria-label="Que relação"
              >
                {direcao < 0 && (
                  <option value={-1}>
                    aqui “{rel.aqui}” ↔ lá “{rel.la}”
                  </option>
                )}
                {GRUPOS_RELACAO.map((g) => (
                  <optgroup key={g} label={g}>
                    {DIRECOES.map((d, k) =>
                      d.grupo === g ? (
                        <option key={`${d.ida}-${k}`} value={k}>
                          aqui “{d.ida}” ↔ lá “{d.volta}”
                        </option>
                      ) : null,
                    )}
                  </optgroup>
                ))}
              </select>
              <p className="wv-modelo-regra">Enquanto este campo existir, a relação aparece só aqui na ficha. Se ele sair do modelo, ela volta para a seção Relações.</p>
            </>
          )}
        </>
      )}

      {(condicoes.length > 0 || f.condicao) && (
        <select
          className="wv-modelo-sub"
          value={f.condicao ? JSON.stringify([f.condicao.campo, f.condicao.valor]) : ""}
          onChange={(e) => {
            if (!e.target.value) return mudar({ condicao: undefined });
            const [campo, valor] = JSON.parse(e.target.value) as [string, string];
            mudar({ condicao: { campo, valor } });
          }}
          aria-label="Quando aparece"
        >
          <option value="">aparece sempre</option>
          {condicoes.map((k) => (
            <option key={k.chave} value={k.chave}>
              só quando {k.rotulo}
            </option>
          ))}
        </select>
      )}
    </li>
  );
}

function Previa({ nome, icone, cor, campos }: { nome: string; icone: string; cor: string; campos: Campo[] }) {
  const { categorias } = useWiki();
  const nomeados = campos.filter((f) => f.nome.trim());
  const resumoDo = (f: Campo) => {
    if (f.tipo === "lista") return `${(f.opcoes ?? []).slice(0, 3).join(" / ") || "opções"}${f.multipla ? " (várias)" : ""}`;
    if (f.tipo === "pagina") return f.relacao ? `“${f.relacao.aqui}”` : (categorias.find((c) => c.chave === f.alvo)?.nome ?? "página");
    return TIPOS_CAMPO.find((t) => t.id === f.tipo)?.nome;
  };
  return (
    <aside className="wv-modelo-previa" aria-label="Prévia da ficha">
      <span className="wv-rotulo">prévia</span>
      <div className="wv-modelo-cartao">
        <span className="wv-modelo-capa" style={{ background: cor }}>
          <i className={`fas ${icone}`} />
        </span>
        <b style={{ color: cor }}>
          <i className={`fas ${icone}`} /> {nome || "Categoria"}
        </b>
        <dl className="wv-props">
          {nomeados.map((f) => (
            <div key={f.id}>
              <dt>
                {f.nome}
                {f.relacao && <i className="fas fa-link wv-dt-rel" />}
              </dt>
              <dd className="wv-modelo-tipo">
                <i className={`fas ${TIPOS_CAMPO.find((t) => t.id === f.tipo)?.icone}`} /> {resumoDo(f)}
                {f.condicao && <em className="wv-modelo-se"> · se {f.condicao.valor}</em>}
              </dd>
            </div>
          ))}
        </dl>
        {nomeados.length === 0 && <p className="wv-vazio">Sem campos: a página fica só com texto e imagens.</p>}
      </div>
    </aside>
  );
}
