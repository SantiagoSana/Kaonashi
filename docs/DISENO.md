# Sistema de diseño Kaonashi: «Linterna»

> Estado: **base aprobada el 7 dic 2026** para el sitio de clientes. Migrados: estructura común (raíz `SitioCliente`, navegación, pie), portada (`Home`) y carta (`Menu`). El panel de administración tiene su propio tema claro (§13), que se propondrá aparte.
> Tokens: `src/styles/linterna.css` (Tailwind 4, `@theme`). Si cambias un valor aquí, cámbialo también allá.
> Contexto del negocio: `docs/contexto/NEGOCIO.md`.
> **Desde el 13 dic 2026, `DESIGN.md` (raíz) manda en todo lo visual** y suma la capa «Inmersión». Este documento queda como historia y detalle de Linterna.

## 1. La idea

Kaonashi abre de tarde y de noche. El sitio se ve como una mesa con poca luz: fondo de laca tibia y una lámpara que ilumina cada plato. Es una experiencia lenta, contenida y cálida. No es un bar ni una app de entregas.

Principios:

1. **La luz es el acento.** El ámbar aparece donde hay algo que hacer o que mirar, y en ningún otro sitio.
2. **Se lee a pleno sol.** Todo el texto de lectura cumple el nivel AAA (7:1). La atmósfera nunca justifica perder legibilidad.
3. **Lo operativo se cuenta con calma.** El horario es un ritmo y la cocina cerrada «descansa», pero el dato siempre es claro.
4. **Fotos honestas.** Se muestran tal como son. No se generan, no se retocan y no se funden con el fondo.

## 2. Paleta

### Primitivos (materiales)

| Token | Hex | Uso |
| :--- | :--- | :--- |
| `laca` | `#1F1A16` | Fondo de página |
| `madera` | `#2B241E` | Tarjetas y hojas |
| `madera-alta` | `#362D25` | Campos de formulario, filas presionadas |
| `hollin` | `#4A3F35` | Divisores decorativos (nunca bordes de controles) |
| `bronce` | `#A88456` | Bordes de controles, marco de fotos, linterna atenuada |
| `bronce-tenue` | `#8A6A44` | Resplandor de la cocina cerrada (solo decoración) |
| `shoji` | `#F1E7D3` | **Todo** el texto de lectura |
| `vapor` | `#B9AA92` | Solo texto decorativo grande (≥ 24 px) sobre laca |
| `linterna` | `#E2A24A` | Relleno del acento: botón principal, estado activo, foco |
| `linterna-clara` | `#F0BE73` | Texto en ámbar (precios) y hover del botón |
| `ciruela` | `#F4AE9C` | Errores |
| `musgo` | `#C3D09E` | Confirmaciones |

### Roles semánticos (las pantallas usan estos, no los primitivos)

| Rol (clase Tailwind) | Valor | Cocina cerrada |
| :--- | :--- | :--- |
| `bg-fondo` | laca | igual |
| `bg-superficie` | madera | igual |
| `bg-superficie-alta` | madera-alta | igual |
| `border-divisor` | hollin | igual |
| `border-borde` | bronce | igual |
| `text-texto` | shoji | igual |
| `text-texto-grande-suave` | vapor | igual |
| `bg-acento` (relleno del botón principal) | linterna | **madera-alta** |
| `border-acento-borde` (borde del botón principal) | linterna | **bronce** |
| `text-acento-texto` | linterna-clara | **shoji** |
| `bg-acento-hover` | linterna-clara | **hollin** |
| `text-sobre-acento` | laca | **shoji** |
| `border-indicador` (pestaña activa, opción elegida) | linterna | **bronce** |
| `outline-foco` | linterna | **igual (el foco nunca se apaga)** |
| `resplandor` (`shadow-linterna`) | ámbar al 28 % | bronce al 14 % |
| `text-error` / `text-exito` | ciruela / musgo | igual |

### Contraste medido (WCAG 2.x)

| Texto \ fondo | laca | madera | madera-alta |
| :--- | ---: | ---: | ---: |
| shoji | 14,1 | 12,5 | 11,0 |
| linterna-clara (precios) | 10,1 | 9,0 | 7,9 |
| linterna | 7,8 | **6,9 ✗** | 6,1 ✗ |
| vapor | 7,6 | **6,7 ✗** | 5,9 ✗ |
| ciruela | 9,4 | 8,3 | 7,3 |
| musgo | 10,5 | 9,3 | 8,2 |
| laca sobre linterna (botón) | 7,8 | | |
| laca sobre linterna-clara (hover) | 10,1 | | |

