import pool from "../config/db.js";
import { AI_CONFIG } from "../config/ai.js";

const OPENAI_URL = "https://api.openai.com/v1/chat/completions";

/**
 * Llama al modelo de OpenAI con el system prompt y el historial dado.
 * Devuelve el texto de la respuesta.
 */
export async function callOpenAI({ system, messages }) {
  const response = await fetch(OPENAI_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${AI_CONFIG.apiKey}`,
    },
    body: JSON.stringify({
      model: AI_CONFIG.model,
      messages: [{ role: "system", content: system }, ...messages],
      max_tokens: AI_CONFIG.maxTokens,
      temperature: 0.4,
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    const err = new Error(`OpenAI error ${response.status}: ${text}`);
    err.status = response.status;
    throw err;
  }

  const data = await response.json();
  return data.choices?.[0]?.message?.content?.trim() ?? "";
}

/**
 * Trae datos reales desde la base de datos como objeto estructurado.
 * El modelo y el modo simulación usan estos datos; nunca acceden directo a la BD.
 */
export async function buildContextoInternoObj() {
  const ctx = {
    periodo: null,
    tarifas: [],
    saldoCaja: null,
    conteos: {
      abonadosActivos: 0,
      facturasPendientes: 0,
      ordenesPendientes: 0,
      morosidadMonto: 0,
    },
    params: {},
  };
  try {
    const [periodo] = await pool.query(
      "SELECT anio, periodo FROM tperiodo WHERE status = 'A' LIMIT 1",
    );
    if (periodo[0]) ctx.periodo = `${periodo[0].anio}-${periodo[0].periodo}`;

    const [tarifas] = await pool.query(
      "SELECT concepto, valor, unidad FROM tarifas WHERE estado = 'activo'",
    );
    ctx.tarifas = tarifas;

    const [saldoCaja] = await pool.query(
      `SELECT
        COALESCE(SUM(CASE WHEN tipo = 'ingreso' THEN monto ELSE 0 END), 0) AS ingresos,
        COALESCE(SUM(CASE WHEN tipo = 'egreso' THEN monto ELSE 0 END), 0) AS egresos
       FROM caja`,
    );
    ctx.saldoCaja =
      Number(saldoCaja[0].ingresos) - Number(saldoCaja[0].egresos);

    const [conteos] = await pool.query(
      `SELECT
        (SELECT COUNT(*) FROM abonados WHERE estado = 'activo') AS abonadosActivos,
        (SELECT COUNT(*) FROM facturas WHERE estado = 'pendiente') AS facturasPendientes,
        (SELECT COUNT(*) FROM ordenes_corte WHERE estado = 'pendiente') AS ordenesPendientes,
        (SELECT COALESCE(SUM(total), 0) FROM facturas WHERE estado = 'vencida') AS morosidadMonto`,
    );
    ctx.conteos = {
      abonadosActivos: Number(conteos[0].abonadosActivos),
      facturasPendientes: Number(conteos[0].facturasPendientes),
      ordenesPendientes: Number(conteos[0].ordenesPendientes),
      morosidadMonto: Number(conteos[0].morosidadMonto),
    };

    const [params] = await pool.query(
      "SELECT key_param, value_param FROM tparametros WHERE status = 'Y' AND key_param IN ('nombre_empresa','telefono','direccion')",
    );
    for (const p of params) ctx.params[p.key_param] = p.value_param;
  } catch (err) {
    console.error("⚠️ No se pudo armar el contexto del chat:", err.message);
  }
  return ctx;
}

/**
 * Versión en texto plano del contexto, para pasarlo al modelo de OpenAI.
 */
export async function buildContextoInterno() {
  const ctx = await buildContextoInternoObj();
  const lines = [];
  if (ctx.periodo) lines.push(`Período activo: ${ctx.periodo}`);
  if (ctx.tarifas.length) {
    lines.push(
      `Tarifas activas: ${ctx.tarifas
        .map(
          (t) =>
            `${t.concepto} (${Number(t.valor).toFixed(2)}${t.unidad ? ` ${t.unidad}` : ""})`,
        )
        .join(", ")}`,
    );
  }
  if (ctx.saldoCaja != null)
    lines.push(`Saldo de caja total: ${ctx.saldoCaja.toFixed(2)}`);
  lines.push(
    `Abonados activos: ${ctx.conteos.abonadosActivos}, facturas pendientes: ${ctx.conteos.facturasPendientes}, órdenes de corte pendientes: ${ctx.conteos.ordenesPendientes}, morosidad acumulada: ${ctx.conteos.morosidadMonto.toFixed(2)}`,
  );
  if (ctx.params.nombre_empresa)
    lines.push(`Nombre de la empresa: ${ctx.params.nombre_empresa}`);
  return lines.join("\n");
}

/**
 * Modo simulación (sandbox): responde con plantillas según palabras clave,
 * usando datos reales del contexto. Se usa cuando no hay OPENAI_API_KEY.
 */
export function respuestaSimulada(mensajes, ctx) {
  const ultimo =
    [...mensajes].reverse().find((m) => m.role === "user")?.content ?? "";
  const q = ultimo.toLowerCase();

  const nota =
    "\n\n*Modo simulación: configura OPENAI_API_KEY en el servidor para respuestas reales.*";

  if (/(hola|buenas|saludos|hey|qué tal|que tal)/.test(q)) {
    return (
      "¡Hola! Soy el asistente interno de la junta de agua. Puedo orientarte sobre cómo " +
      "registrar pagos, tomar lecturas, generar reportes, consultar períodos, tarifas y más. " +
      "¿Qué necesitas?" +
      nota
    );
  }

  if (/(cobr|pago|pagar|factura)/.test(q)) {
    const periodo = ctx.periodo ? ` (período activo: ${ctx.periodo})` : "";
    return (
      `Para registrar un pago:\n` +
      `1. Ve al menú "Pagos" → "Nuevo pago".\n` +
      `2. Busca al abonado o la factura pendiente.\n` +
      `3. Ingresa el monto y el método (efectivo, transferencia, cheque o tarjeta). En efectivo, registra lo recibido y el sistema calcula el cambio.\n` +
      `4. Guarda: la factura queda "pagada" y se crea el movimiento de caja.\n\n` +
      `Tip: usa el "Cobro Rápido" (⚡) en el menú para cobrar una factura pendiente al instante${periodo}.` +
      nota
    );
  }

  if (/(lectura|medidor|consumo)/.test(q)) {
    return (
      `Para registrar lecturas:\n` +
      `1. Ve al menú "Lecturas" → "Nueva lectura".\n` +
      `2. Selecciona el abonado y el período de trabajo.\n` +
      `3. Ingresa la lectura actual del medidor; el sistema calcula el consumo (m³) con la lectura anterior.\n` +
      `4. Guarda; luego la facturación usa ese consumo para generar la factura del período.` +
      nota
    );
  }

  if (/(reporte|recaudo|morosidad|resumen)/.test(q)) {
    return (
      `Para generar reportes:\n` +
      `1. Menú "Reportes":\n` +
      `   - Resumen Financiero: facturado, pagado y mora del período.\n` +
      `   - Facturado (Recaudo): detalle de cobros con filtros por fecha.\n` +
      `   - Morosidad: abonados con facturas vencidas.\n` +
      `2. Filtra por rango de fechas o sector y exporta/imprime según necesites.` +
      nota
    );
  }

  if (/(tarifa|precio|costo)/.test(q)) {
    const tars = ctx.tarifas.length
      ? ctx.tarifas
          .map(
            (t) =>
              `- ${t.concepto}: L ${Number(t.valor).toFixed(2)}${t.unidad ? ` ${t.unidad}` : ""}`,
          )
          .join("\n")
      : "- (no hay tarifas activas registradas)";
    return (
      `Tarifas activas actuales:\n${tars}\n\n` +
      `Puedes administrarlas en "Configuración" → "Tarifas".` +
      nota
    );
  }

  if (/(período|periodo|períodos|periodos)/.test(q)) {
    const p = ctx.periodo ? ctx.periodo : "no hay un período activo definido";
    return (
      `El período de trabajo activo es: ${p}.\n\n` +
      `Lo gestionas en "Configuración" → "Períodos", y la asignación por usuario en "Períodos por Usuario".` +
      nota
    );
  }

  if (/(caja|ingreso|egreso|gasto)/.test(q)) {
    const saldo =
      ctx.saldoCaja != null ? `L ${ctx.saldoCaja.toFixed(2)}` : "no disponible";
    return (
      `El saldo actual de caja es: ${saldo}.\n\n` +
      `En el módulo "Caja" puedes filtrar por fecha/tipo, ver el resumen y registrar egresos con el botón "Registrar egreso".` +
      nota
    );
  }

  if (/(corte|orden de corte|suspender)/.test(q)) {
    const pend = ctx.conteos.ordenesPendientes ?? 0;
    return (
      `Tienes ${pend} órdenes de corte pendientes.\n\n` +
      `En "Órdenes Corte" puedes crear una orden desde una factura vencida y marcarla como ejecutada cuando se realice el corte.` +
      nota
    );
  }

  if (/(abonado|cliente|usuario nuevo|registrar abonado)/.test(q)) {
    return (
      `Para gestionar abonados:\n` +
      `1. Menú "Abonados" → listado con búsqueda por código, nombre o sector.\n` +
      `2. "Nuevo abonado": captura código, nombre, cédula, dirección, sector, teléfono y medidor.\n` +
      `3. Desde el detalle puedes ver sus facturas, pagos y generar cobros.` +
      nota
    );
  }

  if (/(anular|reversar|revertir)/.test(q)) {
    return (
      `Para anular un pago:\n` +
      `1. Ve al listado de "Pagos", busca el pago y presiona "Anular".\n` +
      `2. Confirma la anulación: la factura vuelve a "pendiente", se elimina el movimiento de caja del pago y la transacción TodoPago se marca como revertida.` +
      nota
    );
  }

  return (
    `Soy el asistente interno y por ahora estoy en modo simulación. ` +
    `Puedo orientarte sobre pagos, cobro rápido, lecturas, reportes, tarifas, períodos, caja, órdenes de corte y abonados. ` +
    `Prueba preguntando, por ejemplo, "¿cómo registro un pago?"` +
    nota
  );
}

/**
 * Contexto para abonados: SOLO información general (tarifas, contacto, horario).
 * Nunca incluye datos de abonados, facturas ni movimientos.
 */
export async function buildContextoAbonadoObj() {
  const ctx = { tarifas: [], params: {} };
  try {
    const [tarifas] = await pool.query(
      "SELECT concepto, valor, unidad FROM tarifas WHERE estado = 'activo'",
    );
    ctx.tarifas = tarifas;

    const [params] = await pool.query(
      "SELECT key_param, value_param FROM tparametros WHERE status = 'Y' AND key_param IN ('nombre_empresa','telefono','direccion','horario')",
    );
    for (const p of params) ctx.params[p.key_param] = p.value_param;
  } catch (err) {
    console.error(
      "⚠️ No se pudo armar el contexto del chat de abonados:",
      err.message,
    );
  }
  return ctx;
}

export async function buildContextoAbonado() {
  const ctx = await buildContextoAbonadoObj();
  const lines = [];
  if (ctx.params.nombre_empresa)
    lines.push(`Nombre de la empresa: ${ctx.params.nombre_empresa}`);
  if (ctx.tarifas.length) {
    lines.push(
      `Tarifas vigentes: ${ctx.tarifas
        .map(
          (t) =>
            `${t.concepto} (${Number(t.valor).toFixed(2)}${t.unidad ? ` ${t.unidad}` : ""})`,
        )
        .join(", ")}`,
    );
  }
  if (ctx.params.telefono) lines.push(`Teléfono: ${ctx.params.telefono}`);
  if (ctx.params.direccion) lines.push(`Dirección: ${ctx.params.direccion}`);
  if (ctx.params.horario)
    lines.push(`Horario de atención: ${ctx.params.horario}`);
  return lines.join("\n");
}

/**
 * Modo simulación para abonados: SOLO responde preguntas frecuentes de su
 * alcance (pago de factura, tarifas, órdenes de corte y horarios), con
 * protección estricta de datos de terceros.
 */
export function respuestaSimuladaAbonado(mensajes, ctx) {
  const ultimo =
    [...mensajes].reverse().find((m) => m.role === "user")?.content ?? "";
  const q = ultimo.toLowerCase();

  const nota =
    "\n\n*Modo simulación: configura OPENAI_API_KEY en el servidor para respuestas reales.*";
  const tel = ctx.params.telefono ? ` Tel: ${ctx.params.telefono}.` : "";
  const hor = ctx.params.horario ? ` Horario: ${ctx.params.horario}.` : "";

  // Protección: nunca revelar datos de abonados específicos
  if (
    /(saldo de|deuda de|factura de |consumo de |cuánto debe|cuanto debe|dame los datos|dato de |otro abonado|otra persona|información de .*abonado|informacion de .*abonado)/.test(
      q,
    )
  ) {
    return (
      `Por seguridad no puedo consultar ni compartir por este chat información de cuentas o abonados específicos. ` +
      `Para datos de tu cuenta, acércate a la oficina con tu documento.${tel}${hor}` +
      nota
    );
  }

  if (/(hola|buenas|saludos|hey|qué tal|que tal)/.test(q)) {
    return (
      `¡Hola! Soy el asistente de la junta de agua. Puedo ayudarte con pago de facturas, tarifas, órdenes de corte y horarios de atención. ¿En qué te ayudo?` +
      nota
    );
  }

  if (/(pagar|pago|factura)/.test(q)) {
    return (
      `Para pagar tu factura:\n` +
      `1. Puedes pagar en nuestra oficina en efectivo, con tarjeta o cheque.\n` +
      `2. Si recibiste el "Link de pago" (TodoPago), puedes pagar en línea desde tu celular o computadora.\n` +
      `3. Revisa la fecha de vencimiento para evitar recargos por mora.\n\n${tel}${hor}` +
      nota
    );
  }

  if (/(tarifa|precio|costo|cuánto cuesta|cuanto cuesta|cobra)/.test(q)) {
    const tars = ctx.tarifas.length
      ? ctx.tarifas
          .map(
            (t) =>
              `- ${t.concepto}: L ${Number(t.valor).toFixed(2)}${t.unidad ? ` ${t.unidad}` : ""}`,
          )
          .join("\n")
      : "- (las tarifas vigentes se publican en oficina)";
    return (
      `Las tarifas vigentes son:\n${tars}\n\n` +
      `Se aplican según el consumo de cada período. Para tu caso particular, consulta tu factura.` +
      nota
    );
  }

  if (/(horario|atención|atencion|oficina|abren|abierto)/.test(q)) {
    return (
      `Nuestros horarios de atención:\n` +
      `${hor || "(no hay un horario registrado; contáctanos para conocerlo)"}\n` +
      `${tel}` +
      nota
    );
  }

  if (
    /(corte|suspensión|suspension|reconexión|reconexion|quitan el agua|quitan agua)/.test(
      q,
    )
  ) {
    return (
      `Si tu servicio tiene una orden de corte, regulariza tu factura lo antes posible para evitarlo.\n` +
      `Para la reconexión, ponte al día con tus pagos y solicítala en oficina.${tel}${hor}` +
      nota
    );
  }

  return (
    `Soy el asistente de la junta de agua (modo simulación). Solo puedo ayudarte con: pago de facturas, tarifas, ` +
    `órdenes de corte y horarios de atención. Prueba preguntando "¿cómo pago mi factura?"` +
    nota
  );
}

/**
 * Registra la conversación para auditoría. Fire-and-forget: nunca debe
 * bloquear la respuesta. Se guarda un recorte de prompt/respuesta.
 */
export async function logConversacion({
  usuarioId,
  rol,
  tipo = "interno",
  prompt,
  respuesta,
  modelo,
}) {
  try {
    await pool.query(
      `INSERT INTO chat_logs (usuario_id, rol, tipo, prompt, respuesta, modelo)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        usuarioId ?? null,
        rol ?? null,
        tipo,
        String(prompt || "").slice(0, 2000),
        String(respuesta || "").slice(0, 4000),
        modelo || AI_CONFIG.model,
      ],
    );
  } catch (err) {
    console.error("⚠️ Error al guardar log del chat:", err.message);
  }
}
