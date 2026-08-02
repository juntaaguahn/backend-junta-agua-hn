import { Router } from "express";
import {
  listOrdenes,
  getOrden,
  createOrden,
  ejecutarOrden,
  deleteOrden,
} from "../controllers/ordenesController.js";
import { authRequired } from "../middleware/auth.js";

const router = Router();
router.use(authRequired);

router.get("/", listOrdenes);
router.get("/:id", getOrden);
router.post("/", createOrden);
router.put("/:id/ejecutar", ejecutarOrden);
router.delete("/:id", deleteOrden);

export default router;
