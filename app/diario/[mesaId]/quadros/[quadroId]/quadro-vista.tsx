"use client";

import { useEffect, useRef, useState } from "react";
import { corDaPessoa, iniciais } from "@/lib/diario-quadro-presenca";
import { rotuloSessao } from "@/lib/diario-tipos";
import type { RefSessaoDTO } from "@/lib/diario-quadro-tipos";
import type { FiltrosQuadro } from "@/lib/diario/quadro-modos";

type Painel = "busca" | "camadas" | "autor" | "mapa" | "filtros" | "exportar";

export type Achado = { id: string; rotulo: string; tipo: string };

const ICONE_TIPO: Record<string, string> = {
  postit: "fa-note-sticky",
  pagina: "fa-address-card",
  nota: "fa-file-lines",
  sessao: "fa-flag",
  imagem: "fa-image",
  moldura: "fa-object-group",
  texto: "fa-font",
  teoria: "fa-lightbulb",
  mapa: "fa-map",
};

const TIPOS_FILTRO: { id: string; nome: string }[] = [
  { id: "pagina", nome: "Páginas" },
  { id: "teoria", nome: "Teorias" },
  { id: "postit", nome: "Post-its" },
  { id: "nota", nome: "Notas" },
  { id: "sessao", nome: "Sessões" },
  { id: "imagem", nome: "Imagens" },
  { id: "mapa", nome: "Mapas" },
];

