// Relações entre páginas: guardadas UMA vez, com o verbo de ida (visto de `de`)
// e o de volta (visto de `para`). "Going Merry pertence a Chapéu de Palha"
// aparece no Chapéu como "dono de Going Merry". Verbo igual = simétrica.
// Puro: wiki, quadro, resgate e servidor usam as mesmas regras, e a chave
// canônica impede a mesma relação de ser gravada duas vezes.

export type TipoRelacao = { ida: string; volta: string; grupo: string };

export const GRUPOS_RELACAO = ["Família", "Pertencimento", "Pessoas", "Lugares", "Outras"] as const;

export const TIPOS_RELACAO: TipoRelacao[] = [
  { ida: "pai/mãe de", volta: "filho(a) de", grupo: "Família" },
  { ida: "irmão(ã) de", volta: "irmão(ã) de", grupo: "Família" },
  { ida: "cônjuge de", volta: "cônjuge de", grupo: "Família" },
  { ida: "parente de", volta: "parente de", grupo: "Família" },
  { ida: "membro de", volta: "tem como membro", grupo: "Pertencimento" },
  { ida: "líder de", volta: "liderado por", grupo: "Pertencimento" },
  { ida: "pertence a", volta: "dono de", grupo: "Pertencimento" },
  { ida: "usuário de", volta: "poder de", grupo: "Pertencimento" },
  { ida: "aliado de", volta: "aliado de", grupo: "Pessoas" },
  { ida: "inimigo de", volta: "inimigo de", grupo: "Pessoas" },
  { ida: "rival de", volta: "rival de", grupo: "Pessoas" },
  { ida: "mestre de", volta: "aprendiz de", grupo: "Pessoas" },
  { ida: "superior de", volta: "subordinado(a) de", grupo: "Pessoas" },
  { ida: "mora em", volta: "lar de", grupo: "Lugares" },
  { ida: "nasceu em", volta: "terra natal de", grupo: "Lugares" },
  { ida: "aconteceu em", volta: "palco de", grupo: "Lugares" },
  { ida: "procura", volta: "procurado por", grupo: "Outras" },
  { ida: "guarda", volta: "guardado por", grupo: "Outras" },
  { ida: "participou de", volta: "teve a participação de", grupo: "Outras" },
  { ida: "criou", volta: "criado por", grupo: "Outras" },
];

// Cada tipo nos dois sentidos: escolher "filho(a) de" na página do filho também vale.
export const DIRECOES: TipoRelacao[] = TIPOS_RELACAO.flatMap((t) =>
  t.ida === t.volta ? [t] : [t, { ida: t.volta, volta: t.ida, grupo: t.grupo }],
);

export const LIMITE_VERBO = 40;

const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
export const mesmoVerbo = (a: string, b: string) => norm(a) === norm(b);
export const verboLimpo = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, LIMITE_VERBO);

// Tipo do catálogo pelo verbo (em qualquer sentido), sem diferenciar acento.
export function direcaoDe(verbo: string): TipoRelacao | null {
  const n = norm(verbo);
  return DIRECOES.find((d) => norm(d.ida) === n) ?? null;
}

// O verbo de volta: o que veio gravado, senão o do catálogo, senão o mesmo verbo
// (relação livre sem volta escrita lê igual dos dois lados).
export function voltaDe(ida: string, volta?: string | null): string {
  const v = volta?.trim();
  if (v) return v;
  return direcaoDe(ida)?.volta ?? ida;
}

export const ehSimetrica = (ida: string, volta: string) => norm(ida) === norm(volta);

export type Relacao = { id: string; deId: string; paraId: string; ida: string; volta: string };
export type RelacaoNova = Omit<Relacao, "id">;

// Forma canônica, a que vai para o banco:
//   - tipo do catálogo: sempre no sentido do catálogo ("pai/mãe de", nunca "filho(a) de");
//   - simétrica: `de` é o menor id;
//   - livre: o sentido cujo verbo vem primeiro em ordem alfabética.
// Assim "A pai de B" e "B filho de A" dão a mesma linha.
export function canonica(r: { deId: string; paraId: string; ida: string; volta?: string | null }): RelacaoNova {
  const ida = verboLimpo(r.ida);
  const volta = verboLimpo(voltaDe(ida, r.volta));
  const virada: RelacaoNova = { deId: r.paraId, paraId: r.deId, ida: volta, volta: ida };
  const reta: RelacaoNova = { deId: r.deId, paraId: r.paraId, ida, volta };
  if (ehSimetrica(ida, volta)) return r.deId <= r.paraId ? reta : { ...virada, ida, volta: ida };
  const doCatalogo = TIPOS_RELACAO.find((t) => norm(t.ida) === norm(ida) || norm(t.volta) === norm(ida));
  if (doCatalogo) {
    const noSentido = norm(doCatalogo.ida) === norm(ida);
    const base = noSentido ? reta : virada;
    // Grafia do catálogo (acentos e maiúsculas) quando o par bate com ele.
    if (norm(base.volta) === norm(doCatalogo.volta)) return { ...base, ida: doCatalogo.ida, volta: doCatalogo.volta };
    return base;
  }
  return norm(ida) <= norm(volta) ? reta : virada;
}

