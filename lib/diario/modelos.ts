// Categorias e modelos de página: cada categoria traz os campos que as páginas
// dela respondem (a ficha da página). A mesa edita os de fábrica e cria os seus.
//
//   categoria = o que a coisa É (uma por página)
//   campo     = uma pergunta que TODA página da categoria responde
//   relação   = com quem/o que se liga (quantas quiser; família mora aqui)
//   coleção   = um filtro salvo com nome (lib/diario/colecoes.ts)
//
// Campo do tipo "pagina" com `relacao` não guarda valor na página: preencher cria
// a relação (com volta) e ler é procurar a relação (lib/diario/relacoes.ts).

import { canonica, ehSimetrica, mesmoVerbo, type Relacao, type RelacaoNova } from "./relacoes.ts";

export type TipoCampo = "texto" | "numero" | "lista" | "pagina";

export const TIPOS_CAMPO: { id: TipoCampo; nome: string; icone: string }[] = [
  { id: "texto", nome: "Texto", icone: "fa-font" },
  { id: "numero", nome: "Número", icone: "fa-hashtag" },
  { id: "lista", nome: "Lista de opções", icone: "fa-list" },
  { id: "pagina", nome: "Página da wiki", icone: "fa-link" },
];

export type Campo = {
  id: string;
  nome: string;
  tipo: TipoCampo;
  opcoes?: string[]; // lista
  multipla?: boolean; // lista: várias escolhas (guardado como string[])
  alvo?: string; // pagina: chave da categoria aceita (vazio = qualquer)
  relacao?: { aqui: string; la: string }; // pagina: vira relação com volta
  condicao?: { campo: string; valor: string }; // só aparece quando a lista `campo` tem `valor`
  dica?: string;
};

export type Categoria = {
  chave: string;
  nome: string;
  plural: string;
  icone: string;
  cor: string;
  campos: Campo[];
};

export type Valor = string | number | string[];
export type Valores = Record<string, Valor>;

export const LIMITES_MODELO = { campos: 30, opcoes: 40, nome: 40, opcao: 40, dica: 60, texto: 500 };

const c = (id: string, nome: string, tipo: TipoCampo, extra: Partial<Campo> = {}): Campo => ({ id, nome, tipo, ...extra });

// De fábrica: genéricos, para qualquer cenário. A mesa adapta (facção, raça…).
export const CATEGORIAS_DE_FABRICA: Categoria[] = [
  {
    chave: "personagem", nome: "Personagem", plural: "Personagens", icone: "fa-user", cor: "#5b4fc4",
    campos: [
      c("status", "status", "lista", { opcoes: ["vivo", "morto", "desconhecido"] }),
      c("relacao", "relação", "lista", { opcoes: ["aliado", "neutro", "hostil", "desconhecida"] }),
      c("idade", "idade", "numero"),
      c("afiliacao", "afiliação", "pagina", { alvo: "grupo", relacao: { aqui: "membro de", la: "tem como membro" } }),
      c("visto", "visto em", "texto", { dica: "Sessão 12" }),
    ],
  },
  {
    chave: "grupo", nome: "Grupo", plural: "Grupos", icone: "fa-users", cor: "#b8461c",
    campos: [
      c("lider", "líder", "pagina", { alvo: "personagem", relacao: { aqui: "liderado por", la: "líder de" } }),
      c("base", "base", "pagina", { alvo: "lugar" }),
    ],
  },
  {
    chave: "lugar", nome: "Lugar", plural: "Lugares", icone: "fa-location-dot", cor: "#16795a",
    campos: [c("regiao", "região", "texto"), c("visitado", "visitado em", "texto", { dica: "Arco 1" })],
  },
  {
    chave: "coisa", nome: "Coisa", plural: "Coisas", icone: "fa-box", cor: "#8a5a0e",
    campos: [
      c("dono", "com quem", "pagina", { relacao: { aqui: "pertence a", la: "dono de" } }),
      c("origem", "origem", "texto"),
    ],
  },
  {
    chave: "acontecimento", nome: "Acontecimento", plural: "Acontecimentos", icone: "fa-bolt", cor: "#1f5f9e",
    campos: [c("local", "onde", "pagina", { alvo: "lugar", relacao: { aqui: "aconteceu em", la: "palco de" } })],
  },
  {
    chave: "misterio", nome: "Mistério", plural: "Mistérios", icone: "fa-question", cor: "#a8305e",
    campos: [c("situacao", "situação", "lista", { opcoes: ["aberto", "quase resolvido", "resolvido"] })],
  },
];

