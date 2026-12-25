import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { usuarioDaRequest } from "@/lib/supabase/server";
import { carregarWiki } from "@/lib/diario-wiki";
import { DiarioAoVivo } from "../ao-vivo";
import { WikiApp } from "./wiki-app";
import "./wiki.css";


type Params = { params: Promise<{ mesaId: string }> };

// A wiki v3 (docs/plano-diario-v3.md, etapa 1a). A página aberta e a categoria
// vêm do endereço (?pagina=, ?categoria=), lidos no cliente.
export default async function WikiPage({ params }: Params) {
  const { mesaId } = await params;
  const user = await usuarioDaRequest();
  if (!user) redirect("/login");

  const dados = await carregarWiki(mesaId, user.id);
  if (!dados) {
    const existe = await prisma.mesa.findUnique({ where: { id: mesaId }, select: { id: true } });
    if (!existe) notFound();
    redirect("/dashboard");
  }

  return (
    <>
      <DiarioAoVivo mesaId={mesaId} />
      <WikiApp mesaId={mesaId} dados={dados} />
    </>
  );
}
