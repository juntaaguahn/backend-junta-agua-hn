import PDFDocument from "pdfkit";
import pool from "../config/db.js";

/**
 * Obtiene las tarifas activas en un mapa { concepto: valor }.
 */
async function getTarifasMap() {
  const [rows] = await pool.query(
    "SELECT concepto, valor, unidad FROM tarifas WHERE estado = 'activo'",
  );
  const map = {};
  rows.forEach((r) => {
    map[r.concepto] = { valor: Number(r.valor), unidad: r.unidad };
  });
  return map;
}

/**
 * Obtiene la mora acumulada de un abonado de periodos anteriores vencidos.
 */
async function calcularMoraAcumulada(abonado_id, periodoActual) {
  const [rows] = await pool.query(
    `SELECT COALESCE(SUM(total), 0) AS deuda_vencida
     FROM facturas
     WHERE abonado_id = ?
       AND periodo < ?
       AND estado IN ('pendiente', 'vencida')`,
    [abonado_id, periodoActual],
  );
  const deuda = Number(rows[0].deuda_vencida);
  if (deuda <= 0) return 0;
  const tarifas = await getTarifasMap();
  const tasaMora = (tarifas["mora"]?.valor || 0) / 100;
  return Number((deuda * tasaMora).toFixed(2));
}

/**
 * Calcula los montos de la factura en base al consumo, las tarifas y opciones.
 * Las tarifas se buscan por nombre exacto desde la BD:
 *   "Metros cubicos"    → precio por m³
 *   "Alcantarillado"    → cargo fijo de alcantarillado
 */
function calcularFactura(consumo, tarifas, opts = {}) {
  const { descuento_tercera_edad = false, mora = 0 } = opts;
  const precioM3 = tarifas["Metros cubicos"]?.valor || 0;
  const alcantarilladoFijo = tarifas["Alcantarillado"]?.valor || 0;

  const subtotalAgua = Number((precioM3 * consumo).toFixed(2));
  const alcantarillado = Number(alcantarilladoFijo.toFixed(2));

  const pctDescuento = (tarifas["descuento_tercera_edad"]?.valor || 0) / 100;
  let descuento = 0;
  if (descuento_tercera_edad && pctDescuento > 0) {
    const baseDescuento = subtotalAgua + alcantarillado;
    descuento = Number((baseDescuento * pctDescuento).toFixed(2));
  }

  return {
    subtotal_agua: subtotalAgua,
    excedente: 0,
    alcantarillado,
    descuento,
    mora: Number(mora.toFixed(2)),
  };
}

/**
 * GET /api/facturas?abonado_id=&periodo=&estado=&page=&limit=
 */
