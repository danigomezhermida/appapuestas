"use client";

/**
 * /cuenta: inicio de sesión opcional con Supabase Auth (enlace mágico o código de 6 dígitos
 * por email) y estado de la sincronización de líneas y banca. Sin cuenta todo sigue
 * funcionando en este dispositivo.
 */
import Link from "next/link";
import { useId, useState, useSyncExternalStore } from "react";
import { cx, Insignia, Tarjeta } from "@/components/ui/basicos";
import { formatFechaHora } from "@/lib/format";
import { useAlmacen, useHidratado, useLineasSeguidas } from "@/lib/storage/hooks";
import { almacenMetaSync } from "@/lib/storage/sincronizacion";
import { clienteAuth } from "@/lib/sync/cliente";
import { estadoCuenta, sincronizarAhora } from "@/lib/sync/estado";

const BOTON =
  "inline-flex h-10 items-center justify-center rounded-lg bg-acento px-4 text-sm font-semibold text-fondo transition-colors hover:bg-acento-fuerte disabled:cursor-not-allowed disabled:opacity-60";
const BOTON_SEC =
  "inline-flex h-10 items-center justify-center rounded-lg border border-borde-fuerte px-4 text-sm font-medium text-texto-2 transition-colors hover:border-acento hover:text-acento disabled:cursor-not-allowed disabled:opacity-60";
const CAMPO =
  "h-10 w-full rounded-lg border border-borde bg-superficie px-3 text-sm text-texto placeholder:text-texto-3 hover:border-borde-fuerte focus:border-acento";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function useEstadoCuenta() {
  return useSyncExternalStore(estadoCuenta.suscribir, estadoCuenta.leer, estadoCuenta.leerServidor);
}

export function PanelCuenta() {
  const estado = useEstadoCuenta();
  const hidratado = useHidratado();
  if (!hidratado || estado.fase === "cargando") {
    return <div aria-busy="true" aria-label="Cargando cuenta" className="h-56 animate-pulse rounded-xl bg-superficie-2" />;
  }
  if (estado.fase === "no_disponible") {
    return (
      <Tarjeta className="p-5 text-sm text-texto-2">
        La cuenta no está disponible en esta instalación. Tus líneas y tu banca se guardan en este dispositivo.
      </Tarjeta>
    );
  }
  return estado.userId ? <ConSesion /> : <Acceso />;
}

function Acceso() {
  const id = useId();
  const [email, setEmail] = useState("");
  const [codigo, setCodigo] = useState("");
  const [paso, setPaso] = useState<"email" | "codigo">("email");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const limpio = email.trim().toLowerCase();
    if (!EMAIL_RE.test(limpio)) {
      setError("Escribe un email válido.");
      return;
    }
    setOcupado(true);
    try {
      const sb = await clienteAuth();
      if (!sb) throw new Error("La cuenta no está disponible.");
      const { error: err } = await sb.auth.signInWithOtp({
        email: limpio,
        options: { emailRedirectTo: `${window.location.origin}/cuenta`, shouldCreateUser: true },
      });
      if (err) throw err;
      setEmail(limpio);
      setPaso("codigo");
      setAviso(`Te hemos enviado un email a ${limpio}. Abre el enlace en este navegador o escribe aquí el código que incluye.`);
    } catch (err) {
      setError(traducirError(err));
    } finally {
      setOcupado(false);
    }
  }

  async function verificar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const token = codigo.replace(/\s/g, "");
    if (!/^\d{6,10}$/.test(token)) {
      setError("El código son los dígitos que aparecen en el email.");
      return;
    }
    setOcupado(true);
    try {
      const sb = await clienteAuth();
      if (!sb) throw new Error("La cuenta no está disponible.");
      const { error: err } = await sb.auth.verifyOtp({ email, token, type: "email" });
      if (err) throw err;
      // onAuthStateChange (ControladorCuenta) inicia la sincronización.
    } catch (err) {
      setError(traducirError(err));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <Tarjeta className="p-5">
        <h2 className="text-base font-semibold text-texto">Entrar o crear cuenta</h2>
        <p className="mt-1 text-sm text-texto-2">Sin contraseña: te enviamos un enlace y un código de acceso por email.</p>
        {paso === "email" ? (
          <form onSubmit={enviar} className="mt-4 space-y-3" noValidate>
            <div>
              <label htmlFor={`${id}-email`} className="mb-1.5 block text-xs font-medium text-texto-3">
                Email
              </label>
              <input
                id={`${id}-email`}
                type="email"
                inputMode="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={!!error}
                aria-describedby={error ? `${id}-error` : undefined}
                placeholder="tu@email.com"
                className={CAMPO}
              />
            </div>
            <button type="submit" disabled={ocupado} className={cx(BOTON, "w-full sm:w-auto")}>
              {ocupado ? "Enviando…" : "Enviarme el acceso"}
            </button>
          </form>
        ) : (
          <form onSubmit={verificar} className="mt-4 space-y-3" noValidate>
            {aviso ? (
              <p role="status" className="rounded-lg border border-acento/30 bg-acento-suave px-3 py-2 text-sm text-texto">
                {aviso}
              </p>
            ) : null}
            <div>
              <label htmlFor={`${id}-codigo`} className="mb-1.5 block text-xs font-medium text-texto-3">
                Código del email
              </label>
              <input
                id={`${id}-codigo`}
                inputMode="numeric"
                autoComplete="one-time-code"
                value={codigo}
                onChange={(e) => setCodigo(e.target.value)}
                aria-invalid={!!error}
                aria-describedby={error ? `${id}-error` : undefined}
                placeholder="123456"
                className={cx(CAMPO, "num tracking-[0.3em]")}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={ocupado} className={BOTON}>
                {ocupado ? "Comprobando…" : "Entrar"}
              </button>
              <button
                type="button"
                className={BOTON_SEC}
                onClick={() => {
                  setPaso("email");
                  setCodigo("");
                  setError(null);
                }}
              >
                Cambiar email
              </button>
            </div>
          </form>
        )}
        {error ? (
          <p id={`${id}-error`} role="alert" className="mt-3 text-sm text-rojo">
            {error}
          </p>
        ) : null}
      </Tarjeta>
      <QueSeSincroniza />
    </div>
  );
}

