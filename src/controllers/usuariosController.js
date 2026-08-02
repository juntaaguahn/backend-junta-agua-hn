import bcrypt from 'bcryptjs';
import pool from '../config/db.js';

const PUBLIC_COLS = 'id, nombre, username, email, rol, estado, created_at';

/**
 * GET /api/usuarios
 */
export async function listUsuarios(req, res, next) {
  try {
    const { q } = req.query;
    let sql = `SELECT ${PUBLIC_COLS} FROM usuarios`;
    const params = [];
    if (q) {
      sql += ` WHERE nombre LIKE ? OR username LIKE ? OR email LIKE ?`;
      const term = `%${q}%`;
      params.push(term, term, term);
    }
    sql += ' ORDER BY nombre ASC';
    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/usuarios/:id
 */
export async function getUsuario(req, res, next) {
  try {
    const [rows] = await pool.query(
      `SELECT ${PUBLIC_COLS} FROM usuarios WHERE id = ?`,
      [req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/usuarios
 */
export async function createUsuario(req, res, next) {
  try {
    const { nombre, username, password, email, rol, estado } = req.body;
    if (!nombre || !username || !password) {
      return res.status(400).json({ error: 'nombre, username y password son obligatorios' });
    }
    const [exists] = await pool.query('SELECT id FROM usuarios WHERE username = ?', [username]);
    if (exists.length) return res.status(409).json({ error: 'El username ya existe' });

    const hash = await bcrypt.hash(password, 10);
    const rolValido = ['admin', 'cajero', 'lecturador'].includes(rol) ? rol : 'cajero';
    const estadoValido = ['activo', 'inactivo'].includes(estado) ? estado : 'activo';

    const [result] = await pool.query(
      `INSERT INTO usuarios (nombre, username, password_hash, email, rol, estado)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [nombre, username, hash, email || null, rolValido, estadoValido]
    );

    const [rows] = await pool.query(`SELECT ${PUBLIC_COLS} FROM usuarios WHERE id = ?`, [
      result.insertId,
    ]);
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
}

/**
 * PUT /api/usuarios/:id
 * Si password viene vacío, no se cambia.
 */
export async function updateUsuario(req, res, next) {
  try {
    const { nombre, username, password, email, rol, estado } = req.body;
    const [exists] = await pool.query('SELECT id FROM usuarios WHERE id = ?', [req.params.id]);
    if (!exists.length) return res.status(404).json({ error: 'Usuario no encontrado' });

    if (username) {
      const [dup] = await pool.query(
        'SELECT id FROM usuarios WHERE username = ? AND id <> ?',
        [username, req.params.id]
      );
      if (dup.length) return res.status(409).json({ error: 'El username ya lo usa otro usuario' });
    }

    const rolValido = rol && ['admin', 'cajero', 'lecturador'].includes(rol) ? rol : null;
    const estadoValido = estado && ['activo', 'inactivo'].includes(estado) ? estado : null;

    if (password) {
      const hash = await bcrypt.hash(password, 10);
      await pool.query(
        `UPDATE usuarios SET
          nombre = COALESCE(?, nombre),
          username = COALESCE(?, username),
          password_hash = COALESCE(?, password_hash),
          email = COALESCE(?, email),
          rol = COALESCE(?, rol),
          estado = COALESCE(?, estado)
         WHERE id = ?`,
        [nombre || null, username || null, hash, email || null, rolValido, estadoValido, req.params.id]
      );
    } else {
      await pool.query(
        `UPDATE usuarios SET
          nombre = COALESCE(?, nombre),
          username = COALESCE(?, username),
          email = COALESCE(?, email),
          rol = COALESCE(?, rol),
          estado = COALESCE(?, estado)
         WHERE id = ?`,
        [nombre || null, username || null, email || null, rolValido, estadoValido, req.params.id]
      );
    }

    const [rows] = await pool.query(`SELECT ${PUBLIC_COLS} FROM usuarios WHERE id = ?`, [
      req.params.id,
    ]);
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/usuarios/:id
 * No permite auto-eliminarse.
 */
export async function deleteUsuario(req, res, next) {
  try {
    if (Number(req.params.id) === Number(req.user.id)) {
      return res.status(400).json({ error: 'No puedes eliminar tu propia cuenta' });
    }
    const [result] = await pool.query('DELETE FROM usuarios WHERE id = ?', [req.params.id]);
    if (!result.affectedRows) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json({ mensaje: 'Usuario eliminado' });
  } catch (err) {
    next(err);
  }
}
