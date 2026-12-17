# Diseño del sitio de Kaonashi: detalle de «La carta que cobra vida»

Las reglas que mandan están en `DESIGN.md`, en la raíz. Aquí está el detalle: los contrastes medidos, cómo se usan los tokens, las imágenes y la historia de las decisiones.

## 1. Historia

| Fecha | Decisión |
| :--- | :--- |
| 7 dic 2026 | Se aprueba «Linterna»: sitio oscuro, laca y luz ámbar (PR #5, fusionado el 16 dic). |
| 13 dic 2026 | Capa interactiva e inmersiva sobre Linterna (ramas `interactivo-kaonashi` e `inmersivo-kaonashi`, sin fusionar). |
| 17 dic 2026 | **Linterna se descarta.** Se aprueba «La carta que cobra vida» (prototipo en `docs/referencias/carta-viva/`). Se construye en la rama `carta-viva`, sobre `main`. |

**Qué se conservó de Linterna:**
- toda la lógica: reservas por WhatsApp «por confirmar», precios en COP, el estado de la cocina, `fondoFoto`, `verify` con el perfil kaonashi y el retiro de BrandingAdmin y del mapa falso;
- de `interactivo-kaonashi`, el quiz «Eres lo que comes» (rediseñado).

**Lo visual de Linterna** (`styles/linterna.css`, `components/linterna.tsx` y la fuente Zen Old Mincho) se borra cuando la última pantalla haya pasado al sistema nuevo.

## 2. Tokens

Están en `src/styles/carta-viva.css`, dentro de `@theme static`. Los nombres no chocan con los de Linterna, así que los dos sistemas conviven mientras dura la migración.

| Necesito… | Clase |
| :--- | :--- |
| Fondo claro / de platos / oscuro | `bg-papel` / `bg-madera-clara` / `bg-tinta` |
| Texto de lectura | `text-tinta` sobre claro, `text-papel` sobre tinta o violeta |
| Texto secundario sobre tinta | `text-niebla` |
| Kanji de capítulo | `font-kanji` + `text-cap-*` (24 px o más) |
| Marca o frase corta | `rotulo` (Josefin 300, mayúscula espaciada) |
| Nombre de plato | `font-light nombre-plato` (minúscula) |
| Botón principal | `botonTinta` (sobre claro) o `botonPapel` (sobre tinta o violeta) |
| Botón secundario | `botonBorde` |
| Foco de teclado | `foco-carta` (dentro de `.sobre-tinta` o `.sobre-violeta` se vuelve blanco) |
| Plato con su foto | `<PlatoRecortado>` (recorte o kanji del capítulo) |

Las recetas están en `src/components/carta-viva/ui.tsx`.

## 3. Contrastes medidos (WCAG 2.x)

**Texto de lectura** (se exige AAA, 7:1):

| Texto sobre fondo | Contraste |
| :--- | ---: |
| tinta sobre papel | 18,1 |
| tinta sobre madera clara | 16,1 |
| tinta sobre cielo | 10,1 |
| papel sobre tinta | 18,1 |
| niebla sobre tinta | 14,5 |
| papel sobre violeta | 7,0 |
| brasa sobre tinta | 7,1 |

**Color grande y controles** (se exige 3:1):

| Color | sobre papel | sobre madera clara | sobre tinta |
| :--- | ---: | ---: | ---: |
| cap-entradas `#D9661A` | 3,6 | 3,2 | 5,1 |
| cap-rituales / bebidas `#2F6FC4` | 5,0 | 4,5 | 3,6 |
| cap-sushi `#2E8F4D` | 4,1 | 3,6 | 4,4 |
| cap-ramen `#D23A2E` | 4,8 | 4,3 | 3,8 |
| cap-especiales `#7A45B8` | 6,2 | 5,5 | 2,9 (no usar) |
| cap-mochis `#C93F75` | 4,7 | 4,2 | 3,8 |
| trazo `#767069` (bordes) | 4,9 | 4,3 | n/a |

- **Sobre tinta** solo se usa el color de ramen (el capítulo oscuro). Los demás capítulos van sobre papel o madera clara.
- **Sobre violeta** no va ningún color de capítulo: solo papel y tinta.
- **La píldora «nuevo»** lleva texto papel de 14 px y 600 sobre `cap-ramen`: 4,8:1, AA. Es una etiqueta, no texto de lectura.

## 4. Imágenes

- **Origen:** `docs/referencias/carta-viva/imagenes/`, la carta impresa Menú 2026-I y la fachada del local.
- **Versión para la app:** `public/images/carta/`, en WebP y en dos anchos:
  - recortes de 360 px más su tamaño natural (hasta 720 px), con la transparencia;
  - fideos de 640 y 933 px;
  - fachada de 480 y 880 px;
  - madera de 700 y 1400 px.
- **Peso:** los originales pesan 994 KB; las dos versiones de todas, 862 KB. El navegador descarga solo la que necesita (`srcset` + `sizes`).
- **Catálogo:** `src/lib/imagenesCarta.ts` asocia cada recorte con su plato por id. No hace falta tocar la base de datos ni la versión de semilla.
- **Platos con recorte:** Gyozas Nausicaä, Alitas Howl, Calcifer Maki, Ramen Kodama, Ramen Kaonashi, Porco Pagot, Arroz Porco Rosso, Totoro Bao, mochis y sodas Arrietty.
- **Los demás** muestran el kanji de su capítulo hasta que el equipo suba su foto recortada.
- **`fondoFoto`** sigue en el modelo para las fotos que no son recortes (las de `/images/menu`).
- **Prueba:** `tests/imagenes-carta.test.ts` comprueba que cada archivo exista en los dos anchos y que cada recorte pertenezca a un plato de la carta.

**Para agregar un recorte:**
1. Guarda la foto en PNG o WebP, con fondo transparente, en `docs/referencias/carta-viva/imagenes/`.
2. Genera los dos anchos en WebP (`sharp`, calidad 80 y alfa 90).
3. Agrégalo a `RECORTES` y a `POR_PLATO` en `imagenesCarta.ts`.

## 5. Quiz «Eres lo que comes»

- **Lógica:** `src/lib/quiz.ts`, con 27 resultados aprobados por el equipo y probados en `tests/quiz.test.ts`.
- **Pantallas:** `src/components/carta-viva/QuizEresLoQueComes.tsx`, `HojaCombinada.tsx` y la página `/eres-lo-que-comes`.
- **Imagen para historias** (1080 × 1920, `src/lib/imagenQuiz.ts`):
  - fondo violeta;
  - los platos recortados sobre madera clara, con el kanji del capítulo detrás;
  - el nombre del plato en minúscula, en Poppins 300;
  - la marca en Josefin.
- **Japonés:** los textos están escritos, pero ocultos hasta que los revise un hablante nativo (`QUIZ_JA_REVISADO`).

## 6. Movimiento: valores

| Qué | Duración | Curva |
| :--- | :--- | :--- |
| Presionar un botón | 160 ms, `scale(0.97)` | `--ease-toque` `cubic-bezier(0.23, 1, 0.32, 1)` |
| Cambio de pregunta del quiz | entra en 250 ms y sale en 180 ms, 16 px | `--ease-toque` |
| Aparición del resultado | 300 ms, 12 px | `--ease-toque` |
| Efectos de scroll del inicio | ligados al scroll | lineal (la curva la da el scroll) |
| Entrada de la marca en la portada | 2 s, una sola vez | `--ease-carta` `cubic-bezier(0.2, 0.7, 0.2, 1)` |

Con movimiento reducido, el quiz solo cambia la opacidad, en 150 ms.

## 7. Pendientes anotados

- **Endurecer la CSP:** después de publicar carta viva, cerrar `img-src` de `https:` al propio sitio más las fotos de perfil de Google. Se decide con el usuario.
- **Fuentes:** al terminar la migración, quitar Zen Old Mincho de `index.html`. Zen Maru Gothic se queda para los kanji.
