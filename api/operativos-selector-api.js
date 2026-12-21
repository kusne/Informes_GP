// Entrada liviana para adelantar las lecturas sin importar formularios ni SDK.
import {
  crearLecturasOperativosCompartidas,
  obtenerOperativosPorModo
} from "../backend/aplicacion/operativos/operativos.js";
import { obtenerGuardiaFecha0600 } from "../backend/dominio/compartido/fechas/guardia-0600.js";
import { modoEnsayoActivo } from "../backend/infraestructura/ensayo/modo-ensayo.js";

// Reutilización breve, únicamente en memoria. Una nueva guardia, el límite
// horario de tolerancia o cualquier aviso de cambio invalidan la tanda.
const VIGENCIA_MS = 10000;
let tanda = null;

export function invalidarLecturaSelectorOperativos() {
  tanda = null;
}

export function leerOperativosSelector(modo, { ahora = new Date(), guardiaFecha = obtenerGuardiaFecha0600(ahora) } = {}) {
  if (modoEnsayoActivo()) return obtenerOperativosPorModo(modo, { guardiaFecha, ahora });
  const instante = ahora.getTime();
  const tramo = ahora.getHours() < 12 ? "antes-mediodia" : "despues-mediodia";
  if (!tanda || tanda.guardiaFecha !== guardiaFecha || tanda.tramo !== tramo ||
      instante < tanda.inicio || instante - tanda.inicio >= VIGENCIA_MS) {
    tanda = { guardiaFecha, tramo, inicio: instante, lecturas: crearLecturasOperativosCompartidas() };
  }

  return obtenerOperativosPorModo(modo, {
    guardiaFecha, ahora, lecturas: tanda.lecturas
  });
}

export function precargarOperativosSelector(opciones = {}) {
  // La precarga se ejecuta antes de inicializar el entorno de ensayo.
  // El shell informa explícitamente si se abrió ?ensayo o ?demo.
  if (opciones.ensayo || modoEnsayoActivo()) return Promise.resolve([]);
  return Promise.allSettled([
    leerOperativosSelector("INICIA", opciones),
    leerOperativosSelector("FINALIZA", opciones)
  ]);
}
