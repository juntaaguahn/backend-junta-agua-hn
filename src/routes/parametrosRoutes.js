import { Router } from "express";
import {
  listParametros,
  getParametro,
  createParametro,
  updateParametro,
  deleteParametro,
} from "../controllers/parametrosController.js";
import { authRequired, roleRequired } from "../middleware/auth.js";

const router = Router();

router.get("/", listParametros);
router.get("/:id", getParametro);

router.use(authRequired, roleRequired("admin"));

router.post("/", createParametro);
router.put("/:id", updateParametro);
router.delete("/:id", deleteParametro);

export default router;
