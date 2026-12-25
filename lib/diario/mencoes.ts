// Nomes no texto do diário. Um só detector para o editor (sublinhado a lápis nos
// nomes ainda não ligados) e para o resgate (ligar nomes em lote).
//
// Trabalha em texto puro: o editor (TipTap) passa só os pedaços de texto fora das
// menções, cada um com a posição dele, e recebe de volta os intervalos achados.
// "Fulano: …" no começo da linha (conversa colada de chat) não conta como menção.

export type PaginaNome = { id: string; nome: string; apelidos: string[] };

export const MIN_NOME = 3;

export const sem = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Palavras que começam frase com maiúscula mas não são nome.
const PARADAS = new Set(
  (
    "o a os as um uma uns umas em no na nos nas de do da dos das e mas ou eu ele ela nos eles elas voce voces " +
    "depois antes entao quando onde como isso isto aquilo esse essa este esta gente ninguem todos tudo agora " +
    "hoje ontem amanha ai la aqui sim nao foi teve era tinha alguem qual quem lembro acho talvez ate com sem por para pra"
  ).split(" "),
);

/* ─── Quem falou (chat colado) ──────────────────────────────── */

// "Nami: gente…" / "[12:03] Nami: …" / "Nami — 12/03/2024 21:10" (Discord).
const FALANTE = /^(?:\[[^\]\n]{1,20}\]\s*)?([^\s:@[\]{}][^:\n@{}]{0,24}):\s/gm;
const FALANTE_DISCORD = /^([^\n:@{}]{1,32}?)\s+[—–-]\s+\d{1,2}[/.]\d{1,2}[/.]\d{2,4}.*$/gm;

