# Créditos de componentes de terceros

Este repositorio es público. Cada componente que se adapta de otra fuente queda anotado aquí con su origen, su autor y su licencia, y su archivo conserva el aviso de copyright. Antes de copiar un componente nuevo se confirma su licencia en la fuente original, no solo en la cabecera del archivo.

| Componente en Kaonashi | Original | Autor / proyecto | Licencia | Qué se tomó y qué cambió |
| :--- | :--- | :--- | :--- | :--- |
| `src/components/carta-viva/QuizEresLoQueComes.tsx` (quiz «Eres lo que comes») | [Poll Survey](https://21st.dev/@infiniterraetincelle/components/poll-survey) | PrequelUI Animate ([repositorio](https://github.com/prequelui/prequelui-animate)), publicado en 21st.dev por infiniterraetincelle | MIT, `Copyright (c) 2026 Vidhal` ([LICENSE](https://github.com/prequelui/prequelui-animate/blob/main/LICENSE), consultado el 7 dic 2026) | Se tomó la estructura: tarjetas de opción con `role=radio`, flechas del teclado y foco itinerante, anuncio para lectores de pantalla, barra de avance y paso de pregunta con dirección. Cambió: estilo «La carta que cobra vida», transiciones cortas con ease-out fuerte (250 ms al entrar, 180 ms al salir) sin resorte ni rebote, `LazyMotion` + `m` (en vez del componente `motion` completo) y la pantalla final es la tarjeta del plato real con precio del servidor, frase, alérgenos y «Agregar». |

## Hecho a mano, sin código de terceros

Los efectos del inicio siguen el prototipo propio aprobado (`docs/referencias/carta-viva/`), con animaciones de CSS nativas. No se tomó código de terceros.

## Dependencias

- `motion` (MIT, Motion Division Ltd.): ya estaba en `package.json`; ahora se usa en el sitio de clientes (`LazyMotion` con `domAnimation` en el quiz, unos 29 KB gzip).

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
