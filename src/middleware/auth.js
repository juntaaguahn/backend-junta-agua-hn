import { verifyToken } from "../config/auth.js";

/**
 * Middleware: requiere un token JWT válido.
 * El token se lee de la cookie HttpOnly `ja_token` (forma principal) y,
 * por compatibilidad, también se acepta el header `Authorization: Bearer`.
 * Adjunta req.user con { id, username, rol, nombre }.
 */
export function authRequired(req, res, next) {
  const fromCookie = req.cookies?.ja_token;
  const header = req.headers.authorization;
  const token =
    fromCookie ||
    (header && header.startsWith("Bearer ") ? header.slice(7) : null);
  if (!token) {
    return res.status(401).json({ error: "Token no proporcionado" });
  }
  try {
    const decoded = verifyToken(token);
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ error: "Token inválido o expirado" });
  }
}

/**
 * Factory de middleware que restringe el acceso a ciertos roles.
 * Uso: roleRequired('admin')  o  roleRequired('admin', 'cajero')
 */
export function roleRequired(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: "No autenticado" });
    }
    if (!roles.includes(req.user.rol)) {
      return res
        .status(403)
        .json({ error: "No tienes permisos para esta acción" });
    }
    next();
  };
}
