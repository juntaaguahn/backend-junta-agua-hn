import { Router } from "express";
import {
  listTegresos,
  getTegreso,
  createTegreso,
  updateTegreso,
  deleteTegreso,
} from "../controllers/tegresosController.js";
import { authRequired, roleRequired } from "../middleware/auth.js";

const router = Router();
router.use(authRequired);

// Lecturas: disponibles para cualquier rol autenticado (ej. registro de egresos)
router.get("/", listTegresos);
router.get("/:id", getTegreso);

// Escrituras: solo admin (doble validación frontend + backend)
router.use(roleRequired("admin"));
router.post("/", createTegreso);
router.put("/:id", updateTegreso);
router.delete("/:id", deleteTegreso);

export default router;
