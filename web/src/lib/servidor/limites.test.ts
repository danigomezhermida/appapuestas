import { describe, expect, it } from "vitest";
import { claveCliente, crearLimitador, leerCuerpoLimitado, mapConLimite } from "./limites";

describe("límites de las rutas /api", () => {
  it("mapConLimite conserva el orden y no pasa de N en vuelo", async () => {
    let enVuelo = 0;
    let maximo = 0;
    const r = await mapConLimite(Array.from({ length: 20 }, (_, i) => i), 4, async (x) => {
      enVuelo++;
      maximo = Math.max(maximo, enVuelo);
      await new Promise((res) => setTimeout(res, 1));
      enVuelo--;
      return x * 2;
    });
    expect(r).toEqual(Array.from({ length: 20 }, (_, i) => i * 2));
    expect(maximo).toBe(4);
    expect(await mapConLimite([], 4, async (x) => x)).toEqual([]);
  });

  it("leerCuerpoLimitado corta por Content-Length y por bytes leídos", async () => {
    const ok = new Request("http://x/", { method: "POST", body: "hola" });
    expect(await leerCuerpoLimitado(ok, 10)).toBe("hola");
    const grande = new Request("http://x/", { method: "POST", body: "x".repeat(50) });
    expect(await leerCuerpoLimitado(grande, 10)).toBeNull();
    const mentira = new Request("http://x/", { method: "POST", body: "x", headers: { "content-length": "999999" } });
    expect(await leerCuerpoLimitado(mentira, 10)).toBeNull();
  });

  it("limitador por ventana y clave del cliente", () => {
    const l = crearLimitador({ max: 2, ventanaMs: 1000 });
    expect([l.permitir("a", 0), l.permitir("a", 10), l.permitir("a", 20)]).toEqual([true, true, false]);
    expect(l.permitir("b", 20)).toBe(true);
    expect(l.permitir("a", 1000)).toBe(true);
    expect(claveCliente(new Request("http://x/", { headers: { "x-forwarded-for": "1.2.3.4, 10.0.0.1" } }))).toBe("1.2.3.4");
    expect(claveCliente(new Request("http://x/"))).toBe("anon");
  });
});