Por eso:

- **Los precios van en `linterna-clara`, no en `linterna`.** `linterna` no llega a 7:1 sobre las tarjetas, así que queda solo como relleno de botones, indicadores y anillo de foco.
- **El texto pequeño va siempre en shoji.** `vapor` queda para texto decorativo grande sobre laca (por ejemplo, el kanji de una sección), nunca para descripciones, notas ni leyendas.
- Bordes de controles en `bronce` (5:1 sobre laca, 4,4:1 sobre madera; el mínimo para elementos de interfaz es 3:1). `hollin` (1,7:1) solo separa contenido y no marca ningún control.

### Reglas para leer a pleno sol

- Cuerpo mínimo de 16 px con peso 500. Sobre fondo oscuro, los pesos finos (300 o menos) se «comen» con el brillo: no se usan.
- Precios en 18 px y negrita, con `tabular-nums`.
- Botones con un mínimo de 48 px de alto y etiqueta en 16–18 px negrita. Las áreas táctiles miden 48 × 48 px como mínimo.
- Nunca hay texto sobre una foto.
- No se usa el blanco puro: `shoji` deslumbra menos sobre fondo oscuro.
- Prueba obligatoria antes de aprobar una pantalla: celular al máximo brillo, en exteriores.

### Ámbar con medida («lámpara encendida, no bar»)

- En cada pantalla visible hay **un solo relleno ámbar**: la acción principal («Agregar» en la ficha del plato, «Ver tu pedido» en la barra inferior). Los botones secundarios van con borde `bronce` y texto shoji.
- El texto ámbar se reserva para los precios y para el elemento activo de la navegación.
- El resplandor (`shadow-linterna`) aparece en un solo lugar por pantalla: detrás de la foto protagonista.
- Nada de fondos grandes en ámbar, degradados ni neón.

## 3. Tipografía

| Rol | Familia | Pesos | Uso |
| :--- | :--- | :--- | :--- |
| `font-titulo` | **Zen Old Mincho** | 600, 700 | Títulos, nombres de platos y kanji de sección |
| `font-texto` | **Zen Maru Gothic** | 500, 700 | Cuerpo, precios, botones y formularios |

Las dos familias incluyen japonés, así que «Ramen» y «拉麺» comparten el mismo trazo. Zen Old Mincho aporta lo nostálgico y Zen Maru Gothic, con sus terminaciones redondas, lo familiar. Respaldo: Noto Serif JP o Georgia para títulos y la fuente del sistema para el texto.

Carga: Google Fonts en `index.html`, con `display=swap` y **solo** los pesos de la tabla (Zen Old Mincho 600 y 700; Zen Maru Gothic 500 y 700). Si una pantalla necesita otro peso, se agrega aquí primero. Las fuentes heredadas (Shippori, Zen Kaku, Noto Sans JP, JetBrains Mono) ya se retiraron; el panel de administración usa estas mismas dos familias hasta que tenga su tema claro.

### Escala (móvil primero)

| Clase | Tamaño / interlineado | Familia y peso | Uso |
| :--- | :--- | :--- | :--- |
| `text-titulo` | 40 / 44 px | titulo 600 | Título de página («Ramen») |
| `text-seccion` | 28 / 34 px | titulo 600 | Títulos de sección |
| `text-plato` | 21 / 27 px | titulo 600 | Nombre del plato |
| `text-precio` | 18 / 23 px | texto 700 | Precios y etiquetas de botón |
| `text-cuerpo` | 16 / 26 px | texto 500 | Descripciones y párrafos |
| `text-nota` | 14 / 21 px | texto 500 | Leyendas y metadatos (en shoji, nunca menos de 14 px) |

En escritorio (≥ 1024 px), `text-titulo` puede subir a 56 px; el resto se mantiene. Las líneas de lectura miden como máximo 65 caracteres (`max-w-[65ch]`). Se usa minúscula normal: nada de etiquetas en mayúsculas sostenidas.

## 4. Espaciado

Se conserva la base de 4 px de Tailwind (`p-1` = 4 px, `p-4` = 16 px…) y se suman ritmos con nombre:

| Token | Valor | Uso |
| :--- | :--- | :--- |
| `margen` (`px-margen`) | 20 px | Margen lateral de página en celular |
| `bloque` (`gap-bloque`) | 24 px | Entre bloques de una sección |
| `seccion` (`mt-seccion`) | 48 px | Entre secciones |
| `toque` (`min-h-toque`) | 48 px | Mínimo de cualquier objetivo táctil |

