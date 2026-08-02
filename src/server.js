import express from "express";
import cors from "cors";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import "./config/env.js";

import bcrypt from "bcryptjs";
import { testConnection } from "./config/db.js";
import { initDatabase } from "./config/schemaLoader.js";
import { errorHandler } from "./middleware/errorHandler.js";

import authRoutes from "./routes/authRoutes.js";
import usuariosRoutes from "./routes/usuariosRoutes.js";
import abonadosRoutes from "./routes/abonadosRoutes.js";
import tarifasRoutes from "./routes/tarifasRoutes.js";
import lecturasRoutes from "./routes/lecturasRoutes.js";
import facturasRoutes from "./routes/facturasRoutes.js";
import pagosRoutes from "./routes/pagosRoutes.js";
import cajaRoutes from "./routes/cajaRoutes.js";
import ordenesRoutes from "./routes/ordenesRoutes.js";
import dashboardRoutes from "./routes/dashboardRoutes.js";
import reportesRoutes from "./routes/reportesRoutes.js";
import todopagoRoutes from "./routes/todopagoRoutes.js";
import tegresosRoutes from "./routes/tegresosRoutes.js";
import sectoresRoutes from "./routes/sectoresRoutes.js";
import parametrosRoutes from "./routes/parametrosRoutes.js";
import periodosRoutes from "./routes/periodosRoutes.js";
import usuariosPeriodoRoutes from "./routes/usuariosPeriodoRoutes.js";
import chatRoutes from "./routes/chatRoutes.js";

const app = express();
const PORT = process.env.PORT || 4000;

// ===== Middlewares globales =====
// En producción se exige una lista explícita de orígenes; nunca "*".
const isProd = process.env.NODE_ENV === "production";
const rawCors = process.env.CORS_ORIGIN;
if (isProd && !rawCors) {
  console.error(
    "❌ En producción, CORS_ORIGIN debe ser una lista explícita de dominios.",
  );
  process.exit(1);
}
const corsOrigins = (rawCors || "*")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);
if (isProd && corsOrigins.includes("*")) {
  console.error(
    "❌ En producción, CORS_ORIGIN no puede ser '*'. Define los dominios permitidos.",
  );
  process.exit(1);
}
// Con `credentials: true` el navegador exige un origin explícito (nunca "*"),
// así que se refleja el Origin de la petición cuando está permitido (lista o "*").
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (corsOrigins.includes("*") || corsOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
  }),
);
// Cabeceras de seguridad (FASE 4): X-Frame-Options, X-Content-Type-Options,
// Referrer-Policy, HSTS (solo HTTPS). El CSP lo gestiona el frontend (SPA),
// no la API JSON, así que se desactiva aquí.
app.disable("x-powered-by");
app.use(
  helmet({
    contentSecurityPolicy: false,
  }),
);
app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
if (process.env.NODE_ENV !== "production") {
  app.use(morgan("dev"));
}

// ===== Healthcheck =====
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// ===== Rutas de la API =====
app.use("/api/auth", authRoutes);
app.use("/api/usuarios", usuariosRoutes);
app.use("/api/abonados", abonadosRoutes);
app.use("/api/tarifas", tarifasRoutes);
app.use("/api/lecturas", lecturasRoutes);
app.use("/api/facturas", facturasRoutes);
app.use("/api/pagos", pagosRoutes);
app.use("/api/caja", cajaRoutes);
app.use("/api/ordenes", ordenesRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/reportes", reportesRoutes);
app.use("/api/todopago", todopagoRoutes);
app.use("/api/tegresos", tegresosRoutes);
app.use("/api/sectores", sectoresRoutes);
app.use("/api/parametros", parametrosRoutes);
app.use("/api/periodos", periodosRoutes);
app.use("/api/usuarios-periodo", usuariosPeriodoRoutes);
app.use("/api/chat", chatRoutes);

// ===== Manejo de errores =====
app.use((req, res) => {
  res.status(404).json({ error: "Ruta no encontrada" });
});
app.use(errorHandler);

// ===== Arranque =====
async function start() {
  try {
    await testConnection();
    await initDatabase();
    app.listen(PORT, () => {
      console.log(`\n🚀 Backend corriendo en http://localhost:${PORT}`);
      console.log(`📡 API disponible en http://localhost:${PORT}/api\n`);
    });
  } catch (err) {
    console.error(
      "\n💥 No se pudo iniciar el servidor. Verifica MySQL y el .env\n",
    );
    process.exit(1);
  }
}

start();

export default app;