// Chave igual = mesma relação (e o banco tem índice único nela).
export function chaveRelacao(r: { deId: string; paraId: string; ida: string; volta?: string | null }): string {
  const c = canonica(r);
  return `${c.deId}\u0000${c.paraId}\u0000${norm(c.ida)}`;
}

export type ErroRelacao = "mesma-pagina" | "verbo-vazio" | "duplicada";

export function validarRelacao(
  r: { deId: string; paraId: string; ida: string; volta?: string | null },
  existentes: { deId: string; paraId: string; ida: string; volta?: string | null }[],
): ErroRelacao | null {
  if (r.deId === r.paraId) return "mesma-pagina";
  if (!verboLimpo(r.ida)) return "verbo-vazio";
  const k = chaveRelacao(r);
  if (existentes.some((e) => chaveRelacao(e) === k)) return "duplicada";
  return null;
}

/* ─── Leitura a partir de uma página ────────────────────────── */

export type VistaRelacao = { relacaoId: string; outroId: string; verbo: string; grupo: string };

// Como a relação se lê a partir de `paginaId` (null se ela não participa).
export function vistaDe(r: Relacao, paginaId: string): VistaRelacao | null {
  const grupo = direcaoDe(r.ida)?.grupo ?? "Outras";
  if (r.deId === paginaId) return { relacaoId: r.id, outroId: r.paraId, verbo: r.ida, grupo };
  if (r.paraId === paginaId) return { relacaoId: r.id, outroId: r.deId, verbo: voltaDe(r.ida, r.volta), grupo };
  return null;
}

// As relações de uma página, agrupadas na ordem dos grupos e depois por verbo.
export function relacoesDaPagina(paginaId: string, todas: Relacao[]): { grupo: string; itens: VistaRelacao[] }[] {
  const vistas = todas.map((r) => vistaDe(r, paginaId)).filter((v): v is VistaRelacao => v !== null);
  return GRUPOS_RELACAO.map((g) => ({
    grupo: g as string,
    itens: vistas.filter((v) => v.grupo === g).sort((a, b) => a.verbo.localeCompare(b.verbo, "pt-BR")),
  })).filter((g) => g.itens.length > 0);
}

/* ─── Família deduzida ──────────────────────────────────────── */

export type Familia = {
  avos: string[];
  pais: string[];
  tios: string[]; // deduzidos
  conjuges: string[];
  irmaos: string[]; // escritos
  irmaosDeSangue: string[]; // deduzidos: mesmo pai ou mãe
  filhos: string[];
  netos: string[]; // deduzidos
};

const PAI = norm("pai/mãe de");
const IRMAO = norm("irmão(ã) de");
const CONJUGE = norm("cônjuge de");

const unicos = (xs: string[], fora: Set<string>) => [...new Set(xs)].filter((x) => !fora.has(x));

export function familia(id: string, todas: Relacao[]): Familia {
  const rels = todas.map((r) => canonica(r));
  const pais = rels.filter((r) => norm(r.ida) === PAI);
  const paisDe = (x: string) => pais.filter((r) => r.paraId === x).map((r) => r.deId);
  const filhosDe = (x: string) => pais.filter((r) => r.deId === x).map((r) => r.paraId);
  const simetrica = (verbo: string) => (x: string) =>
    rels.filter((r) => norm(r.ida) === verbo).flatMap((r) => (r.deId === x ? [r.paraId] : r.paraId === x ? [r.deId] : []));
  const irmaosDitos = simetrica(IRMAO);
  const conjugesDe = simetrica(CONJUGE);
  const sangue = (x: string) => paisDe(x).flatMap(filhosDe).filter((y) => y !== x);

  const eu = new Set([id]);
  const p = unicos(paisDe(id), eu);
  const f = unicos(filhosDe(id), eu);
  const c = unicos(conjugesDe(id), eu);
  const i = unicos(irmaosDitos(id), eu);
  const iS = unicos(sangue(id), new Set([id, ...i]));
  // Cada pessoa aparece numa geração só: quem já é pai não vira tio, e assim por diante.
  const perto = new Set([id, ...p, ...f, ...c, ...i, ...iS]);
  const avos = unicos(p.flatMap(paisDe), perto);
  const tios = unicos(p.flatMap((x) => [...irmaosDitos(x), ...sangue(x)]), new Set([...perto, ...avos]));
  const netos = unicos(f.flatMap(filhosDe), new Set([...perto, ...avos, ...tios]));
  return { avos, pais: p, tios, conjuges: c, irmaos: i, irmaosDeSangue: iS, filhos: f, netos };
}

export const temFamilia = (f: Familia) => Object.values(f).some((xs) => xs.length > 0);
