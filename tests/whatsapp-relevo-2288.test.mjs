import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { aplicarRotuloRelevoWhatsapp } from "../frontend/servicios/whatsapp/rotulo-relevo-whatsapp.js";

const titulo = "Operativo Preventivo de Seguridad Y Ordenamiento del Tránsito";
const orden = "O.S. G.P N°2525/26 - O. OP G.P N°2288/26";
const generar = (rotulo, tipo = titulo, ref = orden) =>
  "*Encabezado institucional*\n*Brigada*\n*Guardia*\n\n*" + rotulo + " " + tipo + " " + ref + "*\n\n*Observaciones:*\nMenciona INICIO y FINALIZADO, conservar.";
for (const [modo, rotulo] of [["INICIA", "Inicia"], ["FINALIZA", "Finaliza"], ["INICIA", "INICIO"], ["FINALIZA", "FINALIZADO"]]) {
  test(modo + " cambia exclusivamente el prefijo del mensaje WhatsApp", () => {
    const original = generar(rotulo);
    const payload = Object.freeze({ texto_salida: original, estado: modo === "INICIA" ? "INICIO" : "FINALIZADO" });
    const esperado = original.replace("*" + rotulo + " ", "*RELEVO ");
    assert.equal(aplicarRotuloRelevoWhatsapp(original, modo), esperado);
    assert.equal(payload.texto_salida, original);
    assert.notEqual(payload.estado, "RELEVO");
  });
}
test("RELEVO conserva exactamente los dos delimitadores de negrita y el resto del título", () => {
  for (const [modo, rotulo] of [["INICIA", "Inicia"], ["FINALIZA", "Finaliza"]]) {
    for (const separador of [" ", "  ", "\t"]) {
      const original = generar(rotulo).replace("*" + rotulo + " ", "*" + rotulo + separador);
      const esperado = "*RELEVO" + separador + titulo + " " + orden + "*";
      const mensaje = aplicarRotuloRelevoWhatsapp(original, modo);
      const encabezado = mensaje.split("\n")[4];
      assert.equal(encabezado, esperado);
      assert.equal([...encabezado].filter(caracter => caracter === "*").length, 2);
      assert.equal(mensaje, original.replace("*" + rotulo, "*RELEVO"));
      assert.equal(aplicarRotuloRelevoWhatsapp(mensaje, modo), mensaje);
    }
  }
});
test("otras modalidades, referencias y modos quedan idénticos", () => {
  for (const [txt, modo] of [
    [generar("Inicia", "Operativo Ordenamiento Vehicular"), "INICIA"],
    [generar("Finaliza", titulo + " Y ALCOHOLEMIA"), "FINALIZA"],
    [generar("Inicia", titulo, "O. OP G.P N°2289/26"), "INICIA"],
    [generar("Inicia", titulo, "O.S. G.P N°2288/26"), "INICIA"],
    [generar("Inicia"), "INFORMES"], [generar("Finaliza"), "INICIA"]
  ]) assert.equal(aplicarRotuloRelevoWhatsapp(txt, modo), txt);
});
test("la vista previa y todos los envíos aplican la misma proyección sin tocar payload", () => {
  const fuente = fs.readFileSync(new URL("../frontend/servicios/whatsapp/salida-whatsapp.js", import.meta.url), "utf8");
  assert.equal([...fuente.matchAll(/aplicarRotuloRelevoWhatsapp\(limpiarBloqueLegacyFotos/g)].length,2);
  assert.match(fuente,/guardarSegunModoSiCorresponde\(\{\s*modo,\s*payload: salida\.payload\s*\}\)/);
  assert.match(fuente,/compartirInformeConArchivos\(\{\s*texto,\s*archivos: archivosFotos/);
  assert.doesNotMatch(fuente,/salida\.payload\s*=/);
});

test("los generadores y mapeadores reales conservan sus eventos y textos institucionales", async () => {
  const { construirTextoInicioBase } = await import("../backend/dominio/inicia/inicio-salida-texto-base.js");
  const { construirTextoFinalizadoBase } = await import("../backend/dominio/finaliza/finalizado-salida-texto-base.js");
  const { mapearInicioParaSupabase } = await import("../backend/dominio/inicia/inicio-mapper-supabase.js");
  const { mapearFinalizadoParaSupabase } = await import("../backend/dominio/finaliza/finalizado-mapper-supabase.js");
  const entrada = {
    operativo_key:"qa-2288", guardia_fecha:"2026-12-28", fecha_operativo:"2026-12-28", fecha:"2026-12-28T13:00:00-03:00",
    tipo_operativo:"GENERICO", lugar:"RP N.º 1 KM19", hora_inicio:"13:00", hora_fin:"15:00",
    operativo:{tipo_nombre:titulo, ordenes_origen:["O.S. G.P N°2525/26","O. OP G.P N°2288/26"]},
    formulario:{personal:"Personal de prueba",moviles_motos:"1234",observaciones:"Sin novedad"}
  };
  for (const [modo, evento, construir, mapear] of [
    ["INICIA","INICIO",construirTextoInicioBase,mapearInicioParaSupabase],
    ["FINALIZA","FINALIZADO",construirTextoFinalizadoBase,mapearFinalizadoParaSupabase]
  ]) {
    const texto=construir(entrada), payload=mapear({...entrada,texto}), previo=JSON.stringify(payload);
    const mensaje=aplicarRotuloRelevoWhatsapp(texto,modo);
    assert.match(mensaje,/^\*RELEVO Operativo Preventivo/im);
    assert.equal(mensaje,texto.replace(/^\*(?:Inicia|Finaliza) /m,"*RELEVO "));
    assert.equal(payload.tipo_evento,evento);
    assert.equal(payload.texto_salida,texto);
    assert.equal(JSON.stringify(payload),previo);
  }
});

test("una mención dentro de observaciones nunca se convierte en encabezado", () => {
  const texto = generar("Inicia","OCV") + "\n*Inicia " + titulo + " " + orden + "*";
  assert.equal(aplicarRotuloRelevoWhatsapp(texto,"INICIA"),texto);
});

test("los 39 casos institucionales del corpus existente se preservan byte a byte", async()=>{
  const {execFileSync}=await import("node:child_process");
  const {fileURLToPath}=await import("node:url");
  const root=fileURLToPath(new URL("../",import.meta.url));
  const casos=JSON.parse(execFileSync(process.execPath,["scripts/corpus-formatos-informes.mjs",root],
    {cwd:root,encoding:"utf8",env:{...process.env,TZ:"America/Argentina/Buenos_Aires",NODE_NO_WARNINGS:"1"}}));
  assert(Object.keys(casos).length>=39);
  for (const [clave,caso] of Object.entries(casos)) {
    for(const modo of ["INICIA","FINALIZA","INFORMES"])
      assert.equal(aplicarRotuloRelevoWhatsapp(caso.texto,modo),caso.texto,clave);
  }
});
