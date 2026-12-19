"use client";

/**
 * /cuenta: inicio de sesión opcional con Supabase Auth (enlace mágico o código de 6 dígitos
 * por email) y estado de la sincronización de líneas y banca. Sin cuenta todo sigue
 * funcionando en este dispositivo.
 */
import Link from "next/link";
import { useId, useState, useSyncExternalStore, type ReactNode } from "react";
import { Badge, Boton, Panel, Sheet, Skeleton, cx } from "@/components/ui";
import { IconoAviso, IconoCheck, IconoUsuario } from "@/components/ui/Iconos";
import { formatFechaHora } from "@/lib/format";
import { useAlmacen, useHidratado, useLineasSeguidas } from "@/lib/storage/hooks";
import { almacenMetaSync } from "@/lib/storage/sincronizacion";
import { clienteAuth } from "@/lib/sync/cliente";
import { borrarDatosCuenta } from "@/lib/sync/borrar";
import { detenerSincronizacion, estadoCuenta, sincronizarAhora } from "@/lib/sync/estado";

/** Mismo aspecto que NumberField: 44 px móvil / 36 px PC, fondo s3, borde line-2. */
const CAMPO =
  "h-11 w-full rounded-ctl border border-line-2 bg-s3 px-3 text-[16px] text-t1 transition-colors duration-120 placeholder:text-t3 hover:border-t3 focus:border-pos focus:bg-s1 claro:bg-s1 aria-[invalid=true]:border-warn lg:h-9 lg:text-body";
const ENLACE = "font-medium text-t1 underline decoration-line-2 underline-offset-4 transition-colors hover:decoration-t2";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function useEstadoCuenta() {
  return useSyncExternalStore(estadoCuenta.suscribir, estadoCuenta.leer, estadoCuenta.leerServidor);
}

export function PanelCuenta() {
  const estado = useEstadoCuenta();
  const hidratado = useHidratado();
  if (!hidratado || estado.fase === "cargando") {
    return (
      <div aria-busy="true" aria-label="Cargando cuenta" className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Skeleton className="h-64 rounded-panel" />
        <Skeleton className="h-48 rounded-panel" />
      </div>
    );
  }
  if (estado.fase === "no_disponible") {
    return (
      <Panel>
        <p className="text-body text-t2">La cuenta no está disponible en esta instalación. Tus líneas y tu banca se guardan en este dispositivo.</p>
      </Panel>
    );
  }
  return estado.userId ? <ConSesion /> : <Acceso />;
}

