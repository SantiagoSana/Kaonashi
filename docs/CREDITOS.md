# Créditos de componentes de terceros

Este repositorio es público. Cada componente que se adapta de otra fuente queda anotado aquí con su origen, su autor y su licencia, y su archivo conserva el aviso de copyright. Antes de copiar un componente nuevo se confirma su licencia en la fuente original, no solo en la cabecera del archivo.

| Componente en Kaonashi | Original | Autor / proyecto | Licencia | Qué se tomó y qué cambió |
| :--- | :--- | :--- | :--- | :--- |
| `src/components/interactivo/TarjetaLuz.tsx` (luz que sigue al mouse en la carta) | [Spotlight Card](https://21st.dev/@infiniterraetincelle/components/spotlight-card) | PrequelUI Animate ([repositorio](https://github.com/prequelui/prequelui-animate)), publicado en 21st.dev por infiniterraetincelle | MIT, `Copyright (c) 2026 Vidhal` ([LICENSE](https://github.com/prequelui/prequelui-animate/blob/main/LICENSE), consultado el 7 dic 2026) | Se tomó el seguimiento del puntero con un resorte de `motion`. Cambió: resorte sobreamortiguado (sin rebote) y más lento, color ámbar de Linterna a media intensidad, posición escrita en variables CSS, solo los hooks de `motion` y apagado con pantalla táctil o movimiento reducido. |
| `src/components/interactivo/QuizEresLoQueComes.tsx` (quiz «Eres lo que comes») | [Poll Survey](https://21st.dev/@infiniterraetincelle/components/poll-survey) | PrequelUI Animate ([repositorio](https://github.com/prequelui/prequelui-animate)), publicado en 21st.dev por infiniterraetincelle | MIT, `Copyright (c) 2026 Vidhal` (mismo LICENSE) | Se tomó la estructura: tarjetas de opción con `role=radio`, flechas del teclado y foco itinerante, anuncio para lectores de pantalla, barra de avance y paso de pregunta con dirección. Cambió: estilo Linterna, transiciones lentas con curva suave sin resorte ni rebote, `LazyMotion` + `m` (en vez del componente `motion` completo) y la pantalla final es la tarjeta del plato real con precio del servidor, frase, alérgenos y «Agregar». |
## Hecho a mano, sin código de terceros

| Pieza | Archivo | Nota |
| :--- | :--- | :--- |
| Lámpara que se prende (celular) | `src/components/interactivo/TarjetaLuz.tsx`, `.lampara` en `src/styles/linterna.css` | IntersectionObserver + CSS. No se tomó código de Klyv. |
| Vapor sobre los ramen | `src/components/interactivo/Vapor.tsx`, `.vapor` | Solo CSS (degradados radiales, `transform` y `opacity`); corre solo mientras la foto está en pantalla. |
| El plato vuela al pedido | `src/lib/volarAlPedido.ts`, `.vuelo-pedido` | Web Animations API del navegador (0 KB). La idea viene del ejemplo «Add to basket» del equipo de Motion, pero no se copió su código. |
| Noren en la primera visita | `src/components/interactivo/Noren.tsx`, `.noren` | Solo CSS; solo el nombre カオナシ, sin personajes ni dibujos. |
| Títulos con calma | `src/components/interactivo/Aparece.tsx`, `[data-aparece]` | Aparición simple, sin desenfoque y sin partir letras (no se usó Vertical Cut Reveal). |
| Omikuji que se desenrolla | `src/components/OmikujiModal.tsx`, `.omikuji-papel` | Una cubierta del color de la hoja se recoge hacia abajo (`transform`). |

## Dependencias

- `motion` (MIT, Motion Division Ltd.): ya estaba en `package.json`; ahora se usa en el sitio de clientes (hooks en la carta; `LazyMotion` con `domAnimation` en el quiz, unos 29 KB gzip).

La imagen «Compartir mi plato» (`src/lib/imagenQuiz.ts`) es propia: se dibuja con canvas en el navegador, sin servicios externos.

## Texto de la licencia MIT (PrequelUI Animate)

```
MIT License

Copyright (c) 2026 Vidhal

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