// O `tipo` das fichas de hoje (lib/diario-tipos.ts) → chave da categoria nova.
const DO_TIPO_ANTIGO: Record<string, string> = {
  personagem: "personagem",
  local: "lugar",
  item: "coisa",
  grupo: "grupo",
  faccao: "grupo",
  pista: "misterio",
};
export const categoriaDoTipoAntigo = (tipo: string) => DO_TIPO_ANTIGO[tipo] ?? "personagem";

/* ─── Campos condicionais ───────────────────────────────────── */

const comoLista = (v: Valor | undefined): string[] =>
  v === undefined || v === "" ? [] : Array.isArray(v) ? v : [String(v)];

// Os campos que aparecem com estes valores. Uma condição em cima de um campo
// escondido também esconde (cadeia), e condição quebrada (campo que não existe) esconde.
export function camposVisiveis(campos: Campo[], valores: Valores): Campo[] {
  const porId = new Map(campos.map((f) => [f.id, f]));
  const memo = new Map<string, boolean>();
  const visivel = (f: Campo, caminho: Set<string>): boolean => {
    if (memo.has(f.id)) return memo.get(f.id)!;
    let r = true;
    if (f.condicao) {
      const pai = porId.get(f.condicao.campo);
      r = !!pai && !caminho.has(pai.id) && visivel(pai, new Set([...caminho, f.id])) && comoLista(valores[pai.id]).includes(f.condicao.valor);
    }
    memo.set(f.id, r);
    return r;
  };
  return campos.filter((f) => visivel(f, new Set()));
}

/* ─── Valores ───────────────────────────────────────────────── */

// Limpa um valor para o tipo do campo. undefined = não guardar.
export function valorDoCampo(campo: Campo, bruto: unknown): Valor | undefined {
  if (campo.tipo === "pagina" && campo.relacao) return undefined; // mora nas relações
  if (bruto === null || bruto === undefined || bruto === "") return undefined;
  switch (campo.tipo) {
    case "numero": {
      const n = typeof bruto === "number" ? bruto : Number(String(bruto).replace(",", ".").trim());
      return Number.isFinite(n) ? n : undefined;
    }
    case "lista": {
      const opcoes = campo.opcoes ?? [];
      const escolhidos = (Array.isArray(bruto) ? bruto : [bruto]).map(String).filter((x) => opcoes.includes(x));
      if (campo.multipla) return escolhidos.length ? [...new Set(escolhidos)] : undefined;
      return escolhidos[0];
    }
    case "texto":
    case "pagina": {
      const t = (Array.isArray(bruto) ? bruto.join(", ") : String(bruto)).trim().slice(0, LIMITES_MODELO.texto);
      return t || undefined;
    }
  }
}

// Valores limpos pelo modelo. Valor de campo escondido FICA (voltar a condição traz de volta);
// valor de campo que não existe mais vai para `sobra` (a tela oferece mover para extras).
export function valoresPeloModelo(campos: Campo[], brutos: Record<string, unknown>): { valores: Valores; sobra: Record<string, unknown> } {
  const valores: Valores = {};
  const sobra: Record<string, unknown> = {};
  const porId = new Map(campos.map((f) => [f.id, f]));
  for (const [k, v] of Object.entries(brutos)) {
    const campo = porId.get(k);
    if (!campo) {
      sobra[k] = v;
      continue;
    }
    const limpo = valorDoCampo(campo, v);
    if (limpo !== undefined) valores[k] = limpo;
  }
  return { valores, sobra };
}

// Trocar o tipo (ou as opções) de um campo: o valor de cada página se converte
// quando dá; quando não dá, vira texto em `extra` para ninguém perder o que escreveu.
export function converterValor(valor: Valor | undefined, para: Campo): { valor?: Valor; extra?: string } {
  if (valor === undefined) return {};
  const convertido = valorDoCampo(para, valor);
  if (convertido !== undefined) return { valor: convertido };
  const texto = Array.isArray(valor) ? valor.join(", ") : String(valor);
  return texto.trim() ? { extra: texto } : {};
}

/* ─── Campo-relação ─────────────────────────────────────────── */

