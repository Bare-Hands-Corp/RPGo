// Editar o modelo de uma categoria sem perder o que já foi escrito (editor de
// modelo, etapa 1b). Puro: o editor usa para prever o estrago, o servidor para
// gravar e os testes para conferir.
//
// Regra: o que cabe no campo novo é convertido; o que não cabe vira campo só
// daquela página. Campo tirado do modelo só some da ficha: o valor fica guardado.

import {
  LIMITES_MODELO,
  converterValor,
  idDeCampo,
  validarCampos,
  type Campo,
  type Valor,
  type Valores,
} from "./modelos.ts";
import { lerExtras, normalizar, type Extra } from "./paginas.ts";

/* ─── O que o editor oferece ────────────────────────────────── */

export const ICONES_CATEGORIA = [
  "fa-user", "fa-users", "fa-location-dot", "fa-box", "fa-bolt", "fa-question",
  "fa-apple-whole", "fa-sailboat", "fa-skull-crossbones", "fa-paw", "fa-dragon", "fa-scroll",
  "fa-khanda", "fa-gem", "fa-flag", "fa-landmark", "fa-book", "fa-tag",
];

// As seis de fábrica mais algumas para as categorias da mesa.
export const CORES_CATEGORIA = ["#5b4fc4", "#b8461c", "#16795a", "#8a5a0e", "#1f5f9e", "#a8305e", "#6d3fa0", "#0f7490", "#55577a", "#7a2e2e"];

export const MAX_CATEGORIAS = 30;

/* ─── Limpar o que veio do editor ───────────────────────────── */

// Campo novo ainda sem id definitivo (o editor numera "novo-1", "novo-2"…).
export const ehIdNovo = (id: string) => id.startsWith("novo-");

// Tira campos sem nome, apara nomes e opções, dá id aos novos e solta o que
// ficou apontando para o que não existe mais (condição, categoria alvo).
export function limparModelo(campos: Campo[], chaves: string[]): Campo[] {
  const nomeados = campos.filter((f) => f.nome.trim());
  const usados = nomeados.filter((f) => !ehIdNovo(f.id)).map((f) => f.id);
  const novoId = new Map<string, string>();
  for (const f of nomeados) {
    if (!ehIdNovo(f.id)) continue;
    const id = idDeCampo(f.nome, usados);
    usados.push(id);
    novoId.set(f.id, id);
  }

  const limpos = nomeados.map((f): Campo => {
    const out: Campo = { id: novoId.get(f.id) ?? f.id, nome: f.nome.trim().slice(0, LIMITES_MODELO.nome), tipo: f.tipo };
    if (f.dica?.trim()) out.dica = f.dica.trim().slice(0, LIMITES_MODELO.dica);
    if (f.tipo === "lista") {
      out.opcoes = [...new Set((f.opcoes ?? []).map((o) => o.trim().slice(0, LIMITES_MODELO.opcao)).filter(Boolean))];
      if (f.multipla) out.multipla = true;
    }
    if (f.tipo === "pagina") {
      if (f.alvo && chaves.includes(f.alvo)) out.alvo = f.alvo;
      const aqui = f.relacao?.aqui.trim().slice(0, LIMITES_MODELO.nome);
      if (aqui) out.relacao = { aqui, la: f.relacao!.la.trim().slice(0, LIMITES_MODELO.nome) || aqui };
    }
    if (f.condicao) out.condicao = { campo: novoId.get(f.condicao.campo) ?? f.condicao.campo, valor: f.condicao.valor.trim() };
    return out;
  });

  const porId = new Map(limpos.map((f) => [f.id, f]));
  return limpos.map((f) => {
    if (!f.condicao) return f;
    const pai = porId.get(f.condicao.campo);
    if (pai?.tipo === "lista" && pai.opcoes!.includes(f.condicao.valor)) return f;
    const solto = { ...f };
    delete solto.condicao;
    return solto;
  });
}

// A primeira reclamação sobre o modelo, com o nome do campo (null = pode salvar).
export function erroDoModelo(campos: Campo[]): string | null {
  const erro = validarCampos(campos)[0];
  if (!erro) return null;
  const nome = campos.find((f) => f.id === erro.campoId)?.nome;
  return nome ? `${nome}: ${erro.mensagem}` : erro.mensagem;
}

/* ─── Converter as páginas ──────────────────────────────────── */

