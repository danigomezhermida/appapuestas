import { beforeEach, describe, expect, it } from "vitest";
import { tipoDeRuta } from "@/components/shell/NoEncontradoSegunRuta";
import { existeEntidad, vaciarCacheExistencia } from "./existencia";

const env = { NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co/", NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon" };

describe("existeEntidad (Supabase)", () => {
  beforeEach(() => vaciarCacheExistencia());

  it("consulta la tabla correcta con la clave anon y cachea el resultado", async () => {
    const urls: string[] = [];
    const f = (async (u: string, init?: RequestInit) => {
      urls.push(u);
      expect((init?.headers as Record<string, string>).apikey).toBe("anon");
      return new Response(JSON.stringify(u.includes("id=eq.7") ? [{ id: 7 }] : []), { status: 200 });
    }) as unknown as typeof fetch;
    expect(await existeEntidad("jugador", 7, { env, fetch: f })).toBe(true);
    expect(await existeEntidad("arbitro", 8, { env, fetch: f })).toBe(false);
    expect(await existeEntidad("jugador", 7, { env, fetch: f })).toBe(true);
    expect(urls).toEqual([
      "https://x.supabase.co/rest/v1/jugadores?select=id&id=eq.7&limit=1",
      "https://x.supabase.co/rest/v1/arbitros?select=id&id=eq.8&limit=1",
    ]);
  });

  it("ante errores devuelve null (no se sabe) y no cachea", async () => {
    let n = 0;
    const f = (async () => {
      n++;
      return new Response("fallo", { status: 500 });
    }) as unknown as typeof fetch;
    expect(await existeEntidad("equipo", 1, { env, fetch: f })).toBeNull();
    expect(await existeEntidad("equipo", 1, { env, fetch: f })).toBeNull();
    expect(n).toBe(2);
    const rota = (async () => {
      throw new TypeError("network");
    }) as unknown as typeof fetch;
    expect(await existeEntidad("partido", 2, { env, fetch: rota })).toBeNull();
  });
});

describe("existeEntidad (demo)", () => {
  it("usa el dataset de demostración si no hay Supabase", async () => {
    vaciarCacheExistencia();
    expect(await existeEntidad("equipo", 107, { env: {} })).toBe(true);
    expect(await existeEntidad("equipo", 999_999, { env: {} })).toBe(false);
  });
});

describe("tipoDeRuta (texto del 404)", () => {
  it("reconoce la ruta original y la reescritura del proxy", () => {
    expect(tipoDeRuta("/jugador/99")).toBe("jugador");
    expect(tipoDeRuta("/_no-encontrado/arbitro")).toBe("arbitro");
    expect(tipoDeRuta("/otra")).toBeNull();
    expect(tipoDeRuta(null)).toBeNull();
  });
});