Escala de uso habitual: 4, 8, 12, 16, 20, 24, 32, 48, 64. Para separar filas de una lista se usan 16 px y un divisor `hollin`.

## 5. Radios

| Token | Valor | Uso |
| :--- | :--- | :--- |
| `rounded-pildora` | 9999 px | Botones, chips, selector de picante, barra de pedido |
| `rounded-hoja` | 20 px | Tarjetas, hojas inferiores, diálogos |
| `rounded-foto` | 20 px | Fotos con marco |
| `rounded-campo` | 14 px | Campos de formulario |
| círculo | 50 % | Solo fotos «luna» (fondo oscuro), grandes o en miniatura. Las fotos de fondo claro nunca se recortan en círculo |

Los radios dependen de la jerarquía: lo que se toca es una píldora, lo que contiene es una hoja. No hay un radio único para todo.

## 6. Sombras y luz

Sobre un fondo oscuro, una sombra casi no se ve: la profundidad la da la luz.

| Token | Uso |
| :--- | :--- |
| `shadow-hoja` | Separa una hoja o diálogo del fondo (sombra amplia y suave) |
| `shadow-linterna` | Resplandor ámbar detrás de la foto protagonista (uno por pantalla) |
| `shadow-marco` | Borde cálido interno de las fotos con marco |

No hay sombras grises idénticas bajo cada tarjeta. Las tarjetas se distinguen por el tono de la superficie (`madera` sobre `laca`).

## 7. Movimiento

| Token | Valor | Uso |
| :--- | :--- | :--- |
| `--duracion-rapida` | 160 ms | Respuesta al tocar un botón |
| `--duracion-media` | 280 ms | Abrir o cerrar hojas, interruptores |
| `--duracion-lenta` | 600 ms | Cambios de luz (encender o atenuar la linterna) |
| `ease-calma` | `cubic-bezier(.22,.61,.36,1)` | Entradas |
| `ease-salida` | `cubic-bezier(.4,0,1,1)` | Salidas (más rápidas que las entradas) |
| `animate-respirar` | 7 s, opacidad 0,85 ↔ 1 | Respiración del resplandor de la foto protagonista |

Reglas:

- **Un solo momento de luz por pantalla:** el resplandor que respira. No hay entradas animadas sección por sección.
- Las animaciones que nacen de un gesto (abrir el pedido, agregar un plato) sí son bienvenidas, porque muestran qué cambió.
- **`prefers-reduced-motion`:** toda animación de luz se escribe con `motion-safe:` (`motion-safe:animate-respirar`, `motion-safe:transition-colors`). Además, `linterna.css` apaga `animate-respirar` con reducción de movimiento. Con movimiento reducido, los cambios de estado (como la cocina cerrada) se aplican al instante, sin transición.
- Solo se animan `opacity`, `transform` y colores; nunca el ancho ni el alto.

## 8. Fotografía

### Hoy: fotos sobre fondo claro → **marco**

Las fotos actuales (`../fotos/platos`) están sobre fondo blanco o gris claro, sobre todo en cerámica negra.

- Van dentro de un marco con `foto-marco`: esquinas `rounded-foto`, borde cálido de 1,5 px en `bronce` y superficie `madera` detrás.
- **No se funden con el fondo:** nada de `mix-blend-mode`, filtros ni recortes en círculo que intenten esconder el fondo claro.
- **No se generan ni se alteran fotos.** Las imágenes son las que sube el equipo, sin modificar.
- Proporciones: 4:3 en la ficha del plato y 1:1 en miniaturas (`object-fit: cover`). La toma en tres cuartos («picada») va en la ficha grande y la cenital en miniaturas.
- Elección de la toma: la más nítida de cada serie, sin objetos del set (celulares, bordes del fondo). Se evitan, por ejemplo, `DSCN2283` (desenfocada) y las tomas de Mononoke donde se ven celulares.
- Las fotos del comedor con el mural de Studio Ghibli no se usan (riesgo de propiedad intelectual y regla del proyecto).

### Mañana: fotos sobre fondo oscuro → **luna**

Cuando haya fotos nuevas sobre fondo oscuro, se muestran sin marco con `foto-luna`: recorte circular, el bowl negro se funde con la laca y el resplandor ámbar detrás.

