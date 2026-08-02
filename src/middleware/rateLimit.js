/**
 * Rate limiting simple en memoria.
 * Evita abuso y costos elevados en endpoints de IA.
 */
const hits = new Map();

// Limpieza periódica para no acumular memoria (unref para no mantener vivo el proceso)
setInterval(
  () => {
    const now = Date.now();
    for (const [key, entry] of hits) {
      if (entry.resetAt <= now) hits.delete(key);
    }
  },
  5 * 60 * 1000,
).unref?.();

/**
 * Factory de middleware de rate limit.
 * @param {object} opts - { windowMs, max, keyFn }
 * keyFn: función que recibe req y devuelve la clave (por defecto req.ip).
 */
export function rateLimiter({ windowMs = 60000, max = 15, keyFn } = {}) {
  return (req, res, next) => {
    const key = keyFn ? keyFn(req) : req.ip || "unknown";
    const now = Date.now();
    const entry = hits.get(key) || { count: 0, resetAt: now + windowMs };

    if (entry.resetAt <= now) {
      entry.count = 0;
      entry.resetAt = now + windowMs;
    }

    entry.count += 1;
    hits.set(key, entry);

    if (entry.count > max) {
      return res.status(429).json({
        error: "Demasiadas peticiones. Intenta de nuevo en un momento.",
      });
    }
    next();
  };
}
