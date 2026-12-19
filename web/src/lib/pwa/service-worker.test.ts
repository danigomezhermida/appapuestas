import { describe, expect, it } from "vitest";
import { codigoServiceWorker, RUTAS_SHELL } from "./service-worker";

describe("codigoServiceWorker", () => {
  it("genera JS sintácticamente válido con la versión incrustada", () => {
    const js = codigoServiceWorker("abc123");
    expect(() => new Function(js)).not.toThrow();
    expect(js).toContain('const VERSION = "abc123";');
    for (const r of RUTAS_SHELL) expect(js).toContain(JSON.stringify(r));
  });

  it("escapa versiones con caracteres raros sin romper el código", () => {
    const js = codigoServiceWorker('x"*/y');
    expect(() => new Function(js)).not.toThrow();
  });

  it("extrae los recursos /_next/static de un HTML y responde /offline sin red", async () => {
    // Ejecuta el SW en un entorno simulado mínimo.
    const oyentes: Record<string, (e: unknown) => void> = {};
    const cachesMem = new Map<string, Map<string, Response>>();
    const abrir = async (n: string) => {
      if (!cachesMem.has(n)) cachesMem.set(n, new Map());
      const m = cachesMem.get(n)!;
      const clave = (r: Request | string) => (typeof r === "string" ? new URL(r, "https://x.test").toString() : r.url);
      return {
        add: async (r: Request | string) => {
          m.set(clave(r), new Response("ok"));
        },
        put: async (r: Request | string, res: Response) => {
          m.set(clave(r), res);
        },
        match: async (r: Request | string) => m.get(clave(r))?.clone(),
        keys: async () => [...m.keys()].map((k) => new Request(k)),
        delete: async (r: Request) => m.delete(r.url),
      };
    };
    const html = '<script src="/_next/static/chunks/a.js"></script><link href="/_next/static/css/b.css" rel="stylesheet">';
    let online = true;
    const self = {
      location: { origin: "https://x.test" },
      addEventListener: (t: string, f: (e: unknown) => void) => (oyentes[t] = f),
      skipWaiting: async () => undefined,
      clients: { claim: async () => undefined },
      registration: {},
    };
    const fetchFalso = async (r: Request | string) => {
      if (!online) throw new TypeError("offline");
      const u = typeof r === "string" ? r : r.url;
      return new Response(u.endsWith("/") || !u.includes("_next") ? html : "x", { status: 200 });
    };
    const cachesFalso = {
      open: abrir,
      keys: async () => [...cachesMem.keys()],
      delete: async (k: string) => cachesMem.delete(k),
      match: async (r: Request | string, op?: { cacheName?: string }) => (op?.cacheName ? (await abrir(op.cacheName)).match(r) : undefined),
    };
    // Request relativo: resolver contra el origen simulado.
    class Req extends Request {
      constructor(u: string | Request, init?: RequestInit) {
        super(typeof u === "string" ? new URL(u, "https://x.test").toString() : u, init);
      }
    }
    new Function("self", "caches", "fetch", "Request", codigoServiceWorker("t1"))(self, cachesFalso, fetchFalso, Req);

    let instalado: Promise<unknown> = Promise.resolve();
    oyentes.install({ waitUntil: (p: Promise<unknown>) => (instalado = p) });
    await instalado;
    const estaticos = cachesMem.get("fv-estaticos-t1")!;
    expect([...estaticos.keys()]).toEqual(
      expect.arrayContaining(["https://x.test/_next/static/chunks/a.js", "https://x.test/_next/static/css/b.css"]),
    );
    expect(cachesMem.get("fv-shell-t1")!.has("https://x.test/offline")).toBe(true);

    online = false;
    let respuesta: Promise<Response> | null = null;
    const req = new Request("https://x.test/jugador/999", { headers: {} });
    Object.defineProperty(req, "mode", { value: "navigate" });
    oyentes.fetch({ request: req, respondWith: (p: Promise<Response>) => (respuesta = p), waitUntil: () => undefined });
    const res = await respuesta!;
    expect(await res.text()).toBe(html); // la copia de /offline precacheada
  });
});
