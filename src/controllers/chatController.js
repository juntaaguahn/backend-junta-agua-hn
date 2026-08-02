import {
  AI_CONFIG,
  SYSTEM_PROMPT_ABONADO,
  SYSTEM_PROMPT_INTERNO,
} from "../config/ai.js";
import {
  buildContextoAbonado,
  buildContextoAbonadoObj,
  buildContextoInterno,
  buildContextoInternoObj,
  callOpenAI,
  logConversacion,
  respuestaSimulada,
  respuestaSimuladaAbonado,
} from "../services/chat.service.js";

/** Normaliza y recorta el historial enviado por el cliente. */
function normalizarMensajes(mensajes) {
  if (!Array.isArray(mensajes) || mensajes.length === 0) return null;
  const recortados = mensajes
    .slice(-AI_CONFIG.maxHistoryMessages)
    .map((m) => ({
      role: m.rol === "asistente" ? "assistant" : "user",
      content: String(m.contenido || "").slice(0, AI_CONFIG.maxMessageLength),
    }))
    .filter((m) => m.content.length > 0);
  return recortados.length ? recortados : null;
}

/**
 * POST /api/chat/interno
 * Chat del personal (admin, cajero, lecturador). Requiere autenticación y rol.
 * Body: { mensajes: [{ rol: 'usuario'|'asistente', contenido: string }] }
 */
export async function chatInterno(req, res, next) {
  try {
    const { mensajes } = req.body;
    const recortados = normalizarMensajes(mensajes);
    if (!recortados) {
      return res.status(400).json({ error: "Mensaje vacío o inválido" });
    }

    // Modo simulación (sandbox): sin API key responde con plantillas.
    if (!AI_CONFIG.apiKey) {
      const contexto = await buildContextoInternoObj();
      const respuesta = respuestaSimulada(recortados, contexto);

      const ultimoUsuario =
        [...recortados].reverse().find((m) => m.role === "user")?.content ?? "";
      void logConversacion({
        usuarioId: req.user?.id,
        rol: req.user?.rol,
        tipo: "interno",
        prompt: ultimoUsuario,
        respuesta,
        modelo: "simulacion",
      });

      return res.json({ respuesta, simulado: true });
    }

    const contexto = await buildContextoInterno();
    const system = `${SYSTEM_PROMPT_INTERNO}\n\n<contexto>\n${contexto}\n</contexto>`;

    const respuesta = await callOpenAI({ system, messages: recortados });

    const ultimoUsuario =
      [...recortados].reverse().find((m) => m.role === "user")?.content ?? "";

    void logConversacion({
      usuarioId: req.user?.id,
      rol: req.user?.rol,
      tipo: "interno",
      prompt: ultimoUsuario,
      respuesta,
      modelo: AI_CONFIG.model,
    });

    res.json({ respuesta });
  } catch (err) {
    if (err.status === 429) {
      return res.status(502).json({
        error:
          "El servicio de IA está saturado. Intenta de nuevo en un momento.",
      });
    }
    next(err);
  }
}

/**
 * POST /api/chat/abonado
 * Chat público para abonados. Alcance limitado: solo información general.
 * Nunca expone datos de abonados específicos.
 */
export async function chatAbonado(req, res, next) {
  try {
    const { mensajes } = req.body;
    const recortados = normalizarMensajes(mensajes);
    if (!recortados) {
      return res.status(400).json({ error: "Mensaje vacío o inválido" });
    }

    if (!AI_CONFIG.apiKey) {
      const contexto = await buildContextoAbonadoObj();
      const respuesta = respuestaSimuladaAbonado(recortados, contexto);

      const ultimoUsuario =
        [...recortados].reverse().find((m) => m.role === "user")?.content ?? "";
      void logConversacion({
        usuarioId: null,
        rol: null,
        tipo: "abonado",
        prompt: ultimoUsuario,
        respuesta,
        modelo: "simulacion",
      });

      return res.json({ respuesta, simulado: true });
    }

    const contexto = await buildContextoAbonado();
    const system = `${SYSTEM_PROMPT_ABONADO}\n\n<contexto>\n${contexto}\n</contexto>`;

    const respuesta = await callOpenAI({ system, messages: recortados });

    const ultimoUsuario =
      [...recortados].reverse().find((m) => m.role === "user")?.content ?? "";
    void logConversacion({
      usuarioId: null,
      rol: null,
      tipo: "abonado",
      prompt: ultimoUsuario,
      respuesta,
      modelo: AI_CONFIG.model,
    });

    res.json({ respuesta });
  } catch (err) {
    if (err.status === 429) {
      return res.status(502).json({
        error:
          "El servicio de IA está saturado. Intenta de nuevo en un momento.",
      });
    }
    next(err);
  }
}
