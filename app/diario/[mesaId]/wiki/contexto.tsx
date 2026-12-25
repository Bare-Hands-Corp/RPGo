"use client";

// O que todas as partes da wiki leem: dados da mesa já indexados por id, quem
// sou eu, como abrir uma página e como rodar uma ação (erro vira aviso, sucesso
// recarrega). Um provedor só, montado pelo WikiApp.

import { createContext, useContext } from "react";
import type { Resultado } from "@/lib/acoes";
import type { CategoriaDTO, ColecaoDTO, PaginaDTO, RelacaoDTO } from "@/lib/diario/paginas";
import type { Acesso } from "@/lib/diario/visibilidade";
import type { DadosWiki, NotaCitanteDTO } from "@/lib/diario-wiki";
import type { ContextoRico } from "@/components/descricao-rica/atomos";
import type { ConfigMencao } from "@/lib/diario-mencao";
import type { EnderecoWiki } from "./endereco";

export type Wiki = {
  mesaId: string;
  acesso: Acesso;
  categorias: CategoriaDTO[];
  paginas: PaginaDTO[];
  relacoes: RelacaoDTO[];
  setRelacoes?: React.Dispatch<React.SetStateAction<RelacaoDTO[]>>;
  colecoes: ColecaoDTO[];
  notas: NotaCitanteDTO[];
  dados: DadosWiki;
  pagina: (id: string) => PaginaDTO | undefined;
  // Categoria da página (ou a genérica, para página sem categoria ainda).
  categoria: (id: string | null) => CategoriaDTO;
  nomeAutor: (id: string) => string;
  endereco: EnderecoWiki;
  abrir: (id: string | null) => void;
  // Vai à linha do tempo e destaca o item (sessão ou acontecimento).
  verNaLinha: (id: string) => void;
  // Abre o editor de modelo: o id da categoria, ou null para uma nova.
  editarModelo: (id: string | null) => void;
  // Roda uma ação do servidor: null = falhou (já avisou). Os dados novos vêm na resposta.
  acao: <T extends object>(r: Promise<Resultado<T>>, falha?: string) => Promise<T | null>;
  avisar: (erro: string) => void;
  rico: { contexto: ContextoRico; cfg: ConfigMencao };
};

export const SEM_CATEGORIA: CategoriaDTO = {
  id: "",
  chave: "",
  nome: "Sem categoria",
  plural: "Sem categoria",
  icone: "fa-file",
  cor: "#6b6f80",
  campos: [],
  deFabrica: false,
};

export const CtxWiki = createContext<Wiki | null>(null);

export function useWiki(): Wiki {
  const w = useContext(CtxWiki);
  if (!w) throw new Error("useWiki fora do WikiApp");
  return w;
}

// Primeira imagem da galeria (a principal).
export const capaDe = (p: PaginaDTO) => p.retratos[0];
