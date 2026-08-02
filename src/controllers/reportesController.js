import pool from '../config/db.js';

/**
 * GET /api/reportes/recaudo?des=&hasta=
 * Listado de pagos en el rango de fechas con totales por concepto.
 */
export async function reporteRecaudo(req, res, next) {
  try {
    const des = req.query.des || '1970-01-01';
    const hasta = req.query.hasta || new Date().toISOString().slice(0, 10);

    const [pagos] = await pool.query(
      `SELECT p.id, p.fecha_pago, p.monto, p.metodo, p.comprobante,
              a.codigo AS abonado_codigo, a.nombre AS abonado_nombre,
              f.periodo AS factura_periodo,
              f.subtotal_agua, f.excedente, f.alcantarillado, f.mora, f.multas,
              u.nombre AS cajero_nombre
       FROM pagos p
       JOIN abonados a ON a.id = p.abonado_id
       LEFT JOIN facturas f ON f.id = p.factura_id
       LEFT JOIN usuarios u ON u.id = p.cajero_id
       WHERE p.fecha_pago BETWEEN ? AND ?
       ORDER BY p.fecha_pago DESC, p.id DESC`,
      [des, hasta]
    );

    const [totales] = await pool.query(
      `SELECT
         COUNT(*) AS cantidad,
         COALESCE(SUM(p.monto),0) AS total,
         COALESCE(SUM(f.subtotal_agua),0)  AS agua_base,
         COALESCE(SUM(f.excedente),0)      AS excedente,
         COALESCE(SUM(f.alcantarillado),0) AS alcantarillado,
         COALESCE(SUM(f.mora),0)           AS mora,
         COALESCE(SUM(f.multas),0)         AS multas
       FROM pagos p
       LEFT JOIN facturas f ON f.id = p.factura_id
       WHERE p.fecha_pago BETWEEN ? AND ?`,
      [des, hasta]
    );

    res.json({
      filtros: { des, hasta },
      totales: {
        cantidad: Number(totales[0].cantidad),
        total: Number(totales[0].total),
        agua_base: Number(totales[0].agua_base),
        excedente: Number(totales[0].excedente),
        alcantarillado: Number(totales[0].alcantarillado),
        mora: Number(totales[0].mora),
        multas: Number(totales[0].multas),
      },
      detalle: pagos,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/reportes/morosidad?sector=&dias_atraso=
 * Abonados con facturas pendientes/vencidas.
 */
export async function reporteMorosidad(req, res, next) {
  try {
    const { sector } = req.query;

    const where = [];
    const params = [];
    where.push("f.estado IN ('pendiente','vencida')");
    if (sector) { where.push('a.sector = ?'); params.push(sector); }
    const whereSql = `WHERE ${where.join(' AND ')}`;

    const [rows] = await pool.query(
      `SELECT a.id AS abonado_id, a.codigo, a.nombre, a.sector, a.direccion, a.telefono,
              a.estado AS abonado_estado,
              f.id AS factura_id, f.periodo, f.fecha_emision, f.fecha_vencimiento,
              f.total,
              DATEDIFF(CURDATE(), f.fecha_vencimiento) AS dias_mora
       FROM facturas f
       JOIN abonados a ON a.id = f.abonado_id
       ${whereSql}
       ORDER BY dias_mora DESC, a.nombre ASC`,
      params
    );

    const [totales] = await pool.query(
      `SELECT COUNT(DISTINCT a.id) AS abonados_morosos,
              COUNT(f.id) AS facturas_impagas,
              COALESCE(SUM(f.total),0) AS monto_total
       FROM facturas f
       JOIN abonados a ON a.id = f.abonado_id
       ${whereSql}`,
      params
    );

    res.json({
      filtros: { sector: sector || 'todos' },
      totales: {
        abonados_morosos: Number(totales[0].abonados_morosos),
        facturas_impagas: Number(totales[0].facturas_impagas),
        monto_total: Number(totales[0].monto_total),
      },
      detalle: rows,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/reportes/abonado/:id
 * Historial completo de un abonado: datos, lecturas, facturas y pagos.
 */
export async function reporteAbonado(req, res, next) {
  try {
    const id = req.params.id;

    const [abonado] = await pool.query('SELECT * FROM abonados WHERE id = ?', [id]);
    if (!abonado[0]) return res.status(404).json({ error: 'Abonado no encontrado' });

    const [lecturas] = await pool.query(
      'SELECT * FROM lecturas WHERE abonado_id = ? ORDER BY periodo DESC',
      [id]
    );
    const [facturas] = await pool.query(
      `SELECT f.*, (SELECT SUM(p.monto) FROM pagos p WHERE p.factura_id = f.id) AS total_pagado
       FROM facturas f WHERE f.abonado_id = ? ORDER BY f.periodo DESC`,
      [id]
    );
    const [pagos] = await pool.query(
      `SELECT p.*, f.periodo AS factura_periodo
       FROM pagos p LEFT JOIN facturas f ON f.id = p.factura_id
       WHERE p.abonado_id = ? ORDER BY p.fecha_pago DESC`,
      [id]
    );

    const [resumen] = await pool.query(
      `SELECT
         COUNT(DISTINCT f.id) AS total_facturas,
         COALESCE(SUM(f.total),0) AS total_facturado,
         COALESCE(SUM(p.monto),0) AS total_pagado,
         COALESCE(SUM(CASE WHEN f.estado IN ('pendiente','vencida') THEN f.total ELSE 0 END),0) AS saldo_pendiente
       FROM abonados a
       LEFT JOIN facturas f ON f.abonado_id = a.id
       LEFT JOIN pagos p ON p.factura_id = f.id
       WHERE a.id = ?`,
      [id]
    );

    res.json({
      abonado: abonado[0],
      resumen: {
        total_facturas: Number(resumen[0].total_facturas),
        total_facturado: Number(resumen[0].total_facturado),
        total_pagado: Number(resumen[0].total_pagado),
        saldo_pendiente: Number(resumen[0].saldo_pendiente),
      },
      lecturas,
      facturas,
      pagos,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/reportes/resumen
 * Resumen ejecutivo: recaudación por mes, morosidad por sector, top consumidores.
 */
export async function reporteResumen(req, res, next) {
  try {
    const [totales] = await pool.query(
      `SELECT
         COALESCE((SELECT SUM(total) FROM facturas WHERE estado <> 'anulada'), 0) AS total_facturado,
         COALESCE((SELECT SUM(monto) FROM pagos), 0) AS total_pagado,
         COALESCE((SELECT SUM(total) FROM facturas WHERE estado IN ('pendiente', 'vencida')), 0) AS total_mora`,
    );

    const [recaudoMensual] = await pool.query(
      `SELECT DATE_FORMAT(fecha_pago, '%Y-%m') AS mes, COALESCE(SUM(monto),0) AS total
       FROM pagos
       WHERE fecha_pago >= DATE_SUB(CURDATE(), INTERVAL 12 MONTH)
       GROUP BY mes ORDER BY mes ASC`
    );

    const [morosidadSector] = await pool.query(
      `SELECT COALESCE(a.sector, 'Sin sector') AS sector,
              COUNT(DISTINCT a.id) AS abonados,
              COALESCE(SUM(f.total),0) AS monto
       FROM facturas f JOIN abonados a ON a.id = f.abonado_id
       WHERE f.estado IN ('pendiente','vencida')
       GROUP BY a.sector ORDER BY monto DESC`
    );

    const [topConsumidores] = await pool.query(
      `SELECT a.codigo, a.nombre,
              COALESCE(SUM(l.consumo_m3),0) AS consumo_total,
              COUNT(l.id) AS lecturas
       FROM lecturas l JOIN abonados a ON a.id = l.abonado_id
       GROUP BY a.id
       ORDER BY consumo_total DESC
       LIMIT 10`
    );

    res.json({
      totales: {
        total_facturado: Number(totales[0].total_facturado),
        total_pagado: Number(totales[0].total_pagado),
        total_mora: Number(totales[0].total_mora),
      },
      recaudoMensual,
      morosidadSector,
      topConsumidores,
    });
  } catch (err) {
    next(err);
  }
}
