import pool from "../config/db.js";

export async function listParametros(req, res, next) {
  try {
    const { q, status } = req.query;
    let sql = "SELECT * FROM tparametros";
    const params = [];
    const where = [];
    if (q) {
      where.push("(key_param LIKE ? OR value_param LIKE ?)");
      const term = `%${q}%`;
      params.push(term, term);
    }
    if (status) {
      where.push("status = ?");
      params.push(status);
    }
    if (where.length) sql += ` WHERE ${where.join(" AND ")}`;
    sql += " ORDER BY key_param ASC";
    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (err) {
    next(err);
  }
}

export async function getParametro(req, res, next) {
  try {
    const [rows] = await pool.query("SELECT * FROM tparametros WHERE id = ?", [
      req.params.id,
    ]);
    if (!rows[0])
      return res.status(404).json({ error: "Parámetro no encontrado" });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
}

export async function createParametro(req, res, next) {
  try {
    const { key_param, value_param, status } = req.body;
    if (!key_param || !value_param) {
      return res.status(400).json({
        error: "key_param y value_param son obligatorios",
      });
    }
    const [exists] = await pool.query(
      "SELECT id FROM tparametros WHERE key_param = ?",
      [key_param],
    );
    if (exists.length)
      return res.status(409).json({ error: "La clave ya existe" });

    const statusValido = status === "N" ? "N" : "Y";
    const [result] = await pool.query(
      `INSERT INTO tparametros (key_param, value_param, status) VALUES (?, ?, ?)`,
      [key_param, value_param, statusValido],
    );
    const [rows] = await pool.query("SELECT * FROM tparametros WHERE id = ?", [
      result.insertId,
    ]);
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
}

export async function updateParametro(req, res, next) {
  try {
    const { key_param, value_param, status } = req.body;
    const [exists] = await pool.query(
      "SELECT id FROM tparametros WHERE id = ?",
      [req.params.id],
    );
    if (!exists.length)
      return res.status(404).json({ error: "Parámetro no encontrado" });

    if (key_param) {
      const [dup] = await pool.query(
        "SELECT id FROM tparametros WHERE key_param = ? AND id <> ?",
        [key_param, req.params.id],
      );
      if (dup.length)
        return res.status(409).json({ error: "La clave ya existe" });
    }

    const statusValido =
      status && (status === "N" || status === "Y") ? status : null;
    await pool.query(
      `UPDATE tparametros SET
        key_param = COALESCE(?, key_param),
        value_param = COALESCE(?, value_param),
        status = COALESCE(?, status)
       WHERE id = ?`,
      [key_param || null, value_param || null, statusValido, req.params.id],
    );
    const [rows] = await pool.query("SELECT * FROM tparametros WHERE id = ?", [
      req.params.id,
    ]);
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
}

export async function deleteParametro(req, res, next) {
  try {
    const [result] = await pool.query("DELETE FROM tparametros WHERE id = ?", [
      req.params.id,
    ]);
    if (!result.affectedRows)
      return res.status(404).json({ error: "Parámetro no encontrado" });
    res.json({ mensaje: "Parámetro eliminado" });
  } catch (err) {
    next(err);
  }
}
