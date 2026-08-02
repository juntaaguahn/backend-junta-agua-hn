import pool from "../config/db.js";

/**
 * GET /api/ordenes?estado=&q=&des=&hasta=&page=&limit=
 */
export async function listOrdenes(req, res, next) {
  try {
    const { estado, q, des, hasta } = req.query;
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(parseInt(req.query.limit) || 50, 200);
    const offset = (page - 1) * limit;

    const where = [];
    const params = [];
    if (estado) {
      where.push("o.estado = ?");
      params.push(estado);
    }
    if (q) {
      where.push("(a.nombre LIKE ? OR a.codigo LIKE ?)");
      params.push(`%${q}%`, `%${q}%`);
    }
    if (des) {
      where.push("o.fecha_emision >= ?");
      params.push(des);
    }
    if (hasta) {
      where.push("o.fecha_emision <= ?");
      params.push(hasta);
    }
    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total FROM ordenes_corte o ${whereSql}`,
      params,
    );
    const total = countRows[0].total;

    const [rows] = await pool.query(
      `SELECT o.*, a.codigo AS abonado_codigo, a.nombre AS abonado_nombre,
              a.sector, a.direccion, f.total AS factura_total
       FROM ordenes_corte o
       JOIN abonados a ON a.id = o.abonado_id
       LEFT JOIN facturas f ON f.id = o.factura_id
       ${whereSql}
       ORDER BY o.fecha_emision DESC, o.id DESC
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
 * GET /api/ordenes/:id
 */
export async function getOrden(req, res, next) {
  try {
    const [rows] = await pool.query(
      `SELECT o.*, a.codigo AS abonado_codigo, a.nombre AS abonado_nombre,
              a.sector, a.direccion, f.total AS factura_total
       FROM ordenes_corte o
       JOIN abonados a ON a.id = o.abonado_id
       LEFT JOIN facturas f ON f.id = o.factura_id
       WHERE o.id = ?`,
      [req.params.id],
    );
    if (!rows[0]) return res.status(404).json({ error: "Orden no encontrada" });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/ordenes
 * Crea una orden de corte y marca al abonado como 'suspendido'.
 */
export async function createOrden(req, res, next) {
  const conn = await pool.getConnection();
  try {
    const { abonado_id, factura_id, motivo, fecha_emision } = req.body;
    if (!abonado_id) {
      conn.release();
      return res.status(400).json({ error: "abonado_id es obligatorio" });
    }

    await conn.beginTransaction();
    const [result] = await conn.query(
      `INSERT INTO ordenes_corte (abonado_id, factura_id, motivo, fecha_emision, estado)
       VALUES (?, ?, ?, ?, 'pendiente')`,
      [
        abonado_id,
        factura_id || null,
        motivo || "Morosidad",
        fecha_emision || new Date(),
      ],
    );
    await conn.query("UPDATE abonados SET estado = 'suspendido' WHERE id = ?", [
      abonado_id,
    ]);
    await conn.commit();

    const [rows] = await pool.query(
      "SELECT * FROM ordenes_corte WHERE id = ?",
      [result.insertId],
    );
    conn.release();
    res.status(201).json(rows[0]);
  } catch (err) {
    await conn.rollback();
    conn.release();
    next(err);
  }
}

/**
 * PUT /api/ordenes/:id/ejecutar
 * Marca la orden como ejecutada y al abonado como 'cortado'.
 */
export async function ejecutarOrden(req, res, next) {
  const conn = await pool.getConnection();
  try {
    const [rows] = await conn.query(
      "SELECT * FROM ordenes_corte WHERE id = ?",
      [req.params.id],
    );
    const orden = rows[0];
    if (!orden) {
      conn.release();
      return res.status(404).json({ error: "Orden no encontrada" });
    }

    await conn.beginTransaction();
    await conn.query(
      "UPDATE ordenes_corte SET estado = 'ejecutada', fecha_ejecucion = CURDATE() WHERE id = ?",
      [req.params.id],
    );
    await conn.query("UPDATE abonados SET estado = 'cortado' WHERE id = ?", [
      orden.abonado_id,
    ]);
    await conn.commit();

    const [updated] = await pool.query(
      "SELECT * FROM ordenes_corte WHERE id = ?",
      [req.params.id],
    );
    conn.release();
    res.json(updated[0]);
  } catch (err) {
    await conn.rollback();
    conn.release();
    next(err);
  }
}

/**
 * DELETE /api/ordenes/:id
 */
export async function deleteOrden(req, res, next) {
  try {
    const [result] = await pool.query(
      "DELETE FROM ordenes_corte WHERE id = ?",
      [req.params.id],
    );
    if (!result.affectedRows)
      return res.status(404).json({ error: "Orden no encontrada" });
    res.json({ mensaje: "Orden eliminada" });
  } catch (err) {
    next(err);
  }
}
