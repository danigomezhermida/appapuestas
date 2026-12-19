/**
 * Orquestación de la sincronización localStorage ⇄ cuenta (independiente de Supabase para
 * poder probarla con un repositorio falso).
 *
 *  1. `sincronizarTodo()` (al iniciar sesión, al volver a la pestaña y cada pocos minutos):
 *     descarga líneas y banca, fusiona con lo local (última escritura gana, ver fusion.ts),
 *     escribe el resultado local de forma SÍNCRONA tras la descarga (sin pisar ediciones hechas
 *     mientras tanto) y sube/borra lo necesario.
 *     Datos de OTRA cuenta en este dispositivo (cerró sesión y entra otra): nunca se copian a
 *     esta cuenta. Las líneas que ya estaban sincronizadas con la otra cuenta (están a salvo en
 *     ella) se quitan del dispositivo y su banca no se sube; sólo las líneas creadas como
 *     invitado (nunca sincronizadas) se fusionan, como en el primer inicio de sesión.
 *  2. Write-through: cada cambio local posterior (nueva línea, edición, resolución, borrado,
 *     cambio de banca) se sube tras un breve debounce comparando con la última instantánea.
 */
import { normalizarBanca, restablecerBanca, type BancaConfig } from "../engine/banca";
import type { Almacen } from "../storage/almacen";
import type { AlmacenLineas, LineaSeguida } from "../storage/lineas";
import type { crearAlmacenMetaSync } from "../storage/sincronizacion";
import {
  diferenciaLineas,
  fusionarBanca,
  fusionarLineas,
  instantaneaLineas,
  lineaAFila,
  type BancaRemota,
  type FilaLineaRemota,
} from "./fusion";

export interface RepositorioCuenta {
  leerLineas(): Promise<FilaLineaRemota[]>;
  /** Upsert por (user_id, client_id). Devuelve los client_id que no se pudieron guardar. */
  subirLineas(filas: FilaLineaRemota[]): Promise<{ fallidas: string[] }>;
  borrarLineas(clientIds: string[]): Promise<void>;
  leerBanca(): Promise<BancaRemota | null>;
  subirBanca(banca: BancaConfig, actualizadoEn: string): Promise<void>;
}

export interface AlmacenesSync {
  lineas: AlmacenLineas;
  banca: Almacen<BancaConfig>;
  meta: ReturnType<typeof crearAlmacenMetaSync>;
}

export interface ResumenSync {
  subidas: number;
  descargadas: number;
  borradasRemotas: number;
  borradasLocales: number;
  fallidas: number;
  banca: "subida" | "descargada" | "igual";
}

export class Sincronizador {
  private snapshotLineas: Map<string, string> | null = null;
  private snapshotBanca: string | null = null;
  private cadena: Promise<unknown> = Promise.resolve();
  private detenido = false;

  constructor(
    private readonly repo: RepositorioCuenta,
    private readonly userId: string,
    private readonly almacenes: AlmacenesSync,
    private readonly reloj: () => Date = () => new Date(),
  ) {}

  /** Serializa las operaciones (nunca dos escrituras remotas a la vez). */
  private encolar<T>(f: () => Promise<T>): Promise<T> {
    const p = this.cadena.then(f, f);
    this.cadena = p.catch(() => undefined);
    return p;
  }

  detener() {
    this.detenido = true;
  }

  sincronizarTodo(): Promise<ResumenSync> {
    return this.encolar(() => this.sincronizarTodoAhora());
  }

