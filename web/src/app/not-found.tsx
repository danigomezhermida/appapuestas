import type { Metadata } from "next";
import { Suspense } from "react";
import { NoEncontradoRuta } from "@/components/shell/EstadosRuta";
import { NoEncontradoSegunRuta } from "@/components/shell/NoEncontradoSegunRuta";

export const metadata: Metadata = { title: "No encontrado", robots: { index: false } };

export default function NoEncontrado() {
  return (
    <Suspense fallback={<NoEncontradoRuta />}>
      <NoEncontradoSegunRuta />
    </Suspense>
  );
}
