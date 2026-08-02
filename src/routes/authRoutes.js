import { Router } from "express";
import {
  login,
  refresh,
  logout,
  me,
  changePassword,
} from "../controllers/authController.js";
import { authRequired } from "../middleware/auth.js";
import { rateLimiter } from "../middleware/rateLimit.js";

const router = Router();

// Público (con rate limit para mitigar fuerza bruta: máx 5 intentos por IP / 15 min)
const loginLimiter = rateLimiter({ windowMs: 15 * 60 * 1000, max: 5 });
router.post("/login", loginLimiter, login);
router.post("/refresh", refresh);
router.post("/logout", logout);

// Autenticado
router.get("/me", authRequired, me);
router.put("/password", authRequired, changePassword);

export default router;
