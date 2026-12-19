/**
 * Supabase falso (Auth + PostgREST mínimos) para probar en local el inicio de sesión y la
 * sincronización sin un proyecto real. NO es para producción.
 *   node scripts/mock-supabase.mjs 54321
 * · Auth: /auth/v1/otp (acepta cualquier email), /auth/v1/verify (código 123456),
 *   /auth/v1/user, /auth/v1/token (refresh), /auth/v1/logout.
 * · REST: seguimiento_lineas y preferencias_usuario con RLS simulada por user_id del token
 *   (select/upsert/delete con filtros eq./in.); el resto de tablas devuelve [] (sin datos).
 * · GET /__estado devuelve el contenido de las tablas de usuario (para las aserciones).
 */
import { createHash } from "node:crypto";
import http from "node:http";

const PUERTO = Number(process.argv[2] ?? 54321);
const CODIGO = "123456";
const lineas = new Map(); // `${user_id}|${client_id}` → fila
const preferencias = new Map(); // user_id → fila

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function uid(email) {
  const h = createHash("sha256").update(email).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
function sesion(email) {
  const id = uid(email);
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const user = { id, aud: "authenticated", role: "authenticated", email, email_confirmed_at: new Date().toISOString(), app_metadata: { provider: "email" }, user_metadata: {}, created_at: new Date().toISOString() };
  const token = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: id, email, role: "authenticated", aud: "authenticated", exp, iat: exp - 3600 })}.firma`;
  return { access_token: token, token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: `r-${email}`, user };
}
function usuarioDe(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? "");
  if (!m) return null;
  try {
    const p = JSON.parse(Buffer.from(m[1].split(".")[1] ?? "", "base64url").toString());
    return p.sub ? p : null;
  } catch {
    return null;
  }
}
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS,HEAD",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Expose-Headers": "content-range",
};
function enviar(res, estado, cuerpo) {
  res.writeHead(estado, { "Content-Type": "application/json", ...CORS });
  res.end(cuerpo === undefined ? "" : JSON.stringify(cuerpo));
}
async function leerCuerpo(req) {
  let s = "";
  for await (const c of req) s += c;
  return s ? JSON.parse(s) : null;
}
/** Filtros PostgREST simples: col=eq.v, col=in.(a,b). */
function filtros(url) {
  const fs = [];
  for (const [k, v] of url.searchParams) {
    if (["select", "order", "limit", "offset", "on_conflict", "columns"].includes(k)) continue;
    const eq = /^eq\.(.*)$/.exec(v);
    const inn = /^in\.\((.*)\)$/.exec(v);
    if (eq) fs.push((f) => String(f[k]) === eq[1]);
    else if (inn) {
      const vals = inn[1].split(",").map((x) => x.replace(/^"|"$/g, ""));
      fs.push((f) => vals.includes(String(f[k])));
    }
  }
  return (f) => fs.every((p) => p(f));
}

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${PUERTO}`);
    if (req.method === "OPTIONS") return enviar(res, 204);
    try {
      if (url.pathname === "/__estado") return enviar(res, 200, { lineas: [...lineas.values()], preferencias: [...preferencias.values()] });
      // ---------------- Auth
      if (url.pathname === "/auth/v1/otp" && req.method === "POST") {
        const b = await leerCuerpo(req);
        if (!b?.email) return enviar(res, 400, { msg: "email requerido" });
        return enviar(res, 200, {});
      }
      if (url.pathname === "/auth/v1/verify" && req.method === "POST") {
        const b = await leerCuerpo(req);
        if (b?.token !== CODIGO) return enviar(res, 403, { code: 403, error_code: "otp_expired", msg: "Token has expired or is invalid" });
        return enviar(res, 200, sesion(b.email));
      }
      if (url.pathname === "/auth/v1/token" && req.method === "POST") {
        const b = await leerCuerpo(req);
        const email = String(b?.refresh_token ?? "").replace(/^r-/, "");
        return email ? enviar(res, 200, sesion(email)) : enviar(res, 400, { msg: "refresh inválido" });
      }
      if (url.pathname === "/auth/v1/user") {
        const u = usuarioDe(req);
        return u ? enviar(res, 200, sesion(u.email).user) : enviar(res, 401, { msg: "sin sesión" });
      }
      if (url.pathname === "/auth/v1/logout") return enviar(res, 204);
      // ---------------- REST
      const m = /^\/rest\/v1\/([a-z_]+)$/.exec(url.pathname);
      if (!m) return enviar(res, 404, { message: "no existe" });
      const tabla = m[1];
      if (tabla !== "seguimiento_lineas" && tabla !== "preferencias_usuario") {
        return req.method === "GET" || req.method === "HEAD" ? enviar(res, 200, []) : enviar(res, 403, { message: "solo lectura" });
      }
      const u = usuarioDe(req);
      if (!u) return enviar(res, 401, { message: "JWT requerido" });
      const pasa = filtros(url);
      const propias = tabla === "seguimiento_lineas" ? [...lineas.values()].filter((f) => f.user_id === u.sub) : [...preferencias.values()].filter((f) => f.user_id === u.sub);
      if (req.method === "GET") return enviar(res, 200, propias.filter(pasa));
      if (req.method === "POST") {
        const b = await leerCuerpo(req);
        const filas = Array.isArray(b) ? b : [b];
        for (const f of filas) {
          if (f.user_id !== u.sub) return enviar(res, 403, { code: "42501", message: "new row violates row-level security policy" });
          if (tabla === "seguimiento_lineas") {
            const k = `${f.user_id}|${f.client_id}`;
            const previa = lineas.get(k);
            lineas.set(k, { ...(previa ?? { id: `uuid-${f.client_id}` }), ...f });
          } else preferencias.set(f.user_id, { ...preferencias.get(f.user_id), ...f });
        }
        return enviar(res, 201, req.headers.prefer?.includes("return=representation") ? filas : undefined);
      }
      if (req.method === "DELETE") {
        for (const f of propias.filter(pasa)) {
          if (tabla === "seguimiento_lineas") lineas.delete(`${f.user_id}|${f.client_id}`);
          else preferencias.delete(f.user_id);
        }
        return enviar(res, 204);
      }
      return enviar(res, 405, { message: "método no soportado" });
    } catch (e) {
      return enviar(res, 500, { message: String(e) });
    }
  })
  .listen(PUERTO, () => console.log(`mock-supabase en http://localhost:${PUERTO}`));