// Do ponto de vista de `paginaId`, a relação `r` é deste campo? Devolve o id da
// outra página (null = não é). Simétrica: a página pode estar em qualquer lado.
function outroDoCampo(campo: Campo, paginaId: string, r: Relacao): string | null {
  if (!campo.relacao) return null;
  const m = canonica({ deId: paginaId, paraId: "\u0000", ida: campo.relacao.aqui, volta: campo.relacao.la });
  const c = canonica(r);
  if (!mesmoVerbo(c.ida, m.ida) || !mesmoVerbo(c.volta, m.volta)) return null;
  if (ehSimetrica(m.ida, m.volta)) return c.deId === paginaId ? c.paraId : c.paraId === paginaId ? c.deId : null;
  if (m.deId === paginaId) return c.deId === paginaId ? c.paraId : null;
  return c.paraId === paginaId ? c.deId : null;
}

// As outras páginas que um campo-relação mostra para a página.
export function idsDoCampoRelacao(campo: Campo, paginaId: string, relacoes: Relacao[]): string[] {
  const out = relacoes.map((r) => outroDoCampo(campo, paginaId, r)).filter((x): x is string => x !== null);
  return [...new Set(out)];
}

// Preencher o campo-relação: o que criar e o que apagar para chegar em `ids`.
export function diferencaDoCampoRelacao(
  campo: Campo,
  paginaId: string,
  ids: string[],
  relacoes: Relacao[],
): { criar: RelacaoNova[]; apagar: string[] } {
  if (!campo.relacao) return { criar: [], apagar: [] };
  const atuais = idsDoCampoRelacao(campo, paginaId, relacoes);
  const querer = new Set(ids.filter((id) => id !== paginaId));
  const criar = [...querer]
    .filter((id) => !atuais.includes(id))
    .map((id) => canonica({ deId: paginaId, paraId: id, ida: campo.relacao!.aqui, volta: campo.relacao!.la }));
  const apagar = relacoes
    .filter((r) => {
      const outro = outroDoCampo(campo, paginaId, r);
      return outro !== null && !querer.has(outro);
    })
    .map((r) => r.id);
  return { criar, apagar };
}

/* ─── Validação do modelo (editor de modelo) ────────────────── */

export type ErroModelo = { campoId?: string; mensagem: string };

export function validarCampos(campos: Campo[]): ErroModelo[] {
  const erros: ErroModelo[] = [];
  if (campos.length > LIMITES_MODELO.campos) erros.push({ mensagem: `No máximo ${LIMITES_MODELO.campos} campos.` });
  const ids = new Set<string>();
  const porId = new Map(campos.map((f) => [f.id, f]));
  for (const f of campos) {
    if (!f.id || ids.has(f.id)) erros.push({ campoId: f.id, mensagem: "Campo repetido." });
    ids.add(f.id);
    if (!f.nome.trim()) erros.push({ campoId: f.id, mensagem: "Campo sem nome." });
    if (f.nome.length > LIMITES_MODELO.nome) erros.push({ campoId: f.id, mensagem: "Nome comprido demais." });
    if (f.tipo === "lista") {
      const ops = f.opcoes ?? [];
      if (!ops.length) erros.push({ campoId: f.id, mensagem: "Lista sem opções." });
      if (ops.length > LIMITES_MODELO.opcoes) erros.push({ campoId: f.id, mensagem: "Opções demais." });
      if (new Set(ops).size !== ops.length) erros.push({ campoId: f.id, mensagem: "Opção repetida." });
    }
    if (f.relacao && (f.tipo !== "pagina" || !f.relacao.aqui.trim())) erros.push({ campoId: f.id, mensagem: "Relação sem verbo." });
    if (f.condicao) {
      const pai = porId.get(f.condicao.campo);
      if (!pai || pai.tipo !== "lista") erros.push({ campoId: f.id, mensagem: "A condição precisa de um campo de lista." });
      else if (!(pai.opcoes ?? []).includes(f.condicao.valor)) erros.push({ campoId: f.id, mensagem: "A condição usa uma opção que não existe." });
    }
  }
  // Ciclo de condições (A depende de B, B depende de A).
  for (const f of campos) {
    const visto = new Set<string>();
    let atual: Campo | undefined = f;
    while (atual?.condicao) {
      if (visto.has(atual.id)) {
        erros.push({ campoId: f.id, mensagem: "Condições em círculo." });
        break;
      }
      visto.add(atual.id);
      atual = porId.get(atual.condicao.campo);
    }
  }
  return erros;
}

// Id novo para um campo, a partir do nome ("Grau na Marinha" → "grau-na-marinha", "-2"…).
export function idDeCampo(nome: string, existentes: string[]): string {
  const base =
    nome
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 30) || "campo";
  let id = base;
  for (let n = 2; existentes.includes(id); n++) id = `${base}-${n}`;
  return id;
}
