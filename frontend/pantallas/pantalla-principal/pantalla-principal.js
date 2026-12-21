import { leerOperativosSelector, invalidarLecturaSelectorOperativos, precargarOperativosSelector } from "../../../api/operativos-selector-api.js";
import { renderContadorOperativos } from "./componentes/contador-operativos/contador-operativos.js";
import { renderSelectorOperativoContextual } from "./componentes/selector-operativo-contextual/selector-operativo-contextual.js";
import { listarModelosInformesGP } from "../informes/modelos-informes.js";
import { renderAvisoModoEnsayo } from "./componentes/aviso-modo-ensayo/aviso-modo-ensayo.js";
import {
  modoEnsayoActivo,
  obtenerGuardiaFechaActual,
  obtenerGuardiaFecha0600,
  establecerGuardiaFechaOperativos,
  registrarGuardiaFecha
} from "../../../api/app-api.js";

const estadoPantalla = {
  modo: "",
  operativoSeleccionado: null,
  modeloInformeSeleccionado: null,
  inicioRevisionActivo: false,
  cantidadOperativos: 0,
  operativosDisponibles: [],
  modelosInformesDisponibles: []
};

let listenerEnvioRegistrado = false;
let listenerRealtimeRegistrado = false;
let listenerModeloInformeRegistrado = false;
let listenerVolverInformesRegistrado = false;
let listenerReanudacionRegistrado = false;
let timeoutRefresco = null;
let secuenciaCarga = 0;

const ID_HOST_PANTALLA_PRINCIPAL = "pantallaPrincipalHost";
const ID_PAGINA_DETALLE_INFORME = "informeDetallePaginaHost";

export async function iniciarPantallaPrincipal({ hostSelector }) {
  const host = document.querySelector(hostSelector);

  if (!host) {
    throw new Error(`No se encontró host de pantalla principal: ${hostSelector}`);
  }

  await iniciarCoordinadorSeguro();

  // La primera consulta a Supabase arranca antes de descargar/pintar el
  // aviso y el selector: ambas tareas se ejecutan en paralelo.
  const precargaInicia = obtenerOperativosSeguro("INICIA");

  // El markup principal puede venir ya pintado desde index.html para evitar
  // una pantalla vacía mientras GitHub Pages descarga módulos.
  if (!host.querySelector(".pantalla-principal")) {
    host.innerHTML = await cargarHtmlPantallaPrincipalSeguro();
  }

  await renderAvisoModoEnsayo({
    hostSelector: "#avisoModoEnsayoHost"
  });

  await iniciarSelectorModoSeguro();

  registrarListenerPostEnvio();
  registrarListenerModeloInforme();
  registrarListenerVolverInformes();

  // INICIA es el modo operativo por defecto. Así el contador y el selector
  // se cargan apenas abre la aplicación, sin exigir una selección previa.
  const selectorModo = document.querySelector("#selectorModoInformeSelect, #selectorModoInforme");
  if (selectorModo) {
    selectorModo.value = "INICIA";
    // Adelantar también una futura elección de modo: en móviles, el usuario
    // abre el desplegable nativo antes de confirmar qué informe necesita.
    const prepararEleccion = () => {
      if (!modoEnsayoActivo()) void precargarOperativosSelector({ guardiaFecha: obtenerGuardiaFecha0600() });
    };
    selectorModo.addEventListener("pointerdown", prepararEleccion);
    selectorModo.addEventListener("focus", prepararEleccion);
  }

  // INICIA se pinta y consulta en paralelo. La interfaz local no debe esperar a
  // Supabase para aparecer. Realtime se difiere hasta que el arranque crítico
  // ya terminó para que el CDN/WebSocket no compita con la primera pantalla.
  await cambiarModoPantalla("INICIA", { operativosPrefetched: precargaInicia });

  if (!modoEnsayoActivo()) {
    registrarListenerRealtime();
    registrarListenerReanudacionApp();
    programarRealtimeSeguro();
  }
}

async function cambiarModoPantalla(modo, { operativosPrefetched = null } = {}) {
  ++secuenciaCarga;
  salirVistaDetalleInformes();
  estadoPantalla.modo = normalizarModo(modo);
  estadoPantalla.operativoSeleccionado = null;
  estadoPantalla.modeloInformeSeleccionado = null;
  estadoPantalla.inicioRevisionActivo = false;

  // Mostrar INICIA/FINALIZA sin cargar aún los componentes del formulario.
  // La consulta de operativos es la primera tarea de contenido del arranque.
  if (["INICIA","FINALIZA","RELEVO","ACOPLE","RETIRO","MOVIMIENTOS","PRESENCIA_ACTIVA"].includes(estadoPantalla.modo)) {
    mostrarEsperaSeleccionOperativo(estadoPantalla.modo);
    // No permitir seleccionar una opción del modo anterior mientras llega la lista.
    const selectorHost = document.querySelector("#selectorOperativoContextualHost");
    if (selectorHost) selectorHost.innerHTML = '<div class="selector-operativo-contextual operativo-select-wrap"><select disabled><option>Cargando operativos...</option></select></div>';
    renderContadorOperativos("#contadorOperativosHost", 0);
  }

  const cambio = secuenciaCarga;
  await registrarModoSeguro(estadoPantalla.modo);
  await registrarOperativoSeguro(null);
  if (cambio !== secuenciaCarga) return;

  await recargarItemsPantalla({
    motivo: "cambio-modo",
    operativosPrefetched
  });
}