- Cada plato declara el fondo de su foto en `MenuItem.fondoFoto: 'claro' | 'oscuro'` (aprobado). Si falta, vale `'claro'` (`fondoFotoDe()` en `src/lib/types.ts`), y todas las fotos actuales están marcadas como `'claro'`. El componente elige `foto-marco` u `foto-luna` según ese dato; nunca se adivina. Al subir una foto nueva sobre fondo oscuro, se cambia el campo de ese plato a `'oscuro'`.
- Guía para la sesión: cenital, bowl centrado ocupando ~80 % del cuadro, fondo de tela o madera oscura, luz lateral cálida, sin reflejos duros. Sushi, bao y arroz Porco Rosso son los que más lo necesitan.

## 9. Estado «cocina cerrada»

Se activa cuando el interruptor de Operación está apagado (`useRestaurantStatus().kitchenOpen === false`, el mismo dato que ya valida el servidor). La raíz de la página recibe `data-cocina="cerrada"` y los tokens hacen el resto:

- **La linterna se atenúa:** no queda ningún relleno ámbar. El botón principal pasa a madera-alta con borde bronce y texto shoji (11:1); los indicadores activos, a bronce; los precios, a shoji, y el resplandor, a bronce tenue al 14 %. No se usa un relleno bronce con texto oscuro porque daría solo 5:1.
- **El foco del teclado sigue en ámbar.** Es accesibilidad, no atmósfera.
- La carta se puede seguir recorriendo. Los botones «Agregar» se reemplazan por el precio, en vez de quedar deshabilitados: un botón gris confunde más que su ausencia.
- La barra inferior cambia el pedido por el mensaje y el botón al horario.

Mensaje (español):

> **La cocina está descansando**
> Cada día tiene su propio ritmo. Nuestra cocina está viva.
> [ Ver el horario de hoy ] → Google Maps (`KAONASHI_CONTACT.mapsUrl`)

- Si el equipo escribió una nota en Operación (`kitchenNote`), se muestra debajo del mensaje tal cual.
- El horario **no** se escribe en la app; siempre se enlaza a Maps, que es la única fuente oficial.
- El enlace abre en una pestaña nueva con `rel="noopener"` y su texto dice adónde lleva.

## 10. Tono de microtextos

Cálido, íntimo y breve. «No es blando. No es lento. Es contenido. Es cuidado.»

| Usar | Evitar |
| :--- | :--- |
| entregas | domicilios |
| brindar, compartir | vender, ofertas, ¡compra ya! |
| repartidores | términos que les resten dignidad |
| «Agregar», «Ver tu pedido», «Pagar» | «Enviar», «Submit», «Continuar» genérico |
| frases cortas con aire | párrafos, lenguaje corporativo |

- **Botones:** un verbo que dice exactamente qué pasa. La misma acción conserva su nombre en todo el flujo: el botón «Agregar» produce el aviso «Agregado a tu pedido».
- **Errores:** qué pasó y cómo seguir, sin disculpas vagas. Ej.: «No pudimos confirmar el pago. Revisa los datos de la tarjeta o elige pagar con QR.»
- **Vacíos:** una invitación a actuar. Ej.: «Tu pedido está vacío. La carta te espera.»
- **Esperas:** prometen calidad, no velocidad. Ej.: «Estamos preparando tu pedido con calma.»
- **Pagos:** el ajuste del 4 % con tarjeta se explica antes de pagar: «Con tarjeta hay un ajuste del 4 % para mantener el equilibrio de nuestra experiencia.»
- Emojis: como máximo uno en un mensaje y nunca en botones ni como ícono. Los íconos son SVG de trazo (lucide-react).
- Personajes: se nombran a través de los platos y nunca se dibujan.
- Todos los textos van en `messages/{es,en,ja}.json`.

## 11. Componentes base (referencia para el rediseño)

| Componente | Receta |
| :--- | :--- |
| Botón principal | `bg-acento text-sobre-acento border-2 border-acento-borde rounded-pildora min-h-toque px-6 text-precio font-bold hover:bg-acento-hover foco-linterna` |
| Botón secundario | `border border-borde text-texto rounded-pildora min-h-toque px-5 foco-linterna` |
| Precio | `text-acento-texto text-precio font-bold tabular-nums` |
| Tarjeta / hoja | `bg-superficie rounded-hoja shadow-hoja` |
| Pestaña activa | texto shoji 700 y subrayado de 2 px en `indicador`; inactivas en shoji 500 (no en vapor) |
| Selector de picante | tres píldoras; la elegida lleva borde de 2 px en `indicador`, fondo `superficie-alta` y texto 700 (sin relleno ámbar: el único relleno de la pantalla es la acción principal); las otras, borde `borde`. Es un grupo de opciones accesible con `aria-pressed` o radios |
| Campo | `bg-superficie-alta border border-borde rounded-campo min-h-toque text-cuerpo`; etiqueta visible arriba, nunca solo un placeholder |

