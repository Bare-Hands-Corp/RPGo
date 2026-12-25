"use client";

// Dia, mês e ano no calendário da mesa → o dia absoluto (o mesmo número do
// Calendario). Sem data é válido: o campo começa fechado.

import { useState } from "react";
import { dataParaDias, diasParaData, type CalendarioConfig } from "@/lib/calendario/engine";

type Props = {
  calendario: { config: CalendarioConfig; hoje: number };
  valor: number | null;
  aoMudar: (dia: number | null) => void;
};

export function CampoData({ calendario, valor, aoMudar }: Props) {
  const { config, hoje } = calendario;
  const inicial = dataParaDias(valor ?? hoje, config);
  const [data, setData] = useState({ dia: inicial.dia, mes: inicial.mes, ano: inicial.ano });

  const mudar = (m: Partial<typeof data>) => {
    const nova = { ...data, ...m };
    setData(nova);
    // Só avisa quando a data existe; enquanto se digita, fica a anterior.
    const maximo = config.meses[nova.mes - 1]?.dias ?? 0;
    if (Number.isInteger(nova.dia) && nova.dia >= 1 && nova.dia <= maximo && Number.isInteger(nova.ano)) {
      aoMudar(diasParaData(nova, config));
    }
  };

  if (valor === null)
    return (
      <button type="button" className="wv-btn wv-btn--fino" onClick={() => mudar({})}>
        <i className="fas fa-calendar-day" /> Data do mundo
      </button>
    );

  return (
    <span className="wv-data-campo">
      <input type="number" min={1} max={config.meses[data.mes - 1]?.dias} value={data.dia || ""} onChange={(e) => mudar({ dia: Number(e.target.value) })} aria-label="Dia" />
      <select value={data.mes} onChange={(e) => mudar({ mes: Number(e.target.value) })} aria-label="Mês">
        {config.meses.map((m, i) => (
          <option key={i} value={i + 1}>
            {m.nome}
          </option>
        ))}
      </select>
      <input type="number" value={data.ano || ""} onChange={(e) => mudar({ ano: Number(e.target.value) })} aria-label="Ano" />
      <button type="button" className="wv-fechar" onClick={() => aoMudar(null)} aria-label="Tirar a data" title="Sem data">
        ×
      </button>
    </span>
  );
}
