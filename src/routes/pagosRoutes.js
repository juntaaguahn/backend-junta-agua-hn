import { Router } from "express";
import {
  listPagos,
  getPago,
  createPago,
  deletePago,
} from "../controllers/pagosController.js";
import { authRequired } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";

const router = Router();
router.use(authRequired);

router.get("/", listPagos);
router.get("/:id", getPago);
router.post(
  "/",
  validate({
    factura_id: { type: "number", gt: 0 },
    abonado_id: { type: "number", required: true, gt: 0 },
    monto: { type: "number", required: true, gt: 0 },
    efectivo_recibido: { type: "number", gte: 0 },
    cambio: { type: "number", gte: 0 },
    fecha_pago: { type: "string", required: true, min: 8, max: 10 },
    metodo: { enum: ["efectivo", "transferencia", "cheque", "tarjeta"] },
    concepto: { type: "string", max: 120 },
    comprobante: { type: "string", max: 60 },
  }),
  createPago,
);
router.delete("/:id", deletePago);

export default router;
