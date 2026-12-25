// O texto do diário nos dois formatos: o documento do editor (JSON do TipTap) e o
// texto rico de sempre (lib/descricao-rica.ts), que as telas de leitura e as telas
// antigas continuam usando. A conversão não perde nada: o que o editor novo não
// sabe editar (rolagem, ícone, condição…) vira um "trecho" que passa intacto.

import { parseDescricaoRica, serializarDescricaoRica, serializarInline, type Bloco, type Inline, type MarcaTexto, type TipoRef } from "../descricao-rica.ts";
import { NO_MENCAO, lerDocumento, type NoDoc } from "./mencoes.ts";

// Nomes dos nós e marcas do editor. Guardados no JSON: não mudar sem migrar.
export const NO_POLAROID = "polaroid";
export const NO_TRECHO = "trecho";
export const MARCA_COR = "corTexto";

export type Marca = { type: string; attrs?: Record<string, unknown> };
export type No = NoDoc & { marks?: Marca[]; content?: No[] };

const NOME_DA_MARCA: Record<MarcaTexto, string> = { negrito: "bold", italico: "italic", sublinhado: "underline" };
// De fora para dentro: marcas vizinhas iguais viram um só trecho marcado.
const ORDEM: { tipo: string; marca?: MarcaTexto }[] = [
  { tipo: MARCA_COR },
  { tipo: "bold", marca: "negrito" },
  { tipo: "underline", marca: "sublinhado" },
  { tipo: "italic", marca: "italico" },
];

const str = (v: unknown) => (typeof v === "string" ? v : "");

/* ─── Texto rico → documento ────────────────────────────────── */

function emLinha(nos: Inline[], marcas: Marca[]): No[] {
  const com = (n: No): No => (marcas.length ? { ...n, marks: marcas } : n);
  return nos.flatMap((n): No[] => {
    switch (n.t) {
      case "texto":
        return n.v ? [com({ type: "text", text: n.v })] : [];
      case "marca":
        return emLinha(n.filhos, [...marcas, { type: NOME_DA_MARCA[n.m] }]);
      case "cor":
        return emLinha(n.filhos, [...marcas, { type: MARCA_COR, attrs: { cor: n.cor, cor2: n.cor2 ?? null, efeito: n.efeito ?? null } }]);
      case "ref":
        return [com({ type: NO_MENCAO, attrs: { id: n.id, tipo: n.tipo, label: n.nome } })];
      case "imagem":
        return [com({ type: NO_POLAROID, attrs: { url: n.url, legenda: n.legenda } })];
      default:
        return [com({ type: NO_TRECHO, attrs: { bruto: serializarInline([n]) } })];
    }
  });
}

const paragrafo = (filhos: Inline[], tipo = "paragraph", attrs?: Record<string, unknown>): No => {
  const content = emLinha(filhos, []);
  return { type: tipo, ...(attrs ? { attrs } : {}), ...(content.length ? { content } : {}) };
};

type BlocoDeLista = Extract<Bloco, { b: "lista" | "num" }>;
const ehItem = (b: Bloco): b is BlocoDeLista => b.b === "lista" || b.b === "num";

// Itens seguidos viram listas aninhadas pelo nível.
function listas(itens: BlocoDeLista[]): No[] {
  const out: No[] = [];
  let i = 0;
  while (i < itens.length) {
    const base = itens[i].nivel;
    const tipo = itens[i].b === "num" ? "orderedList" : "bulletList";
    const lis: No[] = [];
    while (i < itens.length && itens[i].nivel <= base && (itens[i].nivel < base || (itens[i].b === "num") === (tipo === "orderedList"))) {
      const item = itens[i++];
      const li: No = { type: "listItem", content: [paragrafo(item.filhos)] };
      if (item.b === "lista" && item.icone) li.attrs = { icone: item.icone };
      const filhos: BlocoDeLista[] = [];
      while (i < itens.length && itens[i].nivel > item.nivel) filhos.push(itens[i++]);
      if (filhos.length) li.content!.push(...listas(filhos));
      lis.push(li);
    }
    out.push({ type: tipo, content: lis });
  }
  return out;
}

export function legadoParaDoc(texto: string | null | undefined): No {
  const blocos = parseDescricaoRica(texto);
  const content: No[] = [];
  for (let i = 0; i < blocos.length; ) {
    const b = blocos[i];
    if (ehItem(b)) {
      const grupo: BlocoDeLista[] = [];
      while (i < blocos.length && ehItem(blocos[i])) grupo.push(blocos[i++] as BlocoDeLista);
      content.push(...listas(grupo));
      continue;
    }
    if (b.b === "citacao") {
      const linhas: No[] = [];
      for (let c = blocos[i]; c?.b === "citacao"; c = blocos[++i]) linhas.push(paragrafo(c.filhos));
      content.push({ type: "blockquote", content: linhas });
      continue;
    }
    if (b.b === "hr") content.push({ type: "horizontalRule" });
    else if (b.b === "titulo") content.push(paragrafo(b.filhos, "heading", { level: 2 }));
    else content.push(paragrafo(b.filhos));
    i++;
  }
  return { type: "doc", content: content.length ? content : [{ type: "paragraph" }] };
}

