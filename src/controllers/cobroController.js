import pool from "../config/db.js";

/**
 * GET /api/cobro/preview/:abonado_id
 * Retorna datos del abonado + facturas pendientes + desglose + descuentos aplicables.
 */
export async function previewCobro(req, res, next) {
  try {
    const { abonado_id } = req.params;

    const [abRows] = await pool.query(
      `SELECT id, codigo, nombre, cedula, direccion, sector, telefono,
              medidor_numero, email, estado, descuento_tercera_edad
       FROM abonados WHERE id = ?`,
      [abonado_id],
    );
    if (!abRows[0])
      return res.status(404).json({ error: "Abonado no encontrado" });
    const abonado = abRows[0];

    const [facturas] = await pool.query(
      `SELECT f.id, f.periodo, f.consumo_m3, f.subtotal_agua, f.excedente,
              f.alcantarillado, f.mora, f.multas, f.descuento, f.total,
              f.estado, f.fecha_emision, f.fecha_vencimiento,
              f.conceptos_adicionales,
              (SELECT COALESCE(SUM(p.monto), 0) FROM pagos p WHERE p.factura_id = f.id) AS total_pagado,
              l.lectura_anterior, l.lectura_actual
       FROM facturas f
       LEFT JOIN lecturas l ON l.id = f.lectura_id
       WHERE f.abonado_id = ?
         AND f.estado IN ('pendiente', 'vencida')
       ORDER BY f.periodo ASC`,
      [abonado_id],
    );

    const deudaTotal = facturas.reduce(
      (sum, f) => sum + Number(f.total) - Number(f.total_pagado || 0),
      0,
    );

    res.json({
      abonado: {
        ...abonado,
        descuento_tercera_edad: abonado.descuento_tercera_edad === 1,
      },
      facturas: facturas.map((f) => ({
        ...f,
        saldo_pendiente: Number(
          (Number(f.total) - Number(f.total_pagado || 0)).toFixed(2),
        ),
        conceptos_adicionales: f.conceptos_adicionales
          ? typeof f.conceptos_adicionales === "string"
            ? JSON.parse(f.conceptos_adicionales)
            : f.conceptos_adicionales
          : [],
      })),
      deuda_total: Number(deudaTotal.toFixed(2)),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/cobro/pagar
 * Pago unificado: permite pagar una o varias facturas, con efectivo/cambio,
 * conceptos adicionales, y descuentos en una sola transacción.
 *
 * Body: {
 *   abonado_id: number,
 *   factura_ids: number[],          // facturas a pagar (puede ser una sola)
 *   metodo: 'efectivo'|'transferencia'|'cheque'|'tarjeta',
 *   monto_total: number,            // monto total recibido
 *   efectivo_recibido?: number,     // solo para efectivo
 *   cambio?: number,                // solo para efectivo
 *   fecha_pago?: string,            // default CURDATE()
 *   comprobante?: string,
 *   conceptos_adicionales?: [{ descripcion: string, monto: number }]
 * }
 */
export async function pagarCobro(req, res, next) {
  const conn = await pool.getConnection();
  try {
    const {
      abonado_id,
      factura_ids,
      metodo = "efectivo",
      monto_total,
      efectivo_recibido,
      cambio,
      fecha_pago,
      comprobante,
      conceptos_adicionales,
    } = req.body;

    if (!abonado_id || !factura_ids?.length || !monto_total) {
      conn.release();
      return res.status(400).json({
        error: "abonado_id, factura_ids y monto_total son obligatorios",
      });
    }

    const fp = fecha_pago || new Date().toISOString().split("T")[0];

    await conn.beginTransaction();

    const pagosCreados = [];
    let isFirstPago = true;

    for (const factura_id of factura_ids) {
      const [fRows] = await conn.query(
        `SELECT id, total, estado,
                (SELECT COALESCE(SUM(p.monto), 0) FROM pagos p WHERE p.factura_id = f.id) AS total_pagado
         FROM facturas f WHERE f.id = ? AND f.abonado_id = ?`,
        [factura_id, abonado_id],
      );
      const factura = fRows[0];
      if (!factura) {
        await conn.rollback();
        conn.release();
        return res.status(400).json({
          error: `Factura #${factura_id} no encontrada para este abonado`,
        });
      }

      const saldoPendiente = Number(
        (Number(factura.total) - Number(factura.total_pagado || 0)).toFixed(2),
      );

      if (saldoPendiente <= 0) {
        await conn.rollback();
        conn.release();
        return res
          .status(400)
          .json({ error: `Factura #${factura_id} ya está pagada` });
      }

      const pagoConcepto = `Pago factura #${factura_id} - Periodo`;
      const er = metodo === "efectivo" ? efectivo_recibido || null : null;
      const ca = metodo === "efectivo" ? cambio || null : null;

      const [pagoResult] = await conn.query(
        `INSERT INTO pagos
           (factura_id, abonado_id, monto, efectivo_recibido, cambio,
            fecha_pago, metodo, cajero_id, concepto, comprobante)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          factura_id,
          abonado_id,
          saldoPendiente,
          er,
          ca,
          fp,
          metodo,
          req.user.id,
          pagoConcepto,
          comprobante || null,
        ],
      );
      const pagoId = pagoResult.insertId;

      // Marcar factura como pagada si el saldo queda en 0
      await conn.query("UPDATE facturas SET estado = 'pagada' WHERE id = ?", [
        factura_id,
      ]);

      // Movimiento de caja
      await conn.query(
        `INSERT INTO caja (tipo, concepto, monto, efectivo_recibido, cambio, fecha, usuario_id, factura_id, pago_id)
         VALUES ('ingreso', ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          pagoConcepto,
          saldoPendiente,
          er,
          ca,
          fp,
          req.user.id,
          factura_id,
          pagoId,
        ],
      );

      pagosCreados.push(pagoId);
    }

    // Si hay conceptos adicionales, crear un pago extra por cada uno
    if (conceptos_adicionales?.length) {
      for (const c of conceptos_adicionales) {
        const monto = Number(c.monto) || 0;
        if (monto <= 0) continue;

        const [pagoResult] = await conn.query(
          `INSERT INTO pagos
             (abonado_id, monto, fecha_pago, metodo, cajero_id, concepto, comprobante)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            abonado_id,
            monto,
            fp,
            metodo,
            req.user.id,
            c.descripcion || "Concepto adicional",
            comprobante || null,
          ],
        );
        const pagoId = pagoResult.insertId;

        const er = metodo === "efectivo" ? efectivo_recibido || null : null;
        const ca = metodo === "efectivo" ? cambio || null : null;
        await conn.query(
          `INSERT INTO caja (tipo, concepto, monto, efectivo_recibido, cambio, fecha, usuario_id, pago_id)
           VALUES ('ingreso', ?, ?, ?, ?, ?, ?, ?)`,
          [
            c.descripcion || "Concepto adicional",
            monto,
            er,
            ca,
            fp,
            req.user.id,
            pagoId,
          ],
        );
        pagosCreados.push(pagoId);
      }
    }

    await conn.commit();

    const [pagos] = await pool.query(
      `SELECT p.*, a.nombre AS abonado_nombre, a.codigo AS abonado_codigo
       FROM pagos p
       JOIN abonados a ON a.id = p.abonado_id
       WHERE p.id IN (${pagosCreados.map(() => "?").join(",")})
       ORDER BY p.id`,
      pagosCreados,
    );

    conn.release();
    res.status(201).json({
      mensaje: "Pago registrado correctamente",
      pagos,
      total_pagos: pagos.length,
    });
  } catch (err) {
    await conn.rollback();
    conn.release();
    next(err);
  }
}
