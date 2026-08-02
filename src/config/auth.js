import jwt from "jsonwebtoken";
import crypto from "crypto";
import "./env.js";

// No debe existir un secreto por defecto: si JWT_SECRET falta, la app falla al arrancar.
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error(
    "JWT_SECRET no está definida. Configúrala en .env o crea la variable de entorno " +
      '(setx seed "claveAleatoriaLarga") antes de iniciar el backend.',
  );
}

// Access token corto + refresh token largo (rotativo, revocable).
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "15m";
const JWT_REFRESH_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRES_IN || "7d";

/** Duración en ms de cada token, usada también para el maxAge de las cookies. */
export const ACCESS_TOKEN_MS = parseMs(JWT_EXPIRES_IN);
export const REFRESH_TOKEN_MS = parseMs(JWT_REFRESH_EXPIRES_IN);

/**
 * Genera un token JWT (access token) para un usuario autenticado.
 */
export function generateToken(user) {
  const payload = {
    id: user.id,
    username: user.username,
    rol: user.rol,
    nombre: user.nombre,
  };
  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

/**
 * Verifica un token JWT. Lanza error si es inválido o expiró.
 */
export function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET);
}

/**
 * Genera un refresh token opaco (aleatorio). No es JWT: el servidor lo persiste
 * (solo su hash) y puede revocarlo al hacer logout o rotarlo en cada refresh.
 */
export function generateRefreshToken() {
  return crypto.randomBytes(48).toString("hex");
}

/** Hash sha256 de un token (lo que se guarda en la BD). */
export function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

/** Convierte "15m", "8h", "7d" a milisegundos. */
function parseMs(value) {
  const m = /^(\d+)(m|h|d|s)?$/.exec(String(value).trim());
  if (!m) return 15 * 60 * 1000;
  const n = Number(m[1]);
  switch (m[2] || "m") {
    case "s":
      return n * 1000;
    case "h":
      return n * 60 * 60 * 1000;
    case "d":
      return n * 24 * 60 * 60 * 1000;
    default:
      return n * 60 * 1000;
  }
}

export { JWT_SECRET };
