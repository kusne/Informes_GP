import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const ui=readFileSync(new URL("../frontend/pantallas/movimientos/movimientos-unificados.js",import.meta.url),"utf8");
test("Movimientos mantiene un menú único y muestra un paso cada vez",()=>{
 assert.match(ui,/opciones\.hidden=!enMenu/);
 assert.match(ui,/resultado\.hidden=!avanzado&&paso!=="revision"/);
 assert.match(ui,/modalidad==="acople"\?\["entrada","revision"\]:modalidad==="retiro"\?\["salida","revision"\]/);
 assert.match(ui,/paso==="revision"[\s\S]*vista\.open=true;mostrar\(\)/);
 assert.match(ui,/selectorCategoria\(permitidas\)/);
});
test("la revisión distingue salientes, entrantes y dotación vigente sin cambiar la salida",()=>{
 assert.match(ui,/\["Se retira",plan\.principal\.retirados,"baja"\]/);
 assert.match(ui,/\["Se incorpora",plan\.principal\.incorporados,"alta"\]/);
 assert.match(ui,/\["Queda en servicio",plan\.principal\.vigente,"vigente"\]/);
 assert.match(ui,/planificarUnidades\(\{actual,otro,distribucion/);
 assert.match(ui,/guardarMovimientoUnificado\(\{principal:ref\(a\)/);
 assert.match(ui,/construirInformeMovimientoUnificado\(plan\.principal,a,hora\)/);
});
test("selección sin móvil obligatorio y conservación del cambio de móvil",()=>{
 assert.match(ui,/Sin móvil asociado/);
 assert.match(ui,/unidad:"",accion:"alta"/);
 assert.match(ui,/vinculados\.forEach\(r=>\{r\.unidad=numero;r\.accion="";\}\)/);
 assert.match(ui,/if\(reemplazo\)\{quitarUnidad\(reemplazo\);return;\}/);
 assert.match(ui,/if\(modalidad==="parcial"&&paso==="entrada"\)permitidas=categorias\.filter/);
});


import vm from "node:vm";
import * as unidades from "../backend/dominio/compartido/recursos/unidades-movimientos.js";
import * as informes from "../backend/dominio/movimientos/unificado/informe.js";
// DOM mínimo controlado: ejecuta los callbacks reales y el motor de dominio
// real sin persistir ni abrir WhatsApp. No sustituye una prueba visual móvil.
class Elemento{
 constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.style={};this.attrs={};this.events={};this.hidden=false;this.disabled=false;this.value="";this._texto="";this.isConnected=true;this.className="";}
 set textContent(t){this._texto=String(t);this.children=[];}
 get textContent(){return this._texto+this.children.map(c=>c.textContent).join("");}
 append(...nodos){this.children.push(...nodos);}
 replaceChildren(...nodos){this._texto="";this.children=[...nodos];}
 setAttribute(k,v){this.attrs[k]=String(v);}
 addEventListener(k,fn){(this.events[k]??=[]).push(fn);}
 querySelectorAll(q){const tags=q.toUpperCase().split(",");return this.children.flatMap(c=>[...(tags.includes(c.tagName)?[c]:[]),...c.querySelectorAll(q)]);}
 emitir(k){for(const fn of this.events[k]||[])fn({target:this});}
 click(){assert.equal(this.disabled,false,"botón habilitado: "+this.textContent);this.emitir("click");}
}
function visibles(n){return n.hidden?[]:[n,...n.children.flatMap(visibles)];}
function boton(h,texto){const r=visibles(h).find(n=>n.tagName==="BUTTON"&&n.textContent.startsWith(texto));assert.ok(r,"No existe botón visible: "+texto);return r;}
function caja(h,cls){return visibles(h).find(n=>n.className===cls);}
async function abrir({sinMovil=false}={}){
 const actual={personal:["Oficial A","Oficial B"],moviles:sinMovil?[]:["100"],motos:[],elementos:{ht:["01"]}};
 const op={id:"a",estado:"EN_CURSO",operativo_key:"a",updated_at:"v1",guardia_fecha:"2026-12-04",tipo_operativo:"OCV",tipo_nombre:"OCV",lugar:"PRUEBA",hora_inicio:"14:00",hora_fin:"16:00",datos:{}};
 const host=new Elemento("main"),padron={personal:["Oficial A","Oficial B","Oficial C"],moviles:["100","200"],motos:[]};
 const catalogo={personal:padron.personal,elementos:[{clave:"ht",etiqueta:"HT",items:["01","02"]}]};
 const ctx={...unidades,...informes,document:{createElement:t=>new Elemento(t)},Intl,Date,confirm:()=>true,obtenerEstadoOperativoV2:async()=>op,dotacionVigenteOperativo:()=>actual,consultarRecursosGuardiaV2:async()=>padron,listarOperativosMovimiento:async()=>[op],obtenerCatalogoRecursosOperativos:()=>catalogo,presentarPersonalOperativo:v=>({valor:v}),modoEnsayoActivo:()=>true,guardarMovimientoUnificado:()=>{throw Error("No se permite persistir en QA");},abrirWhatsappAppDirectamente:()=>{throw Error("No se permite abrir WhatsApp en QA");}};
 vm.createContext(ctx);
 const src=ui.replace(/^import .*;\r?$/gm,"").replace("export async function iniciarMovimientosUnificados","async function iniciarMovimientosUnificados");
 vm.runInContext(src,ctx);
 await ctx.iniciarMovimientosUnificados({host,operativoSeleccionado:op});
 return host;
}
test("interacción: ACOPLE de personal sin móvil, revisión y edición sin perder selección",async()=>{
 const h=await abrir({sinMovil:true});
 assert.equal(caja(h,"mg-resultado-panel"),undefined);
 boton(h,"ACOPLE").click();
 assert.equal(caja(h,"mg-opciones"),undefined);
 assert.ok(caja(h,"mg-progreso").textContent.includes("Entra"));
 assert.ok(!caja(h,"mg-progreso").textContent.includes("Sale"));
 boton(h,"Agregar").click();
 assert.ok(caja(h,"mg-contador").textContent.includes("1 personal"));
 boton(h,"Revisar movimiento").click();
 assert.ok(caja(h,"mg-resultado-panel").textContent.includes("Oficial C"));
 assert.ok(caja(h,"mg-resultado-panel").textContent.includes("Se incorpora (1)"));
 assert.ok(caja(h,"mg-resultado-panel").textContent.includes("ACOPLE"));
 boton(h,"Volver a editar").click();
 assert.ok(caja(h,"mg-contador").textContent.includes("1 personal"));
});
test("interacción: cambio de móvil conserva efectivos y equipos; no abre pantalla de incorporación",async()=>{
 const h=await abrir();
 boton(h,"RELEVO PARCIAL").click();
 const selector=visibles(h).find(n=>n.tagName==="SELECT"&&n.attrs["aria-label"]==="Móvil de reemplazo de 100");
 assert.ok(selector);selector.value="moviles|200";
 boton(h,"Cambiar móvil conservando").click();
 assert.ok(caja(h,"mg-contador").textContent.includes("Sale: 1 móviles"));
 boton(h,"Revisar movimiento").click();
 const texto=caja(h,"mg-resultado-panel").textContent;
 assert.ok(texto.includes("Cambio de Móvil"));assert.ok(texto.includes("Oficial A"));assert.ok(texto.includes("Oficial B"));assert.ok(texto.includes("HT: 01"));
});
test("interacción: RETIRO selecciona sólo un elemento y preserva personal",async()=>{
 const h=await abrir();
 boton(h,"RETIRO").click();
 boton(h,"Elementos").click();
 boton(h,"Retirar").click();
 boton(h,"Revisar movimiento").click();
 const texto=caja(h,"mg-resultado-panel").textContent;
 assert.ok(texto.includes("Se retira (1)"));assert.ok(texto.includes("Oficial A"));
 assert.ok(texto.includes("RETIRO"));
});
