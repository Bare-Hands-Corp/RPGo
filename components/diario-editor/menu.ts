// O que o menu do `@` e do `[[ ]]` oferece enquanto se digita. Os gatilhos e as
// sugestões são os de sempre (lib/diario-mencao.ts); aqui entra a categoria da
// página, e o `@` de um nome novo oferece criar a página nela.

import {
  acharGatilho,
  itensDeEntidades,
  itensDeTempo,
  refDePaginaNova,
  sem,
  type ConfigMencao,
  type Gatilho,
  type ItemMencao,
} from "@/lib/diario-mencao";

export type Visual = { icone: string; cor: string; detalhe: string };
export type CategoriaDoMenu = { id: string; chave: string; nome: string; icone: string; cor: string };
export type OpcaoDoMenu = ItemMencao & { criar?: boolean };

export function opcoesDoGatilho(
  g: Gatilho,
  cfg: ConfigMencao,
  categorias: CategoriaDoMenu[],
  visual: (paginaId: string) => Visual | undefined,
): OpcaoDoMenu[] {
  if (g.tipo === "[[") return itensDeTempo(g.q, cfg);

  const achadas = itensDeEntidades(g.q, cfg.entidades).map((i): OpcaoDoMenu => {
    const v = visual(i.ref.id);
    const porApelido = i.detalhe?.startsWith("apelido:");
    return v ? { ...i, icone: v.icone, cor: v.cor, detalhe: porApelido ? i.detalhe : v.detalhe } : i;
  });
  const q = g.q.trim();
  // Nome com espaço só vale entre colchetes: senão qualquer frase viraria página.
  if (!q || (!g.colchete && /\s/.test(q)) || achadas.some((i) => sem(i.rotulo) === sem(q))) return achadas;
  // Personagem primeiro: é o que o Enter cria quando nada mais combina.
  const ordenadas = [...categorias].sort((a, b) => Number(b.chave === "personagem") - Number(a.chave === "personagem"));
  return [
    ...achadas,
    ...ordenadas.map(
      (c): OpcaoDoMenu => ({
        chave: `nova-${c.id}`,
        secao: `Criar “${q}” como`,
        rotulo: c.nome,
        icone: c.icone,
        cor: c.cor,
        criar: true,
        ref: refDePaginaNova(c.id, q),
      }),
    ),
  ];
}

// Digitou o fechamento (`[[Sessão 12]]`, `@[Fulano Misterioso]`)? Resolve sozinho.
export function fechamentoDigitado(
  antes: string,
  cfg: ConfigMencao,
  categorias: CategoriaDoMenu[],
  visual: (paginaId: string) => Visual | undefined,
): { tamanho: number; opcao: OpcaoDoMenu } | null {
  const tempo = /\[\[([^\]\n]{1,40})\]\]$/.exec(antes);
  const nome = /(?:^|[^\p{L}\p{N}_])@\[([^\]\n]{1,40})\]$/u.exec(antes);
  const q = (tempo?.[1] ?? nome?.[1])?.trim();
  if (!q) return null;
  const g = acharGatilho(tempo ? `[[${q}` : `@[${q}`, cfg.entidades);
  if (!g) return null;
  const opcoes = opcoesDoGatilho(g, cfg, categorias, visual);
  const exata = opcoes.find((o) => !o.criar && o.secao !== "Marco" && (sem(o.rotulo) === sem(q) || sem(o.ref.nome) === sem(q)));
  // Sem nada igual: um marco (tempo) ou um personagem novo (nome).
  const opcao = exata ?? (tempo ? opcoes.find((o) => o.secao === "Marco") : opcoes.find((o) => o.criar));
  return opcao ? { tamanho: tempo ? tempo[0].length : nome![1].length + 3, opcao } : null;
}
