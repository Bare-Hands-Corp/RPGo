"use client";

import type { CombateVisto } from "@/lib/combate";
import { useEffect, useMemo, useState } from "react";
import { EVENTO_GASTAR_CONDICAO } from "@/lib/condicoes";
import { EVENTO_ABRIR_ARVORE } from "@/lib/pontos";
import { gastarCondicaoDaRolagem } from "./actions";
import { AcoesTab } from "./acoes-tab";
import { ArvoresTab, type Arvore, type ArvoreCopiavel } from "./arvores-tab";
import { HabilidadesTab } from "./habilidades-tab";
import { InventarioTab } from "./inventario-tab";
import { ObjetivosTab, type Objetivo } from "./objetivos-tab";
import { PacotesContext } from "./pacotes";
import { TagsDaFichaContext } from "./estilo-cor-picker";
import { tagsDaFicha } from "@/lib/estilos-cor";
import { AlvosCustomContext, PontosDaFichaContext } from "./efeitos-editor";
import { PericiasTab } from "./pericias-tab";
import { SubfichasTab } from "./subfichas-tab";
import { TripulacaoTab, type Tripulante } from "./tripulacao-tab";
import { CalendarioView } from "@/app/calendario/[mesaId]/calendario-view";
import { CalendarioRealtime } from "@/app/calendario/[mesaId]/realtime-refresher";
import type { CalendarioCarregado } from "@/lib/calendario/carregar";
import { alvosPericiaCustom, type Atributo, type EfeitosAgregados } from "@/lib/op-rpg";
import type { SubfichaCard } from "@/lib/resumo-personagem";
import { ABAS, type AbaFicha } from "@/lib/subficha";
import type { DadosDiario } from "@/lib/diario-carregar";
import type { DadosWiki } from "@/lib/diario-wiki";
import type { QuadroResumoDTO } from "@/lib/diario-quadro-tipos";
import { DiarioView } from "@/app/diario/[mesaId]/diario-view";

type Acao = React.ComponentProps<typeof AcoesTab>["acoes"][number];
type Item = React.ComponentProps<typeof InventarioTab>["itens"][number];
type RecursoRef = React.ComponentProps<typeof AcoesTab>["recursos"][number] & {
  valorAtual: number;
  valorMax: number;
  tipo?: string;
  sigla?: string | null;
};
type Habilidade = React.ComponentProps<typeof HabilidadesTab>["habilidades"][number];
type PericiaCustom = React.ComponentProps<typeof PericiasTab>["periciasCustom"][number];

type Props = {
  personagemId: string;
  // Ficha de veículo: ações de Combate e de Manobra.
  veiculo?: boolean;
  personagemNome: string;
  /** Abas que a ficha mostra (lib/subficha.ts). */
  abas: AbaFicha[];
  /** `?aba=` da URL. */
  abaInicial: string | null;
  mesaId: string | null;
  nivel: number;
  exaustao: number;
  ppAtual: number;
  ppMax: number;
  penalidadeDesArmadura: number;
  atributos: Record<Atributo, number>;
  proficienciasRaw: unknown;
  periciasCustom: PericiaCustom[];
  cargaMaxima: number;
  berries: number;
  acoes: Acao[];
  itens: Item[];
  recursos: RecursoRef[];
  habilidades: Habilidade[];
  efeitosAgregados: EfeitosAgregados;
  calendario: CalendarioCarregado | null;
  // Diário da mesa pra aba Diário; null = a ficha não tem a aba.
  diario: DadosDiario | null;
  // Quadros de investigação (a área aparece no Diário quando há lista).
  quadros: QuadroResumoDTO[] | null;
  wikiDados: DadosWiki | null;
  objetivos: Objetivo[];
  isNarradorDaMesa: boolean;
  tripulantes: Tripulante[];
  /** Quem pode receber um efeito de aliado: a mesa e as subfichas. */
  alvos: Tripulante[];
  subfichas: SubfichaCard[];
  // O personagem no combate ativo da mesa; null = fora de combate.
  turno: CombateVisto["voce"];
  // Quem está no combate, pra escolher alvo.
  alvosCombate: CombateVisto["participantes"];
  atributoCdTecnicas: string | null;
  arvores: Arvore[];
  arvoresCopiaveis: ArvoreCopiavel[];
  habilidadesTravadas: string[];
};