// Intervalos [inicio, fim) que são "quem falou" e devem ser ignorados.
export function intervalosDeFalante(texto: string): [number, number][] {
  const out: [number, number][] = [];
  for (const re of [FALANTE, FALANTE_DISCORD]) {
    re.lastIndex = 0;
    for (const m of texto.matchAll(re)) out.push([m.index!, m.index! + m[0].length]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

const dentro = (i: number, f: number, ivs: [number, number][]) => ivs.some(([a, b]) => i < b && f > a);

/* ─── Páginas que já existem ────────────────────────────────── */

export type Achado = { inicio: number; fim: number; paginaId: string; texto: string };

type Termo = { termo: string; paginaId: string };

// Prepara a busca uma vez (o editor chama a cada digitação).
export function termosDasPaginas(paginas: PaginaNome[], ignorados: string[] = []): Termo[] {
  const ign = new Set(ignorados.map(sem));
  const termos: Termo[] = [];
  for (const p of paginas) {
    if (ign.has(sem(p.nome))) continue;
    for (const t of [p.nome, ...p.apelidos]) {
      const limpo = t.trim();
      if (limpo.length >= MIN_NOME && !ign.has(sem(limpo))) termos.push({ termo: limpo, paginaId: p.id });
    }
  }
  // O mais longo primeiro: "Barba Negra" ganha de "Barba".
  return termos.sort((a, b) => b.termo.length - a.termo.length);
}

// Onde as páginas aparecem sem ligação. Sem diferenciar maiúscula nem acento
// (chat colado vem em minúscula), sempre em palavra inteira, sem sobreposição.
export function acharNomes(texto: string, termos: Termo[]): Achado[] {
  const base = sem(texto);
  // `sem` pode mudar o tamanho em raros casos (ligaduras); aí não arrisca posições.
  if (base.length !== texto.length) return [];
  const falantes = intervalosDeFalante(texto);
  const ocupado: [number, number][] = [];
  const out: Achado[] = [];
  for (const { termo, paginaId } of termos) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}_])${escRe(sem(termo))}(?![\\p{L}\\p{N}_])`, "gu");
    for (const m of base.matchAll(re)) {
      const i = m.index!;
      const f = i + m[0].length;
      if (dentro(i, f, falantes) || dentro(i, f, ocupado)) continue;
      ocupado.push([i, f]);
      out.push({ inicio: i, fim: f, paginaId, texto: texto.slice(i, f) });
    }
  }
  return out.sort((a, b) => a.inicio - b.inicio);
}

/* ─── Nomes novos (podem virar página) ──────────────────────── */

export type Candidato = { nome: string; total: number };

// Sequências com maiúscula no meio da frase ("Don Krieg", "Arlong Park") que não
// são página ainda. Começo de frase só conta se o nome também aparece no meio.
export function nomesNovos(textos: string[], paginas: PaginaNome[], ignorados: string[] = []): { podem: Candidato[]; umaVez: Candidato[] } {
  const conhecidos = new Set(paginas.flatMap((p) => [p.nome, ...p.apelidos]).map(sem));
  const ign = new Set(ignorados.map(sem));
  const novos = new Map<string, { nome: string; total: number; meio: number }>();
  for (const texto of textos) {
    const falantes = intervalosDeFalante(texto);
    for (const m of texto.matchAll(/\p{Lu}[\p{L}'-]*(?:\s+(?:de |da |do |dos |das )?\p{Lu}[\p{L}'-]*)*/gu)) {
      if (dentro(m.index!, m.index! + m[0].length, falantes)) continue;
      let palavras = m[0].split(/\s+/);
      let tirou = false;
      while (palavras.length && PARADAS.has(sem(palavras[0]))) {
        palavras = palavras.slice(1);
        tirou = true;
      }
      const nome = palavras.join(" ").replace(/['-]+$/, "");
      if (nome.length < MIN_NOME || conhecidos.has(sem(nome)) || ign.has(sem(nome))) continue;
      const antes = texto.slice(0, m.index).trimEnd();
      const inicioDeFrase = !tirou && (antes === "" || /[.!?:\n\]…]$/.test(antes));
      const chave = sem(nome);
      const c = novos.get(chave) ?? { nome, total: 0, meio: 0 };
      c.total++;
      if (!inicioDeFrase) c.meio++;
      novos.set(chave, c);
    }
  }
  const lista = [...novos.values()].filter((c) => c.meio > 0).sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, "pt-BR"));
  return {
    podem: lista.filter((c) => c.total >= 2).map(({ nome, total }) => ({ nome, total })),
    umaVez: lista.filter((c) => c.total < 2).map(({ nome, total }) => ({ nome, total })),
  };
}

/* ─── Documento do editor (TipTap/ProseMirror JSON) ─────────── */

// Nome do nó de menção no editor. Guardado no JSON: não mudar sem migrar.
export const NO_MENCAO = "mencao";

export type NoDoc = { type?: string; text?: string; attrs?: Record<string, unknown>; content?: NoDoc[] };

const BLOCOS = new Set(["paragraph", "heading", "blockquote", "listItem", "codeBlock", "horizontalRule"]);

// Texto puro (busca e prévias) e as páginas mencionadas (tabela diario_mencoes).
// `nomeDe` resolve o nome atual da página, para o texto puro acompanhar renomes.
export function lerDocumento(doc: NoDoc | null | undefined, nomeDe?: (id: string) => string | undefined): { texto: string; mencoes: string[] } {
  const partes: string[] = [];
  const mencoes = new Set<string>();
  const andar = (n: NoDoc) => {
    if (n.type === "text" && n.text) partes.push(n.text);
    else if (n.type === NO_MENCAO) {
      const id = typeof n.attrs?.id === "string" ? n.attrs.id : null;
      const rotulo = typeof n.attrs?.label === "string" ? n.attrs.label : "";
      // [[sessao:…]], [[dia:…]] e outras referências não são páginas.
      if (id && (n.attrs?.tipo ?? "ficha") === "ficha") mencoes.add(id);
      partes.push((id && nomeDe?.(id)) || rotulo);
    } else if (n.type === "hardBreak") partes.push("\n");
    for (const f of n.content ?? []) andar(f);
    if (n.type && BLOCOS.has(n.type)) partes.push("\n");
  };
  if (doc) andar(doc);
  const texto = partes.join("").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return { texto, mencoes: [...mencoes] };
}

// Documento a partir de texto simples (resgate colado, notas antigas): um parágrafo por linha.
export function documentoDeTexto(texto: string): NoDoc {
  const linhas = texto.replace(/\r\n?/g, "\n").split("\n");
  return {
    type: "doc",
    content: linhas.map((l) => (l ? { type: "paragraph", content: [{ type: "text", text: l }] } : { type: "paragraph" })),
  };
}
