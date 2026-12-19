"use client";

/**
 * Error en el propio layout raíz: sustituye a todo el documento, así que no hereda estilos
 * globales ni fuentes. Estilos en línea mínimos con la paleta oscura de la app.
 */
export default function ErrorGlobal({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="es">
      <body style={{ margin: 0, minHeight: "100dvh", display: "grid", placeItems: "center", background: "#0a0c10", color: "#e8ebf0", fontFamily: "system-ui, sans-serif" }}>
        <main style={{ maxWidth: 420, padding: 32, textAlign: "center" }}>
          <h1 style={{ fontSize: 18, margin: 0 }}>Algo ha fallado</h1>
          <p style={{ color: "#a6afbc", fontSize: 14 }}>No se pudo cargar la aplicación. Inténtalo de nuevo en unos segundos.</p>
          {error.digest ? <p style={{ color: "#808998", fontSize: 12 }}>Código: {error.digest}</p> : null}
          <button
            type="button"
            onClick={reset}
            style={{ marginTop: 12, height: 40, padding: "0 16px", borderRadius: 8, border: 0, background: "#34d399", color: "#0a0c10", fontWeight: 600, cursor: "pointer" }}
          >
            Reintentar
          </button>
          <p style={{ color: "#808998", fontSize: 12, marginTop: 24 }}>+18 · Juega con responsabilidad · Estimaciones estadísticas, no garantías</p>
        </main>
      </body>
    </html>
  );
}
