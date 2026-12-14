---
version: alpha
name: Kaonashi-Linterna
description: Sitio de un restaurante japonés familiar en Bogotá, de tarde y de noche. Se ve como una mesa con poca luz. El fondo es laca tibia (#1F1A16), las tarjetas son de madera (#2B241E) y una sola linterna ámbar (#E2A24A) marca en cada pantalla lo que hay que hacer. Los títulos van en Zen Old Mincho 600 (nostálgico) y el texto en Zen Maru Gothic 500 (familiar, redondo); las dos fuentes traen japonés. Lo que se toca es una píldora y lo que contiene es una hoja de 20 px. La profundidad viene de la luz, no de las sombras. Todo el texto de lectura cumple AAA (7:1) para leerse a pleno sol. La capa «Inmersión» suma escenas a pantalla completa, video de portada, una carta narrada por capítulos y movimiento ligado a un scroll que siempre es el nativo, sin perder el camino corto a la carta y al pedido.

colors:
  laca: "#1F1A16"
  madera: "#2B241E"
  madera-alta: "#362D25"
  hollin: "#4A3F35"
  bronce: "#A88456"
  bronce-tenue: "#8A6A44"
  shoji: "#F1E7D3"
  vapor: "#B9AA92"
  linterna: "#E2A24A"
  linterna-clara: "#F0BE73"
  ciruela: "#F4AE9C"
  musgo: "#C3D09E"
  fondo: "{colors.laca}"
  superficie: "{colors.madera}"
  superficie-alta: "{colors.madera-alta}"
  divisor: "{colors.hollin}"
  borde: "{colors.bronce}"
  texto: "{colors.shoji}"
  texto-grande-suave: "{colors.vapor}"
  acento: "{colors.linterna}"
  acento-texto: "{colors.linterna-clara}"
  acento-hover: "{colors.linterna-clara}"
  sobre-acento: "{colors.laca}"
  indicador: "{colors.linterna}"
  foco: "{colors.linterna}"
  resplandor: "rgb(226 162 74 / 0.28)"
  error: "{colors.ciruela}"
  exito: "{colors.musgo}"
  velo: "linear-gradient(to bottom, rgb(31 26 22 / 0.35) 0%, rgb(31 26 22 / 0.55) 45%, #1F1A16 78%)"

typography:
  portada:
    fontFamily: "'Zen Old Mincho', 'Noto Serif JP', Georgia, serif"
    fontSize: clamp(2.75rem, 10vw, 6.5rem)
    fontWeight: 600
    lineHeight: 1.02
    letterSpacing: -0.01em
  escena:
    fontFamily: "'Zen Old Mincho', 'Noto Serif JP', Georgia, serif"
    fontSize: clamp(4.5rem, 24vw, 13rem)
    fontWeight: 600
    lineHeight: 1
    letterSpacing: 0.12em
  capitulo:
    fontFamily: "'Zen Old Mincho', 'Noto Serif JP', Georgia, serif"
    fontSize: clamp(2.25rem, 7vw, 4.5rem)
    fontWeight: 600
    lineHeight: 1.05
    letterSpacing: 0
  entrada:
    fontFamily: "'Zen Maru Gothic', system-ui, sans-serif"
    fontSize: clamp(1.25rem, 2.6vw, 1.75rem)
    fontWeight: 500
    lineHeight: 1.5
    letterSpacing: 0
  titulo:
    fontFamily: "'Zen Old Mincho', 'Noto Serif JP', Georgia, serif"
    fontSize: 40px
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: 0
  seccion:
    fontFamily: "'Zen Old Mincho', 'Noto Serif JP', Georgia, serif"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: 0
  plato:
    fontFamily: "'Zen Old Mincho', 'Noto Serif JP', Georgia, serif"
    fontSize: 21px
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: 0
  precio:
    fontFamily: "'Zen Maru Gothic', system-ui, sans-serif"
    fontSize: 18px
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: 0
  cuerpo:
    fontFamily: "'Zen Maru Gothic', system-ui, sans-serif"
    fontSize: 16px
    fontWeight: 500
    lineHeight: 1.65
    letterSpacing: 0
  nota:
    fontFamily: "'Zen Maru Gothic', system-ui, sans-serif"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.5
    letterSpacing: 0
  rotulo:
    fontFamily: "'Zen Maru Gothic', system-ui, sans-serif"
    fontSize: 14px
    fontWeight: 700
    lineHeight: 1.5
    letterSpacing: 0.08em

rounded:
  campo: 14px
  foto: 20px
  hoja: 20px
  pildora: 9999px
  luna: 50%

spacing:
  base: 4px
  margen: 20px
  bloque: 24px
  seccion: 48px
  toque: 48px
  escena: clamp(6rem, 16vh, 10rem)

components:
  boton-principal:
    backgroundColor: "{colors.acento}"
    textColor: "{colors.sobre-acento}"
    borderColor: "{colors.acento}"
    typography: "{typography.precio}"
    rounded: "{rounded.pildora}"
    height: 48px
    padding: 0 24px
  boton-principal-hover:
    backgroundColor: "{colors.acento-hover}"
    textColor: "{colors.sobre-acento}"
  boton-secundario:
    backgroundColor: transparent
    textColor: "{colors.texto}"
    borderColor: "{colors.borde}"
    typography: "{typography.precio}"
    rounded: "{rounded.pildora}"
    height: 48px
    padding: 0 20px
  tarjeta-plato:
    backgroundColor: "{colors.superficie}"
    textColor: "{colors.texto}"
    rounded: "{rounded.hoja}"
    padding: 16px
  hoja:
    backgroundColor: "{colors.superficie}"
    textColor: "{colors.texto}"
    rounded: "{rounded.hoja}"
  campo:
    backgroundColor: "{colors.superficie-alta}"
    textColor: "{colors.texto}"
    borderColor: "{colors.borde}"
    typography: "{typography.cuerpo}"
    rounded: "{rounded.campo}"
    height: 48px
  precio:
    textColor: "{colors.acento-texto}"
    typography: "{typography.precio}"
  barra-pedido:
    backgroundColor: "{colors.acento}"
    textColor: "{colors.sobre-acento}"
    rounded: "{rounded.pildora}"
    height: 48px
  portada-escena:
    backgroundColor: "{colors.fondo}"
    textColor: "{colors.texto}"
    typography: "{typography.portada}"
    height: 100svh
  capitulo-entrada:
    backgroundColor: "{colors.fondo}"
    textColor: "{colors.texto}"
    typography: "{typography.capitulo}"
    height: 100svh
  interruptor-sonido:
    backgroundColor: transparent
    textColor: "{colors.texto}"
    borderColor: "{colors.borde}"
    typography: "{typography.nota}"
    rounded: "{rounded.pildora}"
    height: 48px
---

# DESIGN.md · Kaonashi «Linterna»

> **Este documento manda en todo lo visual.** Si un componente, una pantalla o una skill de diseño contradice este archivo, gana este archivo. Para cambiar una regla, primero se cambia aquí, con aprobación del equipo, y después el código.
> - **Tokens en código:** `src/styles/linterna.css` (Tailwind 4, `@theme`).
> - **Historia y detalle de cada decisión:** `docs/DISENO.md`.
> - **Técnicas de referencia para la inmersión:** `docs/referencias/frenessi.md`.

## Overview

Kaonashi abre de tarde y de noche. El sitio se ve como **una mesa con poca luz**: fondo de laca tibia (`{colors.laca}` #1F1A16), tarjetas de madera (`{colors.madera}` #2B241E) y una linterna ámbar (`{colors.linterna}` #E2A24A) que ilumina **una sola cosa por pantalla**: la acción principal. Es un restaurante familiar inspirado en el cine de animación japonés. El tono es cálido, íntimo, contemplativo y algo nostálgico: «No es blando. No es lento. Es contenido. Es cuidado.»

La capa **Inmersión** (al final) lleva esa mesa a una experiencia de cine, con escenas a pantalla completa, video de portada y una carta contada por capítulos. No cambia lo esencial: se lee a pleno sol, el scroll es el del navegador y la carta y el pedido siempre están a un toque.

**Características clave:**
- **Una sola linterna:** un relleno ámbar por pantalla visible («Ver la carta», «Agregar · precio», «Ver tu pedido»). Lo secundario lleva borde bronce.
- **AAA siempre:** todo el texto de lectura va en `{colors.shoji}` (14:1 sobre laca). `{colors.vapor}` solo para texto decorativo de 24 px o más sobre laca.
- **Dos familias con japonés:** Zen Old Mincho 600 en títulos y Zen Maru Gothic 500/700 en todo lo demás. Nunca pesos finos.
- **Forma por jerarquía:** lo que se toca es píldora; lo que contiene, hoja de 20 px; las fotos van con marco cálido o, si tienen fondo oscuro, como «luna».
- **La luz da la profundidad:** sombras mínimas y un resplandor ámbar por pantalla.
- **Fotos honestas:** las que sube el equipo, sin generar, retocar ni fundir con el fondo.
- **Cocina cerrada = linterna atenuada:** el ámbar se apaga y el foco del teclado sigue en ámbar.

## Colors

### Materiales (primitivos)

| Token | Hex | Rol |
| :--- | :--- | :--- |
| `{colors.laca}` | #1F1A16 | Fondo de página |
| `{colors.madera}` | #2B241E | Tarjetas y hojas |
| `{colors.madera-alta}` | #362D25 | Campos, filas presionadas, botón principal con la cocina cerrada |
| `{colors.hollin}` | #4A3F35 | Solo divisores decorativos (1,7:1; nunca bordes de controles) |
| `{colors.bronce}` | #A88456 | Bordes de controles, marco de fotos (5:1 sobre laca) |
| `{colors.bronce-tenue}` | #8A6A44 | Resplandor con la cocina cerrada (solo decoración) |
| `{colors.shoji}` | #F1E7D3 | **Todo** el texto de lectura |
| `{colors.vapor}` | #B9AA92 | Texto decorativo grande (≥ 24 px) sobre laca |
| `{colors.linterna}` | #E2A24A | Relleno del acento, indicador activo, anillo de foco |
| `{colors.linterna-clara}` | #F0BE73 | Precios en ámbar y hover del botón principal |
| `{colors.ciruela}` | #F4AE9C | Errores |
| `{colors.musgo}` | #C3D09E | Confirmaciones |

### Roles

Las pantallas usan roles, nunca primitivos: `bg-fondo`, `bg-superficie`, `bg-superficie-alta`, `border-divisor`, `border-borde`, `text-texto`, `text-texto-grande-suave`, `bg-acento`, `border-acento-borde`, `text-acento-texto`, `bg-acento-hover`, `text-sobre-acento`, `border-indicador`, `outline-foco`, `shadow-linterna`, `text-error` y `text-exito`.

### Contraste que obliga

| Texto \ fondo | laca | madera | madera-alta |
| :--- | ---: | ---: | ---: |
| shoji | 14,1 | 12,5 | 11,0 |
| linterna-clara | 10,1 | 9,0 | 7,9 |
| linterna | 7,8 | 6,9 ✗ | 6,1 ✗ |
| vapor | 7,6 | 6,7 ✗ | 5,9 ✗ |

- Por eso los precios van en `linterna-clara` y nunca en `linterna`.
- **`{colors.velo}` (Inmersión):** degradado de laca sobre video o foto. **El texto solo se apoya donde el velo es laca opaca al 95 % o más**, para que shoji siga por encima de 7:1 aunque el video tenga un destello blanco.

### Ámbar con medida

- Un relleno ámbar y un resplandor por pantalla.
- Texto ámbar solo en precios y en la navegación activa.
- Nada de fondos grandes en ámbar, degradados de color ni neón.

## Typography

### Font Family

- **Zen Old Mincho** (600 y 700): títulos, nombres de platos, kanji de sección y escalas de Inmersión.
- **Zen Maru Gothic** (500 y 700): cuerpo, precios, botones y formularios.
- **Respaldo:** Noto Serif JP o Georgia para los títulos; la fuente del sistema para el texto.
- **Carga:** Google Fonts con `display=swap`, solo esos pesos.

### Hierarchy

| Token | Tamaño | Peso | Interlineado | Interletra | Uso |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `{typography.escena}` | clamp(4.5rem, 24vw, 13rem) | 600 | 1 | 0,12em | Kanji de capítulo de la carta impresa (拉麺, 寿司…), en vapor sobre laca. Decorativo: `aria-hidden` |
| `{typography.portada}` | clamp(2.75rem, 10vw, 6.5rem) | 600 | 1,02 | −0,01em | Título de la escena de portada |
| `{typography.capitulo}` | clamp(2.25rem, 7vw, 4.5rem) | 600 | 1,05 | 0 | Nombre del capítulo («Ramen») |
| `{typography.entrada}` | clamp(1.25rem, 2.6vw, 1.75rem) | 500 | 1,5 | 0 | Una línea que abre una escena |
| `{typography.titulo}` | 40 px (56 px ≥ 1024 px) | 600 | 1,1 | 0 | Título de página |
| `{typography.seccion}` | 28 px | 600 | 1,2 | 0 | Títulos de sección |
| `{typography.plato}` | 21 px | 600 | 1,3 | 0 | Nombre del plato |
| `{typography.precio}` | 18 px | 700 | 1,3 | 0 | Precios (`tabular-nums`) y etiquetas de botón |
| `{typography.cuerpo}` | 16 px | 500 | 1,65 | 0 | Descripciones y párrafos |
| `{typography.rotulo}` | 14 px | 700 | 1,5 | 0,08em | «Capítulo 2 · Ramen». En minúscula normal |
| `{typography.nota}` | 14 px | 500 | 1,5 | 0 | Leyendas y metadatos |

### Principles

- **Contraste de escala, no de peso.** Lo cinematográfico viene del salto entre 14 px y 13 rem, y del aire alrededor. El peso nunca baja de 500 en lectura ni de 600 en títulos.
- **Sin mayúsculas sostenidas.** Los rótulos van en minúscula normal con un poco de interletra.
- **Líneas de lectura de 65 caracteres como máximo.** Los títulos llevan `text-balance` y los párrafos `text-pretty`.
- **El japonés que aparece es el de la carta impresa:** títulos de categoría y カオナシ. No se inventan traducciones.

## Layout

### Spacing System

- **Base:** 4 px.
- **Ritmos con nombre:**
  - `{spacing.margen}` (20 px): margen lateral en celular.
  - `{spacing.bloque}` (24 px): entre bloques.
  - `{spacing.seccion}` (48 px): entre secciones.
  - `{spacing.toque}` (48 px): mínimo táctil.
  - `{spacing.escena}` (clamp(6rem, 16vh, 10rem)): aire vertical de una escena de Inmersión.
- **Escala habitual:** 4, 8, 12, 16, 20, 24, 32, 48 y 64.

### Grid & Container

- **Contenido:** `max-w-6xl` (1152 px); lectura a `max-w-[65ch]`.
- **Carta:** una columna en celular y dos desde `md`.
- **Inmersión en escritorio:** dos columnas por capítulo. A la izquierda, el capítulo fijo (`position: sticky`); a la derecha, los platos que pasan.

### Whitespace Philosophy

- Una idea por pantalla en las escenas.
- Densidad media en las listas: la carta tiene que poder recorrerse rápido.
- El aire es parte de la calma, pero nunca esconde el precio ni el botón.

## Elevation

| Token | Uso |
| :--- | :--- |
| `shadow-hoja` | Hojas y diálogos sobre el fondo (amplia y suave) |
| `shadow-linterna` | Resplandor ámbar detrás de la foto o el kanji protagonista: **uno por pantalla** |
| `shadow-marco` | Borde cálido interno de las fotos con marco |

Las tarjetas se separan por tono (madera sobre laca), no por sombra.

## Components

### Buttons

- **`{component.boton-principal}`:** relleno linterna, texto laca, píldora, 48 px de alto, 18 px negrita. Es el único relleno ámbar de la pantalla.
- **`{component.boton-secundario}`:** borde bronce y texto shoji; hover en `superficie-alta`.
- **Con la cocina cerrada:** el principal pasa a madera-alta con borde bronce y texto shoji (11:1).
- **Foco:** contorno ámbar de 3 px (`foco-linterna`) en todo, también con la cocina cerrada.

### Cards & Sheets

- **`{component.tarjeta-plato}`:** madera, hoja de 20 px, miniatura 1:1, nombre en Mincho y precio en linterna-clara. «Agregar» o «Elegir» va como secundario.
- **Ficha del plato:** hoja inferior en celular y diálogo en escritorio, con foto 4:3. El único relleno es «Agregar · precio».
- **Barra «Ver tu pedido (n) · total»:** fija abajo, por encima de la navegación del celular, mientras haya pedido.

### Navigation

- **Encabezado:** fijo, de 64 px, con la marca, el idioma, el pedido y, en Inmersión, el interruptor de sonido.
- **Celular:** barra inferior con Inicio, Carta, Reservas y Tu cuenta.
- **Carta:** pestañas de categoría con subrayado de 2 px en `indicador`, fijas bajo el encabezado. La categoría va en la URL (`?cat=ramen`).

### Inputs

`{component.campo}`: madera-alta, borde bronce, 48 px y etiqueta visible arriba (nunca solo un placeholder).

### Photos

- **`foto-marco`** (fondo claro): esquinas de 20 px y borde bronce de 1,5 px. Nunca se recortan en círculo.
- **`foto-luna`** (fondo oscuro): círculo con resplandor. Cada plato declara `fondoFoto`; nunca se adivina.
- **Nunca hay texto sobre una foto.** La única excepción es el velo de Inmersión, con la regla del 95 %.

## Do's and Don'ts

**Sí:**
- Un relleno ámbar y un resplandor por pantalla.
- Texto de lectura en shoji, con 16 px y peso 500 como mínimo, y 48 px como mínimo en lo táctil.
- Animar solo `transform` y `opacity`, y respetar `prefers-reduced-motion` en todo.
- Animaciones que nacen de un gesto (agregar, abrir), porque muestran qué cambió.
- Vocabulario de marca: «entregas», «brindar», «Agregar», «Ver tu pedido».

**No:**
- Dibujos, siluetas, logos o imágenes de personajes de Studio Ghibli, ni la música de sus películas.
- Degradados morados, neón, glassmorphism, brillo «startup» ni la fuente Inter.
- Rebotes, parpadeos, desenfoques animados ni texto que se decodifica.
- Secuestrar el scroll: smooth scroll de terceros, pantallas que bloquean la entrada o scroll que salta solo.
- Pesos finos (≤ 300) sobre fondo oscuro, y mayúsculas sostenidas.
- Sonido que suena sin que la persona lo pida.

## Responsive Behavior

| Nombre | Ancho | Cambios clave |
| :--- | :--- | :--- |
| Celular | < 768 px | Una columna, barra inferior de navegación y barra de pedido encima. Escenas en una columna. En la carta, la entrada del capítulo ocupa la pantalla y los platos van debajo. |
| Tableta | 768–1023 px | Carta en dos columnas; escenas igual que en celular. |
| Escritorio | ≥ 1024 px | Navegación en el encabezado. Título de página de 56 px. En Inmersión, capítulo fijo a la izquierda y platos a la derecha. Luz que sigue al mouse. |
| Ancho | > 1440 px | El contenido se queda en 1152 px; el video y los fondos de escena ocupan todo el ancho. |

### Touch Targets

- 48 × 48 px como mínimo en todo lo que se toca, también el interruptor de sonido.
- Las miniaturas que abren la ficha no reciben foco (el nombre del plato ya es el botón).

### Collapsing Strategy

- Las columnas se reducen; nunca se reordenan las filas.
- Lo que en escritorio queda fijo con `sticky`, en celular fluye normal.
- El riel horizontal, si alguna vez se usa, existe solo en escritorio.

## Inmersión

> Estado: **dirección aprobada para proponer** (13 dic 2026). Las escenas concretas esperan la aprobación del boceto antes de programarse.

### Principios

1. **El scroll es del navegador.** No hay smooth scroll de terceros, ni pantallas que bloquean, ni secciones que capturan la rueda. Se puede usar `position: sticky` y animaciones que *leen* el scroll (`useScroll` de motion), nunca que lo *mueven*.
2. **Camino corto siempre.** En cualquier punto de la página hay, a un toque, «Ver la carta» o «Ver tu pedido»: el botón de la portada, la barra inferior del celular, las pestañas de la carta y la barra de pedido. Las pestañas de la carta saltan directo a los platos del capítulo, no a su entrada.
3. **Una escena, una idea.** Cada escena tiene un solo protagonista (una foto, un kanji o una frase) y una sola luz.
4. **El movimiento es luz, no acrobacia.** Las cosas aparecen, se acercan un poco o cambian de luz. Nada gira, rebota ni vuela sin un gesto de la persona.
5. **Sin movimiento, igual de completa.** Con `prefers-reduced-motion` se ve todo, quieto, en el mismo orden.

### Portada con video de fondo

**Escena «Llegada»:** `100svh`, con el video detrás del velo y el título en `{typography.portada}` donde el velo ya es opaco. Lleva «Ver la carta» (principal) y «Reservar» (secundario).

**Formato del video:**
- **Fuentes:** WebM (VP9) primero y MP4 (H.264) de respaldo, para Safari.
- **Peso:** menos de 2 MB por clip.
- **Duración:** 6–10 s en bucle, sin audio (pista de audio eliminada) y sin texto quemado.
- **Encuadre:** vertical 720 × 1280 para celular y horizontal 1280 × 720 para escritorio, con `<source media>`.

**Póster:**
- En AVIF/WebP, de menos de 150 KB.
- Es el fotograma de inicio y siempre está.
- Si no hay video, el póster solo ya completa la escena.

**Cuándo se carga:**
- El `<video>` lleva `muted playsinline loop preload="none"` y `poster`, sin `src`.
- Un script agrega las fuentes **solo si** se cumplen todas estas condiciones:
  - movimiento sin restricción;
  - `navigator.connection.saveData` distinto de `true`;
  - `effectiveType` distinto de `slow-2g`, `2g` y `3g`;
  - sin `prefers-reduced-data: reduce`.
- Se pausa cuando la portada sale de pantalla o la pestaña se oculta (`IntersectionObserver` + `visibilitychange`).

**Contenido:**
- Solo material del equipo: vapor sobre un bowl, manos que sirven, la linterna del local.
- Nunca el mural ni nada de las películas.
- Mientras no haya videos, la escena queda preparada con el póster.

**Receta de codificación** (con ffmpeg, a partir del clip del equipo):

```bash
# celular, vertical, MP4 H.264
ffmpeg -i clip.mov -an -vf "scale=720:-2,fps=24" -c:v libx264 -profile:v high -crf 28 -preset slow -movflags +faststart portada-720.mp4
# celular, WebM VP9
ffmpeg -i clip.mov -an -vf "scale=720:-2,fps=24" -c:v libvpx-vp9 -b:v 0 -crf 38 -row-mt 1 portada-720.webm
# póster (primer fotograma)
ffmpeg -i clip.mov -vframes 1 -vf "scale=720:-2" poster-720.webp
```

Si un clip pasa de 2 MB, se sube el `crf`, se acorta o se baja a 20 fps.

### Carta narrada por capítulos

**Cada categoría es un capítulo**, en el orden de la carta. El capítulo empieza con una **entrada a pantalla completa** (`{component.capitulo-entrada}`, `100svh`):
- el kanji impreso en `{typography.escena}`, en vapor y con el único resplandor;
- el rótulo «Capítulo 2 · Ramen» (`{typography.rotulo}`);
- el nombre en `{typography.capitulo}`;
- una línea en `{typography.entrada}`;
- un enlace «Ver los platos» que baja a la lista.

**Después vienen los platos como hoy:** tarjetas con precio y «Agregar», sin cambios de reglas.
- **Escritorio:** la entrada del capítulo queda fija a la izquierda mientras los platos pasan a la derecha.
- **Celular:** la entrada fluye con el scroll normal. El kanji sube un poco más lento que el texto (≤ 24 px) y se atenúa al salir. Nunca queda fijo encima de textos ni botones.

**La luz cambia de capítulo en capítulo**, como una noche que avanza: el fondo pasa entre laca y madera, y el resplandor cambia de lugar. Solo con colores de la paleta.

**Vista de lista:**
- Al buscar o filtrar, la carta vuelve a ser una lista compacta, sin entradas de capítulo.
- Las pestañas siempre llevan a los platos.

**Kanji:**
- Solo los de la carta impresa: 前菜, 共の儀, 寿司, 拉麺, 特別 y 飲み物.
- Un capítulo sin título impreso no lleva kanji: solo el número.

### Animaciones ligadas al scroll

- **Herramienta:** `useScroll` + `useTransform` de **motion**, que ya está en el proyecto. Suman unos 3 KB gzip a lo que se carga hoy.
- **No se suma GSAP** (28 KB gzip; 46 KB con ScrollTrigger) **ni Lenis** (6 KB gzip). Lenis reemplaza el scroll nativo, lo que va contra el principio 1, y GSAP no hace nada aquí que motion no haga.
- **Qué se anima:** `opacity` y `transform` (traslación ≤ 24 px, escala entre 0,96 y 1,04) del protagonista de cada escena. También el desvanecido del video al salir de la portada y el cambio de luz entre capítulos.
- **Cómo:**
  - Los valores van directo al estilo con motion values: no hay un render de React por fotograma.
  - El alto de ventana se toma estable en celular: no se recalcula cuando la barra del navegador aparece y desaparece.
- **Nunca se animan** precios, botones, la barra de pedido ni textos de lectura más allá de su aparición.
- **Con `prefers-reduced-motion`:** no hay animaciones de scroll. Todo se ve en su estado final.

### Sonido de ambiente opcional

- **Apagado por defecto.** Lo enciende un interruptor en el encabezado, con etiqueta de texto («Sonido», no solo un ícono), `aria-pressed` y 48 px.
- **Carga:**
  - El archivo se descarga **solo al encenderlo** (`preload="none"`).
  - Es un bucle de 30–60 s en Opus (`.webm`) con AAC (`.m4a`) de respaldo, de menos de 500 KB.
- **Reproducción:**
  - Volumen bajo (0,35).
  - Aparece y se apaga en 1,5 s.
  - Se pausa cuando la pestaña se oculta.
- **La elección se recuerda solo en la sesión.** En la visita siguiente vuelve a estar apagado.
- **Contenido:** ambiente propio o con licencia (lluvia suave, cocina, cerámica). Nunca música de las películas.

### Escala tipográfica cinematográfica

- Son los tokens `escena`, `portada`, `capitulo`, `entrada` y `rotulo` de Typography.
- Los tamaños crecen con el ancho (`clamp`); los pesos y la regla AAA no cambian.
- El kanji de escena es decorativo: `aria-hidden`, en vapor sobre laca (7,6:1). El nombre del capítulo, en shoji, es el título real (`h2`).

### Rendimiento en Android de gama media

- **Presupuesto de la portada con Inmersión:**
  - JS extra de menos de 10 KB gzip;
  - imagen protagonista (póster) de menos de 150 KB;
  - video de menos de 2 MB, y solo con buena conexión.
- **Prohibido:** filtros animados (`blur`), `mix-blend-mode` en capas grandes, `backdrop-filter` sobre video, y canvas o WebGL de fondo.
- **Ahorro:** las capas que no se ven no animan. Un `IntersectionObserver` pausa el video y los bucles.

## Agent Prompt Guide

**Referencia rápida:**

| Para… | Usa |
| :--- | :--- |
| Fondo | `bg-fondo` (#1F1A16) |
| Tarjeta | `bg-superficie` (#2B241E) |
| Texto | `text-texto` (#F1E7D3) |
| Precio | `text-acento-texto` (#F0BE73) |
| Acción principal | `bg-acento` (#E2A24A), una por pantalla |
| Bordes | `border-borde` (#A88456) |
| Títulos | `font-titulo` (Zen Old Mincho 600) |
| Texto | `font-texto` (Zen Maru Gothic 500/700) |

**Prompts listos:**
- «Crea una tarjeta de plato Linterna: `bg-superficie rounded-hoja p-4`, miniatura 1:1 con `foto-marco`, nombre en `font-titulo text-plato`, precio en `text-acento-texto text-precio font-bold tabular-nums` y botón secundario con borde bronce. Sin sombras grises.»
- «Crea una escena de capítulo de Inmersión: `min-h-svh bg-fondo`, kanji impreso en tamaño `escena`, en vapor y `aria-hidden`, con un solo resplandor `shadow-linterna`; rótulo en minúscula con interletra 0,08em; nombre `h2` en tamaño `capitulo`, en shoji; una línea en tamaño `entrada`; enlace "Ver los platos". Aparición con `useScroll`/`useTransform` (solo `opacity` y `translateY` ≤ 24 px) y quieta con `prefers-reduced-motion`.»
- «Crea la portada de Inmersión: `<video muted playsinline loop preload="none" poster>` sin `src`, cuyas fuentes WebM y MP4 agrega un script solo con buena conexión y movimiento permitido; velo de laca; título en tamaño `portada` donde el velo es opaco; "Ver la carta" como único relleno ámbar y "Reservar" como secundario.»

## Known Gaps

- **Videos:** todavía no hay clips del equipo (`../fotos` tiene solo fotos de platos). La portada usa el póster hasta que lleguen.
- **Sonido de ambiente:** falta el archivo, propio o con licencia.
- **Fotos sobre fondo oscuro («luna»):** hay tomas nuevas de Mononoke y del ramen tempura que hay que revisar una por una antes de usarlas.
- **Panel de administración:** su tema claro está pendiente (`docs/DISENO.md` §13); este documento cubre el sitio de clientes.
- **Conflicto resuelto aquí:** `docs/DISENO.md` §7 decía «no hay entradas animadas sección por sección». Inmersión lo cambia para las escenas y los capítulos, dentro de las reglas de arriba. Las listas, los formularios y el pedido siguen sin animaciones de entrada.
