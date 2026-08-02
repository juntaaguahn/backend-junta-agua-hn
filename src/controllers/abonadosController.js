import pool from "../config/db.js";

/**
 * GET /api/abonados?q=&sector=&estado=&page=1&limit=20
 */
export async function listAbonados(req, res, next) {
  try {
    const { q, sector, estado } = req.query;
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(parseInt(req.query.limit) || 20, 200);
    const offset = (page - 1) * limit;

    const where = [];
    const params = [];
    if (q) {
      where.push("(nombre LIKE ? OR codigo LIKE ? OR cedula LIKE ?)");
      const term = `%${q}%`;
      params.push(term, term, term);
    }
    if (sector) {
      where.push("sector = ?");
      params.push(sector);
    }
    if (estado) {
      where.push("estado = ?");
      params.push(estado);
    }
    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total FROM abonados ${whereSql}`,
      params,
    );
    const total = countRows[0].total;

    const [rows] = await pool.query(
      `SELECT a.*,
              (SELECT COALESCE(SUM(f.total - COALESCE(p.pagado, 0)), 0)
               FROM facturas f
               LEFT JOIN (SELECT factura_id, SUM(monto) AS pagado FROM pagos GROUP BY factura_id) p ON p.factura_id = f.id
               WHERE f.abonado_id = a.id AND f.estado IN ('pendiente','vencida')
              ) AS saldo_pendiente
       FROM abonados a ${whereSql} ORDER BY a.nombre ASC LIMIT ? OFFSET ?`,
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
 * GET /api/abonados/:id
 */
export async function getAbonado(req, res, next) {
  try {
    const [rows] = await pool.query("SELECT * FROM abonados WHERE id = ?", [
      req.params.id,
    ]);
    if (!rows[0])
      return res.status(404).json({ error: "Abonado no encontrado" });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/abonados
 */
export async function createAbonado(req, res, next) {
  try {
    const {
      codigo,
      nombre,
      cedula,
      email,
      direccion,
      sector,
      telefono,
      medidor_numero,
      tarifaId,
      fecha_alta,
      estado,
    } = req.body;

    if (!codigo || !nombre) {
      return res
        .status(400)
        .json({ error: "codigo y nombre son obligatorios" });
    }

    // Verificar código único
    const [exists] = await pool.query(
      "SELECT id FROM abonados WHERE codigo = ?",
      [codigo],
    );
    if (exists.length) {
      return res.status(409).json({ error: "El código de abonado ya existe" });
    }

    const [result] = await pool.query(
      `INSERT INTO abonados
        (codigo, nombre, cedula, email, direccion, sector, telefono, medidor_numero, tarifaId, fecha_alta, estado)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        codigo,
        nombre,
        cedula || null,
        email || null,
        direccion || null,
        sector || null,
        telefono || null,
        medidor_numero || null,
        tarifaId || null,
        fecha_alta || new Date(),
        estado || "activo",
      ],
    );
    const [rows] = await pool.query("SELECT * FROM abonados WHERE id = ?", [
      result.insertId,
    ]);
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
}

/**
 * PUT /api/abonados/:id
 */
export async function updateAbonado(req, res, next) {
  try {
    const {
      codigo,
      nombre,
      cedula,
      email,
      direccion,
      sector,
      telefono,
      medidor_numero,
      tarifaId,
      fecha_alta,
      estado,
    } = req.body;

    const [exists] = await pool.query("SELECT id FROM abonados WHERE id = ?", [
      req.params.id,
    ]);
    if (!exists.length)
      return res.status(404).json({ error: "Abonado no encontrado" });

    if (codigo) {
      const [dup] = await pool.query(
        "SELECT id FROM abonados WHERE codigo = ? AND id <> ?",
        [codigo, req.params.id],
      );
      if (dup.length)
        return res
          .status(409)
          .json({ error: "El código ya lo usa otro abonado" });
    }

    await pool.query(
      `UPDATE abonados SET
        codigo = COALESCE(?, codigo),
        nombre = COALESCE(?, nombre),
        cedula = COALESCE(?, cedula),
        email = COALESCE(?, email),
        direccion = COALESCE(?, direccion),
        sector = COALESCE(?, sector),
        telefono = COALESCE(?, telefono),
        medidor_numero = COALESCE(?, medidor_numero),
        tarifaId = COALESCE(?, tarifaId),
        fecha_alta = COALESCE(?, fecha_alta),
        estado = COALESCE(?, estado)
       WHERE id = ?`,
      [
        codigo || null,
        nombre || null,
        cedula || null,
        email || null,
        direccion || null,
        sector || null,
        telefono || null,
        medidor_numero || null,
        tarifaId || null,
        fecha_alta || null,
        estado || null,
        req.params.id,
      ],
    );

    const [rows] = await pool.query("SELECT * FROM abonados WHERE id = ?", [
      req.params.id,
    ]);
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/abonados/:id
 */
export async function deleteAbonado(req, res, next) {
  try {
    const [result] = await pool.query("DELETE FROM abonados WHERE id = ?", [
      req.params.id,
    ]);
    if (!result.affectedRows)
      return res.status(404).json({ error: "Abonado no encontrado" });
    res.json({ mensaje: "Abonado eliminado" });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/abonados/meta/sectores  -> lista de sectores para filtros
 */
export async function listSectores(req, res, next) {
  try {
    const [rows] = await pool.query(
      `SELECT DISTINCT sector FROM abonados WHERE sector IS NOT NULL AND sector <> '' ORDER BY sector`,
    );
    res.json(rows.map((r) => r.sector));
  } catch (err) {
    next(err);
  }
}
