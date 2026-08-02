import bcrypt from "bcryptjs";
import pool from "../config/db.js";
import {
  generateToken,
  generateRefreshToken,
  hashToken,
  ACCESS_TOKEN_MS,
  REFRESH_TOKEN_MS,
} from "../config/auth.js";

// Cookies HttpOnly: el token nunca se expone a JS (mitiga XSS).
// Secure solo en producción (HTTPS).
// SameSite=None en producción porque frontend (workers.dev) y backend
// (onrender.com) son sitios distintos (cross-site): con SameSite=Lax el
// navegador NO enviaría la cookie en las peticiones fetch/XHR autenticadas.
const isProd = process.env.NODE_ENV === "production";
const COOKIE_OPTS = {
  httpOnly: true,
  secure: isProd,
  sameSite: isProd ? "none" : "lax",
  path: "/",
};

function accessCookieOpts() {
  return { ...COOKIE_OPTS, maxAge: ACCESS_TOKEN_MS };
}

function refreshCookieOpts() {
  return { ...COOKIE_OPTS, maxAge: REFRESH_TOKEN_MS };
}

async function persistRefreshToken(usuarioId, refreshToken) {
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_MS);
  await pool.query(
    "INSERT INTO refresh_tokens (usuario_id, token_hash, expires_at) VALUES (?, ?, ?)",
    [usuarioId, hashToken(refreshToken), expiresAt],
  );
}

function publicUser(user) {
  return {
    id: user.id,
    nombre: user.nombre,
    username: user.username,
    email: user.email,
    rol: user.rol,
  };
}

async function findValidRefresh(req) {
  const rt = req.cookies?.ja_refresh;
  if (!rt) return null;
  const [rows] = await pool.query(
    `SELECT rt.id AS rt_id, rt.usuario_id, u.nombre, u.username, u.email, u.rol, u.estado
     FROM refresh_tokens rt
     JOIN usuarios u ON u.id = rt.usuario_id
     WHERE rt.token_hash = ? AND rt.revoked = 0 AND rt.expires_at > NOW()`,
    [hashToken(rt)],
  );
  return rows[0] || null;
}

/**
 * POST /api/auth/login
 * Body: { username, password }
 * Éxito: emite access token + refresh token como cookies HttpOnly.
 */
export async function login(req, res, next) {
  try {
    const { username, password } = req.body;
    console.log("🔑 Intento de login para usuario:", username);
    if (!username || !password) {
      return res
        .status(400)
        .json({ error: "Usuario y contraseña son obligatorios" });
    }

    const [rows] = await pool.query(
      "SELECT * FROM usuarios WHERE username = ? LIMIT 1",
      [username],
    );
    const user = rows[0];
    if (!user) {
      console.log("🔑 Login fallido para usuario:", username);
      return res.status(401).json({ error: "Credenciales inválidas" });
    }
    if (user.estado !== "activo") {
      return res
        .status(403)
        .json({ error: "Usuario inactivo. Contacta al administrador." });
    }

    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) {
      return res.status(401).json({ error: "Credenciales inválidas" });
    }

    const token = generateToken(user);
    const refreshToken = generateRefreshToken();
    await persistRefreshToken(user.id, refreshToken);

    res.cookie("ja_token", token, accessCookieOpts());
    res.cookie("ja_refresh", refreshToken, refreshCookieOpts());
    return res.json({ user: publicUser(user) });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/auth/refresh
 * Renueva el access token usando el refresh token (cookie). Rotación:
 * el refresh usado se revoca y se emite uno nuevo.
 */
export async function refresh(req, res, next) {
  try {
    const session = await findValidRefresh(req);
    if (!session) {
      return res
        .status(401)
        .json({ error: "Sesión expirada. Vuelve a iniciar sesión." });
    }
    if (session.estado !== "activo") {
      return res
        .status(403)
        .json({ error: "Usuario inactivo. Contacta al administrador." });
    }

    // Rotar refresh token (una sola vez por token emitido).
    await pool.query("UPDATE refresh_tokens SET revoked = 1 WHERE id = ?", [
      session.rt_id,
    ]);
    const newRefresh = generateRefreshToken();
    await persistRefreshToken(session.usuario_id, newRefresh);

    const userForToken = {
      id: session.usuario_id,
      username: session.username,
      rol: session.rol,
      nombre: session.nombre,
    };
    const token = generateToken(userForToken);
    res.cookie("ja_token", token, accessCookieOpts());
    res.cookie("ja_refresh", newRefresh, refreshCookieOpts());
    return res.json({ user: publicUser(userForToken) });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/auth/logout
 * Revoca el refresh token en BD y limpia las cookies.
 * Funciona aunque el access token ya haya expirado.
 */
export async function logout(req, res, next) {
  try {
    const rt = req.cookies?.ja_refresh;
    if (rt) {
      await pool.query(
        "UPDATE refresh_tokens SET revoked = 1 WHERE token_hash = ?",
        [hashToken(rt)],
      );
    }
    res.clearCookie("ja_token", COOKIE_OPTS);
    res.clearCookie("ja_refresh", COOKIE_OPTS);
    return res.json({ mensaje: "Sesión cerrada" });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/auth/me
 * Devuelve el usuario autenticado a partir del access token.
 */
export async function me(req, res, next) {
  try {
    const [rows] = await pool.query(
      "SELECT id, nombre, username, email, rol, estado FROM usuarios WHERE id = ?",
      [req.user.id],
    );
    if (!rows[0])
      return res.status(404).json({ error: "Usuario no encontrado" });
    return res.json(rows[0]);
  } catch (err) {
    next(err);
  }
}

/**
 * PUT /api/auth/password
 * Cambia la contraseña del usuario autenticado.
 * Body: { actual, nueva }
 */
export async function changePassword(req, res, next) {
  try {
    const { actual, nueva } = req.body;
    if (!actual || !nueva) {
      return res
        .status(400)
        .json({ error: "Contraseña actual y nueva son obligatorias" });
    }
    if (String(nueva).length < 8) {
      return res.status(400).json({
        error: "La nueva contraseña debe tener al menos 8 caracteres",
      });
    }

    const [rows] = await pool.query(
      "SELECT password_hash FROM usuarios WHERE id = ?",
      [req.user.id],
    );
    const user = rows[0];
    const ok = await bcrypt.compare(actual, user.password_hash);
    if (!ok) {
      return res.status(400).json({ error: "Contraseña actual incorrecta" });
    }

    const hash = await bcrypt.hash(nueva, 10);
    await pool.query("UPDATE usuarios SET password_hash = ? WHERE id = ?", [
      hash,
      req.user.id,
    ]);
    return res.json({ mensaje: "Contraseña actualizada correctamente" });
  } catch (err) {
    next(err);
  }
}
