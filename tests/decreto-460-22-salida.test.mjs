import test from "node:test";
import assert from "node:assert/strict";
import { construirTextoInformeEspecial } from "../backend/dominio/informes/informe-especial-salida-texto.js";

function informeDePrueba() {
  return {
    modelo: "DECRETO_460_22",
    lugar: "RN 168 KM 7,5",
    fecha_informe: "2026-10-21",
    hora_informe: "11:22",
    operativo: {
      tipo_nombre: "PATRULLAJE",
      datos: {
        ordenes_origen: ["O.S. G.P N°2067/26"],
        inicio_snapshot: {
          personal: "Subinspector Mariaux Alejandra Anahi",
          moviles_motos: "10139"
        }
      }
    },
    formulario: {
      marca: "Motomel",
      modelo_vehiculo: "SII",
      dominio: "A150DYY",
      numero_acta: "070022956",
      codigos_infraccion: "9119, 4084",
      lugar_procedimiento: "RN 168 KM 7,5",
      juzgado: "RINCON", corralon_destino: "San José del Rincón"
    }
  };
}

test("460/22 imprime la observación institucional con tildes, requerimientos y todos los datos", () => {
  const salida = construirTextoInformeEspecial(informeDePrueba());
  const observacion = "*OBSERVACIÓN:* Realizando PATRULLAJE O.S. G.P N°2067/26 procedemos a la detención en zona segura de un MOTOVEHÍCULO marca Motomel modelo SII, dominio A150DYY, labrándose acta de infracción N° 070022956 por el código/s 9119, 4084, remitiendo el birrodado al corralón de San José del Rincón. Labrando acta de inventario. Cabe destacar que se realizó consulta sobre el vehículo y persona por posibles requerimientos legales vigentes, con resultados negativos.";
  assert.ok(salida.includes(observacion), "La OBSERVACIÓN debe coincidir exactamente con el texto solicitado");
  assert.match(salida, /\*POLICÍA DE LA PROVINCIA DE SANTA FE - DIRECCIÓN GENERAL GUARDIA PROVINCIAL\*/);
  assert.match(salida, /\*MOTIVO: REMISIÓN DE MOTOCICLETA POR DECRETO 460\/22\*/);
  assert.doesNotMatch(salida, /\bDECTO\b|\brequirimientos\b|\bSan Jose del Rincon\b/i);
});

test("460/22 imprime el juzgado seleccionado antes de la observación", () => {
  const salida = construirTextoInformeEspecial(informeDePrueba());
  assert.match(salida, /\*JUZGADO:\* San José del Rincón/);
  assert.ok(salida.endsWith("con resultados negativos."));
  assert.equal((salida.match(/\*OBSERVACIÓN:\*/g) || []).length, 1);
});

test("460/22 conserva fecha, hora y recursos del operativo", () => {
  const salida = construirTextoInformeEspecial(informeDePrueba());
  assert.match(salida, /\*LUGAR:\* RN 168 KM 7,5/);
  assert.match(salida, /\*HORA:\* 11:22 Hs/);
  assert.match(salida, /\*FECHA:\* 21\/10\/2026/);
  assert.match(salida, /\*MÓVIL:\* 10139/);
  assert.match(salida, /\*PERSONAL\*\nSubinspector Mariaux Alejandra Anahi/);
});

test("Santa Fe no se sustituye por Rincón; corralón y juzgado independientes",()=>{
 const i=informeDePrueba();i.formulario.juzgado="SANTA FE";i.formulario.corralon_destino="Santa Fe";
 const a=construirTextoInformeEspecial(i);
 assert.match(a,/\*JUZGADO:\* Santa Fe/);assert.match(a,/corralón de Santa Fe/);assert.doesNotMatch(a,/San José del Rincón/);
 i.formulario.corralon_destino="San José del Rincón";
 const b=construirTextoInformeEspecial(i);
 assert.match(b,/\*JUZGADO:\* Santa Fe/);assert.match(b,/corralón de San José del Rincón/);
 i.formulario.juzgado="OTRO";i.formulario.juzgado_otro="Juzgado de prueba";
 assert.match(construirTextoInformeEspecial(i),/\*JUZGADO:\* Juzgado de prueba/);
});
test("Sin corralón declarado, no se inventa Rincón ni otro destino",()=>{
 const i=informeDePrueba();delete i.formulario.corralon_destino;i.formulario.juzgado="SANTA FE";
 assert.doesNotMatch(construirTextoInformeEspecial(i),/San José del Rincón/);
});
