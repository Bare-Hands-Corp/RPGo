"use client";

// O endereço da wiki (?pagina, ?aba, ?item, ?categoria). Vale o último pedido da
// pessoa: uma atualização que chega na mesma hora não desfaz o clique.

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

export type EnderecoWiki = {
  busca: URLSearchParams;
  // Muda o endereço sem ir ao servidor; `trocar` não cria passo no histórico.
  ir: (mudar: (q: URLSearchParams) => void, trocar?: boolean) => void;
};

const GUARDA_MS = 5000;
const montar = (pathname: string, busca: string) => (busca ? `${pathname}?${busca}` : pathname);

// `versao` muda quando chegam dados novos do servidor.
export function useEnderecoDaWiki(versao: unknown): EnderecoWiki {
  const pathname = usePathname();
  const doNext = useSearchParams().toString();
  const [pedido, setPedido] = useState<{ busca: string } | null>(null);
  const atual = pedido?.busca ?? doNext;

  const ir = useCallback<EnderecoWiki["ir"]>(
    (mudar, trocar = false) => {
      const q = new URLSearchParams(window.location.search);
      mudar(q);
      const busca = q.toString();
      setPedido({ busca });
      window.history[trocar ? "replaceState" : "pushState"](null, "", montar(pathname, busca));
    },
    [pathname],
  );

  // Voltar e avançar do navegador mandam no pedido.
  useEffect(() => {
    if (!pedido) return;
    const soltar = () => setPedido(null);
    window.addEventListener("popstate", soltar);
    return () => window.removeEventListener("popstate", soltar);
  }, [pedido]);

  // O endereço voltou para o antigo sem a pessoa pedir: põe o pedido de novo.
  useEffect(() => {
    if (!pedido) return;
    const t = window.setTimeout(() => {
      const agora = new URLSearchParams(window.location.search).toString();
      if (window.location.pathname === pathname && agora !== pedido.busca) window.history.replaceState(null, "", montar(pathname, pedido.busca));
    });
    return () => window.clearTimeout(t);
  }, [pedido, doNext, pathname, versao]);

  useEffect(() => {
    if (!pedido || doNext !== pedido.busca) return;
    const t = window.setTimeout(() => setPedido(null), GUARDA_MS);
    return () => window.clearTimeout(t);
  }, [pedido, doNext]);

  return useMemo(() => ({ busca: new URLSearchParams(atual), ir }), [atual, ir]);
}
