import pool from "../config/db.js";

export async function listUsuariosPeriodo(req, res, next) {
  try {
    const { usuarioId } = req.query;
    let sql = `
      SELECT up.id, up.usuarioId, up.periodoId,
             u.nombre AS usuario_nombre, u.username AS usuario_username,
             p.anio, p.periodo AS periodo_num, p.status AS periodo_status,
             CONCAT(p.periodo, '-', p.anio) AS periodo
      FROM usuarios_periodo up
      JOIN usuarios u ON u.id = up.usuarioId
      JOIN tperiodo p ON p.id = up.periodoId
    `;
    const params = [];
    if (usuarioId) {
      sql += " WHERE up.usuarioId = ?";
      params.push(usuarioId);
    }
    sql += " ORDER BY u.nombre ASC, p.anio DESC, p.periodo DESC";
    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (err) {
    next(err);
  }
}

export async function createUsuarioPeriodo(req, res, next) {
  try {
    const { usuarioId, periodoId } = req.body;
    if (!usuarioId || !periodoId) {
      return res.status(400).json({
        error: "usuarioId y periodoId son obligatorios",
      });
    }
    const [exists] = await pool.query(
      "SELECT id FROM usuarios_periodo WHERE usuarioId = ? AND periodoId = ?",
      [usuarioId, periodoId],
    );
    if (exists.length)
      return res.status(409).json({ error: "La asignación ya existe" });

    const [result] = await pool.query(
      `INSERT INTO usuarios_periodo (usuarioId, periodoId) VALUES (?, ?)`,
      [usuarioId, periodoId],
    );
    const [rows] = await pool.query(
      `SELECT up.id, up.usuarioId, up.periodoId,
              u.nombre AS usuario_nombre, u.username AS usuario_username,
              p.anio, p.periodo AS periodo_num, p.status AS periodo_status,
              CONCAT(p.periodo, '-', p.anio) AS periodo
       FROM usuarios_periodo up
       JOIN usuarios u ON u.id = up.usuarioId
       JOIN tperiodo p ON p.id = up.periodoId
       WHERE up.id = ?`,
      [result.insertId],
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
}

export async function deleteUsuarioPeriodo(req, res, next) {
  try {
    const [result] = await pool.query(
      "DELETE FROM usuarios_periodo WHERE id = ?",
      [req.params.id],
    );
    if (!result.affectedRows)
      return res.status(404).json({ error: "Asignación no encontrada" });
    res.json({ mensaje: "Asignación eliminada" });
  } catch (err) {
    next(err);
  }
}
