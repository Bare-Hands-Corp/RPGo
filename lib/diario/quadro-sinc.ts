// Regras puras para sincronização do quadro com a wiki (Subetapa 4c):
// deduplicação de fatos pela chave canônica, descoberta de vizinhos e projeção de fatos no quadro.

import { canonica, chaveRelacao, type Relacao } from "./relacoes.ts";
import type { DirecaoLigacao, PontoEncaixe } from "./quadro-ligacoes.ts";

export type LigacaoCandidataFato = {
  id: string;
  deId: string;
  paraId: string;
  rotulo: string;
  volta?: string | null;
  tipo: string;
};

export type FatoParaCriarNaWiki = {
  ligacaoId: string;
  deId: string;
  paraId: string;
  ida: string;
  volta: string;
  chave: string;
};

/**
 * Classifica ligações locais (entre cartões de página) que ainda não existem na wiki,
 * deduplicando tanto contra as relações já existentes quanto dentro do próprio lote.
 */
export function classificarFatosLocaisParaWiki(
  ligacoes: readonly LigacaoCandidataFato[],
  paginaPorCartao: ReadonlyMap<string, string>,
  relacoesWiki: readonly Relacao[],
): { novas: FatoParaCriarNaWiki[]; jaExistemIds: string[] } {
  const conhecidas = new Set(relacoesWiki.map((r) => chaveRelacao(r)));
  const novas: FatoParaCriarNaWiki[] = [];
  const jaExistemIds: string[] = [];

  for (const l of ligacoes) {
    if (l.tipo !== "fato") continue;
    const pDe = paginaPorCartao.get(l.deId);
    const pPara = paginaPorCartao.get(l.paraId);
    if (!pDe || !pPara || pDe === pPara) continue;
    const rot = l.rotulo.trim();
    if (!rot) continue;

    const norm = canonica({ deId: pDe, paraId: pPara, ida: rot, volta: l.volta });
    const chave = chaveRelacao(norm);
    if (conhecidas.has(chave)) {
      jaExistemIds.push(l.id);
      continue;
    }
    conhecidas.add(chave);
    novas.push({
      ligacaoId: l.id,
      deId: norm.deId,
      paraId: norm.paraId,
      ida: norm.ida,
      volta: norm.volta,
      chave,
    });
  }

  return { novas, jaExistemIds };
}

/**
 * Retorna os IDs de páginas vizinhas (a 1 salto nas relações visíveis) que ainda não estão no quadro.
 * Se `apenasDasPaginas` for informado, restringe a busca aos vizinhos dessas páginas.
 */
export function vizinhosFaltantes(
  paginasNoQuadro: ReadonlySet<string>,
  relacoesVisiveis: readonly Pick<Relacao, "deId" | "paraId">[],
  apenasDasPaginas?: ReadonlySet<string>,
): string[] {
  const origem = apenasDasPaginas ?? paginasNoQuadro;
  const faltam = new Set<string>();
  for (const r of relacoesVisiveis) {
    if (origem.has(r.deId) && !paginasNoQuadro.has(r.paraId)) faltam.add(r.paraId);
    if (origem.has(r.paraId) && !paginasNoQuadro.has(r.deId)) faltam.add(r.deId);
  }
  return [...faltam];
}

export type AjusteFatoQuadro = {
  relacaoId: string;
  pontoDe: PontoEncaixe | null;
  pontoPara: PontoEncaixe | null;
  direcao: DirecaoLigacao;
  cor: string | null;
  rotuloDx: number;
  rotuloDy: number;
  escondido: boolean;
};

export type FatoProjetado = {
  relacaoId: string;
  dePaginaId: string;
  paraPaginaId: string;
  verbo: string;
  volta: string | null;
  pontoDe: PontoEncaixe | null;
  pontoPara: PontoEncaixe | null;
  direcao: DirecaoLigacao;
  cor: string | null;
  rotuloDx: number;
  rotuloDy: number;
  escondido: boolean;
};

/**
 * Projeta relações da wiki cujas duas pontas estão no quadro, aplicando os ajustes visuais locais
 * de `diario_quadro_fatos`.
 */
export function projetarFatosNoQuadro(
  paginasNoQuadro: ReadonlySet<string>,
  relacoesVisiveis: readonly Relacao[],
  ajustesPorRelacao: ReadonlyMap<string, AjusteFatoQuadro>,
): FatoProjetado[] {
  const saida: FatoProjetado[] = [];
  for (const r of relacoesVisiveis) {
    if (!paginasNoQuadro.has(r.deId) || !paginasNoQuadro.has(r.paraId)) continue;
    const aj = ajustesPorRelacao.get(r.id);
    if (aj?.escondido) continue;
    saida.push({
      relacaoId: r.id,
      dePaginaId: r.deId,
      paraPaginaId: r.paraId,
      verbo: r.ida,
      volta: r.volta || null,
      pontoDe: aj?.pontoDe ?? null,
      pontoPara: aj?.pontoPara ?? null,
      direcao: aj?.direcao ?? "ida",
      cor: aj?.cor ?? null,
      rotuloDx: aj?.rotuloDx ?? 0,
      rotuloDy: aj?.rotuloDy ?? 0,
      escondido: false,
    });
  }
  return saida;
}
