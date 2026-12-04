import { obtenerCatalogoRecursosOperativos, presentarPersonalOperativo, modoEnsayoActivo } from "../../../api/app-api.js";
import { obtenerEstadoOperativoV2, dotacionVigenteOperativo } from "../../../api/persistencia-api.js";
import { consultarRecursosGuardiaV2 } from "../../../api/recursos-guardia-api.js";
import { tituloMovimientoUnificado, tiposInformeMovimiento, titulosModalidadMovimiento, construirInformeMovimientoUnificado, listarOperativosMovimiento, guardarMovimientoUnificado, leerAsociacionesUnidades, crearDistribucionUnidades, origenUnidad, origenRecurso, accionesUnidad, accionesRecurso, planificarUnidades } from "../../../api/movimientos-unificados-api.js";
import { abrirWhatsappAppDirectamente } from "../../servicios/whatsapp/abrir-whatsapp.js";
const crear=(tag,txt,clase)=>{const e=document.createElement(tag);if(txt)e.textContent=txt;if(clase)e.className=clase;return e;};
const select=(items,valor,etiqueta)=>{const s=crear("select");s.setAttribute("aria-label",etiqueta);for(const [v,t] of items){const o=crear("option",t);o.value=v;s.append(o);}s.value=valor;return s;};
const btn=(txt,accion)=>{const b=crear("button",txt);b.type="button";b.addEventListener("click",accion);return b;};
const unico=a=>[...new Set(a.map(String).filter(Boolean))];
const clave=v=>String(v).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
export async function iniciarMovimientosUnificados({host,operativoSeleccionado}={}){
 if(!host||!operativoSeleccionado)return;
 const panel=crear("section","","contenedor-dinamico-card igp-movimientos");host.replaceChildren(panel);
 panel.append(crear("h2","MOVIMIENTOS"),crear("p","Cargando dotación vigente…"));
 const a=await obtenerEstadoOperativoV2(operativoSeleccionado);
 if(!a||a.estado!=="EN_CURSO")throw Error("El operativo ya no está EN CURSO.");
 const [padron,activos]=await Promise.all([consultarRecursosGuardiaV2(),listarOperativosMovimiento(a.guardia_fecha)]);
 if(!panel.isConnected)return;
 const actual=dotacionVigenteOperativo(a),catalogo=obtenerCatalogoRecursosOperativos(),asocA=leerAsociacionesUnidades(a,actual);
 const otros=activos.filter(r=>r.id!==a.id&&r.estado==="EN_CURSO");
 let b=null,otro=null,asocB=[],distribucion=crearDistribucionUnidades(actual),guardando=false,guardado="",terminado=false,modalidad="",avanzado=false;
 const estilos=crear("style");estilos.textContent=CSS_UNIDADES+CSS_GUIA;panel.replaceChildren(estilos,crear("h2","MOVIMIENTOS"),
  crear("p","Elegí qué situación necesitás informar. La dotación que no modifiques permanece afectada al operativo."));
 const opciones=crear("div","","mg-opciones"),ayuda=crear("p","","mg-ayuda"),acciones=crear("div","","mg-acciones");
 const modalidades=[["total","RELEVO TOTAL","Reemplazar una o varias dotaciones completas."],["parcial","RELEVO PARCIAL","Cambiar móvil, personal o elementos."],["acople","ACOPLE","Incorporar personal, móviles o elementos."],["retiro","RETIRO","Desafectar personal, móviles o elementos."]];
 for(const [id,titulo,desc] of modalidades){
  const boton=btn("",()=>elegir(id));boton.dataset.modalidad=id;boton.setAttribute("aria-pressed","false");boton.append(crear("strong",titulo),crear("small",desc));opciones.append(boton);
 }
 panel.append(opciones,ayuda,acciones);
 const selector=select([["","Sin otro operativo registrado"],...otros.map(r=>[r.id,[r.tipo_nombre||r.tipo_operativo,r.lugar,r.hora_inicio].filter(Boolean).join(" · ")])],"","Otra patrulla");
 const lab=crear("label","Otra patrulla / operativo (opcional)");lab.append(selector);lab.hidden=true;panel.append(lab);
 const zona=crear("div","","mg-unidades"),estado=crear("p","","mg-resultado"),resumen=crear("pre"),error=crear("p");error.dataset.error="";error.setAttribute("role","alert");estado.setAttribute("aria-live","polite");resumen.dataset.resumen="";resumen.style.whiteSpace="pre-wrap";
 const enviar=btn("Confirmar y enviar por WhatsApp",guardar),reintentar=btn("Volver a abrir WhatsApp",()=>{if(guardado)abrirWhatsappAppDirectamente(guardado);});reintentar.hidden=true;
 const tipoInforme=select([["","Automático"]],"","Tipo de informe institucional");
 const campoTipo=crear("label","Tipo de informe institucional");campoTipo.append(tipoInforme);campoTipo.hidden=true;
 const vista=crear("details","","mg-unidad"),textoPrevio=crear("pre");textoPrevio.style.whiteSpace="pre-wrap";textoPrevio.style.overflowWrap="anywhere";textoPrevio.dataset.resumen="";
 vista.append(crear("summary","Vista previa del informe para WhatsApp"),textoPrevio);vista.hidden=true;
 tipoInforme.addEventListener("change",()=>mostrar());
 const actualVista=crear("details","","mg-unidad");actualVista.append(crear("summary","Ver dotación actual"));
 for(const u of distribucion.unidades){
  const fila=crear("div","","mg-recurso");fila.append(crear("strong",(u.tipo==="motos"?"Moto ":"Móvil ")+u.numero));
  const asociados=asocA.filter(r=>r.unidad===u.numero);fila.append(crear("small",asociados.map(r=>r.valor).join(" · ")||"Sin asociación registrada"));actualVista.append(fila);
 }
 const libres=crear("div","","mg-recurso");libres.append(crear("strong","Personal y elementos sin móvil asociado"));
 for(const r of distribucion.recursos.filter(r=>!asocA.some(a=>a.grupo===r.grupo&&a.valor===r.valor)))libres.append(crear("small",r.valor));
 actualVista.append(libres);
 const historial=crear("details","","mg-unidad");historial.append(crear("summary","Historial de movimientos"));
 const eventos=Array.isArray(a.datos?.movimientos_recursos)?a.datos.movimientos_recursos:[];
 if(!eventos.length)historial.append(crear("p","No hay movimientos registrados."));
 for(const e of eventos){
  const fecha=new Date(e.fecha_evento);
  const hora=Number.isFinite(fecha.getTime())?new Intl.DateTimeFormat("es-AR",{timeZone:"America/Argentina/Buenos_Aires",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false}).format(fecha):"Fecha no registrada";
  const fila=crear("details","","mg-recurso");fila.append(crear("summary",hora+" · "+(e.tipo_informe_movimiento||e.modo||"Movimiento")),crear("p",e.texto||"Sin texto registrado"));historial.append(fila);
 }
 panel.append(actualVista,historial);
 const resultado=crear("section","","mg-resultado-panel");resultado.append(crear("h3","Resultado previsto"),campoTipo,estado,resumen,vista,error,enviar,reintentar);resultado.hidden=true;panel.append(zona,resultado);
 const grupos=[["personal","Personal policial",unico([...(padron.personal||[]),...(catalogo.personal||[])])],...catalogo.elementos.map(g=>["elementos."+g.clave,g.etiqueta,g.items])];
 const nombre=k=>grupos.find(g=>g[0]===k)?.[1]||k.replace("elementos.","");
 const origenU=n=>origenUnidad(actual,otro,n),origenR=r=>origenRecurso(actual,otro,r.grupo,r.valor);
 const opcionesDestino=()=>[["","Recursos generales / sin asociación"],...distribucion.unidades.map(u=>[u.numero,(u.tipo==="motos"?"Moto ":"Móvil ")+u.numero])];
 const textoOrigen=o=>o==="principal"?"Operativo actual":o==="secundario"?"Otra patrulla":"Recurso externo";
 const identidad=(k,v)=>clave(k==="personal"?presentarPersonalOperativo(v).valor:v);
 const listaDisponible=(k,items)=>{
  const usados=new Set(distribucion.recursos.filter(r=>r.grupo===k).map(r=>identidad(k,r.valor)));
  return unico(items).filter(v=>{const key=identidad(k,v);if(usados.has(key))return false;usados.add(key);return true;});
 };
 function resumenDotacion(r){return ["Personal: "+(r.personal.join(" / ")||"—"),"Móviles: "+([...r.moviles,...r.motos].join(" / ")||"—"),...Object.entries(r.elementos).filter(([,v])=>v.length).map(([k,v])=>nombre("elementos."+k)+": "+v.join(" / "))].join("\n");}
 function calcular(){return planificarUnidades({actual,otro,distribucion,asociacionesActual:asocA,asociacionesOtro:asocB});}
 function mostrar(){
  if(terminado)return null;
  try{
   const r=calcular(),plan=r.plan;
   const elegido=tipoInforme.value;
   tipoInforme.replaceChildren();
   const tipos=plan?titulosModalidadMovimiento(plan.principal,avanzado?"":modalidad):[];
   if(plan&&!tipos.length)throw Error(modalidad==="total"?"Seleccioná la dotación saliente y la entrante, incluidos sus efectivos.":modalidad==="parcial"?"Seleccioná lo que se retira y su reemplazo del mismo tipo.":"Revisá que la selección corresponda al movimiento elegido.");
   for(const [v,t] of [["","Automático"],...tipos.map(t=>[t,t])]){const o=crear("option",t);o.value=v;tipoInforme.append(o);}
   tipoInforme.value=tipos.includes(elegido)?elegido:(tipos.length?(tipos.includes(tituloMovimientoUnificado(plan.principal))?tituloMovimientoUnificado(plan.principal):tipos[0]):"");
   campoTipo.hidden=tipos.length<2;
   if(plan&&tipoInforme.value)plan.principal.tipo_informe_movimiento=tipoInforme.value;
   vista.hidden=!plan;
   if(plan){
    const hora=new Intl.DateTimeFormat("es-AR",{timeZone:"America/Argentina/Buenos_Aires",hour:"2-digit",minute:"2-digit",hour12:false}).format(new Date());
    textoPrevio.textContent=construirInformeMovimientoUnificado(plan.principal,a,hora)+(plan.secundario?"\n\n────────────\n\n"+construirInformeMovimientoUnificado(plan.secundario,b,hora):"");
   }else textoPrevio.textContent="";
   estado.textContent=plan?tituloMovimientoUnificado(plan.principal)+(plan.secundario?" + "+tituloMovimientoUnificado(plan.secundario)+" (otra patrulla)":""):r.modificoAsociaciones?"Sólo organización · no se enviará un informe":"Sin movimientos ni cambios de organización";
   resumen.textContent="Dotación resultante:\n"+resumenDotacion(plan?.principal.vigente||actual)+(plan?.secundario?"\n\nOtra patrulla:\n"+resumenDotacion(plan.secundario.vigente):"");
   enviar.textContent=plan?"Confirmar y enviar por WhatsApp":"Guardar organización sin enviar";
   enviar.disabled=guardando||(!plan&&!r.modificoAsociaciones);return r;
  }catch(e){estado.textContent=e.message;resumen.textContent="";vista.hidden=true;campoTipo.hidden=true;enviar.disabled=true;return null;}
 }
 function filaRecurso(r){
  const fila=crear("div","","mg-recurso"),titulo=crear("strong",r.valor),meta=crear("small",nombre(r.grupo)+" · "+textoOrigen(origenR(r)),"mg-estado");fila.append(titulo,meta);
  const destino=select(opcionesDestino(),r.unidad,"Asignar "+r.valor+" a una unidad");destino.addEventListener("change",()=>{r.unidad=destino.value;r.accion="";pintar();});fila.append(destino);
  if(!r.unidad){const accion=select(accionesRecurso(origenR(r),!!otro),r.accion,"Acción de "+r.valor);accion.addEventListener("change",()=>{r.accion=accion.value;mostrar();});fila.append(accion);}
  if(origenR(r)==="externo")fila.append(btn("Quitar de la selección",()=>{distribucion.recursos=distribucion.recursos.filter(x=>x!==r);pintar();}));
  return fila;
 }
 function agregarRecurso(unidad){
  const d=crear("details","","mg-disponibles");d.append(crear("summary","+ Agregar o asignar recurso"));
  const tipo=select(grupos.map(([k,n])=>[k,n]),"personal","Tipo de recurso");
  const item=select([],"","Recurso a asignar");
  function refrescar(){
   const k=tipo.value,existentes=distribucion.recursos.filter(r=>r.grupo===k&&r.unidad!==unidad);
   const libres=listaDisponible(k,grupos.find(g=>g[0]===k)?.[2]||[]);
   item.replaceChildren();for(const [v,t] of [["","Elegí un recurso"],...existentes.map(r=>[r.valor,r.valor+" · "+(r.unidad?"Móvil "+r.unidad:textoOrigen(origenR(r)))]),...libres.map(v=>[v,v+" · Disponible"])]){const o=crear("option",t);o.value=v;item.append(o);}
  }
  tipo.addEventListener("change",refrescar);refrescar();
  d.append(tipo,item,btn("Asignar",()=>{if(!item.value)return;let r=distribucion.recursos.find(x=>x.grupo===tipo.value&&x.valor===item.value);
   if(r){r.unidad=unidad;r.accion="";}else distribucion.recursos.push({grupo:tipo.value,valor:item.value,unidad,accion:unidad?"":"alta"});pintar();}));return d;
 }
 function tarjeta(u){
  const o=origenU(u.numero),c=crear("section","","mg-unidad");
  c.dataset.accion=u.accion||"permanece";
  const h=crear("h3",(u.tipo==="motos"?"Moto N° ":"Móvil N° ")+u.numero),items=distribucion.recursos.filter(r=>r.unidad===u.numero);
  c.append(h,crear("small",textoOrigen(o)+" · "+items.filter(r=>r.grupo==="personal").length+" efectivos · "+items.filter(r=>r.grupo!=="personal").length+" elementos","mg-estado"));
  const accion=select(accionesUnidad(o,!!otro),u.accion,"Movimiento de unidad "+u.numero);
  accion.addEventListener("change",()=>{u.accion=accion.value;c.dataset.accion=u.accion||"permanece";mostrar();});c.append(accion);
  for(const [titulo,filtrar] of [["Personal asociado",r=>r.grupo==="personal"],["Elementos asociados",r=>r.grupo!=="personal"]]){
   c.append(crear("h4",titulo));const list=items.filter(filtrar);
   if(!list.length)c.append(crear("small","Sin asociación registrada.","mg-estado"));else list.forEach(r=>c.append(filaRecurso(r)));
  }
  c.append(agregarRecurso(u.numero));
  // Una asignación en bloque requiere confirmación expresa: nunca se deduce
  // que todo el personal/equipo viaja en un móvil por ser el único existente.
  if(o==="principal"&&!u.accion){
   const generales=distribucion.recursos.filter(r=>!r.unidad&&!r.accion&&origenR(r)==="principal");
   if(generales.length)c.append(btn("Asignar todos los recursos generales ("+generales.length+")",()=>{
    if(!confirm("¿Confirmás que los "+generales.length+" recursos generales seleccionables pertenecen a esta unidad?"))return;
    generales.forEach(r=>{r.unidad=u.numero;r.accion="";});pintar();
   }));
  }
  if(o==="externo")c.append(btn("Quitar unidad",()=>{distribucion.recursos.filter(r=>r.unidad===u.numero).forEach(r=>{r.unidad="";r.accion="";});distribucion.unidades=distribucion.unidades.filter(x=>x!==u);pintar();}));
  return c;
 }
 function agregarUnidad(){
  const d=crear("section","","mg-unidad");d.append(crear("h3",avanzado?"Agregar unidad interviniente":"Incorporar móvil o moto"));
  const tipo=select([["moviles","Móvil"],["motos","Moto"]],"moviles","Tipo de unidad"),numero=select([],"","Unidad disponible");
  function actualizar(){
   const usados=new Set(distribucion.unidades.map(u=>u.numero));
   numero.replaceChildren();for(const [v,t] of [["","Seleccioná una unidad"],...unico(padron[tipo.value]||[]).filter(v=>!usados.has(v)).map(v=>[v,v])]){const opt=crear("option",t);opt.value=v;numero.append(opt);}
  }
  tipo.addEventListener("change",actualizar);actualizar();
  d.append(tipo,numero,btn("+ Agregar unidad",()=>{if(!numero.value)return;distribucion.unidades.push({tipo:tipo.value,numero:numero.value,accion:"alta"});pintar();}));return d;
 }
 function pintarAvanzado(){
  if(guardando||terminado)return;
  zona.replaceChildren();
  const propias=distribucion.unidades.filter(u=>origenU(u.numero)==="principal"),ajenas=distribucion.unidades.filter(u=>origenU(u.numero)!=="principal");
  zona.append(crear("h3","Unidades del operativo"));
  if(!propias.length)zona.append(crear("p","No hay móviles registrados en la dotación."));
  propias.forEach(u=>zona.append(tarjeta(u)));
  const general=crear("section","","mg-unidad");general.append(crear("h3","Recursos generales del operativo"),crear("p","Los recursos sin asociación permanecen por defecto. Asigná a un móvil sólo lo que realmente viaja con él."));
  const generales=distribucion.recursos.filter(r=>!r.unidad&&origenR(r)!=="secundario");
  if(!generales.length)general.append(crear("small","Sin recursos generales.","mg-estado"));
  for(const [titulo,filtrar] of [["Personal sin asociación",r=>r.grupo==="personal"],["Elementos sin asociación",r=>r.grupo!=="personal"]]){
   const items=generales.filter(filtrar);if(!items.length)continue;
   const d=crear("details","","mg-disponibles");d.append(crear("summary",titulo+" · "+items.length));d.open=items.length<=3;
   items.forEach(r=>d.append(filaRecurso(r)));general.append(d);
  }
  general.append(agregarRecurso(""));zona.append(general);
  if(ajenas.length){zona.append(crear("h3","Unidades de apoyo / intervinientes"));ajenas.forEach(u=>zona.append(tarjeta(u)));}
  const externos=distribucion.recursos.filter(r=>!r.unidad&&origenR(r)==="secundario");
  if(externos.length){const d=crear("details","","mg-unidad");d.append(crear("summary","Recursos sin asociación de la otra patrulla · "+externos.length));externos.forEach(r=>d.append(filaRecurso(r)));zona.append(d);}
  zona.append(agregarUnidad());error.textContent="";mostrar();
 }
 // La pantalla guiada sólo altera la distribución que ya valida el motor.
 // Las asociaciones antiguas desconocidas jamás se inventan; los recursos sin
 // móvil pueden seleccionarse de manera independiente.
 function elegir(id){
  if(guardando||terminado)return;
  if(modalidad===id&&!avanzado)return;
  if(modalidad&&JSON.stringify(distribucion)!==JSON.stringify(crearDistribucionUnidades(actual,otro,asocA,asocB))&&!confirm("¿Cambiar de movimiento y descartar la selección actual?"))return;
  modalidad=id;avanzado=false;b=null;otro=null;asocB=[];selector.value="";tipoInforme.value="";
  distribucion=crearDistribucionUnidades(actual,null,asocA,[]);pintar();
 }
 const restablecer=()=>{distribucion=crearDistribucionUnidades(actual,otro,asocA,asocB);tipoInforme.value="";pintar();};
 function bloque(titulo,subtitulo){
  const c=crear("section","","mg-unidad");c.append(crear("h3",titulo));if(subtitulo)c.append(crear("p",subtitulo));return c;
 }
 const baja=r=>r.accion==="baja"||distribucion.unidades.some(u=>u.numero===r.unidad&&u.accion==="baja");
 function seleccionarBaja(r){
  const original=asocA.find(x=>x.grupo===r.grupo&&x.valor===r.valor)?.unidad||"";
  const reemplazo=distribucion.unidades.find(u=>u.reemplaza===original);
  const vigente=distribucion.unidades.find(u=>u.numero===original&&u.accion!=="baja");
  if(r.accion==="baja"){r.accion="";r.unidad=reemplazo?.numero||vigente?.numero||"";}
  else{r.unidad="";r.accion="baja";}
  pintar();
 }
 function recursoSaliente(r){
  const c=crear("div","","mg-recurso");c.append(crear("strong",r.valor),crear("small",nombre(r.grupo)+(r.unidad?" · Móvil "+r.unidad:" · Sin móvil asociado")));
  const retirado=baja(r);c.dataset.accion=retirado?"baja":"";
  const porUnidad=distribucion.unidades.some(u=>u.numero===r.unidad&&u.accion==="baja");
  if(porUnidad)c.append(crear("small","Se retira con su dotación"));
  else c.append(btn(retirado?"Deshacer retiro":"Seleccionar para retirar",()=>seleccionarBaja(r)));
  return c;
 }
 function unidadActual(u){
  const c=bloque((u.tipo==="motos"?"Moto ":"Móvil ")+u.numero);
  c.dataset.accion=u.accion||"";
  const vinculados=distribucion.recursos.filter(r=>r.unidad===u.numero&&origenR(r)==="principal");
  if(vinculados.length)c.append(crear("small",vinculados.map(r=>r.valor).join(" · ")));
  else c.append(crear("small","Sin personal ni elementos asociados explícitamente."));
  if(modalidad==="parcial"){
   if(u.accion==="baja"){c.append(crear("small","Unidad seleccionada para cambio."));return c;}
   const disponibles=["moviles","motos"].flatMap(tipo=>unico(padron[tipo]||[]).filter(n=>!distribucion.unidades.some(x=>x.numero===n)).map(n=>[tipo+"|"+n,(tipo==="motos"?"Moto ":"Móvil ")+n]));
   const nuevo=select([["","Elegí el móvil de reemplazo"],...disponibles],"","Móvil de reemplazo de "+u.numero);
   c.append(nuevo,btn("Cambiar móvil conservando personal y elementos",()=>{
    if(!nuevo.value)return;
    const [tipo,numero]=nuevo.value.split("|");u.accion="baja";distribucion.unidades.push({tipo,numero,accion:"alta",reemplaza:u.numero});
    vinculados.forEach(r=>{r.unidad=numero;r.accion="";});pintar();
   }));
  }else{
   c.append(btn(u.accion==="baja"?"Deshacer selección":"Retirar dotación completa",()=>{
    if(u.accion==="baja"){
     u.accion="";
     for(const r of distribucion.recursos.filter(r=>r.unidadRetirada===u.numero)){r.unidad=u.numero;delete r.unidadRetirada;}
    }else u.accion="baja";
    pintar();
   }));
   if(modalidad==="retiro"&&u.accion!=="baja")c.append(btn("Retirar sólo el móvil",()=>{
    if(!confirm("¿Retirar sólo el móvil y conservar su personal y elementos en el operativo, sin móvil asociado?"))return;
    vinculados.forEach(r=>{r.unidad="";r.accion="";r.unidadRetirada=u.numero;});u.accion="baja";pintar();
   }));
  }
  return c;
 }
 function entradaRecurso(){
  const c=bloque("Incorporar personal o elementos","No hace falta incorporar un móvil. Seleccioná el destino únicamente si corresponde.");
  const tipo=select(grupos.map(([k,n])=>[k,n]),"personal","Tipo de recurso entrante"),item=select([],"","Recurso entrante");
  const destino=select([["","Sin móvil asociado"],...distribucion.unidades.filter(u=>u.accion!=="baja"&&u.accion!=="interviene").map(u=>[u.numero,(u.tipo==="motos"?"Moto ":"Móvil ")+u.numero])],"","Móvil asociado (opcional)");
  function refrescar(){
   item.replaceChildren();for(const [v,t] of [["","Seleccioná el recurso"],...listaDisponible(tipo.value,grupos.find(g=>g[0]===tipo.value)?.[2]||[]).map(v=>[v,v])]){const o=crear("option",t);o.value=v;item.append(o);}
  }
  tipo.addEventListener("change",refrescar);refrescar();
  c.append(tipo,item,destino,btn("+ Incorporar recurso",()=>{if(!item.value)return;distribucion.recursos.push({grupo:tipo.value,valor:item.value,unidad:destino.value,accion:destino.value?"":"alta"});pintar();}));
  return c;
 }
 function pintarGuiado(){
  zona.replaceChildren();
  const salientes=modalidad!=="acople",entrantes=modalidad!=="retiro";
  if(salientes){
   zona.append(crear("h3",modalidad==="parcial"?"1. Elegí qué se reemplaza":"1. Elegí qué se retira"));
   distribucion.unidades.filter(u=>origenU(u.numero)==="principal").forEach(u=>zona.append(unidadActual(u)));
   const propios=distribucion.recursos.filter(r=>origenR(r)==="principal");
   for(const [titulo,filtro] of [["Personal policial",r=>r.grupo==="personal"],["Elementos",r=>r.grupo!=="personal"]]){
    const items=propios.filter(filtro);if(!items.length)continue;
    const d=crear("details","","mg-unidad");d.open=modalidad==="parcial"||!distribucion.unidades.length;d.append(crear("summary",titulo+" · "+items.length));items.forEach(r=>d.append(recursoSaliente(r)));zona.append(d);
   }
   if(modalidad==="total"&&propios.some(r=>!r.unidad&&!r.accion))zona.append(crear("p","Hay recursos sin asociación: seleccioná expresamente los que integran la dotación saliente. No se presume a qué móvil pertenecen."));
  }
  if(entrantes){
   zona.append(crear("h3",salientes?"2. Elegí qué ingresa":"1. Elegí qué se incorpora"));
   if(modalidad!=="parcial")zona.append(agregarUnidad());
   zona.append(entradaRecurso());
   const nuevas=distribucion.unidades.filter(u=>origenU(u.numero)==="externo"),recursos=distribucion.recursos.filter(r=>origenR(r)==="externo");
   if(nuevas.length||recursos.length){
    const c=bloque("Incorporaciones seleccionadas");nuevas.forEach(u=>{
     const fila=crear("div","","mg-recurso");fila.append(crear("strong",(u.tipo==="motos"?"Moto ":"Móvil ")+u.numero));
     if(u.reemplaza)fila.append(crear("small","Reemplaza al móvil "+u.reemplaza));
     fila.append(btn("Deshacer incorporación",()=>{
      const anterior=distribucion.unidades.find(v=>v.numero===u.reemplaza);
      if(anterior)anterior.accion="";
      for(const r of distribucion.recursos.filter(r=>r.unidad===u.numero)){
       const propia=origenR(r)==="principal";
       r.unidad=propia&&anterior?anterior.numero:"";r.accion=propia?"":"alta";
      }
      distribucion.unidades=distribucion.unidades.filter(v=>v!==u);pintar();
     }));c.append(fila);
    });
    recursos.forEach(r=>{const fila=crear("div","","mg-recurso");fila.append(crear("strong",r.valor),crear("small",nombre(r.grupo)+(r.unidad?" · Móvil "+r.unidad:" · Sin móvil asociado")),btn("Quitar de la selección",()=>{distribucion.recursos=distribucion.recursos.filter(x=>x!==r);pintar();}));c.append(fila);});zona.append(c);
   }
  }
  error.textContent="";mostrar();
 }
 function pintar(){
  if(guardando||terminado)return;
  opciones.querySelectorAll("button").forEach(boton=>boton.setAttribute("aria-pressed",String(boton.dataset.modalidad===modalidad)));
  resultado.hidden=!modalidad&&!avanzado;lab.hidden=!avanzado;acciones.replaceChildren();
  ayuda.textContent=avanzado?"Organización por móvil y transferencias entre operativos. Revisá cada asociación antes de confirmar.":modalidades.find(m=>m[0]===modalidad)?.[2]||"Seleccioná una de las cuatro opciones.";
  if(!modalidad&&!avanzado){zona.replaceChildren();return;}
  acciones.append(btn("Reiniciar selección",restablecer));
  acciones.append(btn(avanzado?"Volver al formulario guiado":"Opciones avanzadas: otra patrulla / organizar por móvil",()=>{
   if(avanzado){if(!modalidad){avanzado=false;pintar();return;}if(!confirm("¿Volver al formulario guiado y reiniciar las selecciones?"))return;avanzado=false;b=null;otro=null;asocB=[];selector.value="";restablecer();}
   else{avanzado=true;pintar();}
  }));
  if(avanzado)pintarAvanzado();else pintarGuiado();
 }
 selector.addEventListener("change",()=>{
  if(JSON.stringify(distribucion)!==JSON.stringify(crearDistribucionUnidades(actual,otro,asocA,asocB))&&!confirm("Cambiar la patrulla reinicia las selecciones. ¿Continuar?")){selector.value=b?.id||"";return;}
  b=otros.find(r=>r.id===selector.value)||null;otro=b?dotacionVigenteOperativo(b):null;asocB=leerAsociacionesUnidades(b,otro);distribucion=crearDistribucionUnidades(actual,otro,asocA,asocB);pintar();
 });
 const ref=r=>({operativo_key:r.operativo_key,guardia_fecha:r.guardia_fecha,updated_at:r.updated_at});
 async function guardar(){
  if(guardando||terminado)return;
  const r=mostrar();if(!r||(!r.plan&&!r.modificoAsociaciones))return;
  if(modoEnsayoActivo()){error.textContent="El modo ensayo no modifica registros.";return;}
  if(!confirm(r.plan?"¿Confirmás el movimiento y la dotación resultante?":"¿Guardar la organización de las unidades sin emitir un informe?"))return;
  guardando=true;panel.querySelectorAll("button,select").forEach(e=>e.disabled=true);
  try{
   const result=await guardarMovimientoUnificado({principal:ref(a),secundario:b?ref(b):null,distribucion,tipo_informe_movimiento:r.plan?tituloMovimientoUnificado(r.plan.principal):undefined});
   terminado=true;guardado=result.texto||"";
   error.textContent=result.soloOrganizacion?"Organización guardada. Volvé a abrir el operativo para continuar.":"Movimiento guardado. Podés volver a abrir WhatsApp.";
   if(guardado){reintentar.hidden=false;reintentar.disabled=false;window.dispatchEvent(new CustomEvent("informesgp:envio-whatsapp-ok",{detail:{modo:"MOVIMIENTOS",textoFinal:guardado}}));abrirWhatsappAppDirectamente(guardado);}
  }catch(e){error.textContent=e.message||"No se pudo guardar.";if(!terminado)panel.querySelectorAll("button,select").forEach(e=>e.disabled=false);}
  finally{guardando=false;if(!terminado)mostrar();}
 }
 // Sin asociaciones históricas no se adjudican automáticamente efectivos ni elementos.
 distribucion=crearDistribucionUnidades(actual,null,asocA,[]);pintar();
}

