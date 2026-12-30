/** Screens already in the «Ensō» system: they draw their own header, and the shared pieces (bottom navigation,
 *  assistant button, footer) follow them. Add a route here when its screen moves. */
const RUTAS = ['/', '/menu', '/checkout', '/pago-simulado'];
export const esEnso = (ruta: string) => RUTAS.includes(ruta) || ruta.startsWith('/order/');
