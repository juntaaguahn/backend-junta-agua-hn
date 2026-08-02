import { Router } from "express";
import {
  listUsuarios,
  getUsuario,
  createUsuario,
  updateUsuario,
  deleteUsuario,
} from "../controllers/usuariosController.js";
import { authRequired, roleRequired } from "../middleware/auth.js";
import { validate, emailPattern } from "../middleware/validate.js";

const router = Router();

router.use(authRequired, roleRequired("admin"));

router.get("/", listUsuarios);
router.get("/:id", getUsuario);
router.post(
  "/",
  validate({
    nombre: { type: "string", required: true, min: 2, max: 120 },
    username: { type: "string", required: true, min: 3, max: 60 },
    password: { type: "string", required: true, min: 8, max: 100 },
    email: { pattern: emailPattern, max: 120 },
    rol: { enum: ["admin", "cajero", "lecturador"] },
    estado: { enum: ["activo", "inactivo"] },
  }),
  createUsuario,
);
router.put(
  "/:id",
  validate({
    nombre: { type: "string", min: 2, max: 120 },
    username: { type: "string", min: 3, max: 60 },
    password: { type: "string", min: 8, max: 100 },
    email: { pattern: emailPattern, max: 120 },
    rol: { enum: ["admin", "cajero", "lecturador"] },
    estado: { enum: ["activo", "inactivo"] },
  }),
  updateUsuario,
);
router.delete("/:id", deleteUsuario);

export default router;
