import pool from "../config/db.js";

/**
 * GET /api/caja?des=&hasta=&tipo=&q=&page=&limit=
 */
export async function listCaja(req, res, next) {
  try {
    const { des, hasta, tipo, q } = req.query;
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(parseInt(req.query.limit) || 50, 200);
    const offset = (page - 1) * limit;

    const where = [];
    const params = [];
    if (des) {
      where.push("c.fecha >= ?");
      params.push(des);
    } else {
      where.push("c.fecha >= DATE_SUB(CURDATE(), INTERVAL 3 MONTH)");
    }
    if (hasta) {
      where.push("c.fecha <= ?");
      params.push(hasta);
    }
    if (tipo) {
      where.push("c.tipo = ?");
      params.push(tipo);
    }
    if (q) {
      where.push("c.concepto LIKE ?");
      params.push(`%${q}%`);
    }
    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total FROM caja c ${whereSql}`,
      params,
    );
    const total = countRows[0].total;

    const [rows] = await pool.query(
      `SELECT c.*, u.nombre AS usuario_nombre
       FROM caja c
       LEFT JOIN usuarios u ON u.id = c.usuario_id
       ${whereSql}
       ORDER BY c.fecha DESC, c.id DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    );

    // Totales del filtro
    const [totales] = await pool.query(
      `SELECT
         COALESCE(SUM(CASE WHEN tipo='ingreso' THEN monto ELSE 0 END),0) AS ingresos,
         COALESCE(SUM(CASE WHEN tipo='egreso' THEN monto ELSE 0 END),0)  AS egresos
       FROM caja c ${whereSql}`,
      params,
    );

    res.json({
      data: rows,
      total,
      page,
      limit,
      pages: Math.ceil(total / limit),
      resumen: {
        ingresos: Number(totales[0].ingresos),
        egresos: Number(totales[0].egresos),
        saldo: Number(totales[0].ingresos) - Number(totales[0].egresos),
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/caja  (registro de egresos; los ingresos se crean desde pagos)
 * Body: { tipo, concepto, monto, fecha }
 */
export async function createMovimiento(req, res, next) {
  try {
    const { tipo, concepto, monto, fecha } = req.body;
    if (!tipo || !concepto || !monto || !fecha) {
      return res
        .status(400)
        .json({ error: "tipo, concepto, monto y fecha son obligatorios" });
    }
    if (!["ingreso", "egreso"].includes(tipo)) {
      return res.status(400).json({ error: "tipo debe ser ingreso o egreso" });
    }

    const [result] = await pool.query(
      `INSERT INTO caja (tipo, concepto, monto, fecha, usuario_id)
       VALUES (?, ?, ?, ?, ?)`,
      [tipo, concepto, monto, fecha, req.user.id],
    );
    const [rows] = await pool.query("SELECT * FROM caja WHERE id = ?", [
      result.insertId,
    ]);
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/caja/:id  (solo egresos manuales pueden eliminarse)
 */
export async function deleteMovimiento(req, res, next) {
  try {
    const [rows] = await pool.query("SELECT * FROM caja WHERE id = ?", [
      req.params.id,
    ]);
    if (!rows[0])
      return res.status(404).json({ error: "Movimiento no encontrado" });
    if (rows[0].factura_id) {
      return res.status(400).json({
        error: "No se puede eliminar un movimiento generado por un pago",
      });
    }
    await pool.query("DELETE FROM caja WHERE id = ?", [req.params.id]);
    res.json({ mensaje: "Movimiento eliminado" });
  } catch (err) {
    next(err);
  }
}
