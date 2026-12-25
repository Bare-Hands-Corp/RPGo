"use client";

import { useLayoutEffect } from "react";
import { aplicarTemaSalvo } from "@/lib/themes";
import { aplicarTemaCartasSalvo } from "@/components/carta/tema-cartas";

// Reaplica o tema quando o React recria o <html> (hidratação que falhou, erro global).
export function TemaGuardado() {
  useLayoutEffect(() => {
    aplicarTemaSalvo();
    aplicarTemaCartasSalvo();
  }, []);
  return null;
}
