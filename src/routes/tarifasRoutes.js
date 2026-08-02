import { Router } from "express";
import {
  listTarifas,
  getTarifa,
  createTarifa,
  updateTarifa,
  deleteTarifa,
} from "../controllers/tarifasController.js";
import { authRequired, roleRequired } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";

const router = Router();
router.use(authRequired);

// Lecturas: disponibles para cualquier rol autenticado (ej. selector en abonado-form)
router.get("/", listTarifas);
router.get("/:id", getTarifa);

// Escrituras: solo admin (doble validación frontend + backend)
router.use(roleRequired("admin"));
router.post(
  "/",
  validate({
    concepto: { type: "string", required: true, min: 1, max: 40 },
    descripcion: { type: "string", max: 120 },
    valor: { type: "number", required: true, gte: 0 },
    unidad: { type: "string", max: 20 },
    estado: { enum: ["activo", "inactivo"] },
  }),
  createTarifa,
);
router.put(
  "/:id",
  validate({
    concepto: { type: "string", min: 1, max: 40 },
    descripcion: { type: "string", max: 120 },
    valor: { type: "number", gte: 0 },
    unidad: { type: "string", max: 20 },
    estado: { enum: ["activo", "inactivo"] },
  }),
  updateTarifa,
);
router.delete("/:id", deleteTarifa);

export default router;
