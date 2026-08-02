import { Router } from "express";
import {
  listSectores,
  getSector,
  createSector,
  updateSector,
  deleteSector,
} from "../controllers/sectoresController.js";
import { authRequired, roleRequired } from "../middleware/auth.js";

const router = Router();
router.use(authRequired);

// Lecturas: disponibles para cualquier rol autenticado
router.get("/", listSectores);
router.get("/:id", getSector);

// Escrituras: solo admin (doble validación frontend + backend)
router.use(roleRequired("admin"));
router.post("/", createSector);
router.put("/:id", updateSector);
router.delete("/:id", deleteSector);

export default router;
