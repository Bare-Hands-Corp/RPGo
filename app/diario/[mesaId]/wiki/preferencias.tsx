"use client";

// Preferências da wiki: o que se escolhe uma vez e não precisa ficar na tela.
// Hoje é só o narrador: o nome dos pedaços da história (Arco, Saga…).

import { useState } from "react";
import { SEPARADORES_SUGERIDOS, comArtigo, separadorValido } from "@/lib/diario/tempo";
import { salvarSeparadorWiki } from "./actions-cronica";
import { useWiki } from "./contexto";
import { Janela } from "./janela";

export function Preferencias({ aoFechar }: { aoFechar: () => void }) {
  const { mesaId, dados, acao } = useWiki();
  const atual = dados.separador;
  const [escolha, setEscolha] = useState(atual);
  const [outro, setOutro] = useState(() => !SEPARADORES_SUGERIDOS.some((s) => s.singular === atual.singular));
  const [enviando, setEnviando] = useState(false);
  const previa = separadorValido(escolha);
  const pronto = !!escolha.singular.trim() && !enviando;

  async function salvar() {
    if (!pronto) return;
    setEnviando(true);
    const ok = await acao(salvarSeparadorWiki(mesaId, previa));
    setEnviando(false);
    if (ok) aoFechar();
  }

  return (
    <Janela titulo="Preferências da wiki" fina aoFechar={aoFechar} aoEnviar={() => void salvar()}>
      <div className="wv-preferencias">
        <span className="wv-rotulo">Divisões da história</span>
        <p className="wv-modelo-regra">Como a mesa chama cada trecho da linha do tempo.</p>
        <div className="wv-chips">
          {SEPARADORES_SUGERIDOS.map((s) => {
            const on = !outro && escolha.singular === s.singular;
            return (
              <button
                key={s.singular}
                type="button"
                className={`wv-chip wv-chip--opcao${on ? " on" : ""}`}
                aria-pressed={on}
                onClick={() => {
                  setOutro(false);
                  setEscolha(s);
                }}
              >
                {s.singular}
              </button>
            );
          })}
          <button type="button" className={`wv-chip wv-chip--opcao${outro ? " on" : ""}`} aria-pressed={outro} onClick={() => setOutro(true)}>
            Outro…
          </button>
        </div>
        {outro && (
          <div className="wv-preferencias-outro">
            <label className="wv-campo">
              <span>um</span>
              <input autoFocus maxLength={24} value={escolha.singular} onChange={(e) => setEscolha({ ...escolha, singular: e.target.value })} />
            </label>
            <label className="wv-campo">
              <span>vários</span>
              <input maxLength={24} value={escolha.plural} onChange={(e) => setEscolha({ ...escolha, plural: e.target.value })} />
            </label>
            <label className="wv-campo">
              <span>artigo</span>
              <select value={escolha.genero} onChange={(e) => setEscolha({ ...escolha, genero: e.target.value === "f" ? "f" : "m" })}>
                <option value="m">o / um</option>
                <option value="f">a / uma</option>
              </select>
            </label>
          </div>
        )}
        <p className="wv-preferencias-previa">
          Vai aparecer como “{comArtigo(previa, "novo").replace(/^n/, "N")}” e “{previa.plural}”.
        </p>
      </div>
      <div className="wv-modal-pe">
        <span className="wv-espaco" />
        <button type="button" className="wv-btn" onClick={aoFechar}>
          Cancelar
        </button>
        <button type="submit" className="wv-btn wv-btn--primario" disabled={!pronto}>
          {enviando ? "Salvando…" : "Salvar"}
        </button>
      </div>
    </Janela>
  );
}