async function recargarItemsPantalla({
  motivo = "",
  operativosPrefetched = null
} = {}) {
  const carga = ++secuenciaCarga;
  const modo = estadoPantalla.modo;
  const vigente = () => carga === secuenciaCarga && modo === estadoPantalla.modo;
  const refrescoNoDestructivo = esRefrescoNoDestructivo(motivo);
  const guardiaCambiada = await sincronizarGuardiaFechaActualSeguro();
  if (!vigente()) return;

  if (!refrescoNoDestructivo) {
    estadoPantalla.operativoSeleccionado = null;
    estadoPantalla.modeloInformeSeleccionado = null;
    estadoPantalla.inicioRevisionActivo = false;
    await registrarOperativoSeguro(null);
  }

  if (!vigente()) return;
  // La revisión consulta EN CURSO al mismo tiempo que los pendientes.
  const revisionPrefetched = modo === "INICIA" ? obtenerOperativosSeguro("FINALIZA") : null;
  let items = [];

  // Hasta que se elija un operativo sólo se consultan los operativos y se
  // actualiza selector/contador. No importar ni montar personal, móviles,
  // elementos, fotos o WhatsApp durante el arranque.
  if (modo === "INFORMES") {
    items = listarModelosInformesGP();
    estadoPantalla.modelosInformesDisponibles = items;
    estadoPantalla.operativosDisponibles = [];
  } else {
    items = modo === "INICIA" && !guardiaCambiada && operativosPrefetched
      ? await operativosPrefetched
      : await obtenerOperativosSeguro(modo);
    if (!vigente()) return;

    // Si Realtime actualiza la lista mientras el usuario está completando un
    // formulario, el operativo que está editando se mantiene disponible en
    // ESTE dispositivo hasta que el usuario envíe o cambie de selección.
    // Esto también cubre el caso en que otro dispositivo haya FINALIZADO el
    // mismo operativo: no se bloquea el formulario; el último envío guardado
    // seguirá siendo el válido.
    if (refrescoNoDestructivo && estadoPantalla.operativoSeleccionado && !estadoPantalla.inicioRevisionActivo) {
      items = conservarOperativoSeleccionadoEnItems(items, estadoPantalla.operativoSeleccionado);
    }

    estadoPantalla.operativosDisponibles = items;
    estadoPantalla.modelosInformesDisponibles = [];
  }

  if (!vigente()) return;

  estadoPantalla.cantidadOperativos = items.length;

  aplicarPresentacionSegunModo(modo);

  await registrarOperativosDisponiblesSeguro({
    modo,
    operativos: modo === "INFORMES" ? [] : items
  });

  if (!vigente()) return;
  actualizarTituloContador(modo);
  aplicarSuperficieExclusivaControlMoviles(modo);

  if (modo !== "INFORMES" && modo !== "CONTROL_MOVILES") {
    renderContadorSeguro(estadoPantalla.cantidadOperativos);

    await renderSelectorOperativoSeguro({
      modo,
      items
    });

    if (!vigente()) return;
    if (modo === "INICIA") {
      // La lista principal ya es utilizable. La revisión no bloquea el arranque.
      void renderSelectorRevisionInicioSeguro({
        conservar: refrescoNoDestructivo && estadoPantalla.inicioRevisionActivo,
        operativosPrefetched: revisionPrefetched,
        vigente
      }).catch(error => console.warn("[Informes_GP] Selector revisión INICIO:", error));
    }

    if (refrescoNoDestructivo && estadoPantalla.operativoSeleccionado && !estadoPantalla.inicioRevisionActivo) {
      restaurarSeleccionVisualOperativo(estadoPantalla.operativoSeleccionado);
    }
  } else {
    const selectorHost = document.querySelector("#selectorOperativoContextualHost");
    if (selectorHost) selectorHost.innerHTML = "";
  }

  if (modo === "INFORMES" || modo === "CONTROL_MOVILES") {
    const hostDinamico = document.querySelector("#contenedorDinamicoHost");
    if (hostDinamico) hostDinamico.innerHTML = "";
  }
  // INICIA y FINALIZA se montan únicamente al elegir un operativo. Ningún
  // refresco de Realtime ni una respuesta tardía de Supabase toca el formulario.

  if (motivo) {
    console.log("[Informes_GP] Pantalla refrescada:", motivo);
  }
}

function mostrarEsperaSeleccionOperativo(modo) {
  const host = document.getElementById("contenedorDinamicoHost");
  if (!host) return;
  const titulo = ["FINALIZA","RELEVO","ACOPLE","RETIRO","MOVIMIENTOS","PRESENCIA_ACTIVA"].includes(modo) ? modo : "INICIA";
  const mensaje = ["FINALIZA","RELEVO","ACOPLE","RETIRO","MOVIMIENTOS","PRESENCIA_ACTIVA"].includes(modo)
    ? "Seleccione un operativo EN CURSO."
    : "Seleccione un operativo programado para iniciar.";
  host.innerHTML = `<section class="pantalla-mensaje"><h2>${titulo}</h2><p>${mensaje}</p></section>`;
}