/* ─── Documento → texto rico ────────────────────────────────── */

const marcaDe = (n: No, tipo: string) => n.marks?.find((m) => m.type === tipo);

function folha(n: No): Inline[] {
  const a = n.attrs ?? {};
  if (n.type === "text") return n.text ? [{ t: "texto", v: n.text.replace(/\n/g, " ") }] : [];
  if (n.type === NO_MENCAO) {
    const id = str(a.id).replace(/[|\]\n]/g, "");
    const nome = str(a.label).replace(/[\]\n]/g, "");
    return id ? [{ t: "ref", tipo: (str(a.tipo) || "ficha") as TipoRef, id, nome }] : [{ t: "texto", v: nome }];
  }
  if (n.type === NO_POLAROID) {
    const url = str(a.url);
    return /^https?:\/\/[^\s()]+$/.test(url) ? [{ t: "imagem", url, legenda: str(a.legenda) }] : [];
  }
  if (n.type === NO_TRECHO) return trechoDe(str(a.bruto));
  return [];
}

// O conteúdo em linha de um texto rico de uma linha só.
const trechoDe = (bruto: string): Inline[] => {
  const [b] = parseDescricaoRica(bruto.replace(/\n/g, " "));
  return b && b.b !== "hr" ? b.filhos : [];
};

function agrupar(nos: No[], nivel: number): Inline[] {
  if (nivel === ORDEM.length) return nos.flatMap(folha);
  const { tipo, marca } = ORDEM[nivel];
  const out: Inline[] = [];
  for (let i = 0; i < nos.length; ) {
    const m = marcaDe(nos[i], tipo);
    const chave = JSON.stringify(m?.attrs ?? null);
    let j = i + 1;
    while (j < nos.length && !!marcaDe(nos[j], tipo) === !!m && (!m || JSON.stringify(marcaDe(nos[j], tipo)!.attrs ?? null) === chave)) j++;
    const filhos = agrupar(nos.slice(i, j), nivel + 1);
    if (!m) out.push(...filhos);
    else if (marca) out.push({ t: "marca", m: marca, filhos });
    else {
      const a = m.attrs ?? {};
      out.push({ t: "cor", cor: str(a.cor), ...(str(a.cor2) ? { cor2: str(a.cor2) } : {}), ...(str(a.efeito) ? { efeito: str(a.efeito) } : {}), filhos });
    }
    i = j;
  }
  return out;
}

// As linhas de um bloco de texto: a quebra de linha (Shift+Enter) vira outra linha.
function linhasDe(n: No): Inline[][] {
  const linhas: No[][] = [[]];
  for (const f of n.content ?? []) {
    if (f.type === "hardBreak") linhas.push([]);
    else linhas[linhas.length - 1].push(f);
  }
  return linhas.map((l) => agrupar(l, 0));
}

function blocosDe(n: No, nivel: number): Bloco[] {
  switch (n.type) {
    case "paragraph":
      return linhasDe(n).map((filhos) => ({ b: "p", filhos }));
    case "heading":
      return linhasDe(n).map((filhos) => ({ b: "titulo", filhos }));
    case "horizontalRule":
      return [{ b: "hr" }];
    case "blockquote":
      return (n.content ?? []).flatMap((f) => blocosDe(f, 0)).map((b) => (b.b === "hr" ? b : { b: "citacao", filhos: b.filhos }));
    case "bulletList":
    case "orderedList":
      return (n.content ?? []).flatMap((li) => {
        const icone = str(li.attrs?.icone);
        return (li.content ?? []).flatMap((f): Bloco[] => {
          if (f.type === "bulletList" || f.type === "orderedList") return blocosDe(f, nivel + 1);
          return linhasDe(f).map((filhos) =>
            n.type === "orderedList" ? { b: "num", nivel, filhos } : { b: "lista", nivel, ...(icone ? { icone } : {}), filhos },
          );
        });
      });
    default:
      return (n.content ?? []).flatMap((f) => blocosDe(f, nivel));
  }
}

export function docParaLegado(doc: No | null | undefined): string {
  if (!doc) return "";
  return serializarDescricaoRica(blocosDe(doc, 0)).trim();
}

// As colunas derivadas do texto salvo: o documento (JSON) e o texto puro (busca).
export function colunasDoTexto(legado: string): { doc: No; texto: string } {
  const doc = legadoParaDoc(legado);
  return { doc, texto: lerDocumento(doc).texto };
}
