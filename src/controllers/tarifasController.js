import pool from '../config/db.js';

export async function listTarifas(req, res, next) {
  try {
    const [rows] = await pool.query('SELECT * FROM tarifas ORDER BY concepto ASC');
    res.json(rows);
  } catch (err) {
    next(err);
  }
}

export async function getTarifa(req, res, next) {
  try {
    const [rows] = await pool.query('SELECT * FROM tarifas WHERE id = ?', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Tarifa no encontrada' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
}

export async function createTarifa(req, res, next) {
  try {
    const { concepto, descripcion, valor, unidad, estado } = req.body;
    if (!concepto || valor == null) {
      return res.status(400).json({ error: 'concepto y valor son obligatorios' });
    }
    const [result] = await pool.query(
      `INSERT INTO tarifas (concepto, descripcion, valor, unidad, estado)
       VALUES (?, ?, ?, ?, ?)`,
      [concepto, descripcion || null, valor, unidad || null, estado || 'activo']
    );
    const [rows] = await pool.query('SELECT * FROM tarifas WHERE id = ?', [result.insertId]);
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
}

export async function updateTarifa(req, res, next) {
  try {
    const { concepto, descripcion, valor, unidad, estado } = req.body;
    const [exists] = await pool.query('SELECT id FROM tarifas WHERE id = ?', [req.params.id]);
    if (!exists.length) return res.status(404).json({ error: 'Tarifa no encontrada' });

    await pool.query(
      `UPDATE tarifas SET
        concepto = COALESCE(?, concepto),
        descripcion = COALESCE(?, descripcion),
        valor = COALESCE(?, valor),
        unidad = COALESCE(?, unidad),
        estado = COALESCE(?, estado)
       WHERE id = ?`,
      [concepto || null, descripcion || null, valor ?? null, unidad || null, estado || null, req.params.id]
    );
    const [rows] = await pool.query('SELECT * FROM tarifas WHERE id = ?', [req.params.id]);
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
}

export async function deleteTarifa(req, res, next) {
  try {
    const [result] = await pool.query('DELETE FROM tarifas WHERE id = ?', [req.params.id]);
    if (!result.affectedRows) return res.status(404).json({ error: 'Tarifa no encontrada' });
    res.json({ mensaje: 'Tarifa eliminada' });
  } catch (err) {
    next(err);
  }
}