function aplicarSuperficieExclusivaControlMoviles(modo) {
  const esControl = normalizarModo(modo) === "CONTROL_MOVILES";
  const cardOperativos = document.querySelector(".pantalla-principal-operativos-card");
  const hostDinamico = document.querySelector("#contenedorDinamicoHost");

  if (cardOperativos) {
    cardOperativos.style.display = esControl ? "none" : "";
  }

  if (hostDinamico) {
    hostDinamico.style.display = esControl ? "none" : "";
    if (esControl) hostDinamico.innerHTML = "";
  }
}

function recargarItemsDebounce(motivo) {
  if (timeoutRefresco) {
    clearTimeout(timeoutRefresco);
  }

  timeoutRefresco = setTimeout(async () => {
    timeoutRefresco = null;

    if (!estadoPantalla.modo) return;

    await recargarItemsPantalla({
      motivo
    });
  }, 500);
}

async function cargarHtmlPantallaPrincipalSeguro() {
  try {
    const ui = await import("../../servicios/ui/cargar-componente-html.js");

    if (typeof ui.cargarComponenteHtml === "function") {
      return await ui.cargarComponenteHtml("/frontend/pantallas/pantalla-principal/pantalla-principal.html");
    }
  } catch (error) {
    console.warn("[Informes_GP] No se pudo cargar pantalla-principal.html. Se usa fallback.", error);
  }

  return `
    <section class="pantalla-principal">
      <div id="avisoModoEnsayoHost" class="hidden"></div>

      <section class="pantalla-principal-card pantalla-principal-selector-card">
        <div id="selectorModoInformeHost"></div>
      </section>

      <section class="pantalla-principal-card pantalla-principal-operativos-card">
        <div class="pantalla-principal-contador-linea">
          <h2 id="tituloContadorOperativos">OPERATIVOS</h2>
          <div id="contadorOperativosHost"></div>
        </div>

        <div id="selectorOperativoContextualHost"></div>
      </section>

      <section id="contenedorDinamicoHost" class="pantalla-principal-dinamico"></section>
    </section>
  `;
}

async function iniciarSelectorModoSeguro() {
  try {
    const modulo = await import("./componentes/selector-modo-informe/selector-modo-informe.js");

    if (typeof modulo.iniciarSelectorModoInforme !== "function") {
      throw new Error("selector-modo-informe.js no exporta iniciarSelectorModoInforme.");
    }

    await modulo.iniciarSelectorModoInforme({
      hostSelector: "#selectorModoInformeHost",
      onChange: async (modo) => {
        if(modo==="PROCEDIMIENTO"){
          const selector=document.querySelector("#selectorModoInformeSelect, #selectorModoInforme");
          if(selector)selector.value="INFORMES";
          await cambiarModoPantalla("INFORMES");
          const btn=document.querySelector('[data-modelo-informe="procedimiento"]');
          if(!btn) throw Error("No se encontró el formulario PROCEDIMIENTO.");
          btn.click();
          return;
        }
        await cambiarModoPantalla(modo);
      }
    });
  } catch (error) {
    console.error("[Informes_GP] Error cargando selector modo:", error);

    const host = document.querySelector("#selectorModoInformeHost");
    if (!host) return;

    host.innerHTML = `
      <div class="selector-modo-informe">
        <label for="selectorModoInforme">Informes</label>
        <select id="selectorModoInforme">
          <option value="INICIA" selected>INICIO</option>
          <option value="MOVIMIENTOS">MOVIMIENTOS</option>\n          <option value="PRESENCIA_ACTIVA">PRESENCIA ACTIVA</option>\n          <option value="FINALIZA">FINALIZADO</option>
          <option value="PROCEDIMIENTO">PROCEDIMIENTO</option>
          <option value="INFORMES">INFORMES</option>
          <option value="CONTROL_MOVILES">CONTROL DE MÓVILES</option>
        </select>
      </div>
    `;

    const selector = host.querySelector("#selectorModoInforme");
    selector?.addEventListener("change", async () => {
      if(selector.value==="PROCEDIMIENTO"){
        selector.value="INFORMES";
        await cambiarModoPantalla("INFORMES");
        document.querySelector('[data-modelo-informe="procedimiento"]')?.click();
      } else await cambiarModoPantalla(selector.value);
    });
  }
}

function renderContadorSeguro(cantidad) {
  try {
    renderContadorOperativos("#contadorOperativosHost", cantidad);
    return;
  } catch (error) {
    console.warn("[Informes_GP] Error cargando contador. Se usa fallback.", error);
  }

  const host = document.querySelector("#contadorOperativosHost");
  if (host) {
    host.innerHTML = `<div class="contador-operativos"><span>${Number(cantidad || 0)}</span></div>`;
  }
}

