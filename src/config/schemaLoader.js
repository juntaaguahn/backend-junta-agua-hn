import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import pool from "./db.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Ejecuta el esquema SQL para crear las tablas si no existen.
 * Se ejecuta automáticamente al arrancar el servidor.
 */
export async function initDatabase() {
  try {
    const sqlPath = path.join(__dirname, "..", "models", "schema.sql");
    const sql = fs.readFileSync(sqlPath, "utf8");

    // mysql2 no permite múltiples sentencias en query() por defecto.
    // Se quitan primero las líneas de comentario para que nunca se fusionen
    // con una sentencia real, y luego se divide por ';'.
    const statements = sql
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith("--"))
      .join("\n")
      .split(";")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    for (const stmt of statements) {
      try {
        await pool.query(stmt);
      } catch (err) {
        // Ignorar errores por columnas existentes en ALTER TABLE y CREATE TABLE
        const msg = err.message || "";
        const ignorePatterns = [
          "Duplicate column",
          "Duplicate column name",
          "already exists",
        ];
        if (ignorePatterns.some((p) => msg.includes(p))) continue;
        throw err;
      }
    }
    console.log("✅ Esquema de base de datos verificado/creado");
  } catch (error) {
    console.error("❌ Error inicializando el esquema:", error.message);
    throw error;
  }
}
