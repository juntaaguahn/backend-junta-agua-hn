import { Router } from "express";
import {
  listUsuariosPeriodo,
  createUsuarioPeriodo,
  deleteUsuarioPeriodo,
} from "../controllers/usuariosPeriodoController.js";
import { authRequired, roleRequired } from "../middleware/auth.js";

const router = Router();
router.use(authRequired, roleRequired("admin"));

router.get("/", listUsuariosPeriodo);
router.post("/", createUsuarioPeriodo);
router.delete("/:id", deleteUsuarioPeriodo);

export default router;