function ConSesion() {
  const estado = useEstadoCuenta();
  const meta = useAlmacen(almacenMetaSync);
  const { lineas } = useLineasSeguidas();
  const [saliendo, setSaliendo] = useState(false);
  const sincronizando = estado.fase === "sincronizando";
  const ultima = estado.ultimaSync ?? meta.ultima_sync;
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <Tarjeta className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-texto-3">Sesión iniciada</p>
            <p className="truncate text-base font-semibold text-texto">{estado.email ?? "Tu cuenta"}</p>
          </div>
          <EstadoSync />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
          <div className="rounded-lg border border-borde bg-superficie-2/50 p-3">
            <dt className="text-xs text-texto-3">Líneas en este dispositivo</dt>
            <dd className="num mt-0.5 text-lg font-semibold text-texto">{lineas.length}</dd>
          </div>
          <div className="rounded-lg border border-borde bg-superficie-2/50 p-3">
            <dt className="text-xs text-texto-3">En la cuenta</dt>
            <dd className="num mt-0.5 text-lg font-semibold text-texto">{meta.sincronizadas.length}</dd>
          </div>
          <div className="col-span-2 rounded-lg border border-borde bg-superficie-2/50 p-3 sm:col-span-1">
            <dt className="text-xs text-texto-3">Última sincronización</dt>
            <dd className="num mt-0.5 text-sm font-medium text-texto">{ultima ? formatFechaHora(ultima) : "—"}</dd>
          </div>
        </dl>
        {estado.mensaje ? (
          <p role={estado.fase === "error" ? "alert" : "status"} className={cx("mt-3 text-sm", estado.fase === "error" ? "text-rojo" : "text-aviso")}>
            {estado.mensaje}
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className={BOTON} disabled={sincronizando} onClick={() => void sincronizarAhora()}>
            {sincronizando ? "Sincronizando…" : "Sincronizar ahora"}
          </button>
          <button
            type="button"
            className={BOTON_SEC}
            disabled={saliendo}
            onClick={async () => {
              setSaliendo(true);
              try {
                const sb = await clienteAuth();
                await sb?.auth.signOut({ scope: "local" });
              } finally {
                setSaliendo(false);
              }
            }}
          >
            Cerrar sesión
          </button>
        </div>
        <p className="mt-3 text-xs text-texto-3">
          Al cerrar sesión tus líneas y tu banca se quedan en este dispositivo y puedes seguir usándolas como invitado.
        </p>
      </Tarjeta>
      <QueSeSincroniza />
    </div>
  );
}

function EstadoSync() {
  const { fase } = useEstadoCuenta();
  if (fase === "sincronizando") return <Insignia tono="info">Sincronizando…</Insignia>;
  if (fase === "error") return <Insignia tono="rojo">Error de sincronización</Insignia>;
  return <Insignia tono="verde">Sincronizada</Insignia>;
}

function QueSeSincroniza() {
  return (
    <Tarjeta className="p-5 text-sm text-texto-2" as="div">
      <h2 className="text-sm font-semibold text-texto">Qué se sincroniza</h2>
      <ul className="mt-2 list-disc space-y-1.5 pl-4">
        <li>
          Tus <Link href="/seguimiento" className="text-acento underline-offset-2 hover:underline">líneas seguidas</Link> y su resultado.
        </li>
        <li>
          Tu <Link href="/seguimiento/banca" className="text-acento underline-offset-2 hover:underline">banca y reglas</Link> (bank, unidad, tramos, filtros).
        </li>
        <li>Al entrar se fusiona lo de este dispositivo con tu cuenta; si un dato cambió en los dos sitios, gana el cambio más reciente.</li>
      </ul>
      <p className="mt-3 text-xs text-texto-3">La cuenta es opcional: sin ella todo funciona igual y se guarda sólo en este navegador.</p>
    </Tarjeta>
  );
}

function traducirError(e: unknown): string {
  const m = (e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : String(e)) || "";
  if (/rate limit|too many|seconds/i.test(m)) return "Has pedido demasiados emails seguidos. Espera un minuto y vuelve a intentarlo.";
  if (/expired|invalid|token/i.test(m)) return "El código no es válido o ha caducado. Pide uno nuevo.";
  if (/fetch|network/i.test(m)) return "No hay conexión. Inténtalo de nuevo cuando vuelvas a tener red.";
  return m ? `No se pudo completar: ${m}` : "No se pudo completar. Inténtalo de nuevo.";
}