async function renderSelectorOperativoSeguro({
  modo,
  items
}) {
  try {
    if (typeof renderSelectorOperativoContextual === "function") {
      await renderSelectorOperativoContextual({
        hostSelector: "#selectorOperativoContextualHost",
        modo,
        operativosIniciales: items,
        onChange: async (item) => {
          if (modo !== estadoPantalla.modo) return;
          if (estadoPantalla.modo === "INFORMES") {
            estadoPantalla.modeloInformeSeleccionado = item;
            estadoPantalla.operativoSeleccionado = null;

            await renderContenedorSeguro({
              modo: estadoPantalla.modo,
              operativoSeleccionado: null,
              modeloInformeSeleccionado: item
            });

            return;
          }

          estadoPantalla.operativoSeleccionado = item;
          estadoPantalla.modeloInformeSeleccionado = null;
          estadoPantalla.inicioRevisionActivo = false;
          const selectorRevision = document.querySelector("#selectorRevisionInicioEnCurso");
          if (selectorRevision) selectorRevision.value = "";

          await registrarOperativoSeguro(item);
          if (!item?.operativo_key) {
            mostrarEsperaSeleccionOperativo(estadoPantalla.modo);
            return;
          }

          if (estadoPantalla.modo === "INICIA" &&
              document.querySelector("#contenedorDinamicoHost .formulario-inicia")) {
            const actualizado = await actualizarOperativoIniciaSinRerenderSeguro(item);
            if (actualizado) return;
          }

          await renderContenedorSeguro({
            modo: estadoPantalla.modo,
            operativoSeleccionado: item,
            modeloInformeSeleccionado: null
          });
        }
      });

      return;
    }
  } catch (error) {
    console.error("[Informes_GP] Error cargando selector contextual:", error);
  }

  renderSelectorFallback({
    modo,
    items
  });
}

// En INICIA el selector de programados permanece independiente. Los ya
// iniciados se consultan con la misma fuente EN CURSO que usa FINALIZADO.
async function renderSelectorRevisionInicioSeguro({ conservar = false, operativosPrefetched = null, vigente = () => true } = {}) {
  if (estadoPantalla.modo !== "INICIA") return;
  const host = document.querySelector("#selectorOperativoContextualHost");
  if (!host) return;

  const lista = (await (operativosPrefetched || obtenerOperativosSeguro("FINALIZA"))).filter(op =>
    String(op?.estado || "").toUpperCase() === "EN_CURSO" &&
    Boolean(op?.operativo_key && op?.guardia_fecha)
  );
  if (!vigente() || estadoPantalla.modo !== "INICIA" || !host.isConnected) return;

  host.querySelector("#selectorRevisionInicioHost")?.remove();
  const bloque = document.createElement("section");
  bloque.id = "selectorRevisionInicioHost";
  bloque.className = "selector-operativo-contextual";
  bloque.style.marginTop = "12px";
  bloque.innerHTML =
    '<label for="selectorRevisionInicioEnCurso" style="display:block;margin-bottom:6px;font-weight:800;color:#f8fafc;font-size:16px">Modificar un INICIO</label>' +
    '<select id="selectorRevisionInicioEnCurso" aria-label="Seleccionar operativo EN CURSO para modificar INICIO"></select>' +
    '<small style="display:block;margin-top:6px;color:#e2e8f0;font-size:14px">Corregir INICIO o agregar dependencias sin duplicar el operativo.</small>';
  host.appendChild(bloque);

  const selector = bloque.querySelector("select");
  function opcion(valor, etiqueta) {
    const option = document.createElement("option");
    option.value = valor;
    option.textContent = etiqueta;
    selector.appendChild(option);
  }
  opcion("", lista.length ? "Seleccionar operativo EN CURSO..." : "No hay operativos EN CURSO");
  lista.forEach((op, indice) => opcion(String(indice),
    (op.hora_inicio || "--:--") + " A " + (op.hora_fin || "--:--") +
    " - " + (op.lugar || "SIN LUGAR") + " - " + (op.tipo_nombre || op.tipo_operativo || "OPERATIVO")));

  if (conservar && estadoPantalla.operativoSeleccionado) {
    const indice = lista.findIndex(op =>
      op.operativo_key === estadoPantalla.operativoSeleccionado.operativo_key &&
      op.guardia_fecha === estadoPantalla.operativoSeleccionado.guardia_fecha
    );
    if (indice >= 0) selector.value = String(indice);
  }

  selector.addEventListener("change", async () => {
    const indice = Number(selector.value);
    const item = selector.value === "" ? null : lista[indice] || null;
    if (!item) {
      estadoPantalla.inicioRevisionActivo = false;
      estadoPantalla.operativoSeleccionado = null;
      await registrarOperativoSeguro(null);
      mostrarEsperaSeleccionOperativo("INICIA");
      return;
    }

    estadoPantalla.inicioRevisionActivo = true;
    estadoPantalla.operativoSeleccionado = item;
    estadoPantalla.modeloInformeSeleccionado = null;
    const selectorProgramados = document.querySelector("#operativoContextualSelect, #selectorContextualFallback");
    if (selectorProgramados) selectorProgramados.value = "";
    await registrarOperativoSeguro(item);

    const hostFormulario = document.querySelector("#contenedorDinamicoHost");
    if (!hostFormulario) return;
    hostFormulario.innerHTML = '<section class="pantalla-mensaje"><h2>INICIO enviado</h2><p>Cargando datos guardados...</p></section>';
    try {
      const modulo = await import("../inicia/revision-inicio.js");
      if (estadoPantalla.modo !== "INICIA" || !estadoPantalla.inicioRevisionActivo ||
        estadoPantalla.operativoSeleccionado?.operativo_key !== item.operativo_key ||
        estadoPantalla.operativoSeleccionado?.guardia_fecha !== item.guardia_fecha) return;
      await modulo.iniciarRevisionInicio({
        host:hostFormulario,operativoSeleccionado:item,
        esSeleccionVigente:()=>estadoPantalla.modo === "INICIA" &&
          estadoPantalla.inicioRevisionActivo &&
          estadoPantalla.operativoSeleccionado?.operativo_key === item.operativo_key &&
          estadoPantalla.operativoSeleccionado?.guardia_fecha === item.guardia_fecha
      });
    } catch (error) {
      console.error("[Informes_GP] No se pudo abrir la revisión del INICIO:", error);
      hostFormulario.innerHTML = '<section class="pantalla-mensaje error-formulario"><h2>No se pudo abrir el INICIO</h2><p></p></section>';
      hostFormulario.querySelector("p").textContent = error?.message || "Error al cargar datos guardados.";
    }
  });
}

