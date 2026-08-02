import mysql from "mysql2/promise";
import "./env.js";

// No debe existir contraseña por defecto en el código: se exige DB_PASSWORD
// (vía .env o variable de entorno real como mysql_password con dotenv-expand).
const DB_PASSWORD = process.env.DB_PASSWORD;
if (!DB_PASSWORD) {
  throw new Error(
    "DB_PASSWORD no está definida. Configúrala en .env o crea la variable de entorno " +
      '(setx mysql_password "tuClave") antes de iniciar el backend.',
  );
}

// Pool de conexiones a MySQL
const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  port: process.env.DB_PORT || 3306,
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || "junta_agua",
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  decimalNumbers: true,
});

// Verifica la conexión al arrancar
export async function testConnection() {
  try {
    const conn = await pool.getConnection();
    console.log("✅ Conexión a MySQL establecida correctamente");
    conn.release();
  } catch (error) {
    console.error("❌ Error conectando a MySQL:", error.message);
    throw error;
  }
}

export default pool;
