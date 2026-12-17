# La baja y el borrado de datos se guardan en el servidor

**Rama:** `fix-desuscripcion` → `main` · 1 commit propio · 7 archivos

**Fusionar después de `diseno-kaonashi`.** Esta rama nació encima de ella: antes de esa fusión, GitHub muestra aquí también los 11 commits del rediseño.

## El problema

La página `/u/:token` solo cambiaba lo que se veía en pantalla. Quien pedía no recibir más mensajes, o que se borraran sus datos, seguía en la base de datos como antes.

## Qué cambia

- **Enlace firmado:** el enlace de baja ahora es `/u/<idLead>.<firma>`.
  - La firma es un HMAC del id del contacto, con una clave derivada de `SESSION_SECRET`. No se puede adivinar ni pasar a otro contacto.
  - La comparación es de tiempo constante.
  - El enlace no vence, para que funcione aunque el mensaje sea viejo.
- **Dos rutas nuevas en la API:**
  - `POST /api/u/:token/unsubscribe` quita el permiso de marketing a **todos** los contactos con el mismo correo o teléfono.
  - `POST /api/u/:token/erase` borra los datos de contacto, incluidos los cupones reclamados.
- **Protección:**
  - un límite de 30 intentos por hora por IP;
  - la auditoría registra la acción sin datos personales, solo cuántos registros se limpiaron.
- **Exportación de contactos:** cada contacto lleva su enlace de baja.
- **Textos:** los mensajes nuevos están en español, inglés y japonés.

## Verificación

- `tsc` sin errores.
- 133 pruebas de 133, entre ellas `tests/unsubscribe.test.ts`, con:
  - firma válida e inválida;
  - baja de todos los contactos del mismo correo;
  - borrado de los cupones.
- `vite build` correcto.
- `npm run verify` (circuito BTL) correcto.

## Ojo al desplegar

Si cambia `SESSION_SECRET` en Vercel, dejan de servir los enlaces de baja ya enviados. No hay que cambiarlo para este PR.
