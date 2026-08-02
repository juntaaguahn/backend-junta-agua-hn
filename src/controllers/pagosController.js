import pool from "../config/db.js";

/**
 * GET /api/pagos?abonado_id=&factura_id=&des=&hasta=&page=&limit=
 */
export async function listPagos(req, res, next) {
  try {
    const { abonado_id, factura_id, des, hasta } = req.query;
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(parseInt(req.query.limit) || 50, 200);
    const offset = (page - 1) * limit;

    const where = [];
    const params = [];
    if (abonado_id) {
      where.push("p.abonado_id = ?");
      params.push(abonado_id);
    }
    if (factura_id) {
      where.push("p.factura_id = ?");
      params.push(factura_id);
    }
    if (des) {
      where.push("p.fecha_pago >= ?");
      params.push(des);
    }
    if (hasta) {
      where.push("p.fecha_pago <= ?");
      params.push(hasta);
    }
    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total FROM pagos p ${whereSql}`,
      params,
    );
    const total = countRows[0].total;

    const [rows] = await pool.query(
      `SELECT p.*, a.nombre AS abonado_nombre, a.codigo AS abonado_codigo,
              f.periodo AS factura_periodo, f.total AS factura_total,
              u.nombre AS cajero_nombre
       FROM pagos p
       JOIN abonados a ON a.id = p.abonado_id
       LEFT JOIN facturas f ON f.id = p.factura_id
       LEFT JOIN usuarios u ON u.id = p.cajero_id
       ${whereSql}
       ORDER BY p.fecha_pago DESC, p.id DESC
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
 * GET /api/pagos/:id
 */
export async function getPago(req, res, next) {
  try {
    const [rows] = await pool.query(
      `SELECT p.*, a.nombre AS abonado_nombre, a.codigo AS abonado_codigo,
              f.periodo AS factura_periodo, u.nombre AS cajero_nombre
       FROM pagos p
       JOIN abonados a ON a.id = p.abonado_id
       LEFT JOIN facturas f ON f.id = p.factura_id
       LEFT JOIN usuarios u ON u.id = p.cajero_id
       WHERE p.id = ?`,
      [req.params.id],
    );
    if (!rows[0]) return res.status(404).json({ error: "Pago no encontrado" });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/pagos
 * Registra el pago, marca la factura como pagada y crea el movimiento de caja.
 * Body: { factura_id, abonado_id, monto, fecha_pago, metodo, concepto, comprobante }
 */
export async function createPago(req, res, next) {
  const conn = await pool.getConnection();
  try {
    const {
      factura_id,
      abonado_id,
      monto,
      efectivo_recibido,
      cambio,
      fecha_pago,
      metodo,
      concepto,
      comprobante,
    } = req.body;

    if (!abonado_id || !monto || !fecha_pago) {
      conn.release();
      return res
        .status(400)
        .json({ error: "abonado_id, monto y fecha_pago son obligatorios" });
    }

    await conn.beginTransaction();

    // Crear el pago
    const [result] = await conn.query(
      `INSERT INTO pagos
        (factura_id, abonado_id, monto, efectivo_recibido, cambio, fecha_pago, metodo, cajero_id, concepto, comprobante)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        factura_id || null,
        abonado_id,
        monto,
        metodo === "efectivo" ? efectivo_recibido || null : null,
        metodo === "efectivo" ? cambio || null : null,
        fecha_pago,
        metodo || "efectivo",
        req.user.id,
        concepto || "Pago de factura",
        comprobante || null,
      ],
    );
    const pagoId = result.insertId;

    // Si hay factura, marcarla como pagada
    if (factura_id) {
      await conn.query("UPDATE facturas SET estado = 'pagada' WHERE id = ?", [
        factura_id,
      ]);
    }

    // Movimiento de caja (ingreso)
    const er = metodo === "efectivo" ? efectivo_recibido || null : null;
    const ca = metodo === "efectivo" ? cambio || null : null;
    await conn.query(
      `INSERT INTO caja (tipo, concepto, monto, efectivo_recibido, cambio, fecha, usuario_id, factura_id, pago_id)
       VALUES ('ingreso', ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        concepto || `Pago abonado ${abonado_id}`,
        monto,
        er,
        ca,
        fecha_pago,
        req.user.id,
        factura_id || null,
        pagoId,
      ],
    );

    await conn.commit();

    const [rows] = await pool.query(
      `SELECT p.*, a.nombre AS abonado_nombre, a.codigo AS abonado_codigo
       FROM pagos p JOIN abonados a ON a.id = p.abonado_id
       WHERE p.id = ?`,
      [pagoId],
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
 * DELETE /api/pagos/:id  (anula pago y revierte factura y caja)
 */
export async function deletePago(req, res, next) {
  const conn = await pool.getConnection();
  try {
    const [rows] = await conn.query("SELECT * FROM pagos WHERE id = ?", [
      req.params.id,
    ]);
    const pago = rows[0];
    if (!pago) {
      conn.release();
      return res.status(404).json({ error: "Pago no encontrado" });
    }

    await conn.beginTransaction();

    // Si es pago online (TodoPago), actualizar transacción
    if (pago.metodo === "tarjeta" && pago.comprobante?.startsWith("TP-")) {
      const operationId = pago.comprobante.replace("TP-", "");
      await conn.query(
        "UPDATE transacciones_pago SET status = 'reversed' WHERE operation_id = ?",
        [operationId],
      );
    }

    if (pago.factura_id) {
      // Solo pasar a pendiente si no quedan otros pagos en la factura
      const [otros] = await conn.query(
        "SELECT COUNT(*) AS cnt FROM pagos WHERE factura_id = ? AND id != ?",
        [pago.factura_id, pago.id],
      );
      if (otros[0].cnt === 0) {
        await conn.query(
          "UPDATE facturas SET estado = 'pendiente' WHERE id = ?",
          [pago.factura_id],
        );
      }
    }

    // Eliminar movimiento de caja usando pago_id
    await conn.query(
      "DELETE FROM caja WHERE pago_id = ? AND tipo = 'ingreso'",
      [pago.id],
    );

    await conn.query("DELETE FROM pagos WHERE id = ?", [req.params.id]);
    await conn.commit();
    conn.release();
    res.json({ mensaje: "Pago anulado correctamente" });
  } catch (err) {
    await conn.rollback();
    conn.release();
    next(err);
  }
}