// As formas de olhar o quadro, numa fileira só: buscar, investigar, pontas soltas, filtros, camadas, autor, mapa e exportar.
export function Vista({
  investigando,
  aoInvestigar,
  pontasSoltasAtivo,
  aoPontasSoltas,
  filtros,
  aoFiltros,
  extensaoDias,
  camada,
  sessoes,
  aoCamada,
  porAutor,
  aoPorAutor,
  autores,
  termo,
  aoTermo,
  achados,
  aoIrPara,
  podeTrocarMapa,
  temMapa,
  mapas,
  temFundoLegado,
  aoTrocarMapa,
  aoConverterFundo,
  aoTirarMapa,
  enviandoMapa,
  aoExportarPNG,
  aoExportarPDF,
}: {
  investigando: boolean;
  aoInvestigar: () => void;
  pontasSoltasAtivo: boolean;
  aoPontasSoltas: () => void;
  filtros: FiltrosQuadro;
  aoFiltros: (f: FiltrosQuadro) => void;
  extensaoDias: { min: number; max: number } | null;
  // Índice (da sessão mais antiga) até onde se mostra; null = tudo.
  camada: number | null;
  sessoes: RefSessaoDTO[];
  aoCamada: (c: number | null) => void;
  porAutor: boolean;
  aoPorAutor: () => void;
  // Quem fez cartões neste quadro, com o nome.
  autores: { id: string; nome: string }[];
  termo: string;
  aoTermo: (t: string) => void;
  achados: Achado[];
  aoIrPara: (id: string) => void;
  podeTrocarMapa: boolean;
  temMapa: boolean;
  mapas: { id: string; nome: string }[];
  temFundoLegado: boolean;
  aoTrocarMapa: (arquivo: File) => void;
  aoConverterFundo: () => void;
  aoTirarMapa: () => void;
  enviandoMapa: boolean;
  aoExportarPNG: () => void;
  aoExportarPDF: () => void;
}) {
  const [painel, setPainel] = useState<Painel | null>(null);
  const arquivo = useRef<HTMLInputElement>(null);
  const alterna = (p: Painel) => setPainel((a) => (a === p ? null : p));

  useEffect(() => {
    if (!painel) return;
    const aoTecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPainel(null);
    };
    window.addEventListener("keydown", aoTecla);
    return () => window.removeEventListener("keydown", aoTecla);
  }, [painel]);

  const filtrando = camada !== null && camada < sessoes.length - 1;
  const temFiltroAtivo = filtros.tipos.size > 0 || filtros.diaMin !== null || filtros.diaMax !== null;
  const nomeCamada = camada === null || sessoes.length === 0 ? "Tudo" : rotuloCurto(sessoes[Math.min(camada, sessoes.length - 1)]);

  return (
    <div className="qv" role="toolbar" aria-label="Formas de olhar o quadro">
      <div className="qv-barra">
        <button type="button" className={`qv-btn${painel === "busca" || termo ? " qv-btn--on" : ""}`} aria-expanded={painel === "busca"} onClick={() => alterna("busca")} title="Buscar no quadro ( / )">
          <i className="fas fa-magnifying-glass" /> <span>Buscar</span>
        </button>
        <button type="button" className={`qv-btn${investigando ? " qv-btn--on" : ""}`} aria-pressed={investigando} onClick={aoInvestigar} title="Modo investigação: segue os fios a partir de um cartão">
          <i className="fas fa-user-secret" /> <span>Seguir o fio</span>
        </button>
        <button type="button" className={`qv-btn${pontasSoltasAtivo ? " qv-btn--on" : ""}`} aria-pressed={pontasSoltasAtivo} onClick={aoPontasSoltas} title="Destacar cartões sem ligações">
          <i className="fas fa-link-slash" /> <span>Pontas soltas</span>
        </button>
        <button type="button" className={`qv-btn${painel === "filtros" || temFiltroAtivo ? " qv-btn--on" : ""}`} aria-expanded={painel === "filtros"} onClick={() => alterna("filtros")} title="Filtrar por tipo e linha do tempo">
          <i className="fas fa-filter" /> <span>Filtros</span>
        </button>
        {sessoes.length > 1 && (
          <button type="button" className={`qv-btn${filtrando ? " qv-btn--on" : ""}`} aria-expanded={painel === "camadas"} onClick={() => alterna("camadas")} title="Camadas por sessão">
            <i className="fas fa-layer-group" /> <span>{filtrando ? nomeCamada : "Camadas"}</span>
          </button>
        )}
        <button type="button" className={`qv-btn${porAutor ? " qv-btn--on" : ""}`} aria-pressed={porAutor} aria-expanded={painel === "autor"} onClick={() => (porAutor ? (aoPorAutor(), setPainel(null)) : (aoPorAutor(), setPainel("autor")))} title="Cor por autor">
          <i className="fas fa-palette" /> <span>Por autor</span>
        </button>
        {(podeTrocarMapa || temMapa) && (
          <button type="button" className={`qv-btn${temMapa ? " qv-btn--on" : ""}`} aria-expanded={painel === "mapa"} onClick={() => alterna("mapa")} title="Mapas com alfinetes">
            <i className="fas fa-map" /> <span>{mapas.length > 0 ? `Mapas (${mapas.length})` : "Mapas"}</span>
          </button>
        )}
        <button type="button" className={`qv-btn${painel === "exportar" ? " qv-btn--on" : ""}`} aria-expanded={painel === "exportar"} onClick={() => alterna("exportar")} title="Exportar quadro">
          <i className="fas fa-download" /> <span>Exportar</span>
        </button>
      </div>

      {painel === "busca" && (
        <div className="qv-painel">
          <input
            className="qv-campo"
            type="search"
            autoFocus
            value={termo}
            placeholder="Buscar nos cartões…"
            aria-label="Buscar no quadro"
            onChange={(e) => aoTermo(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Escape") setPainel(null);
              if (e.key === "Enter" && achados[0]) aoIrPara(achados[0].id);
            }}
          />
          {termo.trim() !== "" && (
            <ul className="qv-lista">
              {achados.slice(0, 30).map((a) => (
                <li key={a.id}>
                  <button type="button" onClick={() => aoIrPara(a.id)}>
                    <i className={`fas ${ICONE_TIPO[a.tipo] ?? "fa-file"}`} aria-hidden /> <span>{a.rotulo}</span>
                  </button>
                </li>
              ))}
              {achados.length === 0 && <li className="qv-vazio">Nada com “{termo}”.</li>}
              {achados.length > 30 && <li className="qv-vazio">+{achados.length - 30} resultados: refine a busca.</li>}
            </ul>
          )}
        </div>
      )}

      {painel === "camadas" && sessoes.length > 1 && (
        <div className="qv-painel">
          <b>Mostrar até {nomeCamada === "Tudo" ? "a sessão mais nova" : nomeCamada}</b>
          <input
            className="qv-faixa"
            type="range"
            min={0}
            max={sessoes.length - 1}
            step={1}
            value={camada === null ? sessoes.length - 1 : Math.min(camada, sessoes.length - 1)}
            aria-label="Mostrar cartões até a sessão"
            onChange={(e) => {
              const v = Number(e.target.value);
              aoCamada(v >= sessoes.length - 1 ? null : v);
            }}
          />
          <div className="qv-faixa-rotulos">
            <small>{rotuloCurto(sessoes[0])}</small>
            <small>{rotuloCurto(sessoes[sessoes.length - 1])}</small>
          </div>
          <p>Cada cartão guarda a sessão em que nasceu. O que nasceu depois da escolhida fica escondido (nada é apagado).</p>
          {filtrando && (
            <button type="button" className="qv-link" onClick={() => aoCamada(null)}>
              Mostrar tudo
            </button>
          )}
        </div>
      )}

      {painel === "autor" && porAutor && (
        <div className="qv-painel">
          <b>Quem fez cada cartão</b>
          <ul className="qv-legenda">
            {autores.map((a) => (
              <li key={a.id}>
                <span className="qp-avatar qv-bolinha" data-cor={corDaPessoa(a.id)} aria-hidden>
                  {iniciais(a.nome)}
                </span>
                {a.nome}
              </li>
            ))}
            {autores.length === 0 && <li className="qv-vazio">Ainda não há cartões.</li>}
          </ul>
        </div>
      )}

      {painel === "mapa" && (
        <div className="qv-painel">
          <b>Mapas ({mapas.length})</b>
          <p>Você pode ter vários cartões de mapa no mesmo quadro (ou transformar qualquer imagem pelo menu). Alfinetes colocados sobre um mapa acompanham o movimento dele.</p>
          {mapas.length > 0 && (
            <ul className="qv-lista">
              {mapas.map((m) => (
                <li key={m.id}>
                  <button type="button" onClick={() => aoIrPara(m.id)}>
                    <i className="fas fa-map" aria-hidden /> <span>{m.nome || "Mapa"}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {podeTrocarMapa && (
            <div className="qv-acoes">
              <button type="button" className="qv-link qv-link--cheio" disabled={enviandoMapa} onClick={() => arquivo.current?.click()}>
                {enviandoMapa ? "Enviando…" : "+ Adicionar mapa"}
              </button>
              {temFundoLegado && (
                <>
                  <button type="button" className="qv-link" disabled={enviandoMapa} onClick={aoConverterFundo}>
                    Converter fundo antigo em cartão
                  </button>
                  <button type="button" className="qv-link" disabled={enviandoMapa} onClick={aoTirarMapa}>
                    Remover fundo antigo
                  </button>
                </>
              )}
              <input
                ref={arquivo}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) aoTrocarMapa(f);
                  e.target.value = "";
                }}
              />
            </div>
          )}
        </div>
      )}

      {painel === "filtros" && (
        <div className="qv-painel qv-filtros">
          <b>Tipos</b>
          <div className="qv-chips">
            {TIPOS_FILTRO.map((t) => {
              const ativo = filtros.tipos.has(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  className={`qv-chip${ativo ? " qv-chip--on" : ""}`}
                  aria-pressed={ativo}
                  onClick={() => {
                    const prox = new Set(filtros.tipos);
                    if (ativo) prox.delete(t.id);
                    else prox.add(t.id);
                    aoFiltros({ ...filtros, tipos: prox });
                  }}
                >
                  {t.nome}
                </button>
              );
            })}
          </div>
          {extensaoDias && (
            <>
              <b>Linha do tempo (dias {extensaoDias.min}–{extensaoDias.max})</b>
              <div className="qv-dias">
                <input
                  type="number"
                  className="qv-dia-campo"
                  placeholder={`De (${extensaoDias.min})`}
                  value={filtros.diaMin ?? ""}
                  onKeyDown={(e) => e.stopPropagation()}
                  onChange={(e) => aoFiltros({ ...filtros, diaMin: e.target.value === "" ? null : Number(e.target.value) })}
                />
                <span>até</span>
                <input
                  type="number"
                  className="qv-dia-campo"
                  placeholder={`Até (${extensaoDias.max})`}
                  value={filtros.diaMax ?? ""}
                  onKeyDown={(e) => e.stopPropagation()}
                  onChange={(e) => aoFiltros({ ...filtros, diaMax: e.target.value === "" ? null : Number(e.target.value) })}
                />
              </div>
            </>
          )}
          {temFiltroAtivo && (
            <button
              type="button"
              className="qv-link"
              onClick={() => aoFiltros({ tipos: new Set(), diaMin: null, diaMax: null })}
            >
              Limpar filtros
            </button>
          )}
        </div>
      )}

      {painel === "exportar" && (
        <div className="qv-painel">
          <b>Exportar quadro</b>
          <div className="qv-acoes">
            <button
              type="button"
              className="qv-link qv-link--cheio"
              onClick={() => {
                setPainel(null);
                aoExportarPNG();
              }}
            >
              Baixar PNG
            </button>
            <button
              type="button"
              className="qv-link"
              onClick={() => {
                setPainel(null);
                aoExportarPDF();
              }}
            >
              Imprimir / PDF
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function rotuloCurto(s: RefSessaoDTO): string {
  return s.numero != null ? `Sessão ${s.numero}` : rotuloSessao(s);
}