  private async sincronizarTodoAhora(): Promise<ResumenSync> {
    const { lineas: almLineas, banca: almBanca, meta: almMeta } = this.almacenes;
    const [remotas, bancaRemota] = await Promise.all([this.repo.leerLineas(), this.repo.leerBanca()]);
    if (this.detenido) throw new Error("Sincronización detenida.");

    // --- Desde aquí, lectura-fusión-escritura local síncrona (sin await) ---
    let meta = almMeta.leer();
    const leidas = almLineas.leer();
    let locales = leidas;
    let bancaLocal = { config: almBanca.leer(), actualizado_en: meta.banca_actualizado_en };
    if (meta.usuario !== this.userId) {
      if (meta.usuario !== null) {
        // Datos de otra cuenta (dispositivo compartido): lo suyo no se sube a ésta.
        const deOtra = new Set(meta.sincronizadas);
        locales = leidas.filter((l) => !deOtra.has(l.client_id));
        // Su banca tampoco: manda la de esta cuenta (o la de por defecto si no tiene).
        bancaLocal = { config: restablecerBanca(), actualizado_en: null };
        meta = { ...meta, tombstones: [], banca_actualizado_en: null };
      }
      // Primera vez (invitado) u otra cuenta: lo local que queda se fusiona como datos de invitado.
      meta = { ...meta, usuario: this.userId, sincronizadas: [], ultima_sync: null };
    }
    const f = fusionarLineas({
      locales,
      remotas,
      tombstones: meta.tombstones,
      sincronizadas: meta.sincronizadas,
      ultimaSync: meta.ultima_sync,
    });
    const deOtraCuenta = locales !== leidas;
    const fbBase = fusionarBanca(bancaLocal, bancaRemota);
    // Sin banca en la cuenta y con la local de otra cuenta: se usa la de por defecto, sin subirla.
    const fb = deOtraCuenta && fbBase.subir ? { ...fbBase, subir: false, cambiaLocal: true } : fbBase;
    const ahoraIso = this.reloj().toISOString();

    // Instantáneas = lo que quedará en la cuenta (evita que el write-through haga eco).
    this.snapshotLineas = instantaneaLineas(f.lineas);
    this.snapshotBanca = JSON.stringify(fb.config);
    almMeta.guardar({
      ...meta,
      banca_actualizado_en: fb.actualizado_en,
      sincronizadas: f.sincronizadas,
      ultima_sync: ahoraIso,
      // Se mantienen los tombstones pendientes hasta confirmar el borrado remoto.
      tombstones: meta.tombstones.filter((x) => f.tombstones.some((y) => y.client_id === x.client_id)),
    });
    if (JSON.stringify(f.lineas) !== JSON.stringify(leidas)) almLineas.reemplazar(f.lineas);
    if (fb.cambiaLocal) almBanca.guardar(fb.config);

    // --- Escrituras remotas ---
    let fallidas: string[] = [];
    if (f.subir.length) fallidas = (await this.repo.subirLineas(f.subir.map((l) => lineaAFila(l, this.userId)))).fallidas;
    if (fallidas.length && this.snapshotLineas) for (const id of fallidas) this.snapshotLineas.delete(id);
    if (f.borrarRemotas.length) {
      await this.repo.borrarLineas(f.borrarRemotas);
      this.quitarTombstones(f.borrarRemotas);
    }
    if (fb.subir) {
      const stamp = fb.actualizado_en ?? ahoraIso;
      await this.repo.subirBanca(fb.config, stamp);
      if (!fb.actualizado_en) almMeta.guardar((m) => ({ ...m, banca_actualizado_en: stamp }));
    }
    const idsLocales = new Set(leidas.map((l) => l.client_id));
    const descargadas = f.lineas.filter((l) => !idsLocales.has(l.client_id)).length;
    return {
      subidas: f.subir.length - fallidas.length,
      descargadas,
      borradasRemotas: f.borrarRemotas.length,
      borradasLocales: f.borradasLocales.length,
      fallidas: fallidas.length,
      banca: fb.subir ? "subida" : fb.cambiaLocal ? "descargada" : "igual",
    };
  }

  private quitarTombstones(ids: readonly string[]) {
    const s = new Set(ids);
    this.almacenes.meta.guardar((m) => ({ ...m, tombstones: m.tombstones.filter((x) => !s.has(x.client_id)) }));
  }

  /** Write-through de líneas: sube lo cambiado desde la última instantánea y borra lo eliminado. */
  empujarLineas(): Promise<{ subidas: number; borradas: number; fallidas: number }> {
    return this.encolar(async () => {
      if (this.detenido || !this.snapshotLineas) return { subidas: 0, borradas: 0, fallidas: 0 };
      const actuales: readonly LineaSeguida[] = this.almacenes.lineas.leer();
      const meta = this.almacenes.meta.leer();
      const d = diferenciaLineas(this.snapshotLineas, actuales, meta.tombstones);
      if (!d.subir.length && !d.borrar.length) return { subidas: 0, borradas: 0, fallidas: 0 };
      const previo = this.snapshotLineas;
      // Se fija la nueva instantánea antes de la red: los cambios que lleguen durante la subida se verán en la siguiente pasada.
      const nueva = instantaneaLineas(actuales);
      this.snapshotLineas = nueva;
      try {
        let fallidas: string[] = [];
        if (d.subir.length) fallidas = (await this.repo.subirLineas(d.subir.map((l) => lineaAFila(l, this.userId)))).fallidas;
        for (const id of fallidas) {
          const p = previo.get(id);
          if (p === undefined) nueva.delete(id);
          else nueva.set(id, p);
        }
        if (d.borrar.length) {
          await this.repo.borrarLineas(d.borrar);
          this.quitarTombstones(d.borrar);
        }
        const sinc = new Set(this.almacenes.meta.leer().sincronizadas);
        for (const l of d.subir) if (!fallidas.includes(l.client_id)) sinc.add(l.client_id);
        for (const id of d.borrar) sinc.delete(id);
        this.almacenes.meta.guardar((m) => ({ ...m, sincronizadas: [...sinc].sort() }));
        return { subidas: d.subir.length - fallidas.length, borradas: d.borrar.length, fallidas: fallidas.length };
      } catch (e) {
        // Error de red: se restaura la instantánea para reintentar en la próxima pasada.
        this.snapshotLineas = previo;
        throw e;
      }
    });
  }

  /** Write-through de la banca (si cambió desde la última instantánea). */
  empujarBanca(): Promise<boolean> {
    return this.encolar(async () => {
      if (this.detenido || this.snapshotBanca === null) return false;
      const config = normalizarBanca(this.almacenes.banca.leer());
      const firma = JSON.stringify(config);
      if (firma === this.snapshotBanca) return false;
      let stamp = this.almacenes.meta.leer().banca_actualizado_en;
      if (!stamp) {
        stamp = this.reloj().toISOString();
        this.almacenes.meta.guardar((m) => ({ ...m, banca_actualizado_en: stamp }));
      }
      const previo = this.snapshotBanca;
      this.snapshotBanca = firma;
      try {
        await this.repo.subirBanca(config, stamp);
        return true;
      } catch (e) {
        this.snapshotBanca = previo;
        throw e;
      }
    });
  }
}
