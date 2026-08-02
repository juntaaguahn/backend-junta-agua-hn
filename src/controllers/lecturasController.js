import pool from "../config/db.js";

/**
 * Obtiene la última lectura de un abonado (para mostrar como "lectura anterior").
 */
async function getUltimaLectura(abonadoId) {
  const [rows] = await pool.query(
    `SELECT * FROM lecturas WHERE abonado_id = ? ORDER BY periodo DESC LIMIT 1`,
    [abonadoId],
  );
  return rows[0] || null;
}

/**
 * GET /api/lecturas?abonado_id=&periodo=&page=&limit=
 */
export async function listLecturas(req, res, next) {
  try {
    const { abonado_id, periodo, facturada, fecha_desde, fecha_hasta } =
      req.query;
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(parseInt(req.query.limit) || 50, 200);
    const offset = (page - 1) * limit;

    const where = [];
    const params = [];
    if (abonado_id) {
      where.push("l.abonado_id = ?");
      params.push(abonado_id);
    }
    if (periodo) {
      where.push("l.periodo = ?");
      params.push(periodo);
    }
    if (facturada === "false" || facturada === "0") {
      where.push("l.factura_id IS NULL");
    } else if (facturada === "true" || facturada === "1") {
      where.push("l.factura_id IS NOT NULL");
    }
    if (fecha_desde) {
      where.push("l.fecha_lectura >= ?");
      params.push(fecha_desde);
    }
    if (fecha_hasta) {
      where.push("l.fecha_lectura <= ?");
      params.push(fecha_hasta);
    }
    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total FROM lecturas l ${whereSql}`,
      params,
    );
    const total = countRows[0].total;

    const [rows] = await pool.query(
      `SELECT l.*, a.nombre AS abonado_nombre, a.codigo AS abonado_codigo,
              a.sector, a.medidor_numero,
              u.nombre AS usuario_nombre
       FROM lecturas l
       JOIN abonados a ON a.id = l.abonado_id
       LEFT JOIN usuarios u ON u.id = l.lecturador_id
       ${whereSql}
       ORDER BY l.periodo DESC, a.nombre ASC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    );

    res.json({
      data: rows,
      total,
      page,
      limit,
      pages: Math.ceil(total / limit),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/lecturas/:id
 */
export async function getLectura(req, res, next) {
  try {
    const [rows] = await pool.query(
      `SELECT l.*, a.nombre AS abonado_nombre, a.codigo AS abonado_codigo
       FROM lecturas l
       JOIN abonados a ON a.id = l.abonado_id
       WHERE l.id = ?`,
      [req.params.id],
    );
    if (!rows[0])
      return res.status(404).json({ error: "Lectura no encontrada" });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/lecturas
 * Calcula automáticamente: lectura_anterior (de la última) y consumo_m3.
 * Body: { abonado_id, periodo, lectura_actual, fecha_lectura, observacion }
 */
export async function createLectura(req, res, next) {
  try {
    const { abonado_id, periodo, lectura_actual, fecha_lectura, observacion } =
      req.body;
    if (!abonado_id || !periodo || lectura_actual == null) {
      return res.status(400).json({
        error: "abonado_id, periodo y lectura_actual son obligatorios",
      });
    }

    // ¿Ya existe para ese periodo?
    const [exists] = await pool.query(
      "SELECT id FROM lecturas WHERE abonado_id = ? AND periodo = ?",
      [abonado_id, periodo],
    );
    if (exists.length) {
      return res.status(409).json({
        error: "Ya existe una lectura para ese abonado en el periodo",
      });
    }

    const ultima = await getUltimaLectura(abonado_id);
    const lecturaAnterior = ultima ? ultima.lectura_actual : 0;
    const consumo = Math.max(lectura_actual - lecturaAnterior, 0);

    const [result] = await pool.query(
      `INSERT INTO lecturas
        (abonado_id, periodo, lectura_anterior, lectura_actual, consumo_m3, fecha_lectura, lecturador_id, observacion)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        abonado_id,
        periodo,
        lecturaAnterior,
        lectura_actual,
        consumo,
        fecha_lectura || new Date(),
        req.user.id,
        observacion || null,
      ],
    );

    const [rows] = await pool.query("SELECT * FROM lecturas WHERE id = ?", [
      result.insertId,
    ]);
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
}

/**
 * PUT /api/lecturas/:id  (recalcula consumo si se cambia la lectura actual)
 */
export async function updateLectura(req, res, next) {
  try {
    const { periodo, lectura_actual, fecha_lectura, observacion } = req.body;
    const [rows] = await pool.query("SELECT * FROM lecturas WHERE id = ?", [
      req.params.id,
    ]);
    const actual = rows[0];
    if (!actual)
      return res.status(404).json({ error: "Lectura no encontrada" });

    const nuevaLecturaActual = lectura_actual ?? actual.lectura_actual;
    const consumo = Math.max(nuevaLecturaActual - actual.lectura_anterior, 0);

    await pool.query(
      `UPDATE lecturas SET
        periodo = COALESCE(?, periodo),
        lectura_actual = ?,
        consumo_m3 = ?,
        fecha_lectura = COALESCE(?, fecha_lectura),
        observacion = COALESCE(?, observacion)
       WHERE id = ?`,
      [
        periodo || null,
        nuevaLecturaActual,
        consumo,
        fecha_lectura || null,
        observacion || null,
        req.params.id,
      ],
    );

    const [updated] = await pool.query("SELECT * FROM lecturas WHERE id = ?", [
      req.params.id,
    ]);
    res.json(updated[0]);
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/lecturas/:id
 */
export async function deleteLectura(req, res, next) {
  try {
    const [result] = await pool.query("DELETE FROM lecturas WHERE id = ?", [
      req.params.id,
    ]);
    if (!result.affectedRows)
      return res.status(404).json({ error: "Lectura no encontrada" });
    res.json({ mensaje: "Lectura eliminada" });
  } catch (err) {
    next(err);
  }
}
