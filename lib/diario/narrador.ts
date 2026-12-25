// Regras puras para o modo narrador (Etapa 6):
// resumo de novidades não lidas, post-its laterais por jogador e bolinhas no índice.

import { mudancasNaoLidas, mudancasPorAutor, type Mudanca } from "./visibilidade.ts";

export type RegistroLeitura = {
  alvoTipo: string;
  alvoId: string;
  lidoEm: string;
};

export type PostitNovidade = {
  autorId: string;
  nome: string;
  total: number;
  primeiroAlvo: { alvoTipo: string; alvoId: string };
};

export type ResumoNovidadesNarrador = {
  naoLidos: Set<string>;
  porAutor: Map<string, number>;
  postits: PostitNovidade[];
};

/**
 * Calcula quais itens e capítulos têm mudanças não lidas pelo narrador,
 * gerando o resumo para os post-its laterais e para as bolinhas no índice.
 */
export function resumirNovidadesNarrador(
  narradorId: string,
  mudancas: readonly Mudanca[],
  leituras: readonly RegistroLeitura[],
  nomesPorAutor: Readonly<Record<string, string>>,
): ResumoNovidadesNarrador {
  const lidas = new Map<string, string>(
    leituras.map((l) => [`${l.alvoTipo}:${l.alvoId}`, l.lidoEm]),
  );
  const pendentes = mudancasNaoLidas(narradorId, [...mudancas], lidas);
  const porAutor = mudancasPorAutor(pendentes);

  const naoLidos = new Set<string>();
  const primeiroPorAutor = new Map<string, { alvoTipo: string; alvoId: string }>();

  for (const m of pendentes) {
    naoLidos.add(`${m.alvoTipo}:${m.alvoId}`);
    if (!primeiroPorAutor.has(m.autorId)) {
      primeiroPorAutor.set(m.autorId, { alvoTipo: m.alvoTipo, alvoId: m.alvoId });
    }
  }

  const postits: PostitNovidade[] = [];
  for (const [autorId, total] of porAutor) {
    const primeiro = primeiroPorAutor.get(autorId);
    if (!primeiro) continue;
    postits.push({
      autorId,
      nome: nomesPorAutor[autorId] ?? "Jogador",
      total,
      primeiroAlvo: primeiro,
    });
  }
  postits.sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, "pt"));

  return { naoLidos, porAutor, postits };
}

/** Chave única usada no Set `naoLidos` para marcar bolinhas no índice. */
export const chaveNovidade = (alvoTipo: string, alvoId: string): string => `${alvoTipo}:${alvoId}`;

export type CapituloLivrao = {
  userId: string;
  nome: string;
  notas: number;
  novidades: number;
};

/** Lista ordenada de capítulos do Livrão do Narrador (1 por participante). */
export function capitulosDoLivrao(
  meuId: string,
  autores: Readonly<Record<string, string>>,
  notas: readonly { autorId: string }[],
  novidadesPorAutor: ReadonlyMap<string, number>,
): CapituloLivrao[] {
  const contagemNotas = new Map<string, number>();
  for (const n of notas) {
    contagemNotas.set(n.autorId, (contagemNotas.get(n.autorId) ?? 0) + 1);
  }

  const ids = new Set<string>([meuId, ...Object.keys(autores), ...contagemNotas.keys()]);
  const lista: CapituloLivrao[] = [];
  for (const userId of ids) {
    lista.push({
      userId,
      nome: userId === meuId ? "Meu caderno" : (autores[userId] ?? "Jogador"),
      notas: contagemNotas.get(userId) ?? 0,
      novidades: novidadesPorAutor.get(userId) ?? 0,
    });
  }

  lista.sort((a, b) => {
    if (a.userId === meuId) return -1;
    if (b.userId === meuId) return 1;
    if (b.novidades !== a.novidades) return b.novidades - a.novidades;
    return a.nome.localeCompare(b.nome, "pt");
  });
  return lista;
}