function renderSelectorFallback({
  modo,
  items
}) {
  const host = document.querySelector("#selectorOperativoContextualHost");
  if (!host) return;

  if (modo === "CONTROL_MOVILES") {
    host.innerHTML = `
      <div class="selector-operativo-contextual">
        <label>Control de móviles</label>
        <select disabled><option>Control de móviles no requiere operativo.</option></select>
      </div>
    `;
    return;
  }

  const placeholder = modo === "INFORMES" ? "Seleccionar informe" : "Seleccionar operativo";

  host.innerHTML = `
    <div class="selector-operativo-contextual">
      <label>${modo === "INFORMES" ? "Modelos de informes" : "Operativo / franja horaria"}</label>
      <select id="selectorContextualFallback">
        <option value="">${items.length ? placeholder : modo === "INICIA" ? "NO HAY OPERATIVOS A INICIAR" : modo === "MOVIMIENTOS" ? "NO HAY OPERATIVOS EN CURSO" : ["ACOPLE","RELEVO","RETIRO","FINALIZA"].includes(modo) ? "NO HAY OPERATIVOS EN CURSO" : modo === "PRESENCIA_ACTIVA" ? "NO HAY OPERATIVOS EN CURSO" : "No hay opciones disponibles"}</option>
        ${items.map((item) => `<option value="${escapeHtml(item.operativo_key || item.modelo_key)}">${escapeHtml(item.label || item.etiqueta || construirEtiqueta(item))}</option>`).join("")}
      </select>
    </div>
  `;

  const selector = host.querySelector("#selectorContextualFallback");

  selector?.addEventListener("change", async () => {
    const item = items.find((x) => String(x.operativo_key || x.modelo_key) === selector.value) || null;

    if (modo === "INFORMES") {
      estadoPantalla.modeloInformeSeleccionado = item;

      await renderContenedorSeguro({
        modo,
        operativoSeleccionado: null,
        modeloInformeSeleccionado: item
      });

      return;
    }

    estadoPantalla.operativoSeleccionado = item;
    await registrarOperativoSeguro(item);
    if (!item?.operativo_key) {
      mostrarEsperaSeleccionOperativo(modo);
      return;
    }

    if (modo === "INICIA" &&
        document.querySelector("#contenedorDinamicoHost .formulario-inicia")) {
      const actualizado = await actualizarOperativoIniciaSinRerenderSeguro(item);
      if (actualizado) return;
    }

    await renderContenedorSeguro({
      modo,
      operativoSeleccionado: item,
      modeloInformeSeleccionado: null
    });
  });
}

async function actualizarOperativoIniciaSinRerenderSeguro(operativoSeleccionado) {
  try {
    const modulo = await import("../inicia/inicia.js");

    if (typeof modulo.actualizarOperativoFormularioInicia !== "function") {
      return false;
    }

    return Boolean(modulo.actualizarOperativoFormularioInicia({
      operativoSeleccionado,
      getContexto
    }));
  } catch (error) {
    console.warn("[Informes_GP] No se pudo asociar el operativo a INICIA sin rerender.", error);
    return false;
  }
}

async function renderContenedorSeguro({
  modo,
  operativoSeleccionado,
  modeloInformeSeleccionado
}) {
  const esDetalleInforme = normalizarModo(modo) === "INFORMES" && Boolean(modeloInformeSeleccionado);
  const hostSelector = esDetalleInforme
    ? `#${ID_PAGINA_DETALLE_INFORME}`
    : "#contenedorDinamicoHost";

  if (esDetalleInforme) {
    asegurarPaginaDetalleInformes();
  }

  try {
    const modulo = await import("./componentes/contenedor-dinamico/contenedor-dinamico.js");

    if (typeof modulo.renderContenedorDinamico !== "function") {
      throw new Error("contenedor-dinamico.js no exporta renderContenedorDinamico.");
    }

    await modulo.renderContenedorDinamico({
      hostSelector,
      modo,
      operativoSeleccionado,
      modeloInformeSeleccionado,
      getContexto
    });
  } catch (error) {
    console.error("[Informes_GP] Error cargando contenedor dinámico:", error);

    const host = document.querySelector(hostSelector);
    if (!host) return;

    host.innerHTML = `
      <section class="pantalla-mensaje error-formulario">
        <h2>Error en módulo dinámico</h2>
        <p>${escapeHtml(error?.message || String(error))}</p>
        <pre class="error-detalle-arranque">${escapeHtml(error?.stack || "")}</pre>
      </section>
    `;
  }
}

async function obtenerOperativosSeguro(modo) {
  if (!modo || modo === "CONTROL_MOVILES" || modo === "INFORMES") {
    return [];
  }

  try {
    return await leerOperativosSelector(modo, { guardiaFecha: obtenerGuardiaFechaActual() || obtenerGuardiaFecha0600() });
  } catch (error) {
    console.error("[Informes_GP] Error leyendo operativos:", error);
    return [];
  }
}

