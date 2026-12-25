// O que o caderno precisa além do diário de sempre: categorias e ficha das páginas,
// pedaços da história, relações com volta e o "o que eu sei". Só servidor.

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { corDaCapa } from "@/lib/diario-capa";
import { docParaLegado, type No } from "@/lib/diario/documento";
import { lerCampos, lerExtras, lerValores, naWiki, type CategoriaDTO, type Extra, type RelacaoDTO } from "@/lib/diario/paginas";
import type { Valores } from "@/lib/diario/modelos";
import { voltaDe } from "@/lib/diario/relacoes";
import { separadorValido, type Separador } from "@/lib/diario/tempo";
import type { Acesso, Mudanca } from "@/lib/diario/visibilidade";
import type { RegistroLeitura } from "@/lib/diario/narrador";

export type DadosCaderno = {
  categorias: CategoriaDTO[];
  // A ficha de cada página que esta pessoa vê na wiki (as privadas alheias não entram).
  paginas: Record<string, { categoriaId: string | null; valores: Valores; extras: Extra[] }>;
  relacoes: RelacaoDTO[];
  pedacos: { id: string; titulo: string; cor: string | null; ordem: number; resumo: string }[];
  separador: Separador;
  sessoes: Record<string, { pedacoId: string | null; ordem: number | null }>;
  // Só as minhas anotações.
  notas: Record<string, { pedacoId: string | null }>;
  // "O que eu sei" sobre cada página, em texto rico.
  camada: Record<string, string>;
  // Só para o narrador: leituras registradas, mudanças, camadas e cores de capa de cada jogador.
  leiturasNarrador?: RegistroLeitura[];
  mudancasNarrador?: Mudanca[];
  camadasPorAutor?: Record<string, Record<string, string>>;
  capasPorAutor?: Record<string, string>;
};

export async function carregarDadosCaderno(
  mesaId: string,
  acesso: Acesso,
  fichas: { id: string; autorId: string; visibilidade: string; editores: string[]; categoriaId: string | null; valores: Prisma.JsonValue; extras: Prisma.JsonValue; atualizadoEm?: Date }[],
  notas: { id: string; autorId: string; pedacoId: string | null; visibilidade?: string; atualizadaEm?: Date }[],
  sessoes: { id: string; pedacoId: string | null; ordemCronica: number | null }[],
): Promise<DadosCaderno> {
  const visiveis = fichas.filter((f) => naWiki(acesso, f));
  const ids = visiveis.map((f) => f.id);
  const [categorias, relacoes, pedacos, config, camadas, leituras, camadasMesa, capasMesa] = await Promise.all([
    prisma.diarioCategoria.findMany({ where: { mesaId }, orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }] }),
    prisma.diarioRelacao.findMany({ where: { mesaId, deId: { in: ids }, paraId: { in: ids } }, orderBy: { criadaEm: "asc" } }),
    prisma.diarioPedaco.findMany({ where: { mesaId }, orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }] }),
    prisma.diarioConfig.findUnique({ where: { mesaId } }),
    prisma.diarioCamadaPessoal.findMany({ where: { userId: acesso.userId, fichaId: { in: ids } } }),
    acesso.narrador
      ? prisma.diarioLeitura.findMany({ where: { userId: acesso.userId } })
      : Promise.resolve([]),
    acesso.narrador
      ? prisma.diarioCamadaPessoal.findMany({
          where: { fichaId: { in: fichas.map((f) => f.id) } },
          select: { fichaId: true, userId: true, texto: true, textoPuro: true, atualizadoEm: true },
        })
      : Promise.resolve([]),
    acesso.narrador
      ? prisma.diarioCaderno.findMany({ where: { mesaId }, select: { userId: true, capaCor: true } }).catch(() => [])
      : Promise.resolve([]),
  ]);

  let leiturasNarrador: RegistroLeitura[] | undefined;
  let mudancasNarrador: Mudanca[] | undefined;
  let camadasPorAutor: Record<string, Record<string, string>> | undefined;
  let capasPorAutor: Record<string, string> | undefined;
  if (acesso.narrador) {
    leiturasNarrador = leituras.map((l) => ({
      alvoTipo: l.alvoTipo,
      alvoId: l.alvoId,
      lidoEm: l.lidoEm.toISOString(),
    }));
    const ms: Mudanca[] = [];
    const porAutor: Record<string, Record<string, string>> = {};
    for (const f of fichas) {
      if (f.atualizadoEm) {
        ms.push({ alvoTipo: "ficha", alvoId: f.id, autorId: f.autorId, atualizadoEm: f.atualizadoEm.toISOString() });
      }
    }
    for (const n of notas) {
      if (n.atualizadaEm) {
        ms.push({ alvoTipo: "nota", alvoId: n.id, autorId: n.autorId, atualizadoEm: n.atualizadaEm.toISOString() });
      }
    }
    for (const c of camadasMesa) {
      ms.push({ alvoTipo: "camada", alvoId: `${c.fichaId}:${c.userId}`, autorId: c.userId, atualizadoEm: c.atualizadoEm.toISOString() });
      if (!porAutor[c.userId]) porAutor[c.userId] = {};
      porAutor[c.userId][c.fichaId] = c.texto ? docParaLegado(c.texto as No) : c.textoPuro;
    }
    mudancasNarrador = ms;
    camadasPorAutor = porAutor;
    capasPorAutor = Object.fromEntries(capasMesa.map((c) => [c.userId, corDaCapa(c.capaCor)]));
  }

  return {
    categorias: categorias.map((c) => ({
      id: c.id,
      chave: c.chave,
      nome: c.nome,
      plural: c.plural,
      icone: c.icone,
      cor: c.cor,
      campos: lerCampos(c.campos),
      deFabrica: c.deFabrica,
    })),
    paginas: Object.fromEntries(visiveis.map((f) => [f.id, { categoriaId: f.categoriaId, valores: lerValores(f.valores), extras: lerExtras(f.extras) }])),
    relacoes: relacoes.map((r) => ({ id: r.id, deId: r.deId, paraId: r.paraId, ida: r.verbo, volta: voltaDe(r.verbo, r.volta) })),
    pedacos: pedacos.map((p) => ({
      id: p.id,
      titulo: p.titulo,
      cor: p.cor,
      ordem: p.ordem,
      resumo: p.resumo ? docParaLegado(p.resumo as No) : p.resumoTexto,
    })),
    separador: separadorValido(config && { singular: config.separadorSingular, plural: config.separadorPlural, genero: config.separadorGenero as "m" | "f" }),
    sessoes: Object.fromEntries(sessoes.map((s) => [s.id, { pedacoId: s.pedacoId, ordem: s.ordemCronica }])),
    notas: Object.fromEntries(notas.map((n) => [n.id, { pedacoId: n.pedacoId }])),
    camada: Object.fromEntries(camadas.map((c) => [c.fichaId, c.texto ? docParaLegado(c.texto as No) : c.textoPuro])),
    ...(leiturasNarrador ? { leiturasNarrador } : {}),
    ...(mudancasNarrador ? { mudancasNarrador } : {}),
    ...(camadasPorAutor ? { camadasPorAutor } : {}),
    ...(capasPorAutor ? { capasPorAutor } : {}),
  };
}
