"use client";

// O editor do diário (TipTap): wiki agora, caderno depois. Recebe e devolve o
// texto rico de sempre (lib/diario/documento.ts converte), então quem lê e quem
// grava não muda.

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import type { EditorView } from "@tiptap/pm/view";
import { acharGatilho, type ConfigMencao, type Gatilho } from "@/lib/diario-mencao";
import { docParaLegado, legadoParaDoc, NO_POLAROID, type No } from "@/lib/diario/documento";
import { NO_MENCAO, termosDasPaginas, type PaginaNome } from "@/lib/diario/mencoes";
import { CorTexto, IconeDeItem, Mencao, NomesSoltos, Polaroid, Trecho } from "./extensoes";
import { fechamentoDigitado, opcoesDoGatilho, type CategoriaDoMenu, type OpcaoDoMenu, type Visual } from "./menu";
import "./editor-diario.css";

type Props = {
  valor: string;
  aoMudar: (texto: string) => void;
  placeholder: string;
  cfg: ConfigMencao;
  // Páginas que o texto pode citar (sem a que está sendo escrita).
  paginas: PaginaNome[];
  categorias: CategoriaDoMenu[];
  visual: (paginaId: string) => Visual | undefined;
  // Classe do destaque de uma referência (cor por tipo).
  classe: (tipo: string, id: string) => string;
  enviarImagem: (arquivo: File) => Promise<string>;
  // Imagem subindo: quem salva espera.
  aoOcupar: (ocupado: boolean) => void;
  // Já abre com o cursor no fim do texto.
  focar?: boolean;
};

type Menu = { g: Gatilho; de: number; ate: number; opcoes: OpcaoDoMenu[]; ativo: number; x: number; y: number; acima: boolean };

const PONTUACAO = /^[,.;:!?)]$/;

// O texto do parágrafo antes do cursor (menção e imagem valem um caractere).
function antesDoCursor(editor: Editor) {
  const { selection } = editor.state;
  const $de = selection.$from;
  if (!selection.empty || !$de.parent.isTextblock) return null;
  return { texto: $de.parent.textBetween(0, $de.parentOffset, undefined, "￼"), inicio: $de.start(), cursor: selection.from };
}

