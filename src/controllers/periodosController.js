import pool from "../config/db.js";

export async function listPeriodos(req, res, next) {
  try {
    const { status } = req.query;
    let sql = "SELECT * FROM tperiodo";
    const params = [];
    if (status) {
      sql += " WHERE status = ?";
      params.push(status);
    }
    sql += " ORDER BY anio DESC, periodo DESC";
    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (err) {
    next(err);
  }
}

export async function getPeriodo(req, res, next) {
  try {
    const [rows] = await pool.query("SELECT * FROM tperiodo WHERE id = ?", [
      req.params.id,
    ]);
    if (!rows[0])
      return res.status(404).json({ error: "Período no encontrado" });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
}

export async function createPeriodo(req, res, next) {
  try {
    const { anio, periodo, status } = req.body;
    if (!anio || !periodo) {
      return res.status(400).json({ error: "anio y periodo son obligatorios" });
    }
    const [exists] = await pool.query(
      "SELECT id FROM tperiodo WHERE periodo = ? AND anio = ?",
      [periodo, anio],
    );
    if (exists.length)
      return res.status(409).json({ error: "El período ya existe" });

    const statusValido = status === "C" ? "C" : "A";
    const [result] = await pool.query(
      `INSERT INTO tperiodo (anio, periodo, status) VALUES (?, ?, ?)`,
      [anio, periodo, statusValido],
    );
    const [rows] = await pool.query("SELECT * FROM tperiodo WHERE id = ?", [
      result.insertId,
    ]);
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
}

export async function updatePeriodo(req, res, next) {
  try {
    const { anio, periodo, status } = req.body;
    const [exists] = await pool.query("SELECT id FROM tperiodo WHERE id = ?", [
      req.params.id,
    ]);
    if (!exists.length)
      return res.status(404).json({ error: "Período no encontrado" });

    if (anio && periodo) {
      const [dup] = await pool.query(
        "SELECT id FROM tperiodo WHERE periodo = ? AND anio = ? AND id <> ?",
        [periodo, anio, req.params.id],
      );
      if (dup.length)
        return res.status(409).json({ error: "El período ya existe" });
    }

    const statusValido =
      status && (status === "A" || status === "C") ? status : null;
    await pool.query(
      `UPDATE tperiodo SET
        anio = COALESCE(?, anio),
        periodo = COALESCE(?, periodo),
        status = COALESCE(?, status)
       WHERE id = ?`,
      [anio || null, periodo || null, statusValido, req.params.id],
    );
    const [rows] = await pool.query("SELECT * FROM tperiodo WHERE id = ?", [
      req.params.id,
    ]);
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
}

export async function deletePeriodo(req, res, next) {
  try {
    const [result] = await pool.query("DELETE FROM tperiodo WHERE id = ?", [
      req.params.id,
    ]);
    if (!result.affectedRows)
      return res.status(404).json({ error: "Período no encontrado" });
    await pool.query("DELETE FROM usuarios_periodo WHERE periodoId = ?", [
      req.params.id,
    ]);
    res.json({ mensaje: "Período eliminado" });
  } catch (err) {
    next(err);
  }
}
