import { Router } from "express";
import {
  listLecturas,
  getLectura,
  createLectura,
  updateLectura,
  deleteLectura,
} from "../controllers/lecturasController.js";
import { authRequired } from "../middleware/auth.js";
import { validate, periodoPattern } from "../middleware/validate.js";

const router = Router();
router.use(authRequired);

router.get("/", listLecturas);
router.get("/:id", getLectura);
router.post(
  "/",
  validate({
    abonado_id: { type: "number", required: true, gt: 0 },
    periodo: { type: "string", required: true, pattern: periodoPattern },
    lectura_actual: { type: "number", required: true, gte: 0 },
    fecha_lectura: { type: "string", max: 10 },
    observacion: { type: "string", max: 255 },
  }),
  createLectura,
);
router.put(
  "/:id",
  validate({
    periodo: { type: "string", pattern: periodoPattern },
    lectura_actual: { type: "number", gte: 0 },
    fecha_lectura: { type: "string", max: 10 },
    observacion: { type: "string", max: 255 },
  }),
  updateLectura,
);
router.delete("/:id", deleteLectura);

export default router;
