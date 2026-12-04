import test from "node:test";
import assert from "node:assert/strict";
import { planificarTransferencias, validarAltasSinDuplicar } from "../backend/dominio/compartido/recursos/transferencias-unificadas.js";
import { construirInformeMovimientoUnificado } from "../backend/dominio/movimientos/unificado/informe.js";
const a={personal:["Oficial A","Oficial B"],moviles:["100"],motos:[],elementos:{ht:["01"]}};
const b={personal:["Oficial C","Oficial D"],moviles:["200"],motos:[],elementos:{ht:["02"]}};
const op={guardia_fecha:"2026-11-27",tipo_nombre:"OCV",lugar:"QTH PRUEBA",hora_inicio:"14:00",hora_fin:"16:00",datos:{ordenes_origen:["O.S. G.P N°1000/26"]}};
test("intercambio de dos móviles preserva personal y equipos de cada patrulla",()=>{
 const p=planificarTransferencias({actual:a,otro:b,altas:{moviles:["200"]},bajas:{moviles:["100"]},transferencias:{moviles:["100"]}});
 assert.deepEqual(p.principal.vigente.personal,a.personal);
 assert.deepEqual(p.secundario.vigente.personal,b.personal);
 assert.deepEqual(p.principal.vigente.moviles,["200"]);
 assert.deepEqual(p.secundario.vigente.moviles,["100"]);
 assert.deepEqual(p.principal.vigente.elementos,a.elementos);
 assert.doesNotThrow(()=>validarAltasSinDuplicar([p.principal,p.secundario],[]));
 const texto=construirInformeMovimientoUnificado(p.principal,op,"15:30");
 assert.match(texto,/Cambio de Móvil/);
 assert.match(texto,/Siendo las 15:30 hs se realiza intercambio de móviles/);
 assert.match(texto,/N° 100/);assert.match(texto,/N° 200/);assert.match(texto,/\*Móviles:\* 200/);assert.match(texto,/1000\/26/);
});
test("retiro por una patrulla visitante no genera alta ni modifica la otra dotación",()=>{
 const p=planificarTransferencias({actual:a,otro:b,bajas:{personal:["Oficial A"]},intervinientes:{personal:b.personal,moviles:b.moviles}});
 assert.equal(p.secundario,null);assert.deepEqual(p.principal.vigente.personal,["Oficial B"]);assert.deepEqual(p.principal.vigente.moviles,["100"]);
 const texto=construirInformeMovimientoUnificado(p.principal,op,"15:30");
 assert.match(texto,/se retira del operativo personal policial: Oficial A/);assert.match(texto,/móvil N° 200/);assert.match(texto,/sin incorporarse/);
});
test("no se incorpora recurso ya asignado a otro operativo sin transferencia",()=>{
 const p=planificarTransferencias({actual:a,altas:{moviles:["200"]}});
 assert.throws(()=>validarAltasSinDuplicar([p.principal],[b]),/ya está asignado/);
});
test("transferencia no permite dejar la otra patrulla sin personal",()=>assert.throws(()=>planificarTransferencias({actual:a,otro:b,altas:{personal:b.personal}}),/FINALIZADO/));

import { readFileSync } from "node:fs";
import { resolverTextoSinItems } from "../frontend/pantallas/pantalla-principal/componentes/selector-operativo-contextual/selector-operativo-contextual.js";
test("MOVIMIENTOS es la única opción de movimientos y conserva el aviso sin operativos",()=>{
 const selector=readFileSync(new URL("../frontend/pantallas/pantalla-principal/componentes/selector-modo-informe/selector-modo-informe.js",import.meta.url),"utf8");
 assert.match(selector,/value="MOVIMIENTOS"/);
 assert.doesNotMatch(selector,/value="(?:RELEVO|ACOPLE|RETIRO)"/);
 assert.equal(resolverTextoSinItems("MOVIMIENTOS"),"NO HAY OPERATIVOS EN CURSO");
 const pantalla=readFileSync(new URL("../frontend/pantallas/pantalla-principal/pantalla-principal.js",import.meta.url),"utf8");
 assert.match(pantalla,/modo === "MOVIMIENTOS" \? "NO HAY OPERATIVOS EN CURSO"/);
});