function programarRealtimeSeguro() {
  const iniciar = () => iniciarRealtimeSeguro();

  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(iniciar, { timeout: 2500 });
    return;
  }

  setTimeout(iniciar, 1500);
}

function iniciarRealtimeSeguro() {
  import("../../../api/persistencia-api.js")
    .then((modulo) => {
      if (typeof modulo.iniciarRealtimeInformesGP === "function") {
        modulo.iniciarRealtimeInformesGP({
          guardia_fecha: obtenerGuardiaFechaActual()
        });
      }
    })
    .catch((error) => {
      console.warn("[Informes_GP] Realtime desactivado por error:", error);
    });
}

function esRefrescoNoDestructivo(motivo) {
  return ["realtime-operativos", "reanudacion-app"].includes(String(motivo || ""));
}

function conservarOperativoSeleccionadoEnItems(items = [], operativoSeleccionado = null) {
  if (!operativoSeleccionado?.operativo_key) {
    return Array.isArray(items) ? items : [];
  }

  const lista = Array.isArray(items) ? [...items] : [];
  const key = String(operativoSeleccionado.operativo_key || "").trim();
  const guardia = String(operativoSeleccionado.guardia_fecha || "").trim();
  const indice = lista.findIndex((item) =>
    String(item?.operativo_key || "").trim() === key &&
    String(item?.guardia_fecha || "").trim() === guardia
  );

  if (indice >= 0) {
    // Conservamos el snapshot que el usuario eligió al abrir el formulario.
    // Evita que una actualización remota cambie datos bajo sus manos.
    lista[indice] = operativoSeleccionado;
    return lista;
  }

  lista.push(operativoSeleccionado);
  return lista;
}

function restaurarSeleccionVisualOperativo(operativoSeleccionado) {
  const selector = document.querySelector(
    "#selectorOperativoContextualHost #operativoContextualSelect, " +
    "#selectorOperativoContextualHost #selectorContextualFallback"
  );

  if (!selector || !operativoSeleccionado?.operativo_key) return;

  selector.value = String(operativoSeleccionado.operativo_key);
}

async function sincronizarGuardiaFechaActualSeguro() {
  const guardiaNueva = String(obtenerGuardiaFecha0600() || "").trim();
  const guardiaAnterior = String(obtenerGuardiaFechaActual() || "").trim();

  if (!guardiaNueva || guardiaNueva === guardiaAnterior) {
    return false;
  }

  invalidarLecturaSelectorOperativos();
  establecerGuardiaFechaOperativos(guardiaNueva);
  registrarGuardiaFecha(guardiaNueva);

  if (!modoEnsayoActivo()) {
    await reiniciarRealtimeParaGuardiaSeguro(guardiaNueva);
  }

  console.log(
    "[Informes_GP] Cambio de guardia detectado sin recargar la app:",
    guardiaAnterior || "SIN_GUARDIA",
    "->",
    guardiaNueva
  );

  return true;
}

async function reiniciarRealtimeParaGuardiaSeguro(guardiaFecha) {
  try {
    const modulo = await import("../../../api/persistencia-api.js");

    if (typeof modulo.detenerRealtimeInformesGP === "function") {
      await modulo.detenerRealtimeInformesGP();
    }

    if (typeof modulo.iniciarRealtimeInformesGP === "function") {
      modulo.iniciarRealtimeInformesGP({
        guardia_fecha: guardiaFecha
      });
    }
  } catch (error) {
    console.warn("[Informes_GP] No se pudo reiniciar Realtime al cambiar de guardia:", error);
  }
}

function registrarListenerReanudacionApp() {
  if (listenerReanudacionRegistrado) return;
  listenerReanudacionRegistrado = true;

  const refrescarSiCorresponde = () => {
    if (document.visibilityState && document.visibilityState !== "visible") return;
    invalidarLecturaSelectorOperativos();
    if (!["INICIA", "FINALIZA", "MOVIMIENTOS", "RELEVO", "ACOPLE", "RETIRO", "PRESENCIA_ACTIVA"].includes(estadoPantalla.modo)) return;
    recargarItemsDebounce("reanudacion-app");
  };

  window.addEventListener("focus", refrescarSiCorresponde);
  document.addEventListener("visibilitychange", refrescarSiCorresponde);
}

function aplicarPresentacionSegunModo(modo) {
  const esInformes = normalizarModo(modo) === "INFORMES";
  const tituloContador = document.querySelector(".operativos-title-row");
  const selectorContextual = document.querySelector("#selectorOperativoContextualHost");

  if (tituloContador) {
    if (esInformes) tituloContador.style.setProperty("display", "none", "important");
    else tituloContador.style.removeProperty("display");
  }

  if (selectorContextual) {
    if (esInformes) selectorContextual.style.setProperty("display", "none", "important");
    else selectorContextual.style.removeProperty("display");
  }
}

