// Os nós e marcas do editor do diário. A forma no JSON está em lib/diario/documento.ts;
// aqui fica só como cada um aparece e como é colado.

import { Extension, Mark, Node } from "@tiptap/react";
import { Plugin, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { lerInline, textoPuroInline } from "@/lib/descricao-rica";
import { MARCA_COR, NO_POLAROID, NO_TRECHO } from "@/lib/diario/documento";
import { NO_MENCAO, acharNomes, type termosDasPaginas } from "@/lib/diario/mencoes";

// Atributo que só vive no JSON: o HTML é montado inteiro pelo renderHTML do nó.
const attr = (padrao: unknown) => ({ default: padrao, rendered: false });

// A referência (página, sessão, data…): palavra destacada, um bloco só.
export const Mencao = Node.create<{ classe: (tipo: string, id: string) => string }>({
  name: NO_MENCAO,
  group: "inline",
  inline: true,
  atom: true,
  addOptions: () => ({ classe: () => "" }),
  addAttributes: () => ({ id: attr(""), tipo: attr("ficha"), label: attr("") }),
  parseHTML: () => [
    {
      tag: "span[data-mencao]",
      getAttrs: (el) => ({ id: el.getAttribute("data-mencao"), tipo: el.getAttribute("data-tipo") ?? "ficha", label: el.textContent ?? "" }),
    },
  ],
  renderHTML({ node }) {
    const { id, tipo, label } = node.attrs;
    return ["span", { class: `desc-mencao ${this.options.classe(tipo, id)}`, "data-mencao": id, "data-tipo": tipo }, label];
  },
  renderText: ({ node }) => node.attrs.label,
});

// Imagem como polaroid, com a legenda escrita nela mesma.
export const Polaroid = Node.create({
  name: NO_POLAROID,
  group: "inline",
  inline: true,
  atom: true,
  draggable: true,
  addAttributes: () => ({ url: attr(""), legenda: attr("") }),
  parseHTML: () => [
    { tag: "span[data-polaroid]", getAttrs: (el) => ({ url: el.getAttribute("data-polaroid"), legenda: el.getAttribute("data-legenda") ?? "" }) },
    // Texto colado de outro lugar, com imagem: fica a imagem pelo endereço dela.
    { tag: 'img[src^="http"]', getAttrs: (el) => ({ url: el.getAttribute("src"), legenda: el.getAttribute("alt") ?? "" }) },
  ],
  renderHTML: ({ node }) => ["span", { "data-polaroid": node.attrs.url, "data-legenda": node.attrs.legenda }, node.attrs.legenda],
  addNodeView() {
    return ({ node, getPos, editor }) => {
      const dom = document.createElement("span");
      dom.className = "dd-polaroid";
      const img = document.createElement("img");
      img.src = node.attrs.url;
      img.alt = node.attrs.legenda;
      const legenda = document.createElement("input");
      legenda.value = node.attrs.legenda;
      legenda.placeholder = "legenda…";
      legenda.maxLength = 120;
      legenda.setAttribute("aria-label", "Legenda da imagem");
      legenda.addEventListener("input", () => {
        const pos = getPos();
        if (pos !== undefined) editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, "legenda", legenda.value));
      });
      dom.append(img, legenda);
      return {
        dom,
        stopEvent: (e) => e.target === legenda,
        ignoreMutation: () => true,
        update: (n) => {
          if (n.type.name !== NO_POLAROID) return false;
          if (img.getAttribute("src") !== n.attrs.url) img.src = n.attrs.url;
          if (legenda.value !== n.attrs.legenda) legenda.value = n.attrs.legenda;
          return true;
        },
      };
    };
  },
});

// Marcação do editor antigo (rolagem, ícone, condição…): aparece e passa intacta.
export const Trecho = Node.create({
  name: NO_TRECHO,
  group: "inline",
  inline: true,
  atom: true,
  addAttributes: () => ({ bruto: attr("") }),
  parseHTML: () => [{ tag: "span[data-trecho]", getAttrs: (el) => ({ bruto: el.getAttribute("data-trecho") }) }],
  renderHTML: ({ node }) => {
    const bruto: string = node.attrs.bruto;
    return ["span", { class: "dd-trecho", "data-trecho": bruto }, textoPuroInline(lerInline(bruto)).trim() || bruto];
  },
});

// A cor que o texto antigo já tinha (o editor novo não pinta, só conserva).
export const CorTexto = Mark.create({
  name: MARCA_COR,
  addAttributes: () => ({ cor: attr(""), cor2: attr(null), efeito: attr(null) }),
  parseHTML: () => [
    { tag: "span[data-cor]", getAttrs: (el) => ({ cor: el.getAttribute("data-cor"), cor2: el.getAttribute("data-cor2"), efeito: el.getAttribute("data-efeito") }) },
  ],
  renderHTML: ({ mark }) => {
    const { cor, cor2, efeito } = mark.attrs;
    return ["span", { "data-cor": cor, "data-cor2": cor2, "data-efeito": efeito, style: `color:${cor}` }, 0];
  },
});

// O ícone de um item de lista antigo (`-:fogo: …`) continua com o item.
export const IconeDeItem = Extension.create({
  name: "iconeDeItem",
  addGlobalAttributes: () => [{ types: ["listItem"], attributes: { icone: attr(null) } }],
});

// Nomes de páginas escritos sem `@`: sublinhados a lápis. Um clique liga.
export const NomesSoltos = Extension.create<{ termos: () => ReturnType<typeof termosDasPaginas> }>({
  name: "nomesSoltos",
  addOptions: () => ({ termos: () => [] }),
  addProseMirrorPlugins() {
    const { termos } = this.options;
    const sublinhar: (state: EditorState) => DecorationSet = (state) => {
      const lista = termos();
      const marcas: Decoration[] = [];
      state.doc.descendants((n, pos) => {
        if (!n.isTextblock) return true;
        // Cada nó sem texto (menção, imagem) vale um caractere: as posições batem.
        const texto = n.textBetween(0, n.content.size, undefined, "\uFFFC");
        for (const a of acharNomes(texto, lista)) {
          marcas.push(
            Decoration.inline(pos + 1 + a.inicio, pos + 1 + a.fim, { class: "dd-solto", title: "Clique para ligar à página" }, { paginaId: a.paginaId }),
          );
        }
        return false;
      });
      return DecorationSet.create(state.doc, marcas);
    };
    return [
      new Plugin({
        props: {
          decorations: sublinhar,
          handleClick(view, pos, evento) {
            if (!(evento.target as HTMLElement).closest(".dd-solto")) return false;
            const alvo = sublinhar(view.state).find(pos, pos)[0];
            if (!alvo) return false;
            const label = view.state.doc.textBetween(alvo.from, alvo.to);
            const marcas = view.state.doc.resolve(alvo.from).marks();
            const no = view.state.schema.nodes[NO_MENCAO].create({ id: alvo.spec.paginaId, tipo: "ficha", label }, null, marcas);
            view.dispatch(view.state.tr.replaceWith(alvo.from, alvo.to, no));
            return true;
          },
        },
      }),
    ];
  },
});
