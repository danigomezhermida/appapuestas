"use client";

/**
 * Controlador de la cuenta (sólo se monta si hay Supabase configurado): sesión de Supabase Auth,
 * sincronización completa al iniciar sesión / volver a la pestaña / cada 5 min, y write-through
 * de cada cambio local (líneas y banca) con un pequeño debounce. Sin sesión no hace nada:
 * el modo invitado (localStorage) sigue funcionando igual.
 */
import { useEffect } from "react";
import { almacenBanca } from "@/lib/storage/banca";
import { almacenLineas } from "@/lib/storage/lineas";
import { almacenMetaSync } from "@/lib/storage/sincronizacion";
import { clienteAuth } from "@/lib/sync/cliente";
import { estadoCuenta, registrarAccionDetener, registrarAccionSincronizar } from "@/lib/sync/estado";
import { crearRepositorioSupabase } from "@/lib/sync/repositorio-supabase";
import { Sincronizador } from "@/lib/sync/sincronizador";

const DEBOUNCE_MS = 800;
const INTERVALO_MS = 5 * 60_000;
const MIN_ENTRE_COMPLETAS_MS = 60_000;

function mensajeError(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (/fetch|network|red/i.test(m)) return "Sin conexión con la cuenta. Tus cambios siguen guardados en este dispositivo y se subirán al volver la conexión.";
  return `No se pudo sincronizar: ${m}`;
}

export function ControladorCuenta() {
  useEffect(() => {
    let vivo = true;
    let sinc: Sincronizador | null = null;
    let ultimaCompleta = 0;
    let tLineas: ReturnType<typeof setTimeout> | undefined;
    let tBanca: ReturnType<typeof setTimeout> | undefined;
    const limpiezas: (() => void)[] = [];

    async function completa(forzar = false) {
      const s = sinc;
      if (!s || !vivo) return;
      if (!forzar && Date.now() - ultimaCompleta < MIN_ENTRE_COMPLETAS_MS) return;
      ultimaCompleta = Date.now();
      estadoCuenta.actualizar({ fase: "sincronizando", mensaje: null });
      try {
        const r = await s.sincronizarTodo();
        if (!vivo || s !== sinc) return;
        estadoCuenta.actualizar({
          fase: "sincronizada",
          ultimaSync: new Date().toISOString(),
          mensaje: r.fallidas ? `${r.fallidas} ${r.fallidas === 1 ? "línea no se pudo" : "líneas no se pudieron"} guardar en la cuenta.` : null,
        });
      } catch (e) {
        if (vivo && s === sinc) estadoCuenta.actualizar({ fase: "error", mensaje: mensajeError(e) });
      }
    }

    async function empujar(tipo: "lineas" | "banca") {
      const s = sinc;
      if (!s || !vivo) return;
      try {
        if (tipo === "lineas") await s.empujarLineas();
        else await s.empujarBanca();
        if (vivo && s === sinc && estadoCuenta.leer().fase === "error") estadoCuenta.actualizar({ fase: "sincronizada", mensaje: null });
        if (vivo && s === sinc) estadoCuenta.actualizar({ ultimaSync: new Date().toISOString() });
      } catch (e) {
        if (vivo && s === sinc) estadoCuenta.actualizar({ fase: "error", mensaje: mensajeError(e) });
      }
    }

    function iniciar(userId: string, email: string | null, sb: Parameters<typeof crearRepositorioSupabase>[0]) {
      if (sinc && estadoCuenta.leer().userId === userId) return;
      sinc?.detener();
      sinc = new Sincronizador(crearRepositorioSupabase(sb, userId), userId, {
        lineas: almacenLineas,
        banca: almacenBanca,
        meta: almacenMetaSync,
      });
      estadoCuenta.actualizar({ userId, email, ultimaSync: almacenMetaSync.leer().ultima_sync });
      void completa(true);
    }

    function parar() {
      sinc?.detener();
      sinc = null;
      estadoCuenta.actualizar({ fase: "invitado", userId: null, email: null, mensaje: null });
    }

    void (async () => {
      const sb = await clienteAuth();
      if (!vivo) return;
      if (!sb) {
        estadoCuenta.actualizar({ fase: "no_disponible" });
        return;
      }
      registrarAccionSincronizar(() => completa(true));
      registrarAccionDetener(() => {
        sinc?.detener();
        sinc = null;
      });
      const { data } = await sb.auth.getSession();
      if (!vivo) return;
      if (data.session) iniciar(data.session.user.id, data.session.user.email ?? null, sb);
      else estadoCuenta.actualizar({ fase: "invitado" });

      const { data: sub } = sb.auth.onAuthStateChange((evento, sesion) => {
        // No llamar a Supabase dentro del callback (bloquea el cliente): diferir.
        setTimeout(() => {
          if (!vivo) return;
          if (evento === "SIGNED_OUT" || !sesion) parar();
          else if (evento === "SIGNED_IN" || evento === "INITIAL_SESSION" || evento === "USER_UPDATED")
            iniciar(sesion.user.id, sesion.user.email ?? null, sb);
        }, 0);
      });
      limpiezas.push(() => sub.subscription.unsubscribe());
    })();

    limpiezas.push(
      almacenLineas.suscribir(() => {
        clearTimeout(tLineas);
        tLineas = setTimeout(() => void empujar("lineas"), DEBOUNCE_MS);
      }),
      almacenBanca.suscribir(() => {
        clearTimeout(tBanca);
        tBanca = setTimeout(() => void empujar("banca"), DEBOUNCE_MS);
      }),
    );
    const alVolver = () => {
      if (document.visibilityState === "visible") void completa();
    };
    const alConectar = () => void completa(true);
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("online", alConectar);
    const intervalo = setInterval(() => void completa(), INTERVALO_MS);
    limpiezas.push(() => {
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("online", alConectar);
      clearInterval(intervalo);
    });

    return () => {
      vivo = false;
      clearTimeout(tLineas);
      clearTimeout(tBanca);
      sinc?.detener();
      sinc = null;
      registrarAccionSincronizar(null);
      registrarAccionDetener(null);
      for (const f of limpiezas) f();
    };
  }, []);
  return null;
}
