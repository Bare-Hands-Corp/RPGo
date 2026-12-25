import type { Novidade } from "./tipos";

export default {
  data: "2026-12-25",
  mudancas: [
    {
      topico: "Diário",
      titulo: "Quadro exportado igual à tela",
      texto: "O PNG e o PDF do quadro agora saem com as cores, as imagens, as setas e o texto inteiro, com todos os cartões, até os que estão fora da tela.",
      tela: "diario",
      zona: "topo",
      trilha: ["Diário", "Quadros", "Exportar"],
      midias: ["quadro-png.png"],
    },
    {
      topico: "Diário",
      titulo: "Quadro sem internet",
      texto: "Se a conexão cair, o quadro avisa e salva o que você fez quando ela voltar.",
      tela: "diario",
      zona: "topo",
      trilha: ["Diário", "Quadros"],
      midias: ["quadro-sem-conexao.png"],
    },
    {
      topico: "Diário",
      titulo: "Duas pessoas na mesma página",
      texto: "O texto que você está escrevendo na wiki não some mais quando alguém mexe na página. Se o texto mudou, aparece um aviso, e a outra versão fica no histórico.",
      tela: "diario",
      zona: "conteudo",
      trilha: ["Diário", "Wiki da mesa", "Editar texto"],
      midias: ["wiki-aviso.png"],
    },
    {
      topico: "Chat",
      titulo: "Bandeja em tela cheia no celular",
      texto: "Aberta no celular, a bandeja ocupa a tela toda. Dá para escrever a próxima mensagem enquanto a anterior ainda está indo.",
      tela: "ficha",
      zona: "bandeja",
      trilha: ["Bandeja", "Chat"],
      midias: ["chat-celular.png"],
    },
    {
      topico: "Narrador",
      titulo: "Testes com várias respostas",
      texto: "Quando dois jogadores respondem ao mesmo tempo, o pedido de teste guarda o resultado de todos.",
      tela: "narrador",
      zona: "bandeja",
      trilha: ["Narrador", "Pedir teste"],
      midias: [],
    },
  ],
} satisfies Novidade;
