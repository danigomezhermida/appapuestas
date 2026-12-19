import { describe, expect, it } from "vitest";
import { idValido } from "./ids";
import { metaPagina, urlSitio } from "./sitio";

describe("urlSitio", () => {
  it("prioriza NEXT_PUBLIC_SITE_URL, luego los dominios de Vercel y por último localhost", () => {
    expect(urlSitio({ NEXT_PUBLIC_SITE_URL: "https://futbolvalor.es", VERCEL_URL: "x.vercel.app" }).origin).toBe("https://futbolvalor.es");
    expect(urlSitio({ VERCEL_PROJECT_PRODUCTION_URL: "fv.vercel.app", VERCEL_URL: "fv-abc.vercel.app" }).origin).toBe("https://fv.vercel.app");
    expect(urlSitio({ VERCEL_URL: "fv-abc.vercel.app" }).origin).toBe("https://fv-abc.vercel.app");
    expect(urlSitio({ PORT: "3300" }).origin).toBe("http://localhost:3300");
    expect(urlSitio({ NEXT_PUBLIC_SITE_URL: "::no es url::" }).origin).toBe("http://localhost:3000");
  });
});

describe("metaPagina", () => {
  it("rellena canonical, OpenGraph y Twitter; noIndex opcional", () => {
    const m = metaPagina({ titulo: "Tendencias", descripcion: "d", ruta: "/tendencias" });
    expect(m.alternates?.canonical).toBe("/tendencias");
    expect(m.openGraph).toMatchObject({ title: "Tendencias · Fútbol Valor", url: "/tendencias", locale: "es_ES" });
    expect(m.robots).toBeUndefined();
    expect(metaPagina({ titulo: "x", ruta: "/x", noIndex: true }).robots).toEqual({ index: false, follow: true });
    expect(m.title).toBe("Tendencias");
    // portada: la plantilla del layout no se aplica en su mismo segmento
    expect(metaPagina({ titulo: "Jornada", ruta: "/", absoluto: true }).title).toEqual({ absolute: "Jornada · Fútbol Valor" });
  });
});

describe("idValido", () => {
  it("acepta enteros positivos y rechaza lo demás", () => {
    expect(idValido("123")).toBe(123);
    for (const x of ["0", "-1", "1.5", "abc", "", "1e3", "99999999999999999", null, undefined]) expect(idValido(x)).toBeNull();
  });
});
