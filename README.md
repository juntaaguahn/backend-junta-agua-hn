# Junta de Agua - Backend

API REST para el sistema de gestión de juntas de agua potable.

## Configuración de variables de entorno

Toda la configuración vive en el archivo `.env` de esta carpeta (NO se sube al repositorio).
El archivo `.env.example` es la plantilla: copialo con `copy .env.example .env` y ajusta los valores.

### Cómo se cargan las variables

- Se usa `dotenv` + `dotenv-expand` (ver `src/config/env.js`, que es el único punto que
  carga y expande el `.env`).
- **Expansión `${...}`**: puedes referenciar variables de entorno reales del sistema:

  ```env
  DB_PASSWORD=${mysql_password}
  JWT_SECRET=${seed}
  ```

  Si la variable existe en el entorno del proceso, se sustituye su valor; si no existe,
  se usa el valor por defecto definido en `src/config/db.js` (`root.8`), `src/config/auth.js`
  (`secreto_desarrollo_cambiar`), etc.

> Nota: sin `dotenv-expand`, dotenv guarda el literal `"${mysql_password}"` como valor, lo que
> rompe la conexión a MySQL. No quites la expansión.

### Variables obligatorias (la app no arranca sin ellas)

`DB_PASSWORD` y `JWT_SECRET` **no tienen valor por defecto en el código**: si no están
definidas, el backend falla al arrancar con un mensaje claro. Define la que uses:

```cmd
setx mysql_password "tuClave"
setx seed "claveAleatoriaLarga"
```

### Definir variables reales en Windows

Temporales (solo en esa terminal):

```powershell
$env:mysql_password = "tuClave"
$env:seed = "claveAleatoriaLarga"
npm run dev
```

Permanentes (a nivel de usuario; requieren terminal NUEVA para surtir efecto):

```cmd
setx mysql_password "tuClave"
setx seed "claveAleatoriaLarga"
```

> Después de `setx` cierra y abre una terminal nueva. Verifica con `echo %mysql_password%`.

### Tabla de variables

| Variable                                | Requerida | Default                 | Descripción                                          |
| --------------------------------------- | --------- | ----------------------- | ---------------------------------------------------- |
| `PORT`                                  | ➖        | `4000`                  | Puerto HTTP del backend                              |
| `NODE_ENV`                              | ➖        | `development`           | `development` o `production`                         |
| `DB_HOST`                               | ➖        | `localhost`             | Host de MySQL                                        |
| `DB_PORT`                               | ➖        | `3306`                  | Puerto de MySQL                                      |
| `DB_USER`                               | ➖        | `root`                  | Usuario de MySQL                                     |
| `DB_PASSWORD`                           | ✔         | —                       | Clave de MySQL (o `${mysql_password}`)               |
| `DB_NAME`                               | ➖        | `junta_agua`            | Base de datos                                        |
| `JWT_SECRET`                            | ✔         | —                       | Secreto de firma de tokens (o `${seed}`)             |
| `JWT_EXPIRES_IN`                        | ➖        | `15m`                   | Access token (corto; se renueva con `/auth/refresh`) |
| `JWT_REFRESH_EXPIRES_IN`                | ➖        | `7d`                    | Refresh token (rotativo, revocable en logout)        |
| `CORS_ORIGIN`                           | ➖        | `*`                     | Origen(es) permitidos (comas o `*`)                  |
| `SMTP_HOST/PORT/USER/PASS`, `MAIL_FROM` | ➖        | gmail                   | Envío de correos                                     |
| `TODOPAGO_MERCHANT_ID/API_KEY/SECURITY` | ➖        | vacío                   | Credenciales TodoPago (vacías = simulación)          |
| `TODOPAGO_ENDPOINT_*`                   | ➖        | developers              | Endpoints de la pasarela                             |
| `PUBLIC_URL`                            | ➖        | `http://localhost:4200` | URL pública para callbacks                           |
| `TODOPAGO_URL_OK/ERROR/TIMEOUT`         | ➖        | —                       | URLs de retorno y timeout                            |
| `OPENAI_API_KEY`                        | ➖        | vacío                   | Key de OpenAI (vacía = chat en simulación)           |
| `OPENAI_MODEL`                          | ➖        | `gpt-4o-mini`           | Modelo del chatbot                                   |
| `OPENAI_MAX_TOKENS`                     | ➖        | `800`                   | Máx. tokens por respuesta                            |
| `CHAT_MAX_MESSAGE_LENGTH`               | ➖        | `2000`                  | Longitud máx. de mensaje                             |
| `CHAT_MAX_HISTORY_MESSAGES`             | ➖        | `20`                    | Mensajes de historial enviados al modelo             |
| `CHAT_RATE_LIMIT_WINDOW_MS`             | ➖        | `60000`                 | Ventana de rate limiting                             |
| `CHAT_RATE_LIMIT_MAX`                   | ➖        | `15`                    | Máx. peticiones por ventana                          |
| `SEED_ADMIN_PASSWORD`                   | ➖        | `admin123`              | Contraseña inicial del admin (solo `npm run seed`)   |

### Seguridad

- **Sesión**: los tokens viajan en cookies **HttpOnly** (`ja_token`, `ja_refresh`) con
  `SameSite=Lax`; `Secure` se activa solo en `production`. El JWT no se expone a JS (mitiga XSS).
  `POST /api/auth/login`, `/refresh` y `/logout`; el logout **revoca** el refresh token en BD.
- **CORS**: en producción (`NODE_ENV=production`), `CORS_ORIGIN` es obligatoria y no puede ser
  `*`; si no se cumple, el backend no arranca.
- **Login**: la ruta `POST /api/auth/login` tiene rate limiting (5 intentos por IP cada 15 min).
- **Errores**: los detalles internos de errores 500 solo se exponen si `NODE_ENV=development`.
- **Cabeceras**: `helmet` (X-Frame-Options, X-Content-Type-Options, HSTS, Referrer-Policy) y
  `X-Powered-By` desactivado.
- **Validación**: los endpoints de creación/edición validan tipo/longitud/enum con
  `middleware/validate.js` (400 en error).
- **Contraseñas**: solo bcrypt (sin compatibilidad SHA256). El login exige `JWT_SECRET`.
- El seed **no imprime** contraseñas ni hashes en consola.

### Cómo agregar una variable nueva

1. Añade la línea en `.env` y en `.env.example` con un comentario (✔/➖ y descripción).
2. En el código léela con `process.env.NOMBRE_VAR || "default"`.
3. Si quieres que sea referenciable desde el sistema, usa `${NOMBRE_VAR}` en `.env` y
   documenta el `setx NOMBRE_VAR "valor"` en el README.
4. Reinicia el backend (`nodemon` lo hace solo al guardar).

### Notas

- Nunca subas `.env` al repositorio; contiene claves secretas.
- El backend **no arranca** sin conexión a MySQL (verifica que el servicio esté activo).
