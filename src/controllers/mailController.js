import pool from "../config/db.js";
import { getTransporter, getMailFrom } from "../config/mail.js";

function htmlFactura(factura, abonado) {
  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
  <div style="text-align: center; margin-bottom: 20px;">
    <h2 style="color: #1e3a5f; margin: 0;">JUNTA DE AGUA</h2>
    <p style="color: #666; margin: 4px 0;">Sistema de Agua Potable</p>
    <hr style="border: 1px solid #ddd;">
  </div>

  <h3 style="color: #1e3a5f;">Factura #${factura.id}</h3>

  <table style="width: 100%; border-collapse: collapse; margin: 15px 0;">
    <tr><td style="padding: 4px 0; color: #555; width: 130px;"><strong>Abonado:</strong></td><td>${abonado.nombre}</td></tr>
    <tr><td style="padding: 4px 0; color: #555;"><strong>Código:</strong></td><td>${abonado.codigo}</td></tr>
    <tr><td style="padding: 4px 0; color: #555;"><strong>Dirección:</strong></td><td>${abonado.direccion || "—"}</td></tr>
    <tr><td style="padding: 4px 0; color: #555;"><strong>Período:</strong></td><td>${factura.periodo}</td></tr>
    <tr><td style="padding: 4px 0; color: #555;"><strong>Consumo:</strong></td><td>${factura.consumo_m3} m³</td></tr>
    <tr><td style="padding: 4px 0; color: #555;"><strong>Vencimiento:</strong></td><td>${new Date(factura.fecha_vencimiento).toLocaleDateString("es-ES")}</td></tr>
  </table>

  <table style="width: 100%; border-collapse: collapse; margin: 15px 0;">
    <tr style="background: #f5f5f5;"><th style="padding: 8px; text-align: left; border: 1px solid #ddd;">Concepto</th><th style="padding: 8px; text-align: right; border: 1px solid #ddd;">Monto</th></tr>
    <tr><td style="padding: 8px; border: 1px solid #ddd;">Subtotal agua</td><td style="padding: 8px; text-align: right; border: 1px solid #ddd;">$${Number(factura.subtotal_agua).toFixed(2)}</td></tr>
    ${factura.excedente > 0 ? `<tr><td style="padding: 8px; border: 1px solid #ddd;">Excedente</td><td style="padding: 8px; text-align: right; border: 1px solid #ddd;">$${Number(factura.excedente).toFixed(2)}</td></tr>` : ""}
    ${factura.alcantarillado > 0 ? `<tr><td style="padding: 8px; border: 1px solid #ddd;">Alcantarillado</td><td style="padding: 8px; text-align: right; border: 1px solid #ddd;">$${Number(factura.alcantarillado).toFixed(2)}</td></tr>` : ""}
    ${factura.mora > 0 ? `<tr><td style="padding: 8px; border: 1px solid #ddd;">Mora</td><td style="padding: 8px; text-align: right; border: 1px solid #ddd;">$${Number(factura.mora).toFixed(2)}</td></tr>` : ""}
    ${factura.multas > 0 ? `<tr><td style="padding: 8px; border: 1px solid #ddd;">Multas</td><td style="padding: 8px; text-align: right; border: 1px solid #ddd;">$${Number(factura.multas).toFixed(2)}</td></tr>` : ""}
    <tr style="font-weight: bold; background: #e8f0fe;"><td style="padding: 10px; border: 1px solid #ddd;">TOTAL</td><td style="padding: 10px; text-align: right; border: 1px solid #ddd; font-size: 1.1em;">$${Number(factura.total).toFixed(2)}</td></tr>
  </table>

  ${
    factura.estado === "pagada"
      ? `<p style="color: #2e7d32; font-weight: bold; text-align: center;">✔ Factura PAGADA</p>`
      : `<p style="color: #c62828; text-align: center;">⚠ Esta factura se encuentra <strong>${factura.estado}</strong>. Realice su pago antes del vencimiento para evitar recargos.</p>`
  }

  <hr style="border: 1px solid #ddd; margin-top: 25px;">
  <p style="color: #999; font-size: 12px; text-align: center;">
    Este es un documento generado electrónicamente por el Sistema de Gestión de Junta de Agua.<br>
    No requiere sello ni firma.
  </p>
</body>
</html>`;
}

/**
 * POST /api/facturas/:id/enviar-correo
 * Body: { email?: string }  — si no se envía, usa el email del abonado
 */
export async function enviarFacturaCorreo(req, res, next) {
  try {
    const transporter = getTransporter();
    if (!transporter) {
      return res.status(503).json({
        error:
          "SMTP no configurado. Configure SMTP_HOST, SMTP_USER y SMTP_PASS en el .env",
      });
    }

    const [factRows] = await pool.query(
      `SELECT f.*,
              (SELECT COALESCE(SUM(p.monto), 0) FROM pagos p WHERE p.factura_id = f.id) AS total_pagado,
              a.nombre AS abonado_nombre, a.codigo AS abonado_codigo,
              a.email AS abonado_email, a.direccion
       FROM facturas f
       JOIN abonados a ON a.id = f.abonado_id
       WHERE f.id = ?`,
      [req.params.id],
    );
    const factura = factRows[0];
    if (!factura)
      return res.status(404).json({ error: "Factura no encontrada" });

    const destinatario = req.body.email || factura.abonado_email;
    if (!destinatario) {
      return res.status(400).json({
        error:
          "El abonado no tiene correo electrónico registrado. Ingrese un email manualmente.",
      });
    }

    const abonado = {
      nombre: factura.abonado_nombre,
      codigo: factura.abonado_codigo,
      direccion: factura.direccion,
    };

    const html = htmlFactura(factura, abonado);

    await transporter.sendMail({
      from: `"Junta de Agua" <${getMailFrom()}>`,
      to: destinatario,
      subject: `Factura #${factura.id} — Período ${factura.periodo}`,
      html,
    });

    res.json({ mensaje: `Factura enviada correctamente a ${destinatario}` });
  } catch (err) {
    next(err);
  }
}