export function EditorDiario(props: Props) {
  const { valor, placeholder } = props;
  // Os handlers do TipTap nascem uma vez: leem as props e o menu pela ref.
  const atual = useRef(props);
  const [menu, setMenu] = useState<Menu | null>(null);
  const menuRef = useRef<Menu | null>(null);
  const dispensado = useRef<number | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const termos = useMemo(() => termosDasPaginas(props.paginas), [props.paginas]);
  const termosRef = useRef(termos);
  useEffect(() => {
    atual.current = props;
    termosRef.current = termos;
    menuRef.current = menu;
  });

  function trocarPorRef(editor: Editor, de: number, ate: number, o: OpcaoDoMenu) {
    const depois = editor.state.doc.textBetween(ate, Math.min(ate + 1, editor.state.doc.content.size));
    const conteudo: No[] = [{ type: NO_MENCAO, attrs: { id: o.ref.id, tipo: o.ref.tipo, label: o.ref.nome } }];
    if (!depois || !/[\s,.;:!?)]/.test(depois)) conteudo.push({ type: "text", text: " " });
    menuRef.current = null;
    setMenu(null);
    editor.chain().focus().insertContentAt({ from: de, to: ate }, conteudo).run();
  }

  function avaliarMenu(editor: Editor) {
    const antes = editor.isFocused ? antesDoCursor(editor) : null;
    const { cfg, categorias, visual } = atual.current;
    const g = antes && acharGatilho(antes.texto, cfg.entidades);
    if (!antes || !g) {
      dispensado.current = null;
      return setMenu(null);
    }
    const de = antes.inicio + g.inicio;
    if (dispensado.current === de) return setMenu(null);
    const opcoes = opcoesDoGatilho(g, cfg, categorias, visual);
    const caixa = editor.view.coordsAtPos(antes.cursor);
    const altura = window.visualViewport?.height ?? window.innerHeight;
    const acima = caixa.bottom + 300 > altura && caixa.top > 300;
    setMenu((m) => ({
      g,
      de,
      ate: antes.cursor,
      opcoes,
      ativo: m && m.de === de && m.g.q === g.q ? m.ativo : 0,
      x: Math.max(8, Math.min(caixa.left, window.innerWidth - 330)),
      y: acima ? caixa.top - 6 : caixa.bottom + 6,
      acima,
    }));
  }

  async function anexar(editor: Editor, arquivos: File[]) {
    setErro(null);
    atual.current.aoOcupar(true);
    try {
      for (const arquivo of arquivos) {
        const url = await atual.current.enviarImagem(arquivo);
        if (editor.isDestroyed) return;
        editor.chain().focus().insertContent({ type: NO_POLAROID, attrs: { url, legenda: "" } }).run();
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha ao enviar a imagem.");
    } finally {
      atual.current.aoOcupar(false);
    }
  }

  const editorRef = useRef<Editor | null>(null);
  const imagensDe = (dados: DataTransfer | null) => [...(dados?.files ?? [])].filter((f) => f.type.startsWith("image/"));

  function teclaNoMenu(evento: KeyboardEvent): boolean {
    const m = menuRef.current;
    const editor = editorRef.current;
    if (!m || !editor || !m.opcoes.length) return false;
    if (evento.key === "ArrowDown" || evento.key === "ArrowUp") {
      const passo = evento.key === "ArrowDown" ? 1 : -1;
      setMenu({ ...m, ativo: (m.ativo + passo + m.opcoes.length) % m.opcoes.length });
      return true;
    }
    if (evento.key === "Enter" || evento.key === "Tab") {
      trocarPorRef(editor, m.de, m.ate, m.opcoes[m.ativo]);
      return true;
    }
    if (evento.key === "Escape") {
      evento.stopPropagation();
      dispensado.current = m.de;
      setMenu(null);
      return true;
    }
    return false;
  }

  // "@Nami" + "," vira "Nami," e não "Nami ,".
  function colarPontuacao(view: EditorView, de: number, ate: number, texto: string): boolean {
    if (de !== ate || !PONTUACAO.test(texto) || de < 2) return false;
    if (view.state.doc.textBetween(de - 1, de) !== " " || view.state.doc.resolve(de - 1).nodeBefore?.type.name !== NO_MENCAO) return false;
    view.dispatch(view.state.tr.insertText(texto, de - 1, de));
    return true;
  }

  /* eslint-disable react-hooks/refs -- os handlers só leem as refs quando o evento acontece */
  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    content: legadoParaDoc(valor),
    autofocus: props.focar ? "end" : false,
    extensions: [
      // O que o texto rico não sabe guardar fica desligado.
      StarterKit.configure({ code: false, codeBlock: false, strike: false, link: false, heading: { levels: [2] } }),
      Mencao.configure({ classe: (tipo, id) => atual.current.classe(tipo, id) }),
      Polaroid,
      Trecho,
      CorTexto,
      IconeDeItem,
      NomesSoltos.configure({ termos: () => termosRef.current }),
    ],
    editorProps: {
      attributes: { class: "dd-texto", "aria-label": placeholder, role: "textbox", "aria-multiline": "true" },
      handleKeyDown: (_view, evento) => teclaNoMenu(evento),
      handleTextInput: (view, de, ate, texto) => colarPontuacao(view, de, ate, texto),
      handlePaste: (_view, evento) => {
        const imagens = imagensDe(evento.clipboardData);
        // Com texto formatado junto, o texto manda (as imagens dele vêm pelo endereço).
        if (!imagens.length || evento.clipboardData?.getData("text/html").replace(/<img[^>]*>|<[^>]+>|\s/g, "")) return false;
        void anexar(editorRef.current!, imagens);
        return true;
      },
      handleDrop: (_view, evento) => {
        const imagens = imagensDe((evento as DragEvent).dataTransfer);
        if (!imagens.length) return false;
        evento.preventDefault();
        void anexar(editorRef.current!, imagens);
        return true;
      },
    },
    onUpdate: ({ editor }) => {
      const antes = antesDoCursor(editor);
      const { cfg, categorias, visual, aoMudar } = atual.current;
      const fechado = antes && fechamentoDigitado(antes.texto, cfg, categorias, visual);
      if (fechado) trocarPorRef(editor, antes.cursor - fechado.tamanho, antes.cursor, fechado.opcao);
      else aoMudar(docParaLegado(editor.getJSON() as No));
    },
    onSelectionUpdate: ({ editor }) => avaliarMenu(editor),
    onTransaction: ({ editor, transaction }) => {
      if (transaction.docChanged) avaliarMenu(editor);
    },
    onBlur: () => setMenu(null),
  });
  /* eslint-enable react-hooks/refs */
  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  if (!editor) return <div className="dd-caixa dd-caixa--carregando">Abrindo o editor…</div>;

  const botao = (rotulo: string, icone: string, aoClicar: () => void, ativo?: boolean) => (
    <button type="button" title={rotulo} aria-label={rotulo} aria-pressed={ativo} onMouseDown={(e) => e.preventDefault()} onClick={aoClicar}>
      <i className={`fas ${icone}`} />
    </button>
  );
  const comando = () => editor.chain().focus();
  const secoes = menu ? [...new Set(menu.opcoes.map((o) => o.secao))] : [];

  return (
    <div className="dd-caixa">
      <div className="dd-barra" role="toolbar" aria-label="Formatação">
        {botao("Desfazer (Ctrl+Z)", "fa-rotate-left", () => comando().undo().run())}
        {botao("Refazer", "fa-rotate-right", () => comando().redo().run())}
        <span className="dd-sep" />
        {botao("Negrito (Ctrl+B)", "fa-bold", () => comando().toggleBold().run(), editor.isActive("bold"))}
        {botao("Itálico (Ctrl+I)", "fa-italic", () => comando().toggleItalic().run(), editor.isActive("italic"))}
        {botao("Sublinhado (Ctrl+U)", "fa-underline", () => comando().toggleUnderline().run(), editor.isActive("underline"))}
        <span className="dd-sep" />
        {botao("Título", "fa-heading", () => comando().toggleHeading({ level: 2 }).run(), editor.isActive("heading"))}
        {botao("Lista", "fa-list-ul", () => comando().toggleBulletList().run(), editor.isActive("bulletList"))}
        {botao("Lista numerada", "fa-list-ol", () => comando().toggleOrderedList().run(), editor.isActive("orderedList"))}
        {botao("Citação", "fa-quote-left", () => comando().toggleBlockquote().run(), editor.isActive("blockquote"))}
        {botao("Linha divisória", "fa-minus", () => comando().setHorizontalRule().run())}
        <span className="dd-sep" />
        {botao("Citar uma página (@)", "fa-at", () => comando().insertContent(" @").run())}
        <label title="Imagem (ou cole com Ctrl+V)" aria-label="Imagem">
          <i className="fas fa-image" />
          <input
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => {
              const arquivos = [...(e.target.files ?? [])];
              e.target.value = "";
              if (arquivos.length) void anexar(editor, arquivos);
            }}
          />
        </label>
      </div>

      <div className="dd-folha">
        {editor.isEmpty && <p className="dd-convite">{placeholder}</p>}
        <EditorContent editor={editor} />
      </div>
      {erro && <p className="dd-erro">{erro}</p>}
      <p className="dd-dica">@ cita uma página · [[ ]] liga a um tempo · ## título · - lista · &gt; citação</p>

      {menu && menu.opcoes.length > 0 &&
        createPortal(
          <div
            className={`dd-menu${menu.acima ? " dd-menu--acima" : ""}`}
            style={{ left: menu.x, top: menu.y }}
            role="listbox"
            aria-label={menu.g.tipo === "@" ? "Páginas" : "Tempo"}
            onMouseDown={(e) => e.preventDefault()}
          >
            {secoes.map((secao) => (
              <div key={secao} className={menu.opcoes.some((o) => o.secao === secao && o.criar) ? "dd-menu-criar" : undefined}>
                <span className="dd-menu-sec">{secao}</span>
                {menu.opcoes.map((o, i) =>
                  o.secao !== secao ? null : (
                    <button
                      key={o.chave}
                      type="button"
                      role="option"
                      aria-selected={i === menu.ativo}
                      ref={i === menu.ativo ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
                      onClick={() => trocarPorRef(editor, menu.de, menu.ate, o)}
                      onMouseEnter={() => setMenu({ ...menu, ativo: i })}
                    >
                      <i className={`fas ${o.icone}`} style={o.cor ? { color: o.cor } : undefined} /> {o.rotulo}
                      {o.detalhe && <small>{o.detalhe}</small>}
                    </button>
                  ),
                )}
              </div>
            ))}
            <span className="dd-menu-sec">
              ↑↓ escolhe · Enter aceita · Esc fecha{menu.g.tipo === "@" && !menu.g.colchete ? " · nome com espaço: @[Nome Composto]" : ""}
            </span>
          </div>,
          document.body,
        )}
    </div>
  );
}
