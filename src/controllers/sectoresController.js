import pool from "../config/db.js";

export async function listSectores(req, res, next) {
  try {
    const [rows] = await pool.query(
      "SELECT * FROM tsector WHERE status = 'Y' ORDER BY descripcion ASC",
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
}

export async function getSector(req, res, next) {
  try {
    const [rows] = await pool.query(
      "SELECT * FROM tsector WHERE sectorId = ?",
      [req.params.id],
    );
    if (!rows[0])
      return res.status(404).json({ error: "Sector no encontrado" });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
}

export async function createSector(req, res, next) {
  try {
    const { descripcion } = req.body;
    if (!descripcion) {
      return res.status(400).json({ error: "descripcion es obligatoria" });
    }
    const [result] = await pool.query(
      `INSERT INTO tsector (descripcion) VALUES (?)`,
      [descripcion],
    );
    const [rows] = await pool.query(
      "SELECT * FROM tsector WHERE sectorId = ?",
      [result.insertId],
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
}

export async function updateSector(req, res, next) {
  try {
    const { descripcion, status } = req.body;
    const [exists] = await pool.query(
      "SELECT sectorId FROM tsector WHERE sectorId = ?",
      [req.params.id],
    );
    if (!exists.length)
      return res.status(404).json({ error: "Sector no encontrado" });

    await pool.query(
      `UPDATE tsector SET
        descripcion = COALESCE(?, descripcion),
        status = COALESCE(?, status)
       WHERE sectorId = ?`,
      [descripcion || null, status || null, req.params.id],
    );
    const [rows] = await pool.query(
      "SELECT * FROM tsector WHERE sectorId = ?",
      [req.params.id],
    );
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
}

export async function deleteSector(req, res, next) {
  try {
    const [result] = await pool.query(
      "DELETE FROM tsector WHERE sectorId = ?",
      [req.params.id],
    );
    if (!result.affectedRows)
      return res.status(404).json({ error: "Sector no encontrado" });
    res.json({ mensaje: "Sector eliminado" });
  } catch (err) {
    next(err);
  }
}
