import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { CabeceraPagina, Tarjeta } from "@/components/ui/basicos";
import { isDemo } from "@/lib/data";
import { NOMBRE_APP } from "@/lib/navegacion";
import { metaPagina } from "@/lib/sitio";

export const metadata: Metadata = metaPagina({
  titulo: "Privacidad y aviso legal",
  descripcion: `Qué datos trata ${NOMBRE_APP}, para qué, con quién y cómo ejercer tus derechos. Aviso legal del sitio.`,
  ruta: "/privacidad",
});

/**
 * Datos del titular (LSSI art. 10 / RGPD art. 13). Se configuran en el despliegue:
 * NEXT_PUBLIC_TITULAR (nombre o razón social), NEXT_PUBLIC_TITULAR_NIF y NEXT_PUBLIC_CONTACTO (email).
 */
const TITULAR = process.env.NEXT_PUBLIC_TITULAR?.trim() || null;
const NIF = process.env.NEXT_PUBLIC_TITULAR_NIF?.trim() || null;
const CONTACTO = process.env.NEXT_PUBLIC_CONTACTO?.trim() || null;

function Seccion({ id, titulo, children }: { id: string; titulo: string; children: ReactNode }) {
  return (
    <Tarjeta className="p-5" as="section">
      <h2 id={id} className="scroll-mt-20 text-base font-semibold text-texto">
        {titulo}
      </h2>
      <div className="mt-2 space-y-2 text-sm leading-relaxed text-texto-2 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">{children}</div>
    </Tarjeta>
  );
}

function Contacto() {
  return CONTACTO ? (
    <a href={`mailto:${CONTACTO}`} className="text-acento underline underline-offset-2">
      {CONTACTO}
    </a>
  ) : (
    <span>el email de contacto del titular indicado arriba</span>
  );
}

/** Información de privacidad (RGPD art. 13, LOPDGDD) y aviso legal (LSSI) del sitio. */
export default function PrivacidadPage() {
  return (
    <>
      <CabeceraPagina titulo="Privacidad y aviso legal" subtitulo="Qué datos se tratan, para qué y cómo ejercer tus derechos." />
      <div className="mx-auto max-w-3xl space-y-4">
        <Seccion id="titular" titulo="Titular y contacto">
          <p>
            Responsable del tratamiento y titular del sitio: <strong className="text-texto">{TITULAR ?? `el titular de ${NOMBRE_APP}`}</strong>
            {NIF ? ` (NIF ${NIF})` : ""}. Contacto para cualquier cuestión de privacidad: <Contacto />.
          </p>
          {!TITULAR || !CONTACTO ? (
            <p className="text-xs text-aviso">
              Esta instalación aún no ha configurado los datos del titular (NEXT_PUBLIC_TITULAR, NEXT_PUBLIC_CONTACTO).
            </p>
          ) : null}
          {isDemo ? <p className="text-xs text-texto-3">Esta instalación funciona en modo demostración: no hay cuentas de usuario.</p> : null}
        </Seccion>

        <Seccion id="sin-cuenta" titulo="Si usas la web sin cuenta">
          <ul>
            <li>
              Tus líneas seguidas, notas, stakes y tu banca se guardan <strong className="text-texto">solo en tu navegador</strong>{" "}
              (almacenamiento local). No se envían a ninguna base de datos.
            </li>
            <li>
              Para mostrar el estado de tus líneas, el navegador envía al servidor los identificadores del partido, jugador o
              equipo y el mercado de cada línea; se responden y no se guardan.
            </li>
            <li>
              No usamos cookies publicitarias ni de analítica, ni herramientas de seguimiento de terceros. El almacenamiento
              local es técnico (necesario para que la web funcione) y puedes borrarlo desde tu navegador.
            </li>
            <li>
              Como cualquier web, el proveedor de alojamiento registra datos técnicos de las peticiones (IP, navegador, fecha)
              para seguridad y funcionamiento, durante un tiempo limitado.
            </li>
          </ul>
        </Seccion>

        <Seccion id="cuenta" titulo="Si creas una cuenta (opcional)">
          <ul>
            <li>
              <strong className="text-texto">Datos:</strong> tu email (para darte acceso con un enlace o código) y lo que
              sincronizas: líneas seguidas con su cuota, stake, notas y resultado, y tu banca y reglas (bank en euros, unidad,
              tramos y topes).
            </li>
            <li>
              <strong className="text-texto">Finalidad y base jurídica:</strong> prestarte el servicio que pides (acceso y
              sincronización entre tus dispositivos), art. 6.1.b RGPD. No se usan para publicidad ni se ceden a terceros.
            </li>
            <li>
              <strong className="text-texto">Encargados del tratamiento:</strong> Supabase (base de datos y autenticación, en
              la región del proyecto configurada por el titular), el proveedor de alojamiento de la web (Vercel) y el
              servicio de envío de emails de acceso. Pueden implicar transferencias internacionales con las garantías del
              RGPD (cláusulas contractuales tipo o marco de privacidad de datos UE-EE. UU.).
            </li>
            <li>
              <strong className="text-texto">Conservación:</strong> mientras mantengas la cuenta. Puedes borrar tus datos
              cuando quieras desde{" "}
              {isDemo ? (
                // en modo demostración no hay cuentas (/cuenta responde 404)
                "Cuenta"
              ) : (
                <Link href="/cuenta" className="text-acento underline underline-offset-2">
                  Cuenta
                </Link>
              )}{" "}
              («Borrar mis datos»).
            </li>
          </ul>
        </Seccion>

        <Seccion id="derechos" titulo="Tus derechos">
          <p>
            Puedes ejercer los derechos de acceso, rectificación, supresión, oposición, limitación y portabilidad escribiendo a{" "}
            <Contacto />. Desde la propia web puedes exportar tus líneas en CSV (Seguimiento) y borrar los datos de tu cuenta
            (Cuenta); para eliminar también tu email de acceso, pídelo por ese mismo medio. Si consideras que no se han
            atendido tus derechos, puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).
          </p>
        </Seccion>

        <Seccion id="imagenes" titulo="Imágenes de terceros">
          <p>
            Los escudos y fotos que procedan de proveedores externos se sirven desde el dominio de esta web: tu navegador no
            se conecta a servidores de terceros para mostrarlos.
          </p>
        </Seccion>

        <Seccion id="aviso-legal" titulo="Aviso legal">
          <ul>
            <li>
              {NOMBRE_APP} es una web informativa de estadísticas de fútbol y análisis. <strong className="text-texto">No es una
              casa de apuestas</strong>, no acepta apuestas ni intermedia en ellas.
            </li>
            <li>
              Las probabilidades, cuotas justas y stakes son estimaciones estadísticas de un modelo, no garantías ni
              recomendaciones personalizadas. Solo para mayores de 18 años. Juega con responsabilidad: si el juego deja de
              ser un entretenimiento, busca ayuda (p. ej. jugarbien.es).
            </li>
            <li>Los nombres de competiciones, equipos y jugadores pertenecen a sus titulares y se usan con fines informativos.</li>
          </ul>
        </Seccion>
      </div>
    </>
  );
}