## 12. Implementación y pendientes

- Los tokens viven en `src/styles/linterna.css`, importado desde `src/index.css`. Usan nombres nuevos (`fondo`, `acento`, `text-cuerpo`, `rounded-hoja`…), así que **no cambian ninguna pantalla actual**. Los temas heredados (`aburaya`, `bosque`, variables `--background`, `--primary`…) siguen funcionando hasta que se migre cada pantalla.
- Hecho: fuentes cargadas en `index.html`, campo `fondoFoto` y retiro del selector de temas (la pantalla «Apariencia» / `BrandingAdmin`, sus permisos `branding:*`, el tema «Bosque» y el estado `theme` de la app).
- Hecho: `SitioCliente` pone `data-cocina` en la raíz del sitio de clientes según `useRestaurantStatus()` y comparte el estado con `useCocina()`; `CocinaDescansa` muestra el aviso de §9; `FotoPlato` aplica marco o luna según `fondoFoto` (sin foto real, la portada no muestra imagen protagonista); `Price` tiene la variante `linterna` (cifras tabulares sin monoespaciada). Navegación, pie y portada ya usan los tokens. En celular la barra inferior tiene 4 entradas (Inicio, Carta, Reservas, Tu cuenta); Recompensas queda en el pie y en el menú de escritorio. Los precios se muestran siempre en COP: el selector de moneda no aparece (la lógica sigue en el código, apagada con `DISPLAY_CURRENCY_ENABLED`).
- Carta: pestañas de sección con subrayado (la sección va en la URL, `?cat=ramen`), búsqueda con etiqueta visible, filtros plegados (orden y alérgenos), platos en lista con miniatura 1:1 y «Agregar»/«Elegir» como botón secundario. La ficha es una hoja inferior en celular y un diálogo en escritorio: foto 4:3, opciones como radios o casillas con la receta del selector de picante, y el único relleno ámbar en «Agregar · precio». La barra «Ver tu pedido (n) · total» aparece cuando hay pedido; con la cocina cerrada muestra «La cocina está descansando» y el enlace al horario, y los botones «Agregar» desaparecen. `SitioCliente` abre el pedido (`useSitio().abrirPedido`) y avisa cuando hay barra para que el botón del concierge suba.
- Recetas compartidas en `src/components/linterna.tsx`: `botonPrincipal`, `botonSecundario`, `botonIcono`, `enlace`, `campo`, `etiqueta`, `chip`, `hoja`, `opcion(on)`, `EncabezadoPagina`, `Mensaje` y el hook `useDialogo` (foco dentro del diálogo, Tab atrapado, Escape cierra, el fondo no se desplaza y el foco vuelve al botón que lo abrió).
- Hecho: todas las pantallas de clientes usan Linterna. Pedido (`CartDrawer`), checkout, seguimiento (sin el mapa simulado del repartidor), reservas (WhatsApp primero; el formulario pide «hora aproximada» en texto libre, guarda la solicitud por confirmar y abre WhatsApp con el mensaje escrito), cuenta, landing de campaña, omikuji, recompensas, canje, legal, «Tiempos humanos», pago simulado, login de clientes y concierge. Las reglas de negocio (4 % con tarjeta, 800 m, Uber Envíos, pagos en línea) no cambiaron: solo su presentación.
- Hecho: `index.html` ya no carga las fuentes heredadas; `index.css` usa Zen Old Mincho y Zen Maru Gothic también en el panel, y `ui-monospace` para `.font-mono-numbers`.
- Hecho: `DishArt` se retiró (ninguna pantalla lo usaba).
- Pendiente: retirar los temas heredados cuando el panel tenga su tema claro (§13).

## 13. Panel de administración: tema claro aparte

Decisión del 7 dic 2026: **el panel no usa Linterna.** El sitio de clientes es Linterna; el panel lleva un tema claro y funcional.

- **Prioridad:** lectura rápida con luz de cocina o de día. Fondo claro, texto oscuro con contraste AAA y densidad media.
- **La marca solo como acento:** Zen Old Mincho en los títulos de página, el ámbar o el bronce en el botón principal y en los estados activos (navegación, filtros seleccionados). El cuerpo, las tablas y las cifras usan una sans muy legible con números tabulares.
- **Gráficos:** se diseñan con la skill dataviz, con una paleta categórica validada sobre el fondo claro.
- **Pendiente:** la propuesta de tokens del panel (`@theme` con un prefijo propio para no mezclarse con Linterna) y su aprobación antes de tocar pantallas.
