import { Router } from "express";
import {
  listPeriodos,
  getPeriodo,
  createPeriodo,
  updatePeriodo,
  deletePeriodo,
} from "../controllers/periodosController.js";
import { authRequired, roleRequired } from "../middleware/auth.js";

const router = Router();
router.use(authRequired);

// Lecturas: disponibles para cualquier rol autenticado
router.get("/", listPeriodos);
router.get("/:id", getPeriodo);

// Escrituras: solo admin (doble validación frontend + backend)
router.use(roleRequired("admin"));
router.post("/", createPeriodo);
router.put("/:id", updatePeriodo);
router.delete("/:id", deletePeriodo);

export default router;
