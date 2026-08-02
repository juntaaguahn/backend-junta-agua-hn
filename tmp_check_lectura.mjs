import pool from "./src/config/db.js";

const [rows] = await pool.query(
  `SELECT l.id, l.periodo, l.lectura_anterior, l.lectura_actual, l.consumo_m3, l.fecha_lectura, l.factura_id, a.codigo, a.nombre
   FROM lecturas l
   JOIN abonados a ON a.id = l.abonado_id
   WHERE a.codigo = '11128'
   ORDER BY l.id DESC
   LIMIT 5`,
);
console.log(JSON.stringify(rows, null, 2));
await pool.end();
