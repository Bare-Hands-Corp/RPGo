"use client";

// O que as páginas do caderno leem. As páginas são desenhadas várias vezes (na
// medição, na base e nas faces da folha que gira), então não guardam estado: tudo
// vem daqui.

import { createContext, useContext } from "react";
import { Caveat, Courier_Prime, Lora } from "next/font/google";
import type { ContextoRico } from "@/components/descricao-rica/atomos";
import type { DadosCaderno } from "@/lib/diario-caderno";
import type { CalendarioDiarioDTO, FichaDiarioDTO, NotaDiarioDTO, SessaoDiarioDTO } from "@/lib/diario-tipos";
import type { Secao } from "@/lib/diario/livro";
import type { CategoriaDTO } from "@/lib/diario/paginas";

// Três letras contam quem escreveu: à mão (eu), máquina (ficha) e impresso (a wiki).
const mao = Caveat({ subsets: ["latin"], weight: ["400", "600", "700"], display: "swap", variable: "--f-mao" });
const maquina = Courier_Prime({ subsets: ["latin"], weight: ["400", "700"], display: "swap", variable: "--f-maquina" });
const impresso = Lora({ subsets: ["latin"], weight: ["400", "600"], style: ["normal", "italic"], display: "swap", variable: "--f-impresso" });
export const FONTES = `${mao.variable} ${maquina.variable} ${impresso.variable}`;

// O que a folha solta está editando.
export type AlvoFolha =
  // `destino`: id da sessão, "pedaco:<id>" (escrito depois) ou ENTRE.
  { k: "nota"; notaId: string | null; destino: string } | { k: "camada"; paginaId: string };

export type Citacao = { chave: string; rotulo: string; trecho: string };

export type Livro = {
  meuId: string;
  dono: string;
  somenteLeitura: boolean;
  dados: DadosCaderno;
  fichas: Map<string, FichaDiarioDTO>;
  notas: Map<string, NotaDiarioDTO>;
  sessoes: Map<string, SessaoDiarioDTO>;
  autores: Record<string, string>;
  calendario: CalendarioDiarioDTO | null;
  contexto: ContextoRico;
  // Todas as seções do livro, em ordem.
  secoes: Secao[];
  // Itens com mudanças não lidas pelo narrador ("ficha:<id>", "nota:<id>", etc.).
  naoLidos: Set<string>;
  // Número impresso da página (null = não está no livro).
  numeroDe: (chave: string) => number | null;
  categoriaDe: (id: string) => CategoriaDTO | null;
  citacoes: Map<string, Citacao[]>;
  irPara: (chave: string, fita?: boolean) => void;
  abrirPagina: (id: string) => void;
  escrever: (alvo: AlvoFolha) => void;
  verNaWiki: (id: string) => void;
  abrirCompleta: (id: string) => void;
  publicar: (id: string) => void;
};

export const CtxLivro = createContext<Livro | null>(null);

export function useLivro(): Livro {
  const l = useContext(CtxLivro);
  if (!l) throw new Error("useLivro fora do caderno");
  return l;
}