export async function listFacturas(req, res, next) {
  try {
    const { abonado_id, periodo, estado } = req.query;
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(parseInt(req.query.limit) || 50, 200);
    const offset = (page - 1) * limit;

    const where = [];
    const params = [];
    if (abonado_id) {
      where.push("f.abonado_id = ?");
      params.push(abonado_id);
    }
    if (periodo) {
      where.push("f.periodo = ?");
      params.push(periodo);
    }
    if (estado) {
      where.push("f.estado = ?");
      params.push(estado);
    }
    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total FROM facturas f ${whereSql}`,
      params,
    );
    const total = countRows[0].total;

    const [rows] = await pool.query(
      `SELECT f.*,
              (SELECT COALESCE(SUM(p.monto), 0) FROM pagos p WHERE p.factura_id = f.id) AS total_pagado,
              a.nombre AS abonado_nombre, a.codigo AS abonado_codigo,
              a.email AS abonado_email, a.descuento_tercera_edad
       FROM facturas f
       JOIN abonados a ON a.id = f.abonado_id
       ${whereSql}
       ORDER BY f.periodo DESC, a.nombre ASC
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
 * GET /api/facturas/:id
 */
export async function getFactura(req, res, next) {
  try {
    const [rows] = await pool.query(
      `SELECT f.*,
              (SELECT COALESCE(SUM(p.monto), 0) FROM pagos p WHERE p.factura_id = f.id) AS total_pagado,
              a.nombre AS abonado_nombre, a.codigo AS abonado_codigo,
              a.email AS abonado_email, a.direccion, a.cedula, a.sector,
              a.descuento_tercera_edad
       FROM facturas f
       JOIN abonados a ON a.id = f.abonado_id
       WHERE f.id = ?`,
      [req.params.id],
    );
    if (!rows[0])
      return res.status(404).json({ error: "Factura no encontrada" });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/facturas
 * Calcula totales automáticamente a partir del consumo y las tarifas.
 * Body: { abonado_id, periodo, lectura_id?, consumo_m3?, fecha_vencimiento, mora?, multas? }
 */
export async function createFactura(req, res, next) {
  try {
    const {
      abonado_id,
      periodo,
      lectura_id,
      consumo_m3,
      fecha_vencimiento,
      mora = 0,
      multas = 0,
      descuento: rawDescuento,
      conceptos_adicionales,
      subtotal_agua: rawSubtotal,
      excedente: rawExcedente,
      alcantarillado: rawAlcantarillado,
      total: rawTotal,
    } = req.body;

    if (!abonado_id || !periodo || !fecha_vencimiento) {
      return res.status(400).json({
        error: "abonado_id, periodo y fecha_vencimiento son obligatorios",
      });
    }

    const [exists] = await pool.query(
      "SELECT id FROM facturas WHERE abonado_id = ? AND periodo = ?",
      [abonado_id, periodo],
    );
    if (exists.length) {
      return res.status(409).json({
        error: "Ya existe una factura para ese abonado en el periodo",
      });
    }

    // Consumo desde la lectura indicada o pasada por body
    let consumo = consumo_m3;
    let lecturaId = lectura_id || null;
    if (lecturaId) {
      const [lect] = await pool.query(
        "SELECT consumo_m3 FROM lecturas WHERE id = ?",
        [lecturaId],
      );
      if (lect[0]) consumo = lect[0].consumo_m3;
    }
    consumo = Number(consumo || 0);

    // Usar valores del frontend si vienen; si no, calcular desde tarifas
    let subtotalAgua, excedente, alcantarillado, descuento, total;
    if (
      rawSubtotal != null &&
      rawExcedente != null &&
      rawAlcantarillado != null &&
      rawTotal != null
    ) {
      subtotalAgua = Number(rawSubtotal);
      excedente = Number(rawExcedente);
      alcantarillado = Number(rawAlcantarillado);
      descuento = rawDescuento != null ? Number(rawDescuento) : 0;
      total = Number(rawTotal);
    } else {
      // Obtener descuento del abonado
      const [ab] = await pool.query(
        "SELECT descuento_tercera_edad FROM abonados WHERE id = ?",
        [abonado_id],
      );
      const descuento_tercera_edad = ab[0]?.descuento_tercera_edad === 1;

      const tarifas = await getTarifasMap();
      const calc = calcularFactura(consumo, tarifas, {
        descuento_tercera_edad,
        mora: Number(mora),
      });
      subtotalAgua = calc.subtotal_agua;
      excedente = calc.excedente;
      alcantarillado = calc.alcantarillado;
      descuento = calc.descuento;
      total =
        calc.subtotal_agua +
        calc.excedente +
        calc.alcantarillado +
        calc.mora +
        Number(multas) -
        calc.descuento;
    }

    const [result] = await pool.query(
      `INSERT INTO facturas
        (abonado_id, periodo, lectura_id, consumo_m3, subtotal_agua, excedente,
         alcantarillado, mora, multas, descuento, conceptos_adicionales, total, estado, fecha_emision, fecha_vencimiento)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pendiente', CURDATE(), ?)`,
      [
        abonado_id,
        periodo,
        lecturaId,
        consumo,
        subtotalAgua,
        excedente,
        alcantarillado,
        Number(mora),
        Number(multas),
        descuento,
        conceptos_adicionales ? JSON.stringify(conceptos_adicionales) : null,
        Number(total.toFixed(2)),
        fecha_vencimiento,
      ],
    );

    // Vincular la lectura con la factura creada
    if (lecturaId) {
      await pool.query("UPDATE lecturas SET factura_id = ? WHERE id = ?", [
        result.insertId,
        lecturaId,
      ]);
    }

    const [rows] = await pool.query("SELECT * FROM facturas WHERE id = ?", [
      result.insertId,
    ]);
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/facturas/generar-masiva
 * Genera facturas del periodo para todos los abonados activos que tengan lectura
 * y no tengan factura todavía.
 * Body: { periodo, fecha_vencimiento }
 */
export async function generarFacturasMasivas(req, res, next) {
  try {
    const { periodo, fecha_vencimiento } = req.body;
    if (!periodo || !fecha_vencimiento) {
      return res
        .status(400)
        .json({ error: "periodo y fecha_vencimiento son obligatorios" });
    }

    // Abonados activos con lectura del periodo y sin factura
    const [candidatos] = await pool.query(
      `SELECT a.id AS abonado_id, l.id AS lectura_id, l.consumo_m3
       FROM abonados a
       JOIN lecturas l ON l.abonado_id = a.id AND l.periodo = ?
       LEFT JOIN facturas f ON f.abonado_id = a.id AND f.periodo = ?
       WHERE a.estado = 'activo' AND f.id IS NULL`,
      [periodo, periodo],
    );

    const tarifas = await getTarifasMap();
    let generadas = 0;
    for (const c of candidatos) {
      // Obtener descuento del abonado
      const [ab] = await pool.query(
        "SELECT descuento_tercera_edad FROM abonados WHERE id = ?",
        [c.abonado_id],
      );
      const descuento_tercera_edad = ab[0]?.descuento_tercera_edad === 1;

      // Calcular mora por periodos anteriores vencidos
      const mora = await calcularMoraAcumulada(c.abonado_id, periodo);

      const calc = calcularFactura(Number(c.consumo_m3), tarifas, {
        descuento_tercera_edad,
        mora,
      });
      const total =
        calc.subtotal_agua +
        calc.excedente +
        calc.alcantarillado +
        calc.mora -
        calc.descuento;
      const [result] = await pool.query(
        `INSERT INTO facturas
          (abonado_id, periodo, lectura_id, consumo_m3, subtotal_agua, excedente,
           alcantarillado, mora, multas, descuento, total, estado, fecha_emision, fecha_vencimiento)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'pendiente', CURDATE(), ?)`,
        [
          c.abonado_id,
          periodo,
          c.lectura_id,
          c.consumo_m3,
          calc.subtotal_agua,
          calc.excedente,
          calc.alcantarillado,
          calc.mora,
          calc.descuento,
          Number(total.toFixed(2)),
          fecha_vencimiento,
        ],
      );
      // Vincular la lectura con la factura generada
      if (c.lectura_id) {
        await pool.query("UPDATE lecturas SET factura_id = ? WHERE id = ?", [
          result.insertId,
          c.lectura_id,
        ]);
      }
      generadas++;
    }

    res.json({
      mensaje: `Facturas generadas: ${generadas}`,
      generadas,
      total_candidatos: candidatos.length,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/facturas/facturar-lecturas
 * Crea facturas para un listado específico de IDs de lecturas.
 * Body: { lectura_ids: number[], fecha_vencimiento?: string }
 */
export async function facturarLecturas(req, res, next) {
  try {
    const { lectura_ids, fecha_vencimiento } = req.body;
    if (!lectura_ids?.length) {
      return res.status(400).json({ error: "lectura_ids es obligatorio" });
    }
    const fv =
      fecha_vencimiento ||
      new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);

    const tarifas = await getTarifasMap();
    let generadas = 0;
    const errores = [];

    for (const lecturaId of lectura_ids) {
      try {
        const [lecturaRows] = await pool.query(
          `SELECT l.*, a.nombre AS abonado_nombre FROM lecturas l
           JOIN abonados a ON a.id = l.abonado_id
           WHERE l.id = ? AND l.factura_id IS NULL`,
          [lecturaId],
        );
        const lectura = lecturaRows[0];
        if (!lectura) {
          errores.push(`Lectura ${lecturaId} no encontrada o ya facturada`);
          continue;
        }

        const consumo = Number(lectura.consumo_m3);
        const [ab] = await pool.query(
          "SELECT descuento_tercera_edad FROM abonados WHERE id = ?",
          [lectura.abonado_id],
        );
        const descuento_tercera_edad = ab[0]?.descuento_tercera_edad === 1;
        const mora = await calcularMoraAcumulada(
          lectura.abonado_id,
          lectura.periodo,
        );
        const calc = calcularFactura(consumo, tarifas, {
          descuento_tercera_edad,
          mora,
        });
        const total = Number(
          (
            calc.subtotal_agua +
            calc.excedente +
            calc.alcantarillado +
            calc.mora -
            calc.descuento
          ).toFixed(2),
        );

        const [result] = await pool.query(
          `INSERT INTO facturas
            (abonado_id, periodo, lectura_id, consumo_m3, subtotal_agua, excedente,
             alcantarillado, mora, multas, descuento, total, estado, fecha_emision, fecha_vencimiento)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'pendiente', CURDATE(), ?)`,
          [
            lectura.abonado_id,
            lectura.periodo,
            lecturaId,
            consumo,
            calc.subtotal_agua,
            calc.excedente,
            calc.alcantarillado,
            calc.mora,
            calc.descuento,
            total,
            fv,
          ],
        );

        await pool.query("UPDATE lecturas SET factura_id = ? WHERE id = ?", [
          result.insertId,
          lecturaId,
        ]);
        generadas++;
      } catch (err) {
        errores.push(`Lectura ${lecturaId}: ${err.message}`);
      }
    }

    const errMsg = errores.length
      ? ` (${errores.length} error(es): ${errores.join("; ")})`
      : "";
    res.json({
      mensaje: `Facturas generadas: ${generadas}${errMsg}`,
      generadas,
      errores: errores.length ? errores : undefined,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * PUT /api/facturas/:id  (anular o recalcular mora/multas)
 */
export async function updateFactura(req, res, next) {
  try {
    const {
      estado,
      mora,
      multas,
      descuento: rawDescuento,
      conceptos_adicionales,
      subtotal_agua: rawSubtotal,
      excedente: rawExcedente,
      alcantarillado: rawAlcantarillado,
      consumo_m3: rawConsumo,
      total: rawTotal,
    } = req.body;
    const [rows] = await pool.query("SELECT * FROM facturas WHERE id = ?", [
      req.params.id,
    ]);
    const f = rows[0];
    if (!f) return res.status(404).json({ error: "Factura no encontrada" });

    const consumo = rawConsumo != null ? Number(rawConsumo) : f.consumo_m3;
    const subtotalAgua =
      rawSubtotal != null ? Number(rawSubtotal) : f.subtotal_agua;
    const excedente = rawExcedente != null ? Number(rawExcedente) : f.excedente;
    const alcantarillado =
      rawAlcantarillado != null ? Number(rawAlcantarillado) : f.alcantarillado;
    const nuevaMora = mora != null ? Number(mora) : f.mora;
    const nuevaMultas = multas != null ? Number(multas) : f.multas;
    const nuevoDescuento =
      rawDescuento != null ? Number(rawDescuento) : f.descuento || 0;
    const nuevosConceptos = conceptos_adicionales || f.conceptos_adicionales;
    const nuevoTotal =
      rawTotal != null
        ? Number(rawTotal)
        : subtotalAgua +
          excedente +
          alcantarillado +
          nuevaMora +
          nuevaMultas -
          nuevoDescuento;

    await pool.query(
      `UPDATE facturas SET
        consumo_m3 = ?,
        subtotal_agua = ?,
        excedente = ?,
        alcantarillado = ?,
        mora = ?,
        multas = ?,
        descuento = ?,
        conceptos_adicionales = ?,
        total = ?,
        estado = COALESCE(?, estado)
       WHERE id = ?`,
      [
        consumo,
        subtotalAgua,
        excedente,
        alcantarillado,
        nuevaMora,
        nuevaMultas,
        nuevoDescuento,
        nuevosConceptos ? JSON.stringify(nuevosConceptos) : null,
        nuevoTotal,
        estado || null,
        req.params.id,
      ],
    );

    const [updated] = await pool.query("SELECT * FROM facturas WHERE id = ?", [
      req.params.id,
    ]);
    res.json(updated[0]);
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/facturas/:id
 */
export async function deleteFactura(req, res, next) {
  try {
    const [rows] = await pool.query(
      "SELECT estado FROM facturas WHERE id = ?",
      [req.params.id],
    );
    if (!rows[0])
      return res.status(404).json({ error: "Factura no encontrada" });
    if (rows[0].estado === "pagada") {
      return res
        .status(400)
        .json({ error: "No se puede eliminar una factura pagada" });
    }
    await pool.query(
      "UPDATE lecturas SET factura_id = NULL WHERE factura_id = ?",
      [req.params.id],
    );
    await pool.query("DELETE FROM facturas WHERE id = ?", [req.params.id]);
    res.json({ mensaje: "Factura eliminada" });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/facturas/:id/pdf
 * Genera y descarga un PDF de la factura.
 */
export async function facturaPDF(req, res, next) {
  try {
    const [rows] = await pool.query(
      `SELECT f.*, a.nombre AS abonado_nombre, a.codigo AS abonado_codigo,
              a.email AS abonado_email, a.direccion, a.cedula, a.sector
       FROM facturas f
       JOIN abonados a ON a.id = f.abonado_id
       WHERE f.id = ?`,
      [req.params.id],
    );
    const f = rows[0];
    if (!f) return res.status(404).json({ error: "Factura no encontrada" });

    const doc = new PDFDocument({ margin: 50, size: "A4" });

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="factura-${f.id}.pdf"`,
    );
    doc.pipe(res);

    const pageW = doc.page.width - 100;
    const rightX = doc.page.width - 50;

    // --- Header ---
    doc.fontSize(20).font("Helvetica-Bold").text("JUNTA DE AGUA", 50, 50);
    doc.fontSize(10).font("Helvetica").text("Sistema de Agua Potable", 50, 75);
    doc
      .fontSize(8)
      .fillColor("#999")
      .text("Factura generada electrónicamente", 50, 90);

    doc
      .fontSize(16)
      .font("Helvetica-Bold")
      .fillColor("#1a1a1a")
      .text(`FACTURA #${f.id}`, rightX - 100, 50, { align: "right" });

    // --- Línea separadora ---
    doc.moveTo(50, 110).lineTo(rightX, 110).strokeColor("#ccc").stroke();

    // --- Datos del abonado ---
    doc.fontSize(10).fillColor("#333");
    const infoY = 130;
    doc.font("Helvetica-Bold").text("Abonado:", 50, infoY);
    doc.font("Helvetica").text(f.abonado_nombre || "—", 120, infoY);
    doc.font("Helvetica-Bold").text("Código:", 50, infoY + 18);
    doc.font("Helvetica").text(f.abonado_codigo || "—", 120, infoY + 18);
    if (f.direccion) {
      doc.font("Helvetica-Bold").text("Dirección:", 50, infoY + 36);
      doc.font("Helvetica").text(f.direccion, 120, infoY + 36);
    }

    // --- Lado derecho: período, fecha ---
    const rowRight = (label, value, y) => {
      doc.font("Helvetica-Bold").text(label, 350, y);
      doc.font("Helvetica").text(value, 430, y);
    };
    rowRight("Período:", f.periodo, infoY);
    rowRight(
      "Emisión:",
      new Date(f.fecha_emision).toLocaleDateString("es-ES"),
      infoY + 18,
    );
    rowRight(
      "Vencimiento:",
      new Date(f.fecha_vencimiento).toLocaleDateString("es-ES"),
      infoY + 36,
    );
    rowRight("Consumo:", `${f.consumo_m3} m³`, infoY + 54);

    // --- Tabla de conceptos ---
    const tableY = infoY + 90;
    const colX = [50, 200, 350, 450];
    const colW = [150, 150, 100, 100];
    const headers = ["Concepto", "Detalle", "Cantidad", "Monto"];

    // Encabezados
    doc.rect(50, tableY, pageW, 22).fill("#2563eb");
    doc.fillColor("#fff").font("Helvetica-Bold").fontSize(10);
    headers.forEach((h, i) =>
      doc.text(h, colX[i] + 6, tableY + 5, { width: colW[i] }),
    );

    // Filas
    const rows_data = [
      [
        "Subtotal agua",
        "Consumo base",
        `${f.consumo_m3} m³`,
        `L ${Number(f.subtotal_agua).toFixed(2)}`,
      ],
      ["Excedente", "Consumo extra", "", `L ${Number(f.excedente).toFixed(2)}`],
      [
        "Alcantarillado",
        "Tasa alcantarillado",
        "",
        `L ${Number(f.alcantarillado).toFixed(2)}`,
      ],
      ["Mora", "Recargo por mora", "", `L ${Number(f.mora).toFixed(2)}`],
      ["Multas", "Multas aplicadas", "", `L ${Number(f.multas).toFixed(2)}`],
    ];

    if (Number(f.descuento) > 0) {
      rows_data.push([
        "Descuento",
        "3ra Edad / Discapacidad",
        "",
        `-L ${Number(f.descuento).toFixed(2)}`,
      ]);
    }

    // Conceptos adicionales
    let conceptos = [];
    try {
      conceptos =
        typeof f.conceptos_adicionales === "string"
          ? JSON.parse(f.conceptos_adicionales) || []
          : f.conceptos_adicionales || [];
    } catch {}
    conceptos.forEach((c) => {
      rows_data.push([
        c.descripcion || "Concepto adicional",
        "",
        "",
        `L ${Number(c.monto || 0).toFixed(2)}`,
      ]);
    });

    let rowY = tableY + 22;
    rows_data.forEach((r, i) => {
      doc.font("Helvetica").fontSize(9);
      if (i % 2 === 0) doc.rect(50, rowY, pageW, 20).fill("#f8fafc");
      doc.fillColor("#1a1a1a");
      r.forEach((val, j) =>
        doc.text(val, colX[j] + 6, rowY + 5, { width: colW[j] }),
      );
      rowY += 20;
    });

    // Total
    doc.rect(50, rowY, pageW, 26).fill("#2563eb");
    doc.fillColor("#fff").font("Helvetica-Bold").fontSize(12);
    doc.text("TOTAL", 50 + 6, rowY + 6);
    doc.text(`L ${Number(f.total).toFixed(2)}`, rightX - 100, rowY + 6, {
      align: "right",
    });

    // --- Estado ---
    const statusY = rowY + 50;
    const estadoColor =
      f.estado === "pagada"
        ? "#16a34a"
        : f.estado === "vencida"
          ? "#dc2626"
          : "#ca8a04";
    doc.fontSize(12).fillColor(estadoColor).font("Helvetica-Bold");
    doc.text(`Estado: ${f.estado.toUpperCase()}`, 50, statusY, {
      align: "center",
    });

    // --- Footer ---
    doc.fontSize(8).fillColor("#999").font("Helvetica");
    doc.text(
      "Gracias por su pago puntual. Evite recargos por mora.",
      50,
      doc.page.height - 80,
      { align: "center" },
    );
    doc.text(
      "Documento generado electrónicamente. Sin sello ni firma requeridos.",
      50,
      doc.page.height - 65,
      { align: "center" },
    );

    doc.end();
  } catch (err) {
    next(err);
  }
}
