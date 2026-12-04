import { iniciarModeloInformeEspecial } from "../../compartido/informe-especial-builder.js";
import { extraerCodigosFalta } from "../../../../../api/app-api.js";
import { iniciarSelectorJuzgado } from "../../compartido/selector-juzgado.js";
import {
  obtenerQthOperativo,
  requiereLugarManual46022
} from "../../../../../api/decreto-460-22-api.js";

export async function iniciarModeloInformeUI({ form, operativoSeleccionado } = {}) {
  if (!form) return () => null;

  let operativoActual = operativoSeleccionado || null;
  const lugar = form.querySelector('[name="lugar_procedimiento"]');
  const avisoLugar = form.querySelector("[data-aviso-lugar-procedimiento]");
  const horaInforme = form.querySelector('[name="hora"]');

  // Hora visible de confección, editable sin restricciones.
  // Si el usuario no la modificó, actualizarla justo al pulsar Enviar.
  const refrescarHoraAutomatica = (notificar = false) => {
    if (!horaInforme) return;
    if (horaInforme.dataset.horaEditada === "true" && horaInforme.value) return;
    const horaActual = new Intl.DateTimeFormat("en-GB",{
      timeZone:"America/Argentina/Buenos_Aires",hour:"2-digit",minute:"2-digit",hourCycle:"h23"
    }).format(new Date());
    if (horaInforme.value === horaActual) return;
    horaInforme.value = horaActual;
    if (notificar) form.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const marcarHoraEditada = () => {
    horaInforme.dataset.horaEditada = horaInforme.value ? "true" : "false";
  };
  horaInforme?.addEventListener("input", marcarHoraEditada);
  horaInforme?.addEventListener("change", marcarHoraEditada);
  refrescarHoraAutomatica();

  const prepararHoraParaEnvio = (evento) => {
    if (!form.isConnected) {
      document.removeEventListener("click", prepararHoraParaEnvio, true);
      return;
    }
    if (!evento.target?.closest?.("#botonEnviarWhatsapp")) return;
    // Captura: se actualiza antes del click que prepara el texto para WSP.
    refrescarHoraAutomatica(true);
    // Releer los campos visibles aun si el navegador no emitió change.
    form.dispatchEvent(new Event("input",{bubbles:true}));
  };
  document.addEventListener("click", prepararHoraParaEnvio, true);

  const actualizarLugar = (operativo) => {
    if (!lugar) return;
    const qth = obtenerQthOperativo(operativo);
    const requiereManual = requiereLugarManual46022(operativo);
    const identidad = [
      operativo?.operativo_key || operativo?.id || "",
      operativo?.guardia_fecha || "",
      operativo?.tipo_nombre || operativo?.tipo_operativo || "",
      qth,
      requiereManual ? "MANUAL" : "FIJO"
    ].join("|");

    // Al seleccionar otro operativo, jamás se arrastra un lugar manual anterior.
    if (lugar.dataset.operativoLugarClave !== identidad) {
      lugar.value = requiereManual ? "" : qth;
      lugar.dataset.operativoLugarClave = identidad;
    }

    // El QTH fijo autocompletado permanece editable; no pisar correcciones.
    lugar.readOnly = false;
    lugar.required = true;
    lugar.placeholder = requiereManual
      ? "Ingresá el lugar exacto del procedimiento"
      : "Lugar del operativo";
    if (avisoLugar) avisoLugar.hidden = !requiereManual;
  };

  actualizarLugar(operativoActual);
  form.addEventListener("informesgp:operativo-informe-actualizado", (evento) => {
    if (evento.detail && Object.prototype.hasOwnProperty.call(evento.detail, "operativoSeleccionado")) {
      operativoActual = evento.detail.operativoSeleccionado || null;
    }
    actualizarLugar(operativoActual);
  });

  iniciarSelectorJuzgado(form);
  const codigos = form.querySelector('[name="codigos_infraccion"]');
  codigos?.addEventListener("blur", () => {
    const lista = extraerCodigosFalta(codigos.value);
    if (!lista.length) return;
    codigos.value = lista.join(", ");
    codigos.dispatchEvent(new Event("input", { bubbles: true }));
  });
  return () => operativoActual;
}

export async function iniciarDecreto46022({
  operativoSeleccionado,
  getContexto
} = {}) {
  const form = document.querySelector('[data-modelo-informe="DECRETO_460_22"]');
  if (!form) return;

  const getOperativoSeleccionado = await iniciarModeloInformeUI({ form, operativoSeleccionado });
  await iniciarModeloInformeEspecial({
    form,
    modelo: "DECRETO_460_22",
    operativoSeleccionado,
    getOperativoSeleccionado,
    getContexto
  });
}