function registrarListenerModeloInforme() {
  if (listenerModeloInformeRegistrado) return;
  listenerModeloInformeRegistrado = true;

  document.addEventListener("igp:modelo-informe-seleccionado", async (event) => {
    if (estadoPantalla.modo !== "INFORMES") return;

    const id = normalizarModeloDesdeTarjeta(event?.detail?.id || event?.detail?.modelo_key || event?.detail?.codigo || "");
    const item = estadoPantalla.modelosInformesDisponibles.find((modelo) => {
      const key = normalizarModeloDesdeTarjeta(modelo?.modelo_key || modelo?.codigo || "");
      return key === id;
    }) || null;

    if (!item) {
      console.warn("[Informes_GP] Tarjeta de informe sin modelo registrado:", event?.detail);
      // Si compatibilidad ya cambió de superficie pero el modelo no coincide,
      // restauramos la página de tarjetas para no dejar una pantalla vacía.
      salirVistaDetalleInformes();
      return;
    }

    estadoPantalla.modeloInformeSeleccionado = item;
    estadoPantalla.operativoSeleccionado = null;

    // CAMBIO DE PÁGINA ANTES DE CUALQUIER await.
    entrarVistaDetalleInformes();

    await renderContenedorSeguro({
      modo: "INFORMES",
      operativoSeleccionado: null,
      modeloInformeSeleccionado: item
    });
  });
}

function registrarListenerVolverInformes() {
  if (listenerVolverInformesRegistrado) return;
  listenerVolverInformesRegistrado = true;

  window.addEventListener("informesgp:volver-modelos-informes", async () => {
    if (estadoPantalla.modo !== "INFORMES") return;
    await volverATarjetasInformes();
  });
}

function asegurarPaginaDetalleInformes() {
  let pagina = document.getElementById(ID_PAGINA_DETALLE_INFORME);
  if (pagina) return pagina;

  pagina = document.createElement("section");
  pagina.id = ID_PAGINA_DETALLE_INFORME;
  pagina.className = "informe-detalle-pagina-host";
  pagina.hidden = true;
  pagina.setAttribute("aria-hidden", "true");

  const principal = document.getElementById(ID_HOST_PANTALLA_PRINCIPAL);
  const shell = principal?.parentElement || document.getElementById("app") || document.body;
  shell.appendChild(pagina);
  return pagina;
}

function entrarVistaDetalleInformes() {
  const principal = document.getElementById(ID_HOST_PANTALLA_PRINCIPAL);
  const pagina = asegurarPaginaDetalleInformes();
  const panelModelos = document.getElementById("igp-panel-modelos-informes");

  if (panelModelos) panelModelos.hidden = true;

  // No ocultamos partes: se apaga COMPLETO el host de selector/tarjetas.
  if (principal) {
    principal.hidden = true;
    principal.setAttribute("aria-hidden", "true");
    principal.style.setProperty("display", "none", "important");
  }

  pagina.hidden = false;
  pagina.removeAttribute("aria-hidden");
  pagina.style.setProperty("display", "block", "important");

  document.body.classList.add("informe-detalle-activo");
  document.documentElement.classList.add("informe-detalle-activo");
  document.body.dataset.igpVista = "informe-detalle";

  pagina.scrollTop = 0;
  window.scrollTo({ top: 0, behavior: "auto" });
}

function salirVistaDetalleInformes() {
  const principal = document.getElementById(ID_HOST_PANTALLA_PRINCIPAL);
  const pagina = document.getElementById(ID_PAGINA_DETALLE_INFORME);

  if (pagina) {
    pagina.hidden = true;
    pagina.setAttribute("aria-hidden", "true");
    pagina.style.setProperty("display", "none", "important");
  }

  if (principal) {
    principal.hidden = false;
    principal.removeAttribute("aria-hidden");
    principal.style.removeProperty("display");
  }

  document.body.classList.remove("informe-detalle-activo");
  document.documentElement.classList.remove("informe-detalle-activo");
  delete document.body.dataset.igpVista;
}

async function volverATarjetasInformes() {
  estadoPantalla.modeloInformeSeleccionado = null;
  estadoPantalla.operativoSeleccionado = null;

  // El host viejo se conserva vacío. Los informes jamás se montan aquí.
  const hostViejo = document.querySelector("#contenedorDinamicoHost");
  if (hostViejo) hostViejo.innerHTML = "";

  const paginaDetalle = document.getElementById(ID_PAGINA_DETALLE_INFORME);
  if (paginaDetalle) paginaDetalle.innerHTML = "";

  salirVistaDetalleInformes();
  document.dispatchEvent(new CustomEvent("igp:modelo-informe-limpiado"));

  const panelModelos = document.getElementById("igp-panel-modelos-informes");
  if (panelModelos) panelModelos.hidden = false;

  try {
    await window.IGP?.pantallaPrincipal?.aplicarFlujo?.();
  } catch (error) {
    console.warn("[Informes_GP] No se pudo repintar tarjetas al volver:", error);
  }

  window.scrollTo({ top: 0, behavior: "auto" });
}

function normalizarModeloDesdeTarjeta(valor) {
  return String(valor || "")
    .trim()
    .toUpperCase()
    .replaceAll("-", "_")
    .replace(/\s+/g, "_")
    .replace("DECTO_460_22", "DECRETO_460_22");
}

function registrarListenerRealtime() {
  if (listenerRealtimeRegistrado) return;

  listenerRealtimeRegistrado = true;

  window.addEventListener("informesgp:supabase-cambio", (event) => {
    manejarCambioSupabase(event.detail || {});
  });
}

function manejarCambioSupabase(detalle = {}) {
  const recurso = String(detalle.recurso || detalle.categoria || "").trim().toUpperCase();

  if (recurso === "OPERATIVOS") {
    invalidarLecturaSelectorOperativos();
    if (estadoPantalla.modo !== "INFORMES") recargarItemsDebounce("realtime-operativos");
  }
}

