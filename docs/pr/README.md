# Pull requests pendientes

Descripciones listas para copiar en GitHub. Revisadas el 16 dic 2026.

## Orden de fusión

`fix-desuscripcion` nació sobre `diseno-kaonashi`, no sobre `main`. Si se fusiona primero, mete todo el rediseño en `main` sin revisarlo. Por eso el orden es:

| # | PR | Archivo | Qué trae |
| :-: | :--- | :--- | :--- |
| 1 | `diseno-kaonashi` → `main` | [01-diseno-kaonashi.md](01-diseno-kaonashi.md) | Sistema visual Linterna en todo el sitio del cliente |
| 2 | `fix-desuscripcion` → `main` | [02-fix-desuscripcion.md](02-fix-desuscripcion.md) | La baja y el borrado de datos se guardan en el servidor |
| 3 | `interactivo-kaonashi` → `diseno-kaonashi` | [03-interactivo-kaonashi.md](03-interactivo-kaonashi.md) | Quiz «Eres lo que comes», luz de linterna, vapor, noren |

- **Después del 1,** el PR 2 muestra solo su propio commit.
- **El PR 3 apunta a `diseno-kaonashi`.** Si al fusionar el 1 se borra `diseno-kaonashi`, GitHub lo cambia solo a `main`. Si no se borra, hay que cambiar la base a `main` a mano; si no, el PR 3 no llega a producción.
- `fix-desuscripcion` e `interactivo-kaonashi` no tocan las mismas líneas: se pueden fusionar en cualquier orden después del 1.

## Verificación (16 dic 2026)

En cada rama:

| Rama | `tsc` | Pruebas | `vite build` | `npm run verify` (BTL) |
| :--- | :-: | :-: | :-: | :-: |
| `diseno-kaonashi` | sin errores | 131 de 131 | ok | ok |
| `fix-desuscripcion` | sin errores | 133 de 133 | ok | ok |
| `interactivo-kaonashi` | sin errores | 137 de 137 | ok | ok |

## Enlaces para abrir los PR

- https://github.com/SantiagoSana/Kaonashi/compare/main...diseno-kaonashi?expand=1
- https://github.com/SantiagoSana/Kaonashi/compare/main...fix-desuscripcion?expand=1
- https://github.com/SantiagoSana/Kaonashi/compare/diseno-kaonashi...interactivo-kaonashi?expand=1
