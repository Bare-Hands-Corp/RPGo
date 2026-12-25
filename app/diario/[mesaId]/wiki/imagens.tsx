"use client";

// Galeria de imagens da página (várias, a primeira é a principal). Envio múltiplo
// pelo Storage, como no diário; as ações de retrato são as do diário.

import { useState } from "react";
import { exigir } from "@/lib/acoes";
import type { PaginaDTO } from "@/lib/diario/paginas";
import { adicionarRetratoDiario, atualizarRetratoDiario, removerRetratoDiario } from "../actions";
import { enviarImagem } from "../diario-partes";
import { useWiki } from "./contexto";
import { Quadro } from "./partes";

export function Imagens({ p, editavel }: { p: PaginaDTO; editavel: boolean }) {
  const { mesaId, acesso, categoria, acao, avisar } = useWiki();
  const c = categoria(p.categoriaId);
  const lista = p.retratos;
  const [sel, setSel] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const i = Math.min(sel, Math.max(0, lista.length - 1));
  const atual = lista[i];
  // O retrato antigo (campo único da ficha) não tem linha própria: só se vê.
  const mexivel = editavel && !!atual && atual.id !== "legado";

  // Em fila; as falhas são avisadas juntas no fim.
  async function adicionar(arquivos: File[]) {
    setEnviando(true);
    const falhas: string[] = [];
    let enviados = 0;
    for (const arq of arquivos) {
      try {
        const url = await enviarImagem(mesaId, acesso.userId, arq);
        exigir(await adicionarRetratoDiario(mesaId, p.id, url));
        enviados++;
      } catch (e) {
        falhas.push(`${arq.name}: ${e instanceof Error ? e.message : "falhou"}`);
        if (e instanceof Error && /no máximo/i.test(e.message)) break;
      }
    }
    setEnviando(false);
    // Cada envio já revalidou a página (ação do diário).
    if (enviados > 0) setSel(lista.length);
    if (falhas.length) avisar(falhas.join("\n"));
  }

  return (
    <div className="wv-galeria">
      <div className="wv-galeria-grande">
        <Quadro img={atual} icone={c.icone} cor={c.cor} />
        {lista.length > 1 && (
          <>
            <button type="button" className="wv-galeria-seta wv-galeria-seta--esq" onClick={() => setSel((i - 1 + lista.length) % lista.length)} aria-label="Imagem anterior">
              <i className="fas fa-chevron-left" />
            </button>
            <button type="button" className="wv-galeria-seta wv-galeria-seta--dir" onClick={() => setSel((i + 1) % lista.length)} aria-label="Próxima imagem">
              <i className="fas fa-chevron-right" />
            </button>
            <span className="wv-galeria-n">
              {i + 1}/{lista.length}
            </span>
          </>
        )}
      </div>
      {mexivel ? (
        <input
          key={atual.id}
          className="wv-legenda"
          maxLength={120}
          defaultValue={atual.legenda}
          placeholder="Legenda (ex.: cartaz · Sessão 8)"
          aria-label="Legenda da imagem"
          onBlur={(e) => e.target.value !== atual.legenda && void acao(atualizarRetratoDiario(mesaId, atual.id, { legenda: e.target.value }))}
        />
      ) : (
        atual?.legenda && <p className="wv-legenda wv-legenda--leitura">{atual.legenda}</p>
      )}
      {(lista.length > 1 || editavel) && (
        <div className="wv-miniaturas">
          {lista.map((img, k) => (
            <button key={img.id} type="button" className={k === i ? "on" : ""} onClick={() => setSel(k)} title={img.legenda || `Imagem ${k + 1}`} aria-label={img.legenda || `Imagem ${k + 1}`}>
              <Quadro img={img} icone={c.icone} cor={c.cor} />
            </button>
          ))}
          {editavel && (
            <label className="wv-miniatura-mais" title="Adicionar imagens (pode escolher várias)">
              {enviando ? <i className="fas fa-spinner fa-spin" /> : <i className="fas fa-plus" />}
              <input
                type="file"
                accept="image/*"
                multiple
                hidden
                disabled={enviando}
                onChange={(e) => {
                  const arqs = [...(e.target.files ?? [])];
                  e.target.value = "";
                  if (arqs.length) void adicionar(arqs);
                }}
              />
            </label>
          )}
        </div>
      )}
      {mexivel && (
        <div className="wv-galeria-acoes">
          {i > 0 && (
            <button
              type="button"
              className="wv-btn-texto"
              onClick={async () => {
                if (await acao(atualizarRetratoDiario(mesaId, atual.id, { principal: true }))) setSel(0);
              }}
            >
              <i className="fas fa-star" /> tornar principal
            </button>
          )}
          <button
            type="button"
            className="wv-btn-texto wv-btn-texto--perigo"
            onClick={async () => {
              if (await acao(removerRetratoDiario(mesaId, atual.id))) setSel(0);
            }}
          >
            <i className="fas fa-trash" /> remover
          </button>
        </div>
      )}
    </div>
  );
}
