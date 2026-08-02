import { Router } from "express";
import {
  listAbonados,
  getAbonado,
  createAbonado,
  updateAbonado,
  deleteAbonado,
  listSectores,
} from "../controllers/abonadosController.js";
import { authRequired } from "../middleware/auth.js";
import { validate, emailPattern } from "../middleware/validate.js";

const router = Router();

router.use(authRequired);

// Rutas específicas antes que las paramétricas
router.get("/meta/sectores", listSectores);

router.get("/", listAbonados);
router.get("/:id", getAbonado);
router.post(
  "/",
  validate({
    codigo: { type: "string", required: true, min: 1, max: 30 },
    nombre: { type: "string", required: true, min: 2, max: 150 },
    cedula: { type: "string", max: 20 },
    email: { pattern: emailPattern, max: 120 },
    direccion: { type: "string", max: 200 },
    sector: { type: "string", max: 80 },
    telefono: { type: "string", max: 30 },
    medidor_numero: { type: "string", max: 40 },
    tarifaId: { type: "number", gt: 0 },
    estado: { enum: ["activo", "suspendido", "cortado"] },
  }),
  createAbonado,
);
router.put(
  "/:id",
  validate({
    codigo: { type: "string", min: 1, max: 30 },
    nombre: { type: "string", min: 2, max: 150 },
    cedula: { type: "string", max: 20 },
    email: { pattern: emailPattern, max: 120 },
    direccion: { type: "string", max: 200 },
    sector: { type: "string", max: 80 },
    telefono: { type: "string", max: 30 },
    medidor_numero: { type: "string", max: 40 },
    tarifaId: { type: "number", gt: 0 },
    estado: { enum: ["activo", "suspendido", "cortado"] },
  }),
  updateAbonado,
);
router.delete("/:id", deleteAbonado);

export default router;
