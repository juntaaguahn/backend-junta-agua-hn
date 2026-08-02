import { Router } from "express";
import { chatAbonado, chatInterno } from "../controllers/chatController.js";
import { authRequired, roleRequired } from "../middleware/auth.js";
import { rateLimiter } from "../middleware/rateLimit.js";
import { AI_CONFIG } from "../config/ai.js";

const router = Router();

router.post(
  "/interno",
  authRequired,
  roleRequired("admin", "cajero", "lecturador"),
  rateLimiter({
    windowMs: AI_CONFIG.rateLimitWindowMs,
    max: AI_CONFIG.rateLimitMax,
    keyFn: (req) => `interno:${req.user?.id || req.ip}`,
  }),
  chatInterno,
);

// Público: sin autenticación. Alcance limitado a info general de abonados.
router.post(
  "/abonado",
  rateLimiter({
    windowMs: AI_CONFIG.rateLimitWindowMs,
    max: AI_CONFIG.rateLimitMax,
    keyFn: (req) => `abonado:${req.ip}`,
  }),
  chatAbonado,
);

export default router;
