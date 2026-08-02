import pool from "../config/db.js";

export async function listTegresos(req, res, next) {
  try {
    const [rows] = await pool.query(
      "SELECT * FROM tegresos ORDER BY descripcion ASC",
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
}

export async function getTegreso(req, res, next) {
  try {
    const [rows] = await pool.query(
      "SELECT * FROM tegresos WHERE egresoId = ?",
      [req.params.id],
    );
    if (!rows[0])
      return res.status(404).json({ error: "Tipo de egreso no encontrado" });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
}

export async function createTegreso(req, res, next) {
  try {
    const { descripcion, status } = req.body;
    if (!descripcion) {
      return res.status(400).json({ error: "descripcion es obligatoria" });
    }
    const [result] = await pool.query(
      `INSERT INTO tegresos (descripcion, status)
       VALUES (?, ?)`,
      [descripcion, status || "Y"],
    );
    const [rows] = await pool.query(
      "SELECT * FROM tegresos WHERE egresoId = ?",
      [result.insertId],
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
}

export async function updateTegreso(req, res, next) {
  try {
    const { descripcion, status } = req.body;
    const [exists] = await pool.query(
      "SELECT egresoId FROM tegresos WHERE egresoId = ?",
      [req.params.id],
    );
    if (!exists.length)
      return res.status(404).json({ error: "Tipo de egreso no encontrado" });

    await pool.query(
      `UPDATE tegresos SET
        descripcion = COALESCE(?, descripcion),
        status = COALESCE(?, status)
       WHERE egresoId = ?`,
      [descripcion || null, status || null, req.params.id],
    );
    const [rows] = await pool.query(
      "SELECT * FROM tegresos WHERE egresoId = ?",
      [req.params.id],
    );
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
}

export async function deleteTegreso(req, res, next) {
  try {
    const [result] = await pool.query(
      "DELETE FROM tegresos WHERE egresoId = ?",
      [req.params.id],
    );
    if (!result.affectedRows)
      return res.status(404).json({ error: "Tipo de egreso no encontrado" });
    res.json({ mensaje: "Tipo de egreso eliminado" });
  } catch (err) {
    next(err);
  }
}