export type PaginaRef = { id: string; nome: string };

export type FichaConvertida = {
  valores: Valores;
  extras: Extra[];
  // Campo que virou relação: o que criar a partir desta página.
  relacoes: { outraId: string; ida: string; volta: string }[];
  // Quantos valores não couberam e viraram campo só desta página.
  sobras: number;
  mudou: boolean;
};

const mesmaForma = (a: Campo, b: Campo) =>
  a.tipo === b.tipo &&
  !!a.multipla === !!b.multipla &&
  !a.relacao === !b.relacao &&
  (a.opcoes ?? []).join("\n") === (b.opcoes ?? []).join("\n");

const comoTexto = (v: Valor) => (Array.isArray(v) ? v.join(", ") : String(v)).trim();

export function converterFicha(
  paginaId: string,
  valores: Valores,
  extras: Extra[],
  antigos: Campo[],
  novos: Campo[],
  paginas: PaginaRef[],
): FichaConvertida {
  const antes = new Map(antigos.map((f) => [f.id, f]));
  const nomeDe = new Map(paginas.map((p) => [p.id, p.nome]));
  const idPorNome = new Map(paginas.map((p) => [normalizar(p.nome), p.id]));
  const out: Valores = { ...valores };
  const novasExtras: Extra[] = [];
  const relacoes: FichaConvertida["relacoes"] = [];
  let mudou = false;

  for (const para of novos) {
    const valor = valores[para.id];
    if (valor === undefined) continue;
    const de = antes.get(para.id);
    // Sem `de`: valor escondido de um campo que voltou ao modelo; converte do mesmo jeito.
    if (de && mesmaForma(de, para)) continue;

    const eraPagina = de?.tipo === "pagina";
    // Fora do tipo página, o id guardado vira o nome (senão apareceria um código).
    const legivel = eraPagina && para.tipo !== "pagina" ? (nomeDe.get(comoTexto(valor)) ?? comoTexto(valor)) : valor;

    if (para.tipo === "pagina") {
      const alvo = eraPagina ? comoTexto(valor) : idPorNome.get(normalizar(comoTexto(valor)));
      const existe = !!alvo && alvo !== paginaId && nomeDe.has(alvo);
      delete out[para.id];
      if (existe && para.relacao) relacoes.push({ outraId: alvo, ida: para.relacao.aqui, volta: para.relacao.la });
      else if (existe) out[para.id] = alvo;
      else if (comoTexto(valor)) novasExtras.push([para.nome, comoTexto(valor)]);
      mudou ||= out[para.id] !== valor;
      continue;
    }

    const r = converterValor(legivel, para);
    if (r.valor !== undefined) out[para.id] = r.valor;
    else delete out[para.id];
    if (r.extra) novasExtras.push([para.nome, r.extra]);
    // Lista que deixou de aceitar uma das escolhas (ou várias): o resto não se perde.
    else if (Array.isArray(legivel) && r.valor !== undefined) {
      const ficou = new Set(Array.isArray(r.valor) ? r.valor : [String(r.valor)]);
      const fora = legivel.filter((x) => !ficou.has(x));
      if (fora.length) novasExtras.push([para.nome, fora.join(", ")]);
    }
    mudou ||= JSON.stringify(out[para.id]) !== JSON.stringify(valor);
  }

  const ja = new Set(extras.map(([k, v]) => `${k}\u0000${v}`));
  const juntas = lerExtras([...extras, ...novasExtras.filter(([k, v]) => !ja.has(`${k}\u0000${v}`))]);
  return { valores: out, extras: juntas, relacoes, sobras: novasExtras.length, mudou: mudou || juntas.length !== extras.length };
}

/* ─── Voltar a uma versão ───────────────────────────────────── */

// A ficha guardada, ajustada ao modelo de agora (que pode ter mudado desde então).
export function fichaDaVersao(valores: Valores, extras: Extra[], modelo: Campo[]): { valores: Valores; extras: Extra[] } {
  const out: Valores = { ...valores };
  const sobras: Extra[] = [];
  for (const f of modelo) {
    const v = valores[f.id];
    if (v === undefined) continue;
    const r = converterValor(v, f);
    if (r.valor !== undefined) out[f.id] = r.valor;
    else delete out[f.id];
    if (r.extra) sobras.push([f.nome, r.extra]);
  }
  return { valores: out, extras: lerExtras([...extras, ...sobras]) };
}