function registrarListenerPostEnvio() {
  if (listenerEnvioRegistrado) return;

  listenerEnvioRegistrado = true;
  let refrescoPostEnvioPendiente = false;
  let refrescoPostEnvioEnCurso = false;

  const ejecutarRefrescoAlRegresar = async () => {
    if (!refrescoPostEnvioPendiente || refrescoPostEnvioEnCurso) return;
    if (document.visibilityState !== "visible") return;

    refrescoPostEnvioPendiente = false;
    refrescoPostEnvioEnCurso = true;

    try {
      if (estadoPantalla.modo === "INFORMES") {
        await volverATarjetasInformes();
        return;
      }

      // INICIA y FINALIZA deben volver al selector principal al regresar de WhatsApp,
      // con INICIA seleccionado y sin conservar el formulario enviado.
      if (["INICIA","FINALIZA","RELEVO","ACOPLE","RETIRO","MOVIMIENTOS","PRESENCIA_ACTIVA"].includes(estadoPantalla.modo)) {
        const selector = document.querySelector("#selectorModoInformeSelect, #selectorModoInforme");
        if (selector) selector.value = "INICIA";
        await cambiarModoPantalla("INICIA");
        await window.IGP?.pantallaPrincipal?.aplicarFlujo?.();
        window.scrollTo({ top: 0, behavior: "auto" });
        return;
      }

      await recargarItemsPantalla({
        motivo: "post-envio-regreso"
      });
    } catch (error) {
      console.warn("[Informes_GP] No se pudo refrescar la pantalla después del envío:", error);
    } finally {
      refrescoPostEnvioEnCurso = false;
    }
  };

  window.addEventListener("informesgp:envio-whatsapp-ok", () => {
    invalidarLecturaSelectorOperativos();
    // No recargar DOM/red en el mismo instante en que Android/iOS está
    // transfiriendo el foco a WhatsApp. Se actualiza al volver a Informes GP.
    refrescoPostEnvioPendiente = true;
  });

  window.addEventListener("focus", () => {
    void ejecutarRefrescoAlRegresar();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      void ejecutarRefrescoAlRegresar();
    }
  });
}

async function iniciarCoordinadorSeguro() {
  try {
    const modulo = await import("../../../api/app-api.js");

    if (typeof modulo.iniciarCoordinadorInformes === "function") {
      modulo.iniciarCoordinadorInformes();
    }

    if (obtenerGuardiaFechaActual() && typeof modulo.registrarGuardiaFecha === "function") {
      modulo.registrarGuardiaFecha(obtenerGuardiaFechaActual());
    }
  } catch (error) {
    console.warn("[Informes_GP] Coordinador no disponible:", error);
  }
}

async function registrarModoSeguro(modo) {
  try {
    const modulo = await import("../../../api/app-api.js");

    if (typeof modulo.registrarModoActual === "function") {
      modulo.registrarModoActual(modo);
    }
  } catch {}
}

async function registrarOperativoSeguro(operativo) {
  try {
    const modulo = await import("../../../api/app-api.js");

    if (typeof modulo.registrarOperativoSeleccionado === "function") {
      modulo.registrarOperativoSeleccionado(operativo);
    }
  } catch {}
}

async function registrarOperativosDisponiblesSeguro({
  modo,
  operativos
}) {
  try {
    const modulo = await import("../../../api/app-api.js");

    if (typeof modulo.registrarOperativosDisponibles === "function") {
      modulo.registrarOperativosDisponibles({
        modo,
        operativos
      });
    }
  } catch {}
}

function getContexto() {
  return {
    ...estadoPantalla,
    guardiaFecha: obtenerGuardiaFechaActual(),
    guardia_fecha: obtenerGuardiaFechaActual()
  };
}

function actualizarTituloContador(modo) {
  const titulo = document.getElementById("tituloContadorOperativos");
  if (!titulo) return;

  if (modo === "INFORMES") {
    titulo.textContent = "MODELOS DE INFORMES";
    return;
  }

  if (modo === "FINALIZA" || modo === "PRESENCIA_ACTIVA") {
    titulo.textContent = "OPERATIVOS EN CURSO";
    return;
  }

  if (modo === "INICIA") {
    titulo.textContent = "OPERATIVOS";
    return;
  }

  if (modo === "CONTROL_MOVILES") {
    titulo.textContent = "CONTROL DE MÓVILES";
    return;
  }

  titulo.textContent = "OPERATIVOS";
}

function construirEtiqueta(op = {}) {
  const franja = op.franja_horaria || construirFranja(op.hora_inicio, op.hora_fin) || "SIN HORARIO";
  const lugar = op.lugar || op.qth || op.ubicacion || "SIN LUGAR";
  const tipo = String(op.tipo_nombre || op.tipo_operativo || "OPERATIVO").replaceAll("_", " ");

  return `${franja} - ${lugar} - ${tipo}`;
}

function construirFranja(inicio, fin) {
  const i = String(inicio || "").trim();
  const f = String(fin || "").trim();

  if (i && f) return /FINALIZAR/i.test(f) ? `${i} A FINALIZAR` : `${i} A ${f} HS`;
  if (i) return `${i} HS`;

  return "";
}

function normalizarModo(valor) {
  return String(valor || "")
    .trim()
    .toUpperCase()
    .replaceAll("-", "_")
    .replace(/\s+/g, "_");
}

function escapeHtml(valor) {
  return String(valor || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
