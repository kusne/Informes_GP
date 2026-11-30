// La dotación plana sigue siendo la fuente institucional; las asociaciones son
// una capa explícita, no una inferencia basada en el orden del personal.
import { presentarPersonalOperativo } from "./catalogo-recursos-operativos.js";
import { planificarTransferencias, opcionesTransporteRetiro, validarTransporteRetiro } from "./transferencias-unificadas.js";
const lista=(r,k)=>k.startsWith("elementos.")?(r?.elementos?.[k.slice(10)]||[]):(r?.[k]||[]);
const movilidad=r=>[...lista(r,"moviles"),...lista(r,"motos")].map(String);
const grupos=r=>["personal",...Object.keys(r?.elementos||{}).map(k=>"elementos."+k)];
const vacio=()=>({personal:[],moviles:[],motos:[],elementos:{}});
const id=(k,v)=>JSON.stringify([k,String(v)]);
const identidad=(k,v)=>JSON.stringify([k,String(k==="personal"?presentarPersonalOperativo(v).valor:v).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"")]);
const filas=r=>grupos(r).flatMap(k=>lista(r,k).map(v=>({grupo:k,valor:String(v)})));
const unidades=r=>["moviles","motos"].flatMap(tipo=>lista(r,tipo).map(numero=>({tipo,numero:String(numero)})));
const agregar=(r,k,v)=>{if(k.startsWith("elementos."))(r.elementos[k.slice(10)]??=[]).push(v);else r[k].push(v);};
const orden=a=>a.slice().sort((x,y)=>id(x.grupo,x.valor).localeCompare(id(y.grupo,y.valor)));
const iguales=(a,b)=>JSON.stringify(orden(a))===JSON.stringify(orden(b));
function tiene(r){return ["personal","moviles","motos",...Object.keys(r.elementos||{}).map(k=>"elementos."+k)].some(k=>lista(r,k).length);}
export function filtrarAsociacionesUnidades(asociaciones,dotacion){
 const permitidos=new Set(filas(dotacion).map(x=>id(x.grupo,x.valor))),moviles=new Set(movilidad(dotacion)),vistos=new Set(),out=[];
 for(const x of Array.isArray(asociaciones)?asociaciones:[]){
  if(!x||!permitidos.has(id(x.grupo,x.valor))||!moviles.has(String(x.unidad))||vistos.has(id(x.grupo,x.valor)))continue;
  vistos.add(id(x.grupo,x.valor));out.push({grupo:x.grupo,valor:String(x.valor),unidad:String(x.unidad)});
 }
 return orden(out);
}
export function leerAsociacionesUnidades(operativo,dotacion){
 const d=operativo?.datos||{},manual=d.distribucion_unidades;
 const eventos=Array.isArray(d.movimientos_recursos)?d.movimientos_recursos:[];
 const ultimo=[...eventos].reverse().find(x=>Array.isArray(x?.asociaciones_unidades));
 // Una distribución guardada sin emitir parte puede ser posterior al movimiento.
 const fuente=Array.isArray(manual?.asociaciones)&&(!ultimo||Date.parse(manual.fecha_evento)>=Date.parse(ultimo.fecha_evento))
  ?manual.asociaciones:ultimo?.asociaciones_unidades;
 return filtrarAsociacionesUnidades(fuente,dotacion);
}
export function crearDistribucionUnidades(actual,otro=null,asociacionesActual=[],asociacionesOtro=[]){
 const asignados=new Map([...filtrarAsociacionesUnidades(asociacionesActual,actual),...filtrarAsociacionesUnidades(asociacionesOtro,otro)].map(x=>[id(x.grupo,x.valor),x.unidad]));
 return {unidades:[...unidades(actual).map(x=>({...x,accion:""})),...unidades(otro).map(x=>({...x,accion:""}))],
  recursos:[...filas(actual),...filas(otro)].map(x=>({...x,unidad:asignados.get(id(x.grupo,x.valor))||"",accion:""}))};
}
export function origenUnidad(actual,otro,numero){return movilidad(actual).includes(String(numero))?"principal":movilidad(otro).includes(String(numero))?"secundario":"externo";}
export function origenRecurso(actual,otro,grupo,valor){return lista(actual,grupo).map(String).includes(String(valor))?"principal":lista(otro,grupo).map(String).includes(String(valor))?"secundario":"externo";}
export function accionesUnidad(origen,hayOtro){
 return origen==="principal"?[["","Permanece"],["baja","Se retira"],...(hayOtro?[["transferir","Pasa a la otra patrulla"]]:[])]:
 origen==="secundario"?[["","Permanece en la otra patrulla"],["alta","Se incorpora a este operativo"],["interviene","Interviene y se retira"]]:
 [["alta","Se incorpora"],["interviene","Interviene y se retira"]];
}
export function accionesRecurso(origen,hayOtro){
 return origen==="principal"?accionesUnidad(origen,hayOtro):[["","No interviene"],["alta","Se incorpora"],["interviene","Interviene sin permanecer"]];
}
function accionAsociada(origen,u,hayOtro){
 if(!u)return "";
 if(u.origen==="principal"){
  if(u.accion==="baja")return origen==="principal"?"baja":"interviene";
  if(u.accion==="transferir"){
   if(origen==="externo")throw Error("No se puede asignar un recurso externo a la otra patrulla sin incorporarlo primero.");
   return origen==="principal"?"transferir":"";
  }
  return origen==="principal"?"":"alta";
 }
 if(u.origen==="secundario"&&!u.accion){
  if(origen==="externo")throw Error("No se puede dar de alta un recurso directamente en la otra patrulla.");
  return origen==="principal"?"transferir":"";
 }
 if(u.accion==="alta")return origen==="principal"?"":"alta";
 if(u.accion==="interviene")return origen==="principal"?"baja":"interviene";
 throw Error("Acción de unidad no reconocida.");
}
function destino(origen,accion){
 if(origen==="principal")return accion==="transferir"?"secundario":accion==="baja"?null:"principal";
 if(origen==="secundario")return accion==="alta"?"principal":"secundario";
 return accion==="alta"?"principal":null;
}
// Una sola asociación por recurso. Las unidades determinan el destino por
// defecto; mover un efectivo/equipo a otra tarjeta antes de confirmar cambia
// su destino, sin generar altas/bajas ficticias de lo que sigue en la patrulla.
export function planificarUnidades({actual,otro=null,distribucion,asociacionesActual=[],asociacionesOtro=[]}={}){
 if(!Array.isArray(distribucion?.unidades)||!Array.isArray(distribucion?.recursos))throw Error("Distribución de unidades inválida.");
 const mapa=new Map(),vistos=new Set(),datos={altas:vacio(),bajas:vacio(),intervinientes:vacio(),transferencias:vacio()};
 const vinculados={principal:[],secundario:[]},salientes={principal:[],secundario:[]},visitas=[];
 const identidades=new Set([...filas(actual),...filas(otro)].map(x=>identidad(x.grupo,x.valor)));
 function registrar(k,v,accion){
  if(accion==="alta")agregar(datos.altas,k,v);
  if(accion==="baja"||accion==="transferir")agregar(datos.bajas,k,v);
  if(accion==="transferir")agregar(datos.transferencias,k,v);
  if(accion==="interviene")agregar(datos.intervinientes,k,v);
 }
 for(const u of distribucion.unidades){
  const numero=String(u?.numero||"").trim(),tipo=u?.tipo,accion=u?.accion||"";
  if(!numero||!["moviles","motos"].includes(tipo)||mapa.has(numero))throw Error("Unidad duplicada o inválida.");
  const origen=origenUnidad(actual,otro,numero);
  if(origen!=="externo"&&!lista(origen==="principal"?actual:otro,tipo).map(String).includes(numero))throw Error("Categoría de unidad incorrecta.");
  if(!accionesUnidad(origen,!!otro).some(([x])=>x===accion))throw Error("Acción no permitida para la unidad "+numero+".");
  mapa.set(numero,{numero,tipo,accion,origen,destino:destino(origen,accion)});
  registrar(tipo,numero,accion);
 }
 for(const u of [...unidades(actual),...unidades(otro)])if(!mapa.has(u.numero))throw Error("Falta una unidad vigente en la distribución.");
 for(const r of distribucion.recursos){
  const k=r?.grupo,v=String(r?.valor||"").trim(),key=id(k,v);
  if(!v||!(k==="personal"||(/^elementos\.[a-zA-Z0-9_-]+$/.test(k||"")&&!["__proto__","constructor","prototype"].includes(k.slice(10))))||vistos.has(key))throw Error("Recurso duplicado o inválido.");
  vistos.add(key);
  const origen=origenRecurso(actual,otro,k,v),unidad=r.unidad?mapa.get(String(r.unidad)):null;
  if(origen==="externo"){
   const normal=identidad(k,v);
   if(identidades.has(normal))throw Error("El recurso "+v+" ya figura con otra denominación.");
   identidades.add(normal);
  }
  if(r.unidad&&!unidad)throw Error("El recurso apunta a una unidad inexistente.");
  const accion=unidad?accionAsociada(origen,unidad,!!otro):r.accion||"";
  if(!accionesRecurso(origen,!!otro).some(([x])=>x===accion))throw Error("Acción no permitida para "+v+".");
  const final=destino(origen,accion);
  registrar(k,v,accion);
  if(accion==="interviene"&&unidad)visitas.push({grupo:k,valor:v,unidad:unidad.numero});
  if(unidad&&final&&unidad.destino===final)vinculados[final].push({grupo:k,valor:v,unidad:unidad.numero});
  if(origen==="principal"&&["baja","transferir"].includes(accion)&&unidad)salientes.principal.push({grupo:k,valor:v,unidad:unidad.numero});
  if(origen==="secundario"&&accion==="alta"&&unidad)salientes.secundario.push({grupo:k,valor:v,unidad:unidad.numero});
 }
 for(const r of [...filas(actual),...filas(otro)])if(!vistos.has(id(r.grupo,r.valor)))throw Error("Falta un recurso vigente en la distribución.");
 const cambios=tiene(datos.altas)||tiene(datos.bajas);
 if(!cambios&&tiene(datos.intervinientes))throw Error("Una intervención sin cambio de dotación no constituye un movimiento.");
 const plan=cambios?planificarTransferencias({actual,otro,...datos}):null;
 const asociaciones={principal:filtrarAsociacionesUnidades(vinculados.principal,plan?.principal.vigente||actual),
  secundario:filtrarAsociacionesUnidades(vinculados.secundario,plan?.secundario?.vigente||otro)};
 if(!plan?.secundario&&!iguales(asociaciones.secundario,filtrarAsociacionesUnidades(asociacionesOtro,otro)))
  throw Error("Para cambiar sólo la organización de la otra patrulla, abrí ese operativo.");
 const transporte={principal:[],secundario:[]};
 for(const lado of ["principal","secundario"]){
  const m=plan?.[lado];if(!m)continue;
  const opciones=opcionesTransporteRetiro(m);
  if(opciones.length)transporte[lado]=validarTransporteRetiro(m,m.retirados.personal.map(personal=>{
   const u=salientes[lado].find(x=>x.grupo==="personal"&&x.valor===personal)?.unidad;
   return {personal,movil:opciones.includes(u)?u:null};
  }));
  m.transporte_retiro=transporte[lado];
  m.asociaciones_unidades=asociaciones[lado];
  if(lado==="principal")m.intervinientes_por_unidad=visitas;
  m.elementos_por_unidad_retiro=salientes[lado].filter(x=>x.grupo.startsWith("elementos.")&&opciones.includes(x.unidad));
 }
 return {plan,datos,asociaciones,transporte,modificoAsociaciones:!iguales(asociaciones.principal,filtrarAsociacionesUnidades(asociacionesActual,actual))};
}
