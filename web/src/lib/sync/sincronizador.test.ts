import { describe, expect, it } from "vitest";
import { restablecerBanca, type BancaConfig } from "../engine/banca";
import { AlmacenamientoMemoria } from "../storage/almacen";
import { crearAlmacenBanca } from "../storage/banca";
import { crearAlmacenLineas, type NuevaLinea } from "../storage/lineas";
import { crearAlmacenMetaSync } from "../storage/sincronizacion";
import type { BancaRemota, FilaLineaRemota } from "./fusion";
import { Sincronizador, type RepositorioCuenta } from "./sincronizador";

const USER = "11111111-1111-1111-1111-111111111111";

/** Repositorio en memoria con la semántica de la tabla (upsert por user_id + client_id). */
class RepoFalso implements RepositorioCuenta {
  filas = new Map<string, FilaLineaRemota>();
  banca: BancaRemota | null = null;
  llamadas: string[] = [];
  /** client_ids que la "BD" rechaza (p. ej. FK). */
  rechazar = new Set<string>();
  caido = false;

  private red() {
    if (this.caido) throw new Error("sin red");
  }
  async leerLineas() {
    this.red();
    this.llamadas.push("leerLineas");
    return [...this.filas.values()].map((f) => ({ ...f }));
  }
  async subirLineas(filas: FilaLineaRemota[]) {
    this.red();
    this.llamadas.push(`subir:${filas.map((f) => f.client_id).join(",")}`);
    const fallidas: string[] = [];
    for (const f of filas) {
      if (this.rechazar.has(f.client_id!)) fallidas.push(f.client_id!);
      else this.filas.set(f.client_id!, { ...f, id: this.filas.get(f.client_id!)?.id ?? `uuid-${f.client_id}` });
    }
    return { fallidas };
  }
  async borrarLineas(ids: string[]) {
    this.red();
    this.llamadas.push(`borrar:${ids.join(",")}`);
    for (const id of ids) this.filas.delete(id);
  }
  async leerBanca() {
    this.red();
    return this.banca;
  }
  async subirBanca(banca: BancaConfig, actualizadoEn: string) {
    this.red();
    this.llamadas.push("subirBanca");
    this.banca = { banca: JSON.parse(JSON.stringify(banca)), actualizado_en: actualizadoEn };
  }
}

function dispositivo() {
  const mem = new AlmacenamientoMemoria();
  return {
    lineas: crearAlmacenLineas(() => mem),
    banca: crearAlmacenBanca(() => mem),
    meta: crearAlmacenMetaSync(() => mem),
  };
}

const nueva = (jugador: number, p: Partial<NuevaLinea> = {}): NuevaLinea => ({
  modo: "partido",
  partido_id: 500,
  tipo_objetivo: "jugador",
  jugador_id: jugador,
  mercado: "remates",
  linea: 1.5,
  cuota_manual: 2,
  contexto: { titulo: `Jugador ${jugador} · Remates · 2+` },
  ...p,
});

let reloj = Date.parse("2026-12-10T10:00:00Z");
const ahora = () => new Date((reloj += 1000));

