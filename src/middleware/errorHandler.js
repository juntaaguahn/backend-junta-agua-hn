/**
 * Middleware centralizado de manejo de errores.
 * Debe registrarse después de todas las rutas.
 *
 * Fail-safe: los detalles internos de errores 500 solo se exponen en desarrollo.
 * Si NODE_ENV está sin definir o no es "development", se devuelve un mensaje genérico.
 */
export function errorHandler(err, req, res, next) {
  const status = err.status || 500;
  const isDev = process.env.NODE_ENV === "development";

  if (status >= 500) {
    console.error(
      `🔴 [${new Date().toISOString()}] ${err.stack || err.message}`,
    );
  } else {
    console.error(`⚠️ ${err.message}`);
  }

  const message =
    status === 500 && !isDev ? "Error interno del servidor" : err.message;
  res.status(status).json({ error: message });
}