export function FichaTabs({
  personagemId,
  veiculo,
  personagemNome,
  abas,
  abaInicial,
  mesaId,
  nivel,
  exaustao,
  ppAtual,
  ppMax,
  penalidadeDesArmadura,
  atributos,
  proficienciasRaw,
  periciasCustom,
  cargaMaxima,
  berries,
  acoes,
  itens,
  recursos,
  habilidades,
  efeitosAgregados,
  calendario,
  diario,
  quadros,
  wikiDados,
  objetivos,
  isNarradorDaMesa,
  tripulantes,
  alvos,
  subfichas,
  turno,
  alvosCombate,
  atributoCdTecnicas,
  arvores,
  arvoresCopiaveis,
  habilidadesTravadas,
}: Props) {
  // O Rolador rolou com a vantagem ou desvantagem de uso único de uma técnica.
  useEffect(() => {
    function ouvir(ev: Event) {
      const ids = (ev as CustomEvent<string[]>).detail;
      gastarCondicaoDaRolagem(personagemId, ids).catch((err) => console.error("[condição] gastar", err));
    }
    window.addEventListener(EVENTO_GASTAR_CONDICAO, ouvir);
    return () => window.removeEventListener(EVENTO_GASTAR_CONDICAO, ouvir);
  }, [personagemId]);

  const tabs = ABAS.filter((a) => abas.includes(a.id));
  const primeira = tabs[0]?.id ?? "combate";
  const [escolhida, setAtivaEstado] = useState<AbaFicha>(
    () => tabs.find((t) => t.id === abaInicial)?.id ?? primeira,
  );
  // Aba que saiu da ficha (subficha que mudou de abas) cai na primeira.
  const ativa = abas.includes(escolhida) ? escolhida : primeira;

  function setAtiva(id: AbaFicha) {
    setAtivaEstado(id);
    // replaceState: não refaz o RSC nem enche o histórico.
    const url = new URL(window.location.href);
    if (id === primeira) url.searchParams.delete("aba");
    else url.searchParams.set("aba", id);
    window.history.replaceState(null, "", url);
  }
  // "Gastar no Haki" (pontos, subir de nível) abre a aba de árvores.
  useEffect(() => {
    function ouvir() {
      setAtivaEstado("arvores");
      const url = new URL(window.location.href);
      url.searchParams.set("aba", "arvores");
      window.history.replaceState(null, "", url);
    }
    window.addEventListener(EVENTO_ABRIR_ARVORE, ouvir);
    return () => window.removeEventListener(EVENTO_ABRIR_ARVORE, ouvir);
  }, []);

  // Ponto não paga ação nem habilidade: só árvore.
  const recursosDeAcao = useMemo(() => recursos.filter((r) => r.tipo !== "ponto"), [recursos]);
  const pontosDaFicha = useMemo(
    () => recursos.filter((r) => r.tipo === "ponto").map((r) => ({ id: r.id, nome: r.nome })),
    [recursos],
  );
  const alvosCustom = useMemo(() => alvosPericiaCustom(periciasCustom), [periciasCustom]);
  const tagsFicha = useMemo(() => tagsDaFicha([...itens, ...habilidades]), [itens, habilidades]);

  // Graus das técnicas, pra resolver GRAU nos chips fora da técnica.
  const grausTecnicas = useMemo(
    () =>
      [...new Set(acoes.filter((a) => a.tecnica && a.grau > 0).map((a) => a.grau))].sort(
        (a, b) => a - b,
      ),
    [acoes],
  );

  const objetivosComPrazo = useMemo(
    () =>
      objetivos
        .filter((o) => o.estado === "aberto" && o.prazoDias !== null)
        .map((o) => ({
          id: o.id,
          titulo: o.titulo,
          icone: o.icone,
          prazoDias: o.prazoDias as number,
          personagemId,
          personagemNome,
        })),
    [objetivos, personagemId, personagemNome],
  );

  const fichaDoPacote = useMemo(
    () => ({ personagemId, habilidades, acoes, arvores, itens, recursos }),
    [personagemId, habilidades, acoes, arvores, itens, recursos],
  );

  function navegarPorSeta(e: React.KeyboardEvent, indice: number) {
    const passo =
      e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    let destino: number;
    if (passo !== 0) {
      destino = (indice + passo + tabs.length) % tabs.length;
    } else if (e.key === "Home") {
      destino = 0;
    } else if (e.key === "End") {
      destino = tabs.length - 1;
    } else {
      return;
    }
    e.preventDefault();
    setAtiva(tabs[destino].id);
    document.getElementById(`tab-${tabs[destino].id}`)?.focus();
  }

  return (
    <PacotesContext.Provider value={fichaDoPacote}>
    <TagsDaFichaContext.Provider value={tagsFicha}>
    <PontosDaFichaContext.Provider value={pontosDaFicha}>
    <AlvosCustomContext.Provider value={alvosCustom}>
    <main className="ficha-main">
      {/* Realtime do calendário fica sempre ativo enquanto a ficha está aberta,
          pra que mudanças cheguem mesmo quando outra aba estiver visível. */}
      {mesaId && calendario && (
        <CalendarioRealtime mesaId={mesaId} calendarioId={calendario.id} />
      )}

      <nav className="tabs" role="tablist" aria-label="Seções da ficha">
        {tabs.map((tab, i) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`tab-${tab.id}`}
            aria-selected={ativa === tab.id}
            aria-controls={`painel-${tab.id}`}
            tabIndex={ativa === tab.id ? 0 : -1}
            className={`tab ${ativa === tab.id ? "active" : ""}`}
            onClick={() => setAtiva(tab.id)}
            onKeyDown={(e) => navegarPorSeta(e, i)}
          >
            <i className={`fas ${tab.icone}`} /> {tab.label}
          </button>
        ))}
      </nav>

      {/* Mantém todas as abas montadas (display:none nas inativas) pra preservar
          estado otimista durante mutações em background. */}
      <div
        hidden={ativa !== "combate"}
        role="tabpanel"
        id="painel-combate"
        aria-labelledby="tab-combate"
      >
        <AcoesTab
          personagemId={personagemId}
          veiculo={veiculo}
          acoes={acoes}
          nivel={nivel}
          exaustao={exaustao}
          penalidadeDesArmadura={penalidadeDesArmadura}
          atributos={atributos}
          recursos={recursosDeAcao}
          efeitosAgregados={efeitosAgregados}
          itens={itens}
          habilidades={habilidades}
          ppAtual={ppAtual}
          ppMax={ppMax}
          tripulantes={alvos}
          turno={turno}
          alvosCombate={alvosCombate}
          atributoCdTecnicas={atributoCdTecnicas}
        />
      </div>

      <div
        hidden={ativa !== "habilidades"}
        role="tabpanel"
        id="painel-habilidades"
        aria-labelledby="tab-habilidades"
      >
        <HabilidadesTab
          personagemId={personagemId}
          habilidades={habilidades}
          recursos={recursosDeAcao}
          atributos={atributos}
          nivel={nivel}
          travadas={habilidadesTravadas}
          itens={itens}
          tripulantes={alvos}
          efeitosAgregados={efeitosAgregados}
          grausTecnicas={grausTecnicas}
          acoes={acoes}
          atributoCdTecnicas={atributoCdTecnicas}
        />
      </div>

      <div
        hidden={ativa !== "pericias"}
        role="tabpanel"
        id="painel-pericias"
        aria-labelledby="tab-pericias"
      >
        <PericiasTab
          personagemId={personagemId}
          nivel={nivel}
          exaustao={exaustao}
          penalidadeDesArmadura={penalidadeDesArmadura}
          atributos={atributos}
          proficienciasRaw={proficienciasRaw}
          periciasCustom={periciasCustom}
          efeitosAgregados={efeitosAgregados}
          salvaguardasPedidas={(turno?.salvaguardas ?? []).filter((s) => !s.pelo)}
        />
      </div>

      <div
        hidden={ativa !== "arvores"}
        role="tabpanel"
        id="painel-arvores"
        aria-labelledby="tab-arvores"
      >
        <ArvoresTab
          personagemId={personagemId}
          nivel={nivel}
          arvores={arvores}
          arvoresCopiaveis={arvoresCopiaveis}
          recursos={recursos}
          habilidades={habilidades}
        />
      </div>

      <div
        hidden={ativa !== "objetivos"}
        role="tabpanel"
        id="painel-objetivos"
        aria-labelledby="tab-objetivos"
      >
        <ObjetivosTab
          personagemId={personagemId}
          objetivos={objetivos}
          calendario={
            calendario
              ? { config: calendario.config, dataAtualDias: calendario.dataAtualDias }
              : null
          }
        />
      </div>

      <div
        hidden={ativa !== "inventario"}
        role="tabpanel"
        id="painel-inventario"
        aria-labelledby="tab-inventario"
      >
        <InventarioTab
          personagemId={personagemId}
          cargaMaxima={cargaMaxima}
          berries={berries}
          itens={itens}
          nivel={nivel}
          exaustao={exaustao}
          penalidadeDesArmadura={penalidadeDesArmadura}
          atributos={atributos}
          efeitosAgregados={efeitosAgregados}
          recursos={recursosDeAcao}
          acoes={acoes}
          habilidades={habilidades}
          tripulantes={alvos}
          grausTecnicas={grausTecnicas}
          acoesFicha={acoes}
          atributoCdTecnicas={atributoCdTecnicas}
        />
      </div>

      {abas.includes("subfichas") && (
        <div
          hidden={ativa !== "subfichas"}
          role="tabpanel"
          id="painel-subfichas"
          aria-labelledby="tab-subfichas"
        >
          <SubfichasTab
            personagemId={personagemId}
            subfichas={subfichas.filter((s) => !s.daMesa)}
          />
        </div>
      )}

      {abas.includes("tripulacao") && (
        <div
          hidden={ativa !== "tripulacao"}
          role="tabpanel"
          id="painel-tripulacao"
          aria-labelledby="tab-tripulacao"
        >
          <TripulacaoTab
            personagemId={personagemId}
            mesaId={mesaId}
            isNarradorDaMesa={isNarradorDaMesa}
            tripulantes={tripulantes}
            embarcacoes={subfichas.filter((s) => s.daMesa)}
          />
        </div>
      )}

      {mesaId && calendario && abas.includes("calendario") && (
        <div
          hidden={ativa !== "calendario"}
          role="tabpanel"
          id="painel-calendario"
          aria-labelledby="tab-calendario"
        >
          <CalendarioView
            mesaId={mesaId}
            isNarrador={isNarradorDaMesa}
            config={calendario.config}
            dataAtualDias={calendario.dataAtualDias}
            relogio={calendario.relogio}
            eventos={calendario.eventos}
            tiposClima={calendario.tiposClima}
            objetivos={objetivosComPrazo}
          />
        </div>
      )}

      {mesaId && diario && abas.includes("diario") && (
        <div
          hidden={ativa !== "diario"}
          role="tabpanel"
          id="painel-diario"
          aria-labelledby="tab-diario"
          className="diario-embutido"
        >
          {/* Abre no "Meu diário": é o diário desta pessoa. O atalho Ctrl+J é o global da página. */}
          <DiarioView
            mesaId={mesaId}
            meuId={diario.meuId}
            ehNarrador={diario.ehNarrador}
            fichas={diario.fichas}
            notas={diario.notas}
            sessoes={diario.sessoes}
            capaCor={diario.capaCor}
            caderno={diario.caderno}
            mencoes={diario.mencoes}
            relacoes={diario.relacoes}
            marcos={diario.marcos}
            autores={diario.autores}
            calendario={diario.calendario}
            quadros={quadros ?? undefined}
            wikiDados={wikiDados}
            embutido
            escopoInicial="meu"
            atalho={false}
            somenteLeitura={diario.somenteLeitura}
            avisoLeitura={diario.somenteLeitura ? `Você está vendo o diário de ${personagemNome} como ele(a) vê. Somente leitura.` : undefined}
          />
        </div>
      )}
    </main>
    </AlvosCustomContext.Provider>
    </PontosDaFichaContext.Provider>
    </TagsDaFichaContext.Provider>
    </PacotesContext.Provider>
  );
}
