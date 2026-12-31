// Excepción institucional pedida para la O.OP 2288/26: sólo proyección al
// canal WhatsApp. No recibe ni modifica el payload ni la máquina de estados.
const TITULO = "OPERATIVO PREVENTIVO DE SEGURIDAD Y ORDENAMIENTO DEL TRANSITO";
function normalizar(texto) {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
}

export function aplicarRotuloRelevoWhatsapp(texto = "", modo = "") {
  const salida = String(texto || "");
  const prefijo = modo === "INICIA" ? "INICIA|INICIO" : modo === "FINALIZA" ? "FINALIZA|FINALIZADO" : "";
  if (!prefijo) return salida;

  // La línea de título está inmediatamente después de los 3 encabezados
  // institucionales. No tocar observaciones, resultados ni otros informes.
  const lineas = salida.split("\n");
  const encabezado = lineas.findIndex((linea, indice) => indice >= 3 && linea.trim());
  if (encabezado < 0) return salida;
  const linea = lineas[encabezado];
  const rx = new RegExp("^\\*(" + prefijo + ")\\s+", "i");
  if (!rx.test(linea)) return salida;
  const cuerpo = normalizar(linea.replace(rx, "").replace(/\*\s*$/, ""));
  // Coincidir el nombre COMPLETO y la orden de operaciones subyacente; la
  // hora y la orden de servicio diaria pueden cambiar entre guardias.
  if (!cuerpo.startsWith(TITULO + " ")) return salida;
  const referencias = cuerpo.slice(TITULO.length).trim();
  if (!/^(?:[-–—]\s*)?(?:O\s*\.?\s*(?:S|OP|O)\s*\.?\s*|OP\s*[-–—]?\s*GP|N[º°.])/.test(referencias)) return salida;
  if (!/(?:^|[^\p{L}\p{N}])(?:O\s*\.?\s*OP\.?\s*(?:G\.?\s*P\.?)?|O\s*\.?\s*O\.?\s*(?:G\.?\s*P\.?)?|OP\s*[-–—]?\s*GP)\s*(?:N[º°.]?\s*:?\s*)?2288\s*\/\s*(?:2026|26)(?![\d/])/u.test(referencias)) return salida;
  // El asterisco inicial y el separador pertenecen al formato de WhatsApp.
  // Reemplazar el rótulo capturado, no el prefijo completo del título.
  lineas[encabezado] = linea.replace(rx, (coincidencia, rotulo) => coincidencia.replace(rotulo, "RELEVO"));
  return lineas.join("\n");
}