const CSS_UNIDADES="\n.igp-movimientos{box-sizing:border-box;background:#202b39!important;color:#f1f5f9!important;border:1px solid #52647b;border-radius:16px;padding:16px!important;min-width:0;color-scheme:dark}\n.igp-movimientos h2,.igp-movimientos h3,.igp-movimientos p,.igp-movimientos label,.igp-movimientos span,.igp-movimientos summary{color:#f1f5f9!important;opacity:1!important}\n.igp-movimientos h2{font-size:22px;margin:0 0 10px}.igp-movimientos h3{font-size:17px;margin:16px 0 8px}\n.igp-movimientos p{font-size:14px;line-height:1.5;margin:8px 0 14px}\n.igp-movimientos select{display:block;box-sizing:border-box;width:100%!important;max-width:100%;min-width:0!important;min-height:46px;border:1px solid #8699b4!important;border-radius:9px!important;background:#f8fafc!important;color:#142b49!important;font-size:15px!important;font-weight:700!important;padding:10px!important;text-transform:none!important;color-scheme:light}\n.igp-movimientos option{color:#142b49;background:#f8fafc}\n.igp-movimientos [data-recursos]{display:grid;gap:12px;margin:16px 0}\n.igp-movimientos .mg-grupo{border:1px solid #51627a;background:#29394b;border-radius:12px;padding:10px;min-width:0}\n.igp-movimientos summary{cursor:pointer;font-weight:800;font-size:16px;padding:9px 3px;line-height:1.4}\n.igp-movimientos .mg-disponibles{border-top:1px solid #52647b;margin-top:8px;padding-top:4px}\n.igp-movimientos .mg-disponibles summary{font-size:14px;color:#c5d9f1!important}\n.igp-movimientos .mg-fila{display:grid!important;grid-template-columns:minmax(0,1fr);align-items:start!important;gap:7px!important;padding:10px;background:#192635;border:1px solid #52647b;border-radius:9px;margin:7px 0!important;font-size:15px;line-height:1.35}\n.igp-movimientos .mg-fila span{display:block;overflow-wrap:anywhere;font-weight:650}\n.igp-movimientos .mg-fila[data-vigente=\"1\"]{border-left:4px solid #72c9a4}\n.igp-movimientos .mg-fila[data-cambio=\"1\"]{border-left:4px solid #fbbf24;background:#344458}\n.igp-movimientos .mg-estado{font-size:12px;display:block;font-weight:500;color:#b8d1e6!important;margin-top:3px}\n.igp-movimientos [data-resumen]{background:#142131;border:1px solid #52647b;border-radius:10px;padding:12px;color:#f1f5f9!important;overflow-wrap:anywhere;line-height:1.5}\n.igp-movimientos [data-error]{font-weight:700;color:#fde68a!important}\n.igp-movimientos button{width:100%;min-height:48px;background:#1763ae!important;color:white!important;border:1px solid #86b6e4;border-radius:10px;padding:12px;font-weight:800}\n.igp-movimientos button:disabled{opacity:.58}\n.igp-movimientos [hidden]{display:none!important}\n.igp-movimientos select:focus-visible,.igp-movimientos summary:focus-visible,.igp-movimientos button:focus-visible{outline:3px solid #90c8ff;outline-offset:2px}\n@media(min-width:560px){.igp-movimientos .mg-fila{grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:center!important}}\n\n.igp-movimientos .mg-unidades{display:grid;gap:12px;margin:18px 0}\n.igp-movimientos .mg-unidad{min-width:0;border:1px solid #60758d;border-left:4px solid #78a9db;background:#29394b;border-radius:14px;padding:13px}\n.igp-movimientos .mg-unidad[data-accion=\"baja\"],.igp-movimientos .mg-unidad[data-accion=\"transferir\"]{border-left-color:#f7a4a4}\n.igp-movimientos .mg-unidad[data-accion=\"alta\"]{border-left-color:#72c9a4}\n.igp-movimientos .mg-unidad[data-accion=\"interviene\"]{border-left-color:#fbbf24}\n.igp-movimientos .mg-unidad h3{margin:0 0 4px;font-size:18px}\n.igp-movimientos h4,.igp-movimientos strong,.igp-movimientos small{color:#f1f5f9!important;overflow-wrap:anywhere}\n.igp-movimientos h4{margin:14px 0 6px;font-size:14px;font-weight:800}\n.igp-movimientos .mg-unidad select{margin:8px 0}\n.igp-movimientos .mg-recurso{display:grid;gap:2px;padding:10px;margin:6px 0;background:#192635;border-radius:9px;border:1px solid #52647b;min-width:0}\n.igp-movimientos .mg-recurso button,.igp-movimientos .mg-disponibles button{background:#344a65!important;min-height:44px;font-size:14px}\n.igp-movimientos .mg-resultado{font-weight:800;font-size:16px}\n";

const CSS_GUIA=`
.igp-movimientos .mg-opciones{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:14px 0}
.igp-movimientos .mg-opciones button{display:flex;flex-direction:column;text-align:left;gap:7px;justify-content:flex-start;background:#29394b!important;border:2px solid #60758d;min-height:108px;overflow-wrap:anywhere}
.igp-movimientos .mg-opciones button[aria-pressed="true"]{background:#174d77!important;border-color:#a8d9ff}
.igp-movimientos .mg-opciones small{font-size:13px;font-weight:400;line-height:1.35}
.igp-movimientos .mg-acciones{display:grid;gap:8px}
.igp-movimientos .mg-acciones button{background:#344a65!important;font-size:14px}
.igp-movimientos .mg-recurso[data-accion="baja"]{border-left:4px solid #f7a4a4}
.igp-movimientos .mg-resultado-panel{display:grid;gap:8px}
@media(max-width:360px){.igp-movimientos .mg-opciones{grid-template-columns:1fr}}
`;
