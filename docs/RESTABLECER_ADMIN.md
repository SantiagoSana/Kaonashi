# Restablecer la contraseña del administrador

Usa esta guía cuando nadie puede entrar al panel: se olvidó la contraseña de `kaonashi_sysmaster`, la cuenta quedó bloqueada o alguien ve el mensaje «Esta contraseña fue publicada y ya no sirve. Pide al administrador que la restablezca.».

El script `scripts/reset-admin-password.ts` le pone a la cuenta una **contraseña temporal** y obliga a cambiarla al entrar.

## Qué hace y qué no hace

**Hace:**
- crea una contraseña temporal al azar (cuatro grupos de cinco letras y números) y la muestra **una sola vez** en tu terminal;
- obliga a cambiarla en el siguiente ingreso;
- cierra las sesiones abiertas de esa cuenta;
- quita el bloqueo por intentos fallidos de esa cuenta;
- deja una entrada en la auditoría (`auth.password_reset`), sin la contraseña.

**No hace:**
- no siembra, no borra ni modifica otros datos;
- no toca otras cuentas;
- no quita el bloqueo de tu conexión (IP): si tu IP quedó bloqueada, espera 15 minutos;
- no reactiva una cuenta deshabilitada;
- no muestra ni guarda la dirección de la base de datos (`DATABASE_URL`).

## Antes de empezar

- Necesitas el repositorio en tu computador con `npm install --legacy-peer-deps` hecho.
- La `DATABASE_URL` es la llave completa de la base de datos. **Nunca la pegues en un chat** (tampoco con Claude), en un correo, en un archivo ni en un documento. Solo se escribe en la terminal, como se explica abajo.

## Paso a paso (producción)

1. **Copia la dirección de la base.** En [Neon](https://console.neon.tech), abre el proyecto de Kaonashi, elige la rama **principal** (la de producción, *no* la rama `preview`) y pulsa **Connect**. Copia la cadena de conexión.

2. **Abre PowerShell** en la carpeta del repositorio.

3. **Escribe la dirección solo en esa terminal**, con un campo oculto. Pega esta línea, pulsa Enter y, cuando pida `DATABASE_URL`, pega la cadena (no se verá) y pulsa Enter:

   ```powershell
   $s = Read-Host "DATABASE_URL" -AsSecureString; $env:DATABASE_URL = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)); Remove-Variable s
   ```

   Así la dirección no queda en el historial de PowerShell ni en ningún archivo. **No** uses `$env:DATABASE_URL = "postgres://..."` directamente: esa forma sí queda guardada en el historial.

4. **Corre el script:**

   ```powershell
   npm run reset:admin
   ```

   Para otra cuenta, escribe su usuario al final: `npm run reset:admin -- itamae_lead`.

5. **Copia la contraseña temporal** que aparece en pantalla. Si dice «No encontré la cuenta…», probablemente usaste la rama equivocada de Neon: vuelve al paso 1.

6. **Borra la dirección y la pantalla:**

   ```powershell
   Remove-Item Env:DATABASE_URL; Clear-Host
   ```

   (Cerrar la ventana de PowerShell también la borra.)

## Después

1. Entra a `https://kaonashi-one.vercel.app/login` con el usuario y la contraseña temporal.
2. La app te pedirá una contraseña nueva: mínimo 12 caracteres, con mayúscula, minúscula y número. No se aceptan las contraseñas demo publicadas.
3. Guarda la nueva en un gestor de contraseñas. La temporal ya no sirve: no la compartas ni la anotes.
4. Si quieres, revisa en **Auditoría** la entrada `auth.password_reset`.

## En la base local

Para probarlo sin tocar producción (con `npm run dev` detenido):

```powershell
npm run reset:admin -- --local
```

Usa `.data/pglite` (o la carpeta de `PGLITE_DIR`) e ignora cualquier `DATABASE_URL` de la terminal.
