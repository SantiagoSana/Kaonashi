# Guía: separar la demo de la exposición (`kaonashi-expo`) del piloto real

**Para qué:** el restaurante va a recibir pedidos reales en el proyecto de Vercel actual (`kaonashi`), con su propia base de datos y la carta real, sin historial inventado. La demo de la exposición, con sus miles de pedidos de ejemplo, sus gráficos y sus cuentas de prueba, pasa a un proyecto aparte: `kaonashi-expo`.

**Idea central:** la base de datos demo que existe hoy **no se borra ni se copia**: se **muda** a `kaonashi-expo` con los mismos secretos, para que los QR impresos y las cuentas de la exposición sigan sirviendo. El proyecto `kaonashi` recibe después una base nueva y vacía.

**Antes de empezar:**
- el PR «Production never reseeds its database» debe estar fusionado en `main`;
- haz los pasos **en este orden**: primero la demo (A), después el piloto (B);
- no borres nada en Neon ni en Vercel hasta terminar la sección C.

---

## A. Crear `kaonashi-expo` con la base demo actual

### A1. Copiar las variables del proyecto actual (5 min)

1. Entra a [vercel.com](https://vercel.com) → proyecto **kaonashi** → **Settings → Environment Variables**.
2. Copia en un bloc de notas privado **(nunca en el chat ni en el repositorio)** los valores de:
   - `DATABASE_URL` (y `POSTGRES_URL` si aparece);
   - `SESSION_SECRET`, `QR_HMAC_SECRET`, `OTP_PEPPER`, `WEBHOOK_HMAC_SECRET` y `PII_ENCRYPTION_KEY`;
   - `ENV_MASTER_SEED` y `DEMO_STAFF_PASSWORD`;
   - `GOOGLE_CLIENT_ID`, `GMAIL_USER` y `GMAIL_APP_PASSWORD` (o los de SMTP o Resend);
   - `GEMINI_API_KEY`.

   Para ver un valor, haz clic en el ojo (👁) a su derecha.

### A2. Crear el proyecto nuevo (5 min)

1. En Vercel: **Add New… → Project** → importa otra vez el repositorio **SantiagoSana/Kaonashi**.
2. En **Project Name** escribe `kaonashi-expo`.
3. En *Framework Preset* deja **Other**. No cambies los comandos de build: los fija `vercel.json`.
4. Abre **Environment Variables** antes de pulsar *Deploy* y agrega, solo para **Production**:

   | Variable | Valor |
   | :--- | :--- |
   | `APP_ENV` | `staging` (no `production`: el código rechaza la demo en producción) |
   | `SEED_PROFILE` | `demo-academico` |
   | `DEMO_MODE` | `true` |
   | `DATABASE_URL` | el de A1 (la base demo de hoy) |
   | `SESSION_SECRET`, `QR_HMAC_SECRET`, `OTP_PEPPER`, `WEBHOOK_HMAC_SECRET`, `PII_ENCRYPTION_KEY` | **los mismos** de A1, para que sigan valiendo los QR y las sesiones de la demo |
   | `ENV_MASTER_SEED`, `DEMO_STAFF_PASSWORD` | los de A1 (o unos nuevos, si quieres cambiar las contraseñas de la exposición) |
   | `CRON_SECRET` | uno **nuevo** (ver abajo) |
   | `GOOGLE_CLIENT_ID`, `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `GEMINI_API_KEY` | los de A1 |
   | `APP_BASE_URL` | `https://kaonashi-expo.vercel.app` (ajústalo en A3 si Vercel asigna otro) |

   Para crear un secreto nuevo, abre PowerShell y escribe:

   ```powershell
   [Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Maximum 256 }))
   ```

   Copia el resultado directamente en Vercel.
5. Pulsa **Deploy** y espera a que salga *Ready*.

### A3. Anotar el dominio y abrirlo al público (3 min)

1. En el proyecto `kaonashi-expo` → **Settings → Domains**, anota el dominio que asignó Vercel (por ejemplo `kaonashi-expo.vercel.app`). Si no coincide con el de `APP_BASE_URL`, corrige esa variable y vuelve a desplegar (**Deployments → ⋯ → Redeploy**).
2. **Settings → Deployment Protection**: con *Vercel Authentication* en **Standard Protection**, el dominio de producción queda público y las vistas previas siguen protegidas. Si dice *All Deployments*, cámbialo a *Standard*; si no, el público de la exposición verá una pantalla de inicio de sesión de Vercel.

### A4. Agregar el dominio nuevo en Google OAuth (3 min)

Sin este paso, el botón de Google falla con `Error 400: origin_mismatch`.

1. Entra a [console.cloud.google.com](https://console.cloud.google.com) con la cuenta dueña del proyecto de Google.
2. **APIs y servicios → Credenciales** → abre el cliente OAuth de Kaonashi (el que tiene el `GOOGLE_CLIENT_ID` de A1).
3. En **Orígenes autorizados de JavaScript**, pulsa **Agregar URI** y escribe exactamente el dominio de A3, con `https://` y sin barra final:
   - `https://kaonashi-expo.vercel.app`
4. Deja los orígenes que ya estaban (los del proyecto `kaonashi`): el piloto los sigue usando.
5. Si algún día le pones un dominio propio a la demo (por ejemplo `expo.kaonashi.co`), agrégalo también aquí.
6. **No hace falta** tocar los «URI de redireccionamiento autorizados»: el login de Google del sitio no los usa.
7. Pulsa **Guardar**. El cambio puede tardar unos minutos en aplicarse.

### A5. Probar la demo (10 min)

En el dominio de A3:

1. `/api/health` responde `{"ok":true}`.
2. `/login` con `kaonashi_sysmaster` → el **Panel Ejecutivo** muestra el historial de la demo (miles de pedidos, gráficos llenos).
3. `/account/login` → **Continuar con Google** funciona.
4. Escanea un QR impreso de la exposición: abre su campaña.

Si algo falla, **no sigas a la sección B**: la demo de hoy sigue intacta en el proyecto `kaonashi`. Cuéntame qué pasó.

---

## B. Darle al proyecto `kaonashi` una base nueva para el piloto

### B1. Crear la base del piloto en Neon (5 min)

0. Primero suelta la base demo de este proyecto, **sin borrarla**: en Vercel → proyecto **kaonashi** → **Storage** → la base actual → **Projects** (o *Connected Projects*) → junto a `kaonashi`, **Disconnect**. Eso quita sus variables de este proyecto; la base y sus datos siguen en Neon, y `kaonashi-expo` la sigue usando con el `DATABASE_URL` que copiaste en A2. **No elijas *Delete Database*.**
1. En Vercel → proyecto **kaonashi** → **Storage → Create Database → Neon (Serverless Postgres)**.
2. Nombre: `kaonashi-piloto`. Región: la misma de la otra base (por ejemplo `Washington, D.C. (iad1)`).
3. Vercel pregunta a qué proyecto conectarla: elige **kaonashi**, entorno **Production** solamente.
4. Vercel crea un `DATABASE_URL` nuevo para Production. Revisa en **Settings → Environment Variables** que el `DATABASE_URL` de *Production* sea el de `kaonashi-piloto` y que no quede otro `DATABASE_URL` viejo para Production. Si queda, bórralo: la base demo ya vive en `kaonashi-expo`.

### B2. Variables del piloto (5 min)

En el proyecto **kaonashi** → **Settings → Environment Variables**, para **Production**:

| Variable | Valor |
| :--- | :--- |
| `APP_ENV` | `production` |
| `SEED_PROFILE` | `kaonashi` |
| `DEMO_MODE` | `false` |
| `SESSION_SECRET`, `QR_HMAC_SECRET`, `OTP_PEPPER`, `WEBHOOK_HMAC_SECRET`, `CRON_SECRET` | **nuevos**, distintos de los de la demo (comando de A2) |
| `PII_ENCRYPTION_KEY` | nuevo; **guarda una copia fuera de Vercel**: si se pierde, los datos cifrados del personal no se pueden leer |
| `ENV_MASTER_SEED` | una contraseña nueva y larga para `kaonashi_sysmaster`; pedirá cambiarla al entrar |
| `APP_BASE_URL` | el dominio del piloto (por ejemplo `https://kaonashi.vercel.app` o el dominio propio) |

Los QR que se impriman para el piloto se firman con el `QR_HMAC_SECRET` nuevo, y los de la demo no sirven allí. Es lo que buscamos: así no se mezclan los datos.

### B3. Desplegar y comprobar (10 min)

1. **Deployments → ⋯ → Redeploy** en el último despliegue de `main`.
2. Al primer arranque, la base nueva se siembra con la carta 2026-I, la sede y los ajustes, **sin historial inventado**.
3. Comprueba:
   - `/menu` muestra la carta real;
   - `/login` con `kaonashi_sysmaster` y la contraseña de `ENV_MASTER_SEED` pide cambiarla;
   - el Panel Ejecutivo sale vacío, como debe ser.
4. Corre la verificación de solo lectura contra el piloto (necesita el PR «Add a read-only verify for live deployments» fusionado): `APP_BASE_URL=https://… npm run verify:lectura -- --produccion`. Solo lee: no crea nada.

---

## C. Red de seguridad antes del primer pedido real

1. **Neon → proyecto `kaonashi-piloto` → Settings → Storage / History retention:** revisa cuántos días se puede volver atrás (en el plan gratis, al menos 1 día; más en los planes pagos).
2. **Neon → Branches → Create branch** desde `main` con el nombre `respaldo-antes-de-abrir`. Es una copia instantánea que no cuesta mientras no se use.
3. Anota en un lugar privado dónde quedó cada cosa:
   - qué proyecto es qué;
   - qué base usa cada uno;
   - dónde guardaste `PII_ENCRYPTION_KEY`.

## Qué no hacer

- **No pongas `APP_ENV=production` en `kaonashi-expo`:** la app no arrancaría con la demo, a propósito.
- **No compartas el `DATABASE_URL` del piloto** con nadie ni con ninguna herramienta.
- **No cambies `SEED_VERSION`** para actualizar la carta: en producción no hace nada. La carta se cambia desde **Gestión de menú** en el panel.
