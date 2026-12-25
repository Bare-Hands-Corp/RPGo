"use client";

import { createContext, useContext } from "react";
import type { Edge, Node } from "@xyflow/react";
import type {
  Alinhamento,
  CartaoDTO,
  CategoriaVisual,
  CorTexto,
  CorCartao,
  LigacaoDTO,
  RefNotaDTO,
  RefPaginaDTO,
  RefSessaoDTO,
  StatusTeoria,
} from "@/lib/diario-quadro-tipos";
import type { ValorVoto } from "@/lib/diario/quadro-cartoes";
import type { DadosLigacao } from "../../quadro-acoes";

// O que a mini-barra muda no texto de um cartão (fonte nula volta ao tamanho padrão do tipo).
export type FormatoTexto = { fonte?: number | null; alinhamento?: Alinhamento; corTexto?: CorTexto; negrito?: boolean; italico?: boolean };

export type DadosNo = { cartao: CartaoDTO } & Record<string, unknown>;
export type NoCartao = Node<DadosNo>;
export type DadosAresta = { ligacao: LigacaoDTO } & Record<string, unknown>;
export type ArestaLigacao = Edge<DadosAresta>;

// O que os nós e o barbante precisam do quadro (dados e ações), sem passar por props em cada um.
export type CtxQuadro = {
  mesaId: string;
  meuId: string;
  podeEditar: boolean;
  autores: Record<string, string>;
  paginas: Map<string, RefPaginaDTO>;
  categorias: Map<string, CategoriaVisual>;
  notas: Map<string, RefNotaDTO>;
  sessoes: Map<string, RefSessaoDTO>;
  votarTeoria: (id: string, valor: ValorVoto) => void;
  mudarStatusTeoria: (id: string, status: StatusTeoria) => void;
  // Cartão em edição de texto (só um por vez).
  editandoId: string | null;
  editar: (id: string | null) => void;
  salvarTexto: (id: string, texto: string) => void;
  iniciarTamanho: (id: string) => void;
  salvarTamanho: (id: string, g: { x: number; y: number; largura: number; altura: number }) => void;
  mudarCor: (ids: string[], cor: CorCartao) => void;
  formatar: (ids: string[], formato: FormatoTexto) => void;
  // Só o narrador, no quadro da mesa: ocultar (cadeado) e revelar (registra a sessão).
  podeOcultar: boolean;
  ocultar: (ids: string[], oculto: boolean) => void;
  ocultarLigacao: (id: string, oculto: boolean) => void;
  // Modo investigação: o fio fora do destaque some (inclusive o rótulo).
  ligacaoEsmaecida: (id: string) => boolean;
  // Mapa: quadro com imagem de fundo, onde post-it e página viram alfinete.
  temMapa: boolean;
  alfinete: (id: string, sim: boolean) => void;
  apagar: (ids: string[]) => void;
  duplicar: (ids: string[]) => void;
  abrirReferencia: (cartao: CartaoDTO) => void;
  // Barbante.
  atualizarLigacao: (id: string, dados: DadosLigacao) => void;
  apagarLigacao: (id: string) => void;
  selecionarLigacao: (id: string) => void;
  promoverParaFato: (id: string) => void;
  podePromoverParaFato: (deId: string, paraId: string) => boolean;
  ehFatoWiki: (id: string) => boolean;
  // Origem escolhida na ferramenta "Ligação" (clicar num cartão e depois noutro).
  ligandoDe: string | null;
};

export const QuadroContexto = createContext<CtxQuadro | null>(null);

export function useQuadro(): CtxQuadro {
  const c = useContext(QuadroContexto);
  if (!c) throw new Error("useQuadro fora do QuadroContexto");
  return c;
}