describe("Sincronizador", () => {
  it("al iniciar sesión fusiona invitado ↔ cuenta y sube la banca editada", async () => {
    const repo = new RepoFalso();
    const d = dispositivo();
    const a = d.lineas.agregar(nueva(1), ahora());
    d.meta.marcarBancaEditada(ahora());
    d.banca.guardar({ ...restablecerBanca(), bank_eur: 750 });
    // En la cuenta ya hay una línea de otro dispositivo.
    repo.filas.set("remota-1", {
      user_id: USER,
      client_id: "remota-1",
      modo: "radar",
      partido_id: null,
      tipo_objetivo: "equipo",
      jugador_id: null,
      equipo_id: 9,
      mercado: "corners",
      linea: 4.5,
      lado: "mas",
      p_modelo: null,
      cuota_manual: null,
      ev_calculado: null,
      stake_u: null,
      stake_eur: null,
      nota: null,
      estado: "pendiente",
      valor_real: null,
      resuelta_en: null,
      creado_en: "2026-12-09T10:00:00+00:00",
      actualizado_en: "2026-12-09T10:00:00+00:00",
    });

    const s = new Sincronizador(repo, USER, d, ahora);
    const r = await s.sincronizarTodo();
    expect(r).toMatchObject({ subidas: 1, descargadas: 1, banca: "subida", fallidas: 0 });
    expect(d.lineas.leer().map((l) => l.client_id)).toEqual([a.client_id, "remota-1"]);
    expect(repo.filas.has(a.client_id)).toBe(true);
    expect(repo.filas.get(a.client_id)!.user_id).toBe(USER);
    expect((repo.banca!.banca as BancaConfig).bank_eur).toBe(750);
    expect(d.meta.leer()).toMatchObject({ usuario: USER, sincronizadas: [a.client_id, "remota-1"].sort() });

    // Segunda pasada: nada que hacer.
    repo.llamadas = [];
    const r2 = await s.sincronizarTodo();
    expect(r2).toMatchObject({ subidas: 0, descargadas: 0, borradasRemotas: 0, banca: "igual" });
    expect(repo.llamadas).toEqual(["leerLineas"]);
  });

  it("write-through: alta, edición y borrado se reflejan en la cuenta; sin ecos", async () => {
    const repo = new RepoFalso();
    const d = dispositivo();
    const s = new Sincronizador(repo, USER, d, ahora);
    await s.sincronizarTodo();
    repo.llamadas = [];

    const l = d.lineas.agregar(nueva(2), ahora());
    expect(await s.empujarLineas()).toEqual({ subidas: 1, borradas: 0, fallidas: 0 });
    d.lineas.actualizar(l.client_id, { cuota_manual: 2.5 }, ahora());
    await s.empujarLineas();
    expect(repo.filas.get(l.client_id)!.cuota_manual).toBe(2.5);

    // Cambiar sólo el contexto (no sincronizable) no sube nada.
    d.lineas.guardar((prev) => prev.map((x) => ({ ...x, contexto: { titulo: "otro" } })));
    expect(await s.empujarLineas()).toEqual({ subidas: 0, borradas: 0, fallidas: 0 });

    d.meta.registrarBorrado(l.client_id, ahora());
    d.lineas.eliminar(l.client_id);
    expect(await s.empujarLineas()).toEqual({ subidas: 0, borradas: 1, fallidas: 0 });
    expect(repo.filas.size).toBe(0);
    expect(d.meta.leer().tombstones).toEqual([]);

    d.meta.marcarBancaEditada(ahora());
    d.banca.guardar((b) => ({ ...b, unidad_pct: 3 }));
    expect(await s.empujarBanca()).toBe(true);
    expect(await s.empujarBanca()).toBe(false);
    expect((repo.banca!.banca as BancaConfig).unidad_pct).toBe(3);
    expect(repo.llamadas.filter((x) => x === "subirBanca")).toHaveLength(1);
  });

  it("dos dispositivos convergen: borrado en A desaparece en B; edición más reciente gana", async () => {
    const repo = new RepoFalso();
    const A = dispositivo();
    const B = dispositivo();
    const sA = new Sincronizador(repo, USER, A, ahora);
    const sB = new Sincronizador(repo, USER, B, ahora);

    const x = A.lineas.agregar(nueva(3), ahora());
    const y = A.lineas.agregar(nueva(4), ahora());
    await sA.sincronizarTodo();
    await sB.sincronizarTodo();
    expect(B.lineas.leer().map((l) => l.client_id).sort()).toEqual([x.client_id, y.client_id].sort());

    // A borra x; B edita y más tarde que A.
    A.meta.registrarBorrado(x.client_id, ahora());
    A.lineas.eliminar(x.client_id);
    await sA.empujarLineas();
    A.lineas.actualizar(y.client_id, { nota: "desde A" }, ahora());
    await sA.empujarLineas();
    B.lineas.actualizar(y.client_id, { nota: "desde B" }, ahora());
    await sB.empujarLineas();

    await sA.sincronizarTodo();
    await sB.sincronizarTodo();
    for (const dev of [A, B]) {
      expect(dev.lineas.leer().map((l) => l.client_id)).toEqual([y.client_id]);
      expect(dev.lineas.leer()[0].nota).toBe("desde B");
    }
  });

  it("filas rechazadas por la BD no se marcan como sincronizadas y se reintentan", async () => {
    const repo = new RepoFalso();
    const d = dispositivo();
    const l = d.lineas.agregar(nueva(5), ahora());
    repo.rechazar.add(l.client_id);
    const s = new Sincronizador(repo, USER, d, ahora);
    const r = await s.sincronizarTodo();
    expect(r.fallidas).toBe(1);
    repo.rechazar.clear();
    expect(await s.empujarLineas()).toEqual({ subidas: 1, borradas: 0, fallidas: 0 });
    expect(repo.filas.has(l.client_id)).toBe(true);
  });

  it("error de red en el write-through: se reintenta en la siguiente pasada", async () => {
    const repo = new RepoFalso();
    const d = dispositivo();
    const s = new Sincronizador(repo, USER, d, ahora);
    await s.sincronizarTodo();
    const l = d.lineas.agregar(nueva(6), ahora());
    repo.caido = true;
    await expect(s.empujarLineas()).rejects.toThrow("sin red");
    repo.caido = false;
    expect(await s.empujarLineas()).toEqual({ subidas: 1, borradas: 0, fallidas: 0 });
    expect(repo.filas.has(l.client_id)).toBe(true);
  });

  it("si inicia sesión otra cuenta en el mismo dispositivo NO le copia las líneas ni la banca de la anterior", async () => {
    const repo1 = new RepoFalso();
    const d = dispositivo();
    const deA = d.lineas.agregar(nueva(7), ahora());
    d.banca.guardar({ ...restablecerBanca(), bank_eur: 5000 });
    d.meta.marcarBancaEditada(ahora());
    await new Sincronizador(repo1, USER, d, ahora).sincronizarTodo();
    expect(repo1.filas.has(deA.client_id)).toBe(true);
    // Cierra sesión (los datos se quedan) y, ya como invitado, alguien sigue una línea nueva.
    const invitado = d.lineas.agregar(nueva(8), ahora());
    const repo2 = new RepoFalso(); // cuenta vacía
    const otro = "22222222-2222-2222-2222-222222222222";
    const r = await new Sincronizador(repo2, otro, d, ahora).sincronizarTodo();
    // La línea de A sigue a salvo en su cuenta, pero no pasa a la de B ni se queda en pantalla.
    expect([...repo2.filas.keys()]).toEqual([invitado.client_id]);
    expect([...repo2.filas.values()][0].user_id).toBe(otro);
    expect(d.lineas.leer().map((l) => l.client_id)).toEqual([invitado.client_id]);
    expect(repo1.filas.has(deA.client_id)).toBe(true);
    // La banca en euros de A no se sube a B; el dispositivo vuelve a la de por defecto.
    expect(repo2.llamadas).not.toContain("subirBanca");
    expect(d.banca.leer().bank_eur).toBe(restablecerBanca().bank_eur);
    expect(r.banca).toBe("descargada");
    // Al volver A, recupera sus líneas desde su cuenta.
    await new Sincronizador(repo1, USER, d, ahora).sincronizarTodo();
    expect(d.lineas.leer().map((l) => l.client_id)).toContain(deA.client_id);
  });

  it("dispositivo nuevo sin banca editada adopta la de la cuenta", async () => {
    const repo = new RepoFalso();
    repo.banca = { banca: { ...restablecerBanca(), bank_eur: 2000, unidad_pct: 1 }, actualizado_en: "2026-12-01T00:00:00+00:00" };
    const d = dispositivo();
    const r = await new Sincronizador(repo, USER, d, ahora).sincronizarTodo();
    expect(r.banca).toBe("descargada");
    expect(d.banca.leer()).toMatchObject({ bank_eur: 2000, unidad_pct: 1 });
    expect(repo.llamadas).not.toContain("subirBanca");
  });
});