function Campo({ id, etiqueta, children }: { id: string; etiqueta: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-label text-t2">
        {etiqueta}
      </label>
      {children}
    </div>
  );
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
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <Panel>
        <div className="flex items-start gap-3">
          <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-s3 text-t2">
            <IconoUsuario width={20} height={20} />
          </span>
          <div className="min-w-0">
            <h2 className="text-heading text-t1">{paso === "email" ? "Entrar o crear cuenta" : "Revisa tu email"}</h2>
            <p className="mt-0.5 text-small text-t3">Sin contraseña: te enviamos un enlace y un código de acceso.</p>
          </div>
        </div>
        {paso === "email" ? (
          <form onSubmit={enviar} className="mt-5 max-w-md space-y-4" noValidate>
            <Campo id={`${id}-email`} etiqueta="Email">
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
            </Campo>
            <Boton type="submit" variante="primario" disabled={ocupado} className="w-full sm:w-auto">
              {ocupado ? "Enviando…" : "Enviarme el acceso"}
            </Boton>
            <p className="text-small text-t3">
              Usaremos tu email solo para darte acceso y guardar tus líneas y tu banca en la cuenta. Más información en{" "}
              <Link href="/privacidad" className={ENLACE}>
                Privacidad y aviso legal
              </Link>
              .
            </p>
          </form>
        ) : (
          <form onSubmit={verificar} className="mt-5 max-w-md space-y-4" noValidate>
            {aviso ? (
              <p role="status" className="flex gap-2 rounded-ctl bg-info-soft px-3 py-2.5 text-small text-t1">
                <IconoCheck width={16} height={16} className="mt-0.5 shrink-0 text-info" />
                {aviso}
              </p>
            ) : null}
            <Campo id={`${id}-codigo`} etiqueta="Código del email">
              <input
                id={`${id}-codigo`}
                inputMode="numeric"
                autoComplete="one-time-code"
                value={codigo}
                onChange={(e) => setCodigo(e.target.value)}
                aria-invalid={!!error}
                aria-describedby={error ? `${id}-error` : undefined}
                placeholder="123456"
                className={cx(CAMPO, "num max-w-[12rem] tracking-[0.3em]")}
              />
            </Campo>
            <div className="flex flex-wrap gap-2">
              <Boton type="submit" variante="primario" disabled={ocupado}>
                {ocupado ? "Comprobando…" : "Entrar"}
              </Boton>
              <Boton
                variante="fantasma"
                onClick={() => {
                  setPaso("email");
                  setCodigo("");
                  setError(null);
                }}
              >
                Cambiar email
              </Boton>
            </div>
          </form>
        )}
        {error ? (
          <p id={`${id}-error`} role="alert" className="mt-3 flex items-center gap-1.5 text-small text-warn">
            <IconoAviso width={14} height={14} className="shrink-0" />
            {error}
          </p>
        ) : null}
      </Panel>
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
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <Panel relleno={false}>
        <div className="flex flex-wrap items-center gap-3 p-4 lg:p-5">
          <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-s3 text-t2">
            <IconoUsuario width={20} height={20} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-label text-t3">Sesión iniciada</p>
            <p className="truncate text-heading text-t1">{estado.email ?? "Tu cuenta"}</p>
          </div>
          <EstadoSync />
        </div>
        <dl className="grid grid-cols-2 gap-px border-y border-line bg-line sm:grid-cols-3">
          <Dato etiqueta="Líneas en este dispositivo" valor={lineas.length} />
          <Dato etiqueta="En la cuenta" valor={meta.sincronizadas.length} />
          <Dato etiqueta="Última sincronización" valor={ultima ? formatFechaHora(ultima) : "—"} pequeno className="col-span-2 sm:col-span-1" />
        </dl>
        <div className="p-4 lg:p-5">
          {estado.mensaje ? (
            <p role={estado.fase === "error" ? "alert" : "status"} className={cx("mb-3 text-small", estado.fase === "error" ? "text-neg" : "text-warn")}>
              {estado.mensaje}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Boton variante="primario" disabled={sincronizando} onClick={() => void sincronizarAhora()}>
              {sincronizando ? "Sincronizando…" : "Sincronizar ahora"}
            </Boton>
            <Boton
              variante="secundario"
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
            </Boton>
          </div>
          <p className="mt-3 text-small text-t3">
            Al cerrar sesión tus líneas y tu banca se quedan en este dispositivo y puedes seguir usándolas como invitado. Si
            después entra otra cuenta aquí, no se le copian: solo se le añaden las líneas que se sigan como invitado.
          </p>
        </div>
        <BorrarDatos userId={estado.userId} />
      </Panel>
      <QueSeSincroniza />
    </div>
  );
}

function Dato({ etiqueta, valor, pequeno = false, className }: { etiqueta: string; valor: ReactNode; pequeno?: boolean; className?: string }) {
  return (
    <div className={cx("bg-s1 px-4 py-3 lg:px-5", className)}>
      <dt className="text-label text-t3">{etiqueta}</dt>
      <dd className={cx("mt-1 text-t1", pequeno ? "text-data-sm" : "text-data-lg")} data-num>
        {valor}
      </dd>
    </div>
  );
}

/** Borra las líneas y la banca guardadas en la cuenta y cierra la sesión (las del dispositivo se quedan). */
function BorrarDatos({ userId }: { userId: string | null }) {
  const [confirmar, setConfirmar] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function borrar() {
    if (!userId) return;
    setOcupado(true);
    setError(null);
    try {
      const sb = await clienteAuth();
      if (!sb) throw new Error("La cuenta no está disponible.");
      // Primero se para la sincronización: si no, podría volver a subir lo borrado.
      detenerSincronizacion();
      await borrarDatosCuenta(sb, userId);
      // Lo que queda en el dispositivo pasa a ser de invitado (no «sincronizado» con una cuenta).
      almacenMetaSync.guardar((m) => ({ ...m, usuario: null, sincronizadas: [], ultima_sync: null, tombstones: [] }));
      setConfirmar(false);
      await sb.auth.signOut({ scope: "local" });
    } catch (e) {
      setError(traducirError(e));
      void sincronizarAhora();
    } finally {
      setOcupado(false);
    }
  }
  return (
    <section aria-labelledby="borrar-datos" className="border-t border-line p-4 lg:p-5">
      <h3 id="borrar-datos" className="text-body font-semibold text-t1">
        Borrar mis datos de la cuenta
      </h3>
      <p className="mt-1 text-small text-t3">
        Borra de la cuenta tus líneas seguidas, notas, stakes y banca, y cierra la sesión. Lo guardado en este dispositivo se
        queda como invitado. Para eliminar también tu email de acceso, pídelo como se indica en{" "}
        <Link href="/privacidad#derechos" className={ENLACE}>
          Privacidad
        </Link>
        .
      </p>
      <Boton variante="peligro" tamano="sm" className="mt-3" onClick={() => setConfirmar(true)}>
        Borrar mis datos…
      </Boton>
      {error ? (
        <p role="alert" className="mt-2 text-small text-neg">
          {error}
        </p>
      ) : null}
      <Sheet
        abierta={confirmar}
        onCerrar={() => (ocupado ? undefined : setConfirmar(false))}
        lado="centro"
        titulo="¿Borrar tus datos de la cuenta?"
        descripcion="No se puede deshacer. Lo guardado en este dispositivo se queda."
        pie={
          <div className="flex gap-2">
            <Boton variante="secundario" tamano="lg" className="flex-1" disabled={ocupado} onClick={() => setConfirmar(false)}>
              Cancelar
            </Boton>
            <Boton variante="peligro" tamano="lg" className="flex-1" disabled={ocupado} onClick={() => void borrar()}>
              {ocupado ? "Borrando…" : "Sí, borrar"}
            </Boton>
          </div>
        }
      >
        <p className="text-body text-t2">Se borran tus líneas seguidas, notas, stakes y banca de la cuenta, y se cierra la sesión.</p>
      </Sheet>
    </section>
  );
}

function EstadoSync() {
  const { fase } = useEstadoCuenta();
  if (fase === "sincronizando")
    return (
      <Badge variante="info" punto pulso>
        Sincronizando…
      </Badge>
    );
  if (fase === "error")
    return (
      <Badge variante="neg" punto>
        Error de sincronización
      </Badge>
    );
  return (
    <Badge variante="pos" punto>
      Sincronizada
    </Badge>
  );
}

function QueSeSincroniza() {
  return (
    <Panel titulo="Qué se sincroniza" as="aside">
      <ul className="space-y-2.5 text-body text-t2">
        <li className="flex gap-2">
          <IconoCheck width={16} height={16} className="mt-0.5 shrink-0 text-t3" />
          <span>
            Tus{" "}
            <Link href="/seguimiento" className={ENLACE}>
              líneas seguidas
            </Link>{" "}
            y su resultado.
          </span>
        </li>
        <li className="flex gap-2">
          <IconoCheck width={16} height={16} className="mt-0.5 shrink-0 text-t3" />
          <span>
            Tu{" "}
            <Link href="/seguimiento/banca" className={ENLACE}>
              banca y reglas
            </Link>{" "}
            (bank, unidad, tramos, filtros).
          </span>
        </li>
        <li className="flex gap-2">
          <IconoCheck width={16} height={16} className="mt-0.5 shrink-0 text-t3" />
          <span>Al entrar se fusiona lo de este dispositivo con tu cuenta; si un dato cambió en los dos sitios, gana el cambio más reciente.</span>
        </li>
      </ul>
      <p className="mt-4 border-t border-line pt-3 text-small text-t3">La cuenta es opcional: sin ella todo funciona igual y se guarda solo en este navegador.</p>
    </Panel>
  );
}

function traducirError(e: unknown): string {
  const m = (e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : String(e)) || "";
  if (/rate limit|too many|seconds/i.test(m)) return "Has pedido demasiados emails seguidos. Espera un minuto y vuelve a intentarlo.";
  if (/expired|invalid|token/i.test(m)) return "El código no es válido o ha caducado. Pide uno nuevo.";
  if (/fetch|network/i.test(m)) return "No hay conexión. Inténtalo de nuevo cuando vuelvas a tener red.";
  return m ? `No se pudo completar: ${m}` : "No se pudo completar. Inténtalo de nuevo.";
}
