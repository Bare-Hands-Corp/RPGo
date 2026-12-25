"use client";

// Caixas da lateral da página: o lugar do acontecimento na linha do tempo e quem
// pode editar.

import { useState } from "react";
import { rotuloDia } from "@/lib/diario-tipos";
import type { PaginaDTO } from "@/lib/diario/paginas";
import { definirEditoresFichaDiario } from "../actions";
import { definirTempoWiki } from "./actions-cronica";
import { CampoData } from "./campo-data";
import { useWiki } from "./contexto";
import { EscolherPedaco } from "./cronica";

// Remonta quando a página muda no servidor (key em pagina.tsx).
export function NaLinha({ p, editavel }: { p: PaginaDTO; editavel: boolean }) {
  const { mesaId, dados, acao, verNaLinha } = useWiki();
  const sep = dados.separador;
  // Só o que foi mexido aqui; depois de salvar, vale até a página voltar do servidor.
  const [mexido, setMexido] = useState<{ pedacoId?: string | null; dia?: number | null; salvoEm?: string }>({});
  const meu = mexido.salvoEm === undefined || mexido.salvoEm === p.atualizadaEm ? mexido : {};
  const pedacoId = meu.pedacoId === undefined ? p.pedacoId : meu.pedacoId;
  const dia = meu.dia === undefined ? p.dia : meu.dia;
  const mudou = pedacoId !== p.pedacoId || dia !== p.dia;
  const pedaco = dados.pedacos.find((x) => x.id === p.pedacoId);

  return (
    <div className="wv-caixa">
      <span className="wv-rotulo">Na linha do tempo</span>
      {editavel ? (
        <>
          <label className="wv-campo">
            <span>{sep.singular}</span>
            <EscolherPedaco valor={pedacoId} aoMudar={(v) => setMexido({ ...meu, pedacoId: v, salvoEm: undefined })} />
          </label>
          {dados.calendario && <CampoData calendario={dados.calendario} valor={dia} aoMudar={(v) => setMexido({ ...meu, dia: v, salvoEm: undefined })} />}
          {mudou && meu.salvoEm === undefined && (
            <button
              type="button"
              className="wv-btn wv-btn--primario wv-btn--fino"
              onClick={async () => {
                const em = p.atualizadaEm;
                if (await acao(definirTempoWiki(mesaId, p.id, { pedacoId, dia }))) setMexido({ pedacoId, dia, salvoEm: em });
              }}
            >
              Salvar
            </button>
          )}
        </>
      ) : (
        <p className="wv-caixa-texto">
          {pedaco?.titulo ?? `Sem ${sep.singular.toLocaleLowerCase("pt-BR")}`}
          {p.dia !== null && dados.calendario ? ` · ${rotuloDia(p.dia, dados.calendario.config)}` : ""}
        </p>
      )}
      <button type="button" className="wv-btn-texto" onClick={() => verNaLinha(p.id)}>
        <i className="fas fa-timeline" /> Ver na linha do tempo
      </button>
    </div>
  );
}

// O autor e o narrador sempre editam; o autor pode chamar mais gente.
export function QuemEdita({ p }: { p: PaginaDTO }) {
  const { mesaId, acesso, dados, nomeAutor, acao } = useWiki();
  const souAutor = p.autorId === acesso.userId && p.visibilidade === "publica";
  const fixos = [...new Set([nomeAutor(p.autorId), nomeAutor(dados.narradorId)])];
  const disponiveis = dados.membros.filter((m) => !p.editores.includes(m.id) && m.id !== p.autorId);
  const salvar = (ids: string[]) => void acao(definirEditoresFichaDiario(mesaId, p.id, ids));

  return (
    <div className="wv-caixa">
      <span className="wv-rotulo">Quem edita</span>
      <div className="wv-chips">
        {fixos.map((n) => (
          <span key={n} className="wv-chip">
            {n}
          </span>
        ))}
        {p.editores.map((id) => (
          <span key={id} className="wv-chip">
            {nomeAutor(id)}
            {souAutor && (
              <button type="button" onClick={() => salvar(p.editores.filter((x) => x !== id))} aria-label={`Tirar ${nomeAutor(id)}`}>
                ×
              </button>
            )}
          </span>
        ))}
        {souAutor && disponiveis.length > 0 && (
          <select className="wv-select" value="" onChange={(e) => e.target.value && salvar([...p.editores, e.target.value])} aria-label="Adicionar editor">
            <option value="">+ chamar…</option>
            {disponiveis.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nome}
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}
