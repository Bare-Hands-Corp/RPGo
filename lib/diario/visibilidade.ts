// Quem vê e quem mexe em cada coisa do diário v3. Puro: o servidor filtra com
// estas regras e os testes conferem. Base: lib/diario-permissao.ts.
//
//   privada → o autor e o narrador ("privado é você e o narrador")
//   publica → a mesa toda lê; editam o autor, o narrador e os `editores`
//   oculta  → só o narrador (página guardada até revelar)
//
// Camada pessoal ("o que eu sei"): o dono e o narrador leem; só o dono escreve.
// Relação: só aparece para quem pode ler as DUAS páginas (senão vaza a existência).
// Resumo de sessão e de pedaço: qualquer pessoa da mesa escreve.
// Pergunta aberta (lacuna): a mesa toda lê e responde; apaga quem perguntou ou o narrador.

export type Acesso = { userId: string; narrador: boolean };

export type Visibilidade = "privada" | "publica" | "oculta";

export type Linha = { autorId: string; visibilidade: string; editores?: string[] };

export const ehVisibilidade = (v: unknown): v is Visibilidade => v === "privada" || v === "publica" || v === "oculta";

export function podeLer(a: Acesso, l: Linha): boolean {
  if (a.narrador) return true;
  if (l.visibilidade === "oculta") return false;
  return l.autorId === a.userId || l.visibilidade === "publica";
}

export function podeEditar(a: Acesso, l: Linha): boolean {
  if (l.visibilidade === "oculta") return a.narrador;
  if (l.autorId === a.userId) return true;
  return l.visibilidade === "publica" && (a.narrador || (l.editores?.includes(a.userId) ?? false));
}

export function podeApagar(a: Acesso, l: Linha): boolean {
  if (l.visibilidade === "oculta") return a.narrador;
  return l.autorId === a.userId || (a.narrador && l.visibilidade === "publica");
}

// Quem pode trocar a visibilidade: o autor; "oculta" é só do narrador.
export function podeMudarVisibilidade(a: Acesso, l: Linha, para: Visibilidade): boolean {
  if (para === "oculta" || l.visibilidade === "oculta") return a.narrador;
  return l.autorId === a.userId;
}

/* ─── Camada pessoal ────────────────────────────────────────── */

export const podeLerCamada = (a: Acesso, donoId: string) => a.narrador || a.userId === donoId;
export const podeEditarCamada = (a: Acesso, donoId: string) => a.userId === donoId;

/* ─── Relações e quadro ─────────────────────────────────────── */

export function podeLerRelacao(a: Acesso, de: Linha | undefined, para: Linha | undefined): boolean {
  return !!de && !!para && podeLer(a, de) && podeLer(a, para);
}

// Criar ou apagar uma relação: precisa ler as duas e editar ao menos uma.
export function podeMexerNaRelacao(a: Acesso, de: Linha | undefined, para: Linha | undefined): boolean {
  return podeLerRelacao(a, de, para) && (podeEditar(a, de!) || podeEditar(a, para!));
}

// No quadro, um cartão de página que a pessoa não pode ler some (não vira "?"),
// e as ligações dele somem junto. Devolve os ids visíveis.
export function cartoesVisiveis<C extends { id: string; refId: string | null; tipo: string }>(
  a: Acesso,
  cartoes: C[],
  paginaDe: (id: string) => Linha | undefined,
): Set<string> {
  const out = new Set<string>();
  for (const c of cartoes) {
    if (c.tipo !== "pagina" || !c.refId) {
      out.add(c.id);
      continue;
    }
    const p = paginaDe(c.refId);
    if (p && podeLer(a, p)) out.add(c.id);
  }
  return out;
}

/* ─── Lacunas e resumos ─────────────────────────────────────── */

export const podeApagarLacuna = (a: Acesso, autorId: string) => a.narrador || a.userId === autorId;
// Marcar a resposta oficial: quem perguntou ou o narrador.
export const podeMarcarOficial = podeApagarLacuna;

/* ─── Narrador lendo os cadernos ────────────────────────────── */

export type Mudanca = { alvoTipo: string; alvoId: string; autorId: string; atualizadoEm: string };

// O que mudou desde a última leitura (bolinhas no índice, post-its no livro do
// narrador). Sem leitura registrada = tudo é novo. Mudança feita pelo próprio
// leitor não conta.
export function mudancasNaoLidas(leitor: string, mudancas: Mudanca[], lidas: Map<string, string>): Mudanca[] {
  return mudancas.filter((m) => {
    if (m.autorId === leitor) return false;
    const lido = lidas.get(`${m.alvoTipo}:${m.alvoId}`);
    return !lido || m.atualizadoEm > lido;
  });
}

// Resumo por autor ("Nami: 3 páginas novas"), para os post-its do livro do narrador.
export function mudancasPorAutor(m: Mudanca[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const x of m) out.set(x.autorId, (out.get(x.autorId) ?? 0) + 1);
  return out;
}
