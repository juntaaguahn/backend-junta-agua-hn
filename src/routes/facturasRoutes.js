import { Router } from "express";
import {
  listFacturas,
  getFactura,
  createFactura,
  generarFacturasMasivas,
  facturarLecturas,
  updateFactura,
  deleteFactura,
  facturaPDF,
} from "../controllers/facturasController.js";
import { enviarFacturaCorreo } from "../controllers/mailController.js";
import { authRequired } from "../middleware/auth.js";

const router = Router();
router.use(authRequired);

router.get("/", listFacturas);
router.get("/:id", getFactura);
router.get("/:id/pdf", facturaPDF);
router.post("/", createFactura);
router.post("/generar-masiva", generarFacturasMasivas);
router.post("/facturar-lecturas", facturarLecturas);
router.post("/:id/enviar-correo", enviarFacturaCorreo);
router.put("/:id", updateFactura);
router.delete("/:id", deleteFactura);

export default router;
