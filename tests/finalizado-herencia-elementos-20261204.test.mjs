import test from "node:test";
import assert from "node:assert/strict";
import { resolverRecursosInicioParaFinaliza, normalizarElementosVigentesFinaliza } from "../backend/dominio/finaliza/recursos-finaliza.js";
import { validarDotacionFinalizadoContraEstado } from "../backend/dominio/finaliza/validar-dotacion-finalizado.js";
import { mapearFinalizadoParaSupabase } from "../backend/dominio/finaliza/finalizado-mapper-supabase.js";
import { construirTextoFinalizadoBase } from "../backend/dominio/finaliza/finalizado-salida-texto-base.js";
import { calcularMovimientoUnificado } from "../backend/dominio/compartido/recursos/movimientos-unificados.js";

const legado={Escopetas:["N°650368"],Ht:["N°02","N°6","N°8"],Pda:["19","67","68"],Impresoras:["N°05","N°64"],"Alómetros":["AREC-0127","ARSA-0360"],"Alcoholímetros":["ARLM-0536"]};
const canonico={escopetas:["N°650368"],ht:["N°02","N°6","N°8"],pda:["19","67","68"],impresoras:["N°05","N°64"],alometros:["AREC-0127","ARSA-0360"],alcoholimetros:["ARLM-0536"]};
const esperado="Escopetas: N°650368\nHt: N°02 / N°6 / N°8\nPda: 19 / 67 / 68\nImpresoras: N°05 / N°64\nAlómetros: AREC-0127 / ARSA-0360\nAlcoholímetros: ARLM-0536";
const vacio="Escopetas: /\nHt: /\nPda: /\nImpresoras: /\nAlómetros: /\nAlcoholímetros: /";
const dotacion=elementos=>({personal:["Oficial A"],moviles:["100"],motos:[],elementos});
const estado=elementos=>({guardia_fecha:"2026-12-04",operativo_key:"qa-elementos",tipo_operativo:"OCV",tipo_nombre:"OCV",hora_inicio:"14:00",hora_fin:"16:30",lugar:"PRUEBA",updated_at:"2026-12-04T19:30:00Z",datos:{inicio_snapshot:{elementos:esperado},recursos_vigentes:dotacion(elementos)}});
const generar=(op,recursos=resolverRecursosInicioParaFinaliza(op))=>{
 const informe={operativo:op,guardia_fecha:op.guardia_fecha,operativo_key:op.operativo_key,tipo_operativo:op.tipo_operativo,fecha_operativo:op.guardia_fecha,hora_inicio:op.hora_inicio,hora_fin:op.hora_fin,lugar:op.lugar,formulario:{...recursos,mismo_personal:true,mismo_moviles:true,mismos_elementos:true}};
 const texto=construirTextoFinalizadoBase(informe);
 return {texto,payload:mapearFinalizadoParaSupabase({...informe,texto})};
};
test("Regresión del 04/12: las seis categorías legadas se heredan sin perder códigos",()=>{
 const op=estado(legado),r=resolverRecursosInicioParaFinaliza(op);
 assert.deepEqual(r.seleccionInicial.elementos,canonico);
 assert.equal(r.elementos,esperado);
 const {texto,payload}=generar(op);
 assert.ok(texto.includes("*Elementos:*\n"+esperado));
 assert.equal(payload.datos.recursos_finalizado.elementos,esperado);
 assert.equal(validarDotacionFinalizadoContraEstado(op,payload),true);
});
test("Formato canónico de InformesGP permanece idéntico",()=>{
 assert.equal(resolverRecursosInicioParaFinaliza(estado(canonico)).elementos,esperado);
});
test("Categorías en mayúsculas, singular, acentos y claves sin acento",()=>{
 assert.deepEqual(normalizarElementosVigentesFinaliza({"ESCOPETA":["N°650368"],HT:canonico.ht,PDA:canonico.pda,IMPRESORA:canonico.impresoras,"ALOMETRO":canonico.alometros,"Alcoholímetro":canonico.alcoholimetros}),canonico);
});
test("Los equipos históricos no catalogados conservan sus identificadores",()=>{
 const r=resolverRecursosInicioParaFinaliza(estado({Alcoholímetros:["ARLM-0652"],Ht:["N°777"]}));
 assert.deepEqual(r.seleccionInicial.elementos.alcoholimetros,["ARLM-0652"]);
 assert.deepEqual(r.seleccionInicial.elementos.ht,["N°777"]);
});
test("Sin movimiento, INICIO textual se conserva literalmente",()=>{
 const op=estado(canonico);delete op.datos.recursos_vigentes;
 op.datos.inicio_snapshot.elementos=esperado.replace("N°02 / N°6 / N°8","N°02/ N°6/N°8");
 assert.equal(resolverRecursosInicioParaFinaliza(op).elementos,op.datos.inicio_snapshot.elementos);
});
test("Sin movimiento, INICIO estructurado con etiquetas legadas también se hereda",()=>{
 const op=estado(canonico);delete op.datos.recursos_vigentes;op.datos.inicio_snapshot.elementos=legado;
 assert.equal(resolverRecursosInicioParaFinaliza(op).elementos,esperado);
});
test("Estado vigente vacío no recupera elementos del INICIO",()=>{
 const op=estado({});
 assert.equal(resolverRecursosInicioParaFinaliza(op).elementos,vacio);
 assert.equal(resolverRecursosInicioParaFinaliza(op).tieneElementos,false);
});
test("Retiro explícito prevalece sobre un alias legado",()=>{
 const r=resolverRecursosInicioParaFinaliza(estado({ht:[],Ht:["N°02"]}));
 assert.deepEqual(r.seleccionInicial.elementos.ht,[]);
});
test("ACOPLE, RETIRO y cambio de elementos conservan sólo la dotación vigente",()=>{
 let actual=dotacion(canonico);
 actual=calcularMovimientoUnificado({actual,altas:{elementos:{ht:["N°V03"]}}}).vigente;
 actual=calcularMovimientoUnificado({actual,bajas:{elementos:{pda:["19"]}}}).vigente;
 actual=calcularMovimientoUnificado({actual,bajas:{elementos:{alometros:["AREC-0127"]}},altas:{elementos:{alometros:["ARTL-0425"]}}}).vigente;
 const r=resolverRecursosInicioParaFinaliza(estado(actual.elementos));
 assert.deepEqual(r.seleccionInicial.elementos.ht,["N°02","N°6","N°8","N°V03"]);
 assert.deepEqual(r.seleccionInicial.elementos.pda,["67","68"]);
 assert.deepEqual(r.seleccionInicial.elementos.alometros,["ARSA-0360","ARTL-0425"]);
});
test("El backend rechaza FINALIZADO vacío o desactualizado cuando hay elementos",()=>{
 const op=estado(legado),{payload}=generar(op);
 payload.datos.recursos_finalizado.elementos=vacio;
 assert.throws(()=>validarDotacionFinalizadoContraEstado(op,payload),/elementos/);
 payload.datos.recursos_finalizado.elementos=esperado;
 payload.datos.recursos_finalizado.estado_dotacion_version="obsoleta";
 assert.throws(()=>validarDotacionFinalizadoContraEstado(op,payload),/dotación cambió/);
});
test("Edición manual deliberada sigue permitida",()=>{
 const op=estado(legado),{payload}=generar(op);
 payload.datos.recursos_finalizado.elementos=vacio;
 payload.datos.recursos_finalizado.fuente_elementos="FINALIZADO_MANUAL";
 assert.equal(validarDotacionFinalizadoContraEstado(op,payload),true);
});
