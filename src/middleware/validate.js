/**
 * Valida el body de una petición contra un esquema declarativo y responde 400
 * con los errores encontrados (duplica la validación del frontend server-side).
 *
 * Uso:
 *   validate({
 *     nombre:   { type: "string", required: true, min: 2, max: 120 },
 *     valor:    { type: "number", required: true, gt: 0 },
 *     estado:   { enum: ["activo", "inactivo"] },
 *     email:    { pattern: /^[^@\s]+@[^@\s]+\.[^@\s]+$/ },
 *     password: { type: "string", required: true, min: 6 },
 *   })
 */
export function validate(rules) {
  return (req, res, next) => {
    const body = req.body ?? {};
    const errors = [];

    for (const [field, rule] of Object.entries(rules)) {
      const val = body[field];
      const isEmpty = val === undefined || val === null || val === "";

      if (isEmpty) {
        if (rule.required) errors.push(`${field} es obligatorio`);
        continue;
      }

      if (rule.type === "string") {
        if (typeof val !== "string") {
          errors.push(`${field} debe ser texto`);
          continue;
        }
        const len = val.trim().length;
        if (rule.min != null && len < rule.min)
          errors.push(`${field} debe tener al menos ${rule.min} caracteres`);
        if (rule.max != null && val.length > rule.max)
          errors.push(`${field} no puede superar ${rule.max} caracteres`);
      }

      if (rule.type === "number") {
        const n = Number(val);
        if (Number.isNaN(n)) {
          errors.push(`${field} debe ser un número`);
          continue;
        }
        if (rule.gt != null && !(n > rule.gt))
          errors.push(`${field} debe ser mayor que ${rule.gt}`);
        if (rule.gte != null && !(n >= rule.gte))
          errors.push(`${field} debe ser mayor o igual que ${rule.gte}`);
        if (rule.max != null && n > rule.max)
          errors.push(`${field} no puede superar ${rule.max}`);
      }

      if (rule.enum && !rule.enum.includes(val)) {
        errors.push(`${field} no es un valor válido`);
      }

      if (rule.pattern && !rule.pattern.test(String(val))) {
        errors.push(`${field} tiene un formato inválido`);
      }
    }

    if (errors.length) {
      return res.status(400).json({ error: errors.join(". ") });
    }
    next();
  };
}

export const emailPattern = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const periodoPattern = /^\d{4}-(0[1-9]|1[0-2])$/;
