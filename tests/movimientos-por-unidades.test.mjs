import test from "node:test";
import assert from "node:assert/strict";
import {crearDistribucionUnidades,planificarUnidades,leerAsociacionesUnidades} from "../backend/dominio/compartido/recursos/unidades-movimientos.js";
const a={personal:["A","B"],moviles:["100","101"],motos:[],elementos:{ht:["01"],pda:["67"]}};
const b={personal:["C"],moviles:["200"],motos:[],elementos:{ht:["02"]}};
const asoc=[{grupo:"personal",valor:"A",unidad:"100"},{grupo:"personal",valor:"B",unidad:"101"},{grupo:"elementos.ht",valor:"01",unidad:"100"}];
const asocB=[{grupo:"personal",valor:"C",unidad:"200"},{grupo:"elementos.ht",valor:"02",unidad:"200"}];
test("histórico no inventa asociaciones ni movimientos",()=>{
 const d=crearDistribucionUnidades(a);assert.ok(d.recursos.every(x=>!x.unidad));
 assert.equal(planificarUnidades({actual:a,distribucion:d}).plan,null);
});
test("retirar una unidad retira su personal y equipo, no los generales",()=>{
 const d=crearDistribucionUnidades(a,null,asoc);d.unidades[0].accion="baja";
 const r=planificarUnidades({actual:a,distribucion:d,asociacionesActual:asoc});
 assert.deepEqual(r.plan.principal.vigente.personal,["B"]);
 assert.deepEqual(r.plan.principal.vigente.elementos,{ht:[],pda:["67"]});
 assert.deepEqual(r.transporte.principal,[{personal:"A",movil:"100"}]);
 assert.deepEqual(r.plan.principal.elementos_por_unidad_retiro,[{grupo:"elementos.ht",valor:"01",unidad:"100"}]);
});
test("reasignar personal y equipo antes de retirar unidad los conserva",()=>{
 const d=crearDistribucionUnidades(a,null,asoc);d.unidades[0].accion="baja";
 for(const x of d.recursos.filter(r=>r.unidad==="100"))x.unidad="101";
 const r=planificarUnidades({actual:a,distribucion:d,asociacionesActual:asoc});
 assert.deepEqual(r.plan.principal.vigente.personal,a.personal);
 assert.deepEqual(r.plan.principal.vigente.elementos,a.elementos);
 assert.ok(r.asociaciones.principal.every(x=>x.unidad==="101"));
});
test("intercambio de unidades completas entre dos patrullas, conservando recursos generales",()=>{
 const d=crearDistribucionUnidades(a,b,asoc,asocB);
 d.unidades.find(u=>u.numero==="100").accion="transferir";
 d.unidades.find(u=>u.numero==="200").accion="alta";
 const r=planificarUnidades({actual:a,otro:b,distribucion:d,asociacionesActual:asoc,asociacionesOtro:asocB});
 assert.deepEqual(r.plan.principal.vigente.moviles,["101","200"]);
 assert.deepEqual(r.plan.principal.vigente.personal,["B","C"]);
 assert.deepEqual(r.plan.secundario.vigente.personal,["A"]);
 assert.deepEqual(r.plan.principal.vigente.elementos.pda,["67"]);
 assert.ok(r.asociaciones.secundario.some(x=>x.valor==="A"&&x.unidad==="100"));
});
test("organización sola se distingue de movimiento",()=>{
 const d=crearDistribucionUnidades(a);d.recursos[0].unidad="100";
 const r=planificarUnidades({actual:a,distribucion:d});
 assert.equal(r.plan,null);assert.equal(r.modificoAsociaciones,true);
});
test("asociaciones persistidas se restauran sin reintroducir recursos retirados",()=>{
 const row={datos:{movimientos_recursos:[{fecha_evento:"2026-11-30T10:00:00Z",asociaciones_unidades:asoc}]}};
 assert.equal(leerAsociacionesUnidades(row,a).length,3);
 assert.deepEqual(leerAsociacionesUnidades(row,{...a,personal:["B"],moviles:["101"]}),[{grupo:"personal",valor:"B",unidad:"101"}]);
 row.datos.distribucion_unidades={fecha_evento:"2026-11-30T11:00:00Z",asociaciones:[]};
 assert.deepEqual(leerAsociacionesUnidades(row,a),[]);
});
test("unidad visitante retira efectivo sin incorporar al visitante",()=>{
 const d=crearDistribucionUnidades(a,null,asoc);
 d.unidades.push({tipo:"moviles",numero:"300",accion:"interviene"});
 d.recursos.find(x=>x.valor==="A").unidad="300";
 d.recursos.push({grupo:"personal",valor:"Visitante",unidad:"300",accion:""});
 const r=planificarUnidades({actual:a,distribucion:d,asociacionesActual:asoc});
 assert.deepEqual(r.plan.principal.vigente.personal,["B"]);
 assert.deepEqual(r.transporte.principal,[{personal:"A",movil:"300"}]);
 assert.deepEqual(r.plan.principal.intervinientes.personal,["Visitante"]);
});
test("no permite duplicar unidades o recursos",()=>{
 const d=crearDistribucionUnidades(a);d.recursos.push({...d.recursos[0]});
 assert.throws(()=>planificarUnidades({actual:a,distribucion:d}),/duplicado/);
});

test("no permite agregar alias de un efectivo ya presente",()=>{
 const actual={...a,personal:["JEFE","B"]};
 const d=crearDistribucionUnidades(actual);
 d.recursos.push({grupo:"personal",valor:"Subcomisario Choque José María",unidad:"100",accion:""});
 assert.throws(()=>planificarUnidades({actual,distribucion:d}),/otra denominación/);
});
test("interviniente asociado a unidad saliente conserva su condición no vigente",()=>{
 const d=crearDistribucionUnidades(a,null,asoc);
 d.unidades[0].accion="baja";
 d.recursos.push({grupo:"personal",valor:"Visitante",unidad:"100",accion:""});
 const r=planificarUnidades({actual:a,distribucion:d,asociacionesActual:asoc});
 assert.deepEqual(r.plan.principal.intervinientes_por_unidad,[{grupo:"personal",valor:"Visitante",unidad:"100"}]);
 assert.deepEqual(r.plan.principal.vigente.personal,["B"]);
});