import { validarTransporteRetiro } from "../backend/dominio/compartido/recursos/transferencias-unificadas.js";
test("observaciones identifican a quienes se retiran en cada móvil confirmado",()=>{
 const p=planificarTransferencias({actual:{...a,personal:["Oficial A","Oficial B","Oficial C"],moviles:["100","101"]},bajas:{personal:["Oficial A","Oficial B"],moviles:["100","101"]},altas:{moviles:["200","201"]}}).principal;
 p.transporte_retiro=validarTransporteRetiro(p,[{personal:"Oficial A",movil:"100"},{personal:"Oficial B",movil:"101"}]);
 const salida=construirInformeMovimientoUnificado(p,op,"15:30");
 assert.match(salida,/En el móvil N° 100 se retira Oficial A\./);
 assert.match(salida,/En el móvil N° 101 se retira Oficial B\./);
 assert.deepEqual(p.vigente.personal,["Oficial C"]);
 assert.throws(()=>validarTransporteRetiro(p,[{personal:"Oficial A",movil:"200"}]),/inválida/);
 assert.throws(()=>validarTransporteRetiro(p,[]),/Indicá/);
 assert.throws(()=>validarTransporteRetiro(p,[{personal:"Oficial C",movil:"100"}]),/inválida/);
});
test("un intercambio exclusivamente de móviles no inventa retiros de efectivos",()=>{
 const m=planificarTransferencias({actual:a,bajas:{moviles:["100"]},altas:{moviles:["200"]}}).principal;
 assert.deepEqual(validarTransporteRetiro(m,[]),[]);
 assert.match(construirInformeMovimientoUnificado(m,op,"15:30"),/No se retira personal policial del operativo/);
});
test("móvil interviniente puede transportar a un efectivo retirado sin incorporarse",()=>{
 const m=planificarTransferencias({actual:a,bajas:{personal:["Oficial A"]},intervinientes:{moviles:["200"]}}).principal;
 m.transporte_retiro=validarTransporteRetiro(m,[{personal:"Oficial A",movil:"200"}]);
 assert.match(construirInformeMovimientoUnificado(m,op,"15:30"),/En el móvil N° 200 se retira Oficial A/);
 assert.deepEqual(m.vigente.moviles,["100"]);
});

test("intercambio conserva las seis líneas originales de equipos, incluidos códigos históricos",()=>{
 const elementos="Escopetas: N° 650367\nHt: N° 08\nPda: 67/68\nImpresoras: N°5\nAlómetros: AREC-0127\nAlcoholímetros: ARLM-0536";
 const actual={...a,elementos:{escopetas:["N°650367"],ht:["N°08"],pda:["67","68"],impresoras:["N°5"],alometros:["AREC-0127"],alcoholimetros:["ARLM-0536"]}};
 const m=planificarTransferencias({actual,altas:{moviles:["10139"]},bajas:{moviles:["100"]}}).principal;
 const salida=construirInformeMovimientoUnificado(m,{...op,elementos},"14:57");
 assert.ok(salida.includes(elementos));
 assert.deepEqual(m.vigente.elementos,actual.elementos);
});


