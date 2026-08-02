import pool from "../config/db.js";

/**
 * GET /api/dashboard/stats
 * Devuelve los KPIs principales para el panel de control.
 */
export async function getStats(req, res, next) {
  try {
    // Abonados por estado
    const [abonadosPorEstado] = await pool.query(
      `SELECT estado, COUNT(*) AS total FROM abonados GROUP BY estado`,
    );
    const abonadosPorEstadoMap = abonadosPorEstado.reduce((acc, r) => {
      acc[r.estado] = Number(r.total);
      return acc;
    }, {});
    const totalAbonados =
      (abonadosPorEstadoMap.activo || 0) +
      (abonadosPorEstadoMap.suspendido || 0) +
      (abonadosPorEstadoMap.cortado || 0);

    // Recaudación de hoy
    const [recaudoHoy] = await pool.query(
      `SELECT COALESCE(SUM(monto), 0) AS total
       FROM pagos
       WHERE fecha_pago = CURDATE()`,
    );
    const recaudadoHoy = Number(recaudoHoy[0].total);

    // Saldo de caja (ingresos - egresos)
    const [saldoCaja] = await pool.query(
      `SELECT
         COALESCE(SUM(CASE WHEN tipo = 'ingreso' THEN monto ELSE 0 END), 0) AS ingresos,
         COALESCE(SUM(CASE WHEN tipo = 'egreso' THEN monto ELSE 0 END), 0) AS egresos
       FROM caja`,
    );
    const saldoCajaTotal =
      Number(saldoCaja[0].ingresos) - Number(saldoCaja[0].egresos);

    // Recaudado en el mes actual (suma total)
    const [recaudoMesTotal] = await pool.query(
      `SELECT COALESCE(SUM(monto), 0) AS total
       FROM pagos
       WHERE YEAR(fecha_pago) = YEAR(CURDATE())
         AND MONTH(fecha_pago) = MONTH(CURDATE())`,
    );
    const recaudoMes = Number(recaudoMesTotal[0].total);

    // Egresos del mes
    const [egresosMesTotal] = await pool.query(
      `SELECT COALESCE(SUM(monto), 0) AS total
       FROM caja
       WHERE tipo = 'egreso'
         AND YEAR(fecha) = YEAR(CURDATE())
         AND MONTH(fecha) = MONTH(CURDATE())`,
    );
    const egresosMes = Number(egresosMesTotal[0].total);

    // Total facturas emitidas en el mes (para % mora)
    const [totalFacturas] = await pool.query(
      `SELECT COUNT(*) AS total
       FROM facturas
       WHERE YEAR(fecha_emision) = YEAR(CURDATE())
         AND MONTH(fecha_emision) = MONTH(CURDATE())`,
    );

    // Morosidad: total facturas pendientes+vencidas
    const [morosidad] = await pool.query(
      `SELECT COALESCE(SUM(total), 0) AS total
       FROM facturas
       WHERE estado IN ('pendiente','vencida')`,
    );
    const morosidadTotal = Number(morosidad[0].total);

    // Desglose de recaudación de hoy por concepto (desde facturas pagadas)
    const [desglose] = await pool.query(
      `SELECT
         COALESCE(SUM(f.subtotal_agua), 0)  AS agua_base,
         COALESCE(SUM(f.excedente), 0)      AS excedente,
         COALESCE(SUM(f.alcantarillado), 0) AS alcantarillado,
         COALESCE(SUM(f.mora), 0)           AS mora,
         COALESCE(SUM(f.multas), 0)         AS multas
       FROM pagos p
       JOIN facturas f ON f.id = p.factura_id
       WHERE p.fecha_pago = CURDATE()`,
    );

    // Recaudado en el mes actual (por día, para gráfico)
    const [recaudoMensual] = await pool.query(
      `SELECT DATE(fecha_pago) AS fecha, COALESCE(SUM(monto), 0) AS total
       FROM pagos
       WHERE YEAR(fecha_pago) = YEAR(CURDATE())
         AND MONTH(fecha_pago) = MONTH(CURDATE())
       GROUP BY DATE(fecha_pago)
       ORDER BY fecha ASC`,
    );

    // Alertas: consumos atípicos (consumo > 3x promedio histórico)
    const [consumosAtipicos] = await pool.query(
      `SELECT l.id, l.abonado_id, a.nombre AS abonado_nombre, a.codigo AS abonado_codigo, l.periodo, l.consumo_m3
       FROM lecturas l
       JOIN abonados a ON a.id = l.abonado_id
       WHERE l.consumo_m3 > (
         SELECT AVG(l2.consumo_m3) * 3
         FROM lecturas l2
         WHERE l2.abonado_id = l.abonado_id
       )
       ORDER BY l.fecha_lectura DESC
       LIMIT 10`,
    );

    // Órdenes de corte pendientes
    const [ordenesPendientes] = await pool.query(
      `SELECT COUNT(*) AS total FROM ordenes_corte WHERE estado = 'pendiente'`,
    );

    // Facturas vencidas (cantidad y monto)
    const [facturasVencidas] = await pool.query(
      `SELECT COUNT(*) AS cantidad, COALESCE(SUM(total), 0) AS monto
       FROM facturas
       WHERE estado = 'vencida'`,
    );

    return res.json({
      recaudoMes,
      egresosMes,
      totalFacturasMes: Number(totalFacturas[0].total),
      abonados: {
        total: totalAbonados,
        activos: abonadosPorEstadoMap.activo || 0,
        suspendidos: abonadosPorEstadoMap.suspendido || 0,
        cortados: abonadosPorEstadoMap.cortado || 0,
      },
      recaudadoHoy,
      saldoCaja: saldoCajaTotal,
      morosidadTotal,
      desgloseRecaudoHoy: {
        agua_base: Number(desglose[0].agua_base),
        excedente: Number(desglose[0].excedente),
        alcantarillado: Number(desglose[0].alcantarillado),
        mora: Number(desglose[0].mora),
        multas: Number(desglose[0].multas),
      },
      recaudoMensual,
      alertas: {
        consumosAtipicos,
        ordenesCortePendientes: Number(ordenesPendientes[0].total),
        facturasVencidas: {
          cantidad: Number(facturasVencidas[0].cantidad),
          monto: Number(facturasVencidas[0].monto),
        },
      },
    });
  } catch (err) {
    next(err);
  }
}
