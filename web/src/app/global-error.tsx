"use client";

/**
 * Error en el propio layout raíz: sustituye a todo el documento, así que no hereda estilos
 * globales ni fuentes. Estilos en línea mínimos con los tokens del tema oscuro (DISENO §1.2).
 */
export default function ErrorGlobal({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="es">
      <body style={{ margin: 0, minHeight: "100dvh", display: "grid", placeItems: "center", background: "#0a0c0f", color: "#eceef2", fontFamily: "system-ui, sans-serif" }}>
        <main style={{ maxWidth: 420, padding: 32, textAlign: "center" }}>
          <h1 style={{ fontSize: 18, margin: 0 }}>Algo ha fallado</h1>
          <p style={{ color: "#a8b0bc", fontSize: 14 }}>No se pudo cargar la aplicación. Inténtalo de nuevo en unos segundos.</p>
          {error.digest ? <p style={{ color: "#7c8592", fontSize: 12 }}>Código: {error.digest}</p> : null}
          <button
            type="button"
            onClick={reset}
            style={{ marginTop: 12, height: 40, padding: "0 16px", borderRadius: 6, border: 0, background: "#15a774", color: "#04110b", fontWeight: 600, cursor: "pointer" }}
          >
            Reintentar
          </button>
          <p style={{ color: "#7c8592", fontSize: 12, marginTop: 24 }}>+18 · Juega con responsabilidad · Estimaciones estadísticas, no garantías</p>
        </main>
      </body>
    </html>
  );
}