test("ACOPLE institucional: entra personal y móvil y sale otra unidad, sin encabezado genérico",()=>{
 const anterior={personal:["Oficial de Policia","Subinspector Messa Florencia Vanina","Suboficial de Policia Benavidez Claudio Uriel"],moviles:["12428"],motos:[],elementos:{pda:["67","68"],impresoras:["64"],alometros:["ARTL-0425"],alcoholimetros:["ARLM-0536"]}};
 const m=planificarTransferencias({actual:anterior,altas:{personal:["SUBJEFE"],moviles:["8105"]},bajas:{personal:["Oficial de Policia"],moviles:["12428"]}}).principal;
 m.transporte_retiro=validarTransporteRetiro(m,[{personal:"Oficial de Policia",movil:"12428"}]);
 const elementos="Escopetas: /\nHt: /\nPda: 67/68\nImpresoras: 64\nAlómetros: ARTL-0425\nAlcoholímetros: ARLM-0536";
 const operativo={guardia_fecha:"2026-11-30",tipo_nombre:"OCV",hora_inicio:"18:30",hora_fin:"20:30",lugar:"Rn168 Km18, Tunel Subfluvial",elementos,datos:{ordenes_origen:["O.S. G.P N°2326/26"]}};
 const esperado=["*Policia de la Provincia de Santa Fe - Direccion General Guardia Provincial*","*Brigada Motorizada Centro Norte*","*Tercio Charlie*","","*ACOPLE OCV O.S. G.P N°2326/26*","","*Fecha:* 30/11/2026","*Horario:* 18:30 A 20:30 HS","*Lugar:* Rn168 Km18, Tunel Subfluvial","","*Personal Policial:*","Subjefe BMZCN Inspector Fertonani Sebastián","Subinspector Messa Florencia Vanina","Suboficial de Policia Benavidez Claudio Uriel","","*Móviles:* 8105","","*Elementos:*",elementos,"","*Observaciones:*","Siendo las 19:52 hs se realiza Acople de personal policial y móvil ut- supra y se retira del Operativo el Oficial de Policia y el móvil 12428."].join("\n");
 assert.equal(construirInformeMovimientoUnificado(m,operativo,"19:52"),esperado);
 assert.equal(m.modo,"MOVIMIENTO_COMBINADO"); // clasificaciones internas intactas
});
test("selección explícita de tipo institucional válida y rechazo del genérico",()=>{
 const m=planificarTransferencias({actual:a,altas:{personal:["Oficial C"],moviles:["200"]},bajas:{personal:["Oficial A"],moviles:["100"]}}).principal;
 m.tipo_informe_movimiento="INTERCAMBIO DE MÓVILES";
 assert.match(construirInformeMovimientoUnificado(m,op,"15:30"),/\*Cambio de Móvil/);
 m.tipo_informe_movimiento="MOVIMIENTO DE RECURSOS";
 assert.throws(()=>construirInformeMovimientoUnificado(m,op,"15:30"),/tipo de informe elegido/);
});

test("títulos institucionales independientes del selector de movimientos",async()=>{
 const {tituloMovimientoUnificado,titulosModalidadMovimiento}=await import("../backend/dominio/movimientos/unificado/informe.js");
 const m=planificarTransferencias({actual:a,altas:{personal:["Oficial C"],moviles:["200"]},bajas:{personal:["Oficial A"],moviles:["100"]}}).principal;
 assert.deepEqual(titulosModalidadMovimiento(m,"total"),["RELEVO"]);
 m.tipo_informe_movimiento="RELEVO";
 assert.equal(tituloMovimientoUnificado(m),"RELEVO");
 assert.match(construirInformeMovimientoUnificado(m,op,"15:30"),/\*RELEVO OCV/);
 const p=planificarTransferencias({actual:a,altas:{personal:["Oficial C"]},bajas:{personal:["Oficial A"]}}).principal;
 assert.equal(tituloMovimientoUnificado(p),"Cambio de Personal");
 assert.deepEqual(titulosModalidadMovimiento(p,"parcial"),["Cambio de Personal"]);
 const alta=planificarTransferencias({actual:a,altas:{personal:["Oficial C"]}}).principal;
 assert.deepEqual(titulosModalidadMovimiento(alta,"acople"),["ACOPLE"]);
 assert.deepEqual(alta.vigente.moviles,a.moviles);
 const retiro=planificarTransferencias({actual:a,bajas:{personal:["Oficial A"]}}).principal;
 assert.deepEqual(titulosModalidadMovimiento(retiro,"retiro"),["RETIRO"]);
 assert.deepEqual(retiro.vigente.moviles,a.moviles);
 assert.deepEqual(titulosModalidadMovimiento(alta,"parcial"),[]);
});

test("relevo parcial exige un reemplazo del mismo tipo",async()=>{
 const {titulosModalidadMovimiento}=await import("../backend/dominio/movimientos/unificado/informe.js");
 const m=planificarTransferencias({actual:a,altas:{personal:["Oficial C"],elementos:{ht:["02"]}},bajas:{personal:["Oficial A"]}}).principal;
 assert.deepEqual(titulosModalidadMovimiento(m,"parcial"),[]);
});
