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
 let b=null,otro=null,asocB=[],distribucion=crearDistribucionUnidades(actual),guardando=false,guardado="",terminado=false,modalidad="",avanzado=false,paso="menu",categoria="moviles",grupoEquipo="";
 const estilos=crear("style");estilos.textContent=CSS_UNIDADES+CSS_GUIA+CSS_FLUJO;panel.replaceChildren(estilos,crear("h2","MOVIMIENTOS"),
  crear("p",[a.tipo_nombre||a.tipo_operativo,a.lugar,[a.hora_inicio,a.hora_fin].filter(Boolean).join(" a ")].filter(Boolean).join(" · "),"mg-contexto"));
 const opciones=crear("div","","mg-opciones"),ayuda=crear("p","","mg-ayuda"),acciones=crear("div","","mg-acciones");
 const modalidades=[["total","RELEVO TOTAL","Reemplazar una o varias dotaciones completas."],["parcial","RELEVO PARCIAL","Cambiar móvil, personal o elementos."],["acople","ACOPLE","Incorporar personal, móviles o elementos."],["retiro","RETIRO","Desafectar personal, móviles o elementos."]];
 for(const [id,titulo,desc] of modalidades){
  const boton=btn("",()=>elegir(id));boton.dataset.modalidad=id;boton.setAttribute("aria-pressed","false");boton.append(crear("strong",titulo),crear("small",desc));opciones.append(boton);
 }
 const progreso=crear("div","","mg-progreso"),navegacion=crear("div","","mg-navegacion");
 panel.append(ayuda,opciones,acciones,progreso);
 const selector=select([["","Sin otro operativo registrado"],...otros.map(r=>[r.id,[r.tipo_nombre||r.tipo_operativo,r.lugar,r.hora_inicio].filter(Boolean).join(" · ")])],"","Otra patrulla");
 const lab=crear("label","Otra patrulla / operativo (opcional)");lab.append(selector);lab.hidden=true;panel.append(lab);
 const zona=crear("div","","mg-unidades"),estado=crear("p","","mg-resultado"),resumen=crear("div"),error=crear("p");error.dataset.error="";error.setAttribute("role","alert");estado.setAttribute("aria-live","polite");resumen.dataset.resumen="";resumen.style.whiteSpace="pre-wrap";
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
 const resultado=crear("section","","mg-resultado-panel");resultado.append(crear("h3","Resultado previsto"),campoTipo,estado,resumen,vista,error,enviar,reintentar);resultado.hidden=true;panel.append(zona,resultado,navegacion);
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
   resumen.replaceChildren();
   if(plan){
    for(const [titulo,dotacion,estilo] of [["Se retira",plan.principal.retirados,"baja"],["Se incorpora",plan.principal.incorporados,"alta"],["Queda en servicio",plan.principal.vigente,"vigente"]]){
     const bloqueResumen=crear("section","","mg-resumen-grupo");bloqueResumen.dataset.accion=estilo;
     const filas=[...dotacion.personal,...dotacion.moviles.map(x=>"Móvil "+x),...dotacion.motos.map(x=>"Moto "+x),...Object.entries(dotacion.elementos).flatMap(([k,vs])=>vs.map(x=>nombre("elementos."+k)+": "+x))];
     bloqueResumen.append(crear("strong",titulo+" ("+filas.length+")"));if(!filas.length)bloqueResumen.append(crear("small","Ninguno"));else filas.forEach(x=>bloqueResumen.append(crear("small",x)));resumen.append(bloqueResumen);
    }
    if(plan.secundario)resumen.append(crear("p","Otra patrulla: "+resumenDotacion(plan.secundario.vigente)));
   }else resumen.textContent="Dotación actual: "+resumenDotacion(actual);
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
  modalidad=id;avanzado=false;paso=id==="acople"?"entrada":"salida";categoria=id==="acople"||!actual.moviles.length&&!actual.motos.length?"personal":"moviles";grupoEquipo="";b=null;otro=null;asocB=[];selector.value="";tipoInforme.value="";
  distribucion=crearDistribucionUnidades(actual,null,asocA,[]);pintar();
 }
 const restablecer=()=>{distribucion=crearDistribucionUnidades(actual,otro,asocA,asocB);tipoInforme.value="";paso=modalidad==="acople"?"entrada":"salida";pintar();};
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

 // Flujo guiado: una decisión a la vez. El motor de recursos y la salida
 // institucional permanecen intactos. Ninguna asociación se presume.
 const categorias=[["moviles","Móviles"],["personal","Personal"],["elementos","Elementos"]];
 const coincide=(r,k)=>k==="personal"?r.grupo==="personal":r.grupo.startsWith("elementos.");
 const entradas=()=>distribucion.recursos.filter(r=>origenR(r)==="externo");
 const unidadesNuevas=()=>distribucion.unidades.filter(u=>origenU(u.numero)==="externo");
 const salidas=()=>distribucion.recursos.filter(r=>origenR(r)==="principal"&&baja(r));
 const unidadesBaja=()=>distribucion.unidades.filter(u=>origenU(u.numero)==="principal"&&u.accion==="baja");
 const cantidad=(k,lado)=>k==="moviles"?(lado==="salida"?unidadesBaja():unidadesNuevas()).length:(lado==="salida"?salidas():entradas()).filter(r=>coincide(r,k)).length;
 const tieneSeleccion=lado=>categorias.some(([k])=>cantidad(k,lado)>0);
 const requiereEntrada=()=>modalidad==="total"||(modalidad==="parcial"&&(cantidad("personal","salida")||cantidad("elementos","salida")));
 const etiquetaUnidad=u=>(u.tipo==="motos"?"Moto ":"Móvil ")+u.numero;
 function quitarUnidad(u){
  const anterior=distribucion.unidades.find(v=>v.numero===u.reemplaza);
  if(anterior)anterior.accion="";
  for(const r of distribucion.recursos.filter(r=>r.unidad===u.numero)){
   const propia=origenR(r)==="principal";
   r.unidad=propia&&anterior?anterior.numero:"";r.accion=propia?"":"alta";
  }
  distribucion.unidades=distribucion.unidades.filter(v=>v!==u);pintar();
 }
 function menu(){
  const original=crearDistribucionUnidades(actual,otro,asocA,asocB);
  if(JSON.stringify(distribucion)!==JSON.stringify(original)&&!confirm("¿Volver al menú y descartar la selección actual?"))return;
  modalidad="";avanzado=false;paso="menu";b=null;otro=null;asocB=[];selector.value="";tipoInforme.value="";
  distribucion=crearDistribucionUnidades(actual,null,asocA,[]);pintar();
 }
 function filaSeleccion(titulo,subtitulo,etiqueta,accion,seleccionada=false){
  const fila=crear("div","","mg-lista-fila"),info=crear("div","","mg-lista-info"),boton=btn(etiqueta,accion);
  info.append(crear("strong",titulo));if(subtitulo)info.append(crear("small",subtitulo));
  boton.className="mg-mini";if(seleccionada)fila.dataset.elegido="true";
  fila.append(info,boton);return fila;
 }
 function buscador(items,render){
  const c=crear("div","","mg-busqueda"),input=crear("input"),lista=crear("div","","mg-lista");
  input.type="search";input.placeholder="Buscar por nombre o número…";input.setAttribute("aria-label","Buscar recursos");
  function filtrar(){
   const q=clave(input.value||""),coinciden=items.filter(x=>!q||clave(x.etiqueta).includes(q));
   lista.replaceChildren();coinciden.slice(0,12).forEach(x=>lista.append(render(x)));
   if(!coinciden.length)lista.append(crear("p","No se encontraron recursos disponibles."));
   else if(coinciden.length>12)lista.append(crear("small","Mostrando 12 de "+coinciden.length+". Escribí para encontrar otro recurso."));
  }
  input.addEventListener("input",filtrar);c.append(input,lista);filtrar();return c;
 }
 function mostrarSeleccionadas(k,lado){
  const c=crear("section","","mg-seleccionadas");
  const rows=lado==="salida"?(k==="moviles"?unidadesBaja():salidas().filter(r=>coincide(r,k))):(k==="moviles"?unidadesNuevas():entradas().filter(r=>coincide(r,k)));
  if(!rows.length)return c;
  c.append(crear("h4",(lado==="salida"?"Seleccionados para retirar o cambiar":"Seleccionados para incorporar")+" ("+rows.length+")"));
  for(const r of rows){
   if(k==="moviles"){
    if(lado==="entrada")c.append(filaSeleccion(etiquetaUnidad(r),r.reemplaza?"Reemplaza al móvil "+r.reemplaza:"","Quitar",()=>quitarUnidad(r),true));
    else{
     const reemplazo=unidadesNuevas().find(u=>u.reemplaza===r.numero);
     c.append(filaSeleccion(etiquetaUnidad(r),reemplazo?"Reemplazo: "+etiquetaUnidad(reemplazo):"Se retira","Deshacer",()=>{
      if(reemplazo){quitarUnidad(reemplazo);return;}
      r.accion="";for(const x of distribucion.recursos.filter(x=>x.unidadRetirada===r.numero)){x.unidad=r.numero;delete x.unidadRetirada;}pintar();
     },true));
    }
   }else if(lado==="salida"){
    const porUnidad=distribucion.unidades.some(u=>u.numero===r.unidad&&u.accion==="baja");
    if(porUnidad)c.append(crear("small",r.valor+" · se retira con el móvil "+r.unidad));
    else c.append(filaSeleccion(r.valor,nombre(r.grupo),"Deshacer",()=>seleccionarBaja(r),true));
   }else{
    const fila=filaSeleccion(r.valor,nombre(r.grupo),"Quitar",()=>{distribucion.recursos=distribucion.recursos.filter(x=>x!==r);pintar();},true);
    const disponibles=distribucion.unidades.filter(u=>u.accion!=="baja"&&u.accion!=="interviene");
    if(disponibles.length){
     const d=select([["","Sin móvil asociado"],...disponibles.map(u=>[u.numero,etiquetaUnidad(u)])],r.unidad,"Móvil asociado a "+r.valor);
     d.addEventListener("change",()=>{r.unidad=d.value;r.accion=r.unidad?"":"alta";});
     const l=crear("label","Móvil asociado (opcional)");l.append(d);fila.append(l);
    }
    c.append(fila);
   }
  }
  return c;
 }
 function selectorCategoria(permitidas){
  const tabs=crear("div","","mg-tabs");if(!permitidas.some(([k])=>k===categoria))categoria=permitidas[0]?.[0]||"personal";
  for(const [k,t] of permitidas){
   const n=cantidad(k,paso),b=btn(t+(n?" · "+n:""),()=>{categoria=k;grupoEquipo="";pintar();});
   b.setAttribute("aria-pressed",String(categoria===k));tabs.append(b);
  }
  zona.append(tabs);
 }
 function listaSaliente(){
  zona.append(mostrarSeleccionadas(categoria,"salida"));
  if(categoria==="moviles"){
   const pendientes=distribucion.unidades.filter(u=>origenU(u.numero)==="principal"&&!u.accion);
   if(!pendientes.length)zona.append(crear("p","No hay más móviles vigentes para seleccionar."));
   for(const u of pendientes)zona.append(unidadActual(u));
   if(modalidad==="total")zona.append(crear("p","Si hay personal o elementos sin móvil asociado, seleccionalos en sus respectivas pestañas."));
   return;
  }
  const pendientes=distribucion.recursos.filter(r=>origenR(r)==="principal"&&!baja(r)&&coincide(r,categoria));
  zona.append(buscador(pendientes.map(r=>({etiqueta:r.valor+" "+nombre(r.grupo),r})),({r})=>filaSeleccion(r.valor,nombre(r.grupo)+(r.unidad?" · Móvil "+r.unidad:""),"Retirar",()=>seleccionarBaja(r))));
  if(modalidad==="total"&&pendientes.length){
   zona.append(btn("Seleccionar todos los "+(categoria==="personal"?"efectivos":"elementos")+" de esta pestaña",()=>{
    if(!confirm("¿Confirmás retirar todos los recursos restantes de esta categoría?"))return;
    pendientes.forEach(r=>{r.unidad="";r.accion="baja";});pintar();
   }));
  }
 }
 function listaEntrante(){
  zona.append(mostrarSeleccionadas(categoria,"entrada"));
  if(categoria==="moviles"){
   const items=["moviles","motos"].flatMap(tipo=>unico(padron[tipo]||[]).filter(v=>!distribucion.unidades.some(u=>u.numero===v)).map(numero=>({tipo,numero,etiqueta:(tipo==="motos"?"Moto ":"Móvil ")+numero})));
   zona.append(buscador(items,x=>filaSeleccion(x.etiqueta,"","Agregar",()=>{distribucion.unidades.push({tipo:x.tipo,numero:x.numero,accion:"alta"});pintar();})));return;
  }
  let k="personal";
  if(categoria==="elementos"){
   const equipos=grupos.filter(([g])=>g!=="personal");
   if(!equipos.length){zona.append(crear("p","No hay categorías de elementos disponibles."));return;}
   if(!equipos.some(([g])=>g===grupoEquipo))grupoEquipo=equipos[0][0];
   const sel=select(equipos.map(([g,n])=>[g,n]),grupoEquipo,"Tipo de elemento");
   sel.addEventListener("change",()=>{grupoEquipo=sel.value;pintar();});const l=crear("label","Tipo de elemento");l.append(sel);zona.append(l);k=grupoEquipo;
  }
  const disponibles=listaDisponible(k,grupos.find(g=>g[0]===k)?.[2]||[]);
  zona.append(buscador(disponibles.map(v=>({valor:v,etiqueta:v})),({valor})=>filaSeleccion(valor,nombre(k),"Agregar",()=>{distribucion.recursos.push({grupo:k,valor,unidad:"",accion:"alta"});pintar();})));
 }
 function resumenSeleccion(){
  const c=crear("div","","mg-contador");
  for(const lado of ["salida","entrada"]){
   if((lado==="salida"&&modalidad==="acople")||(lado==="entrada"&&modalidad==="retiro"))continue;
   const txt=categorias.map(([k,t])=>cantidad(k,lado)+" "+t.toLowerCase()).join(" · ");
   c.append(crear("small",(lado==="salida"?"Sale: ":"Entra: ")+txt));
  }
  return c;
 }
 function pintarGuiado(){
  zona.replaceChildren();navegacion.replaceChildren();progreso.replaceChildren();
  const etapas=modalidad==="acople"?["entrada","revision"]:modalidad==="retiro"?["salida","revision"]:["salida",...(modalidad==="total"||requiereEntrada()||paso==="entrada"?["entrada"]:[]),"revision"];
  const nombres={salida:"Sale",entrada:"Entra",revision:"Revisar"};
  etapas.forEach((s,i)=>{const e=crear("span",(i+1)+". "+nombres[s]);if(s===paso)e.dataset.actual="true";progreso.append(e);});
  if(paso==="revision"){
   resultado.hidden=false;vista.open=true;mostrar();
   navegacion.append(btn("Volver a editar",()=>{paso=etapas.at(-2);pintar();}));return;
  }
  resultado.hidden=true;
  zona.append(crear("h3",paso==="salida"?(modalidad==="parcial"?"¿Qué necesita cambiar?":"¿Qué se retira?"):(modalidad==="acople"?"¿Qué se incorpora?":"¿Qué ingresa en reemplazo?")));
  zona.append(crear("p",paso==="salida"&&modalidad==="parcial"?"Elegí las categorías que cambian. El cambio de móvil conserva al personal y los elementos no seleccionados.":"Elegí una categoría. Podés cambiar de pestaña sin perder lo seleccionado.","mg-instruccion"));
  let permitidas=categorias;
  if(modalidad==="parcial"&&paso==="entrada")permitidas=categorias.filter(([k])=>k!=="moviles"&&cantidad(k,"salida"));
  selectorCategoria(permitidas);zona.append(resumenSeleccion());
  if(paso==="salida")listaSaliente();else listaEntrante();
  const siguiente=paso==="salida"&&requiereEntrada()?"entrada":"revision";
  const avanzar=btn(siguiente==="entrada"?"Continuar: qué ingresa":"Revisar movimiento",()=>{
   if(!tieneSeleccion(paso))return;paso=siguiente;
   if(paso==="entrada")categoria=modalidad==="total"?"moviles":cantidad("personal","salida")?"personal":"elementos";pintar();
  });avanzar.disabled=!tieneSeleccion(paso);navegacion.append(avanzar);
  if(paso==="entrada"&&modalidad!=="acople")navegacion.append(btn("Volver: qué se retira",()=>{paso="salida";pintar();}));
 }
 function pintar(){
  if(guardando||terminado)return;
  const enMenu=!modalidad&&!avanzado;opciones.hidden=!enMenu;actualVista.hidden=!enMenu;historial.hidden=!enMenu;lab.hidden=!avanzado;progreso.hidden=enMenu||avanzado;navegacion.replaceChildren();acciones.replaceChildren();
  resultado.hidden=!avanzado&&paso!=="revision";
  ayuda.textContent=enMenu?"¿Qué necesitás hacer?":avanzado?"Transferir recursos entre operativos u organizar asociaciones.":modalidades.find(m=>m[0]===modalidad)?.[1]||"";
  if(enMenu){
   zona.replaceChildren();
   const b=btn("Intercambio entre operativos / organizar dotación",()=>{avanzado=true;paso="avanzado";pintar();});b.className="mg-secundario";acciones.append(b);return;
  }
  const volver=btn("← Volver a movimientos",menu);volver.className="mg-secundario";acciones.append(volver);
  if(avanzado){pintarAvanzado();return;}pintarGuiado();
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

const CSS_FLUJO=`
.igp-movimientos .mg-opciones{grid-template-columns:1fr!important;gap:8px}
.igp-movimientos .mg-opciones button{min-height:74px!important;padding:12px 14px!important;border:1px solid #69829e!important}
.igp-movimientos .mg-opciones strong{font-size:16px}
.igp-movimientos .mg-ayuda{font-size:18px;font-weight:800;margin:14px 0 8px}
.igp-movimientos .mg-contexto{font-size:13px!important;color:#b8d1e6!important}
.igp-movimientos .mg-progreso,.igp-movimientos .mg-tabs{display:flex;gap:6px;flex-wrap:wrap}
.igp-movimientos .mg-progreso span{flex:1;text-align:center;padding:8px 4px;border-bottom:3px solid #65758a;font-size:13px;font-weight:700}
.igp-movimientos .mg-progreso [data-actual="true"]{border-color:#8ed1ff;color:#fff!important;background:#174d77;border-radius:6px 6px 0 0}
.igp-movimientos .mg-tabs button{flex:1;width:auto!important;padding:9px 4px!important;font-size:13px;background:#344a65!important}
.igp-movimientos .mg-tabs [aria-pressed="true"]{background:#1763ae!important;border:2px solid #b5dcff}
.igp-movimientos .mg-contador{display:grid;gap:4px;background:#172534;border-radius:8px;padding:9px}
.igp-movimientos .mg-lista-fila{display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:9px 0;border-bottom:1px solid #52647b}
.igp-movimientos .mg-lista-info{flex:1;min-width:120px;display:grid;gap:3px}
.igp-movimientos .mg-lista-info strong{font-size:14px}
.igp-movimientos .mg-lista-fila button.mg-mini{width:auto!important;min-height:40px;padding:7px 10px!important;font-size:13px}
.igp-movimientos .mg-lista-fila label{flex-basis:100%;font-size:12px}
.igp-movimientos .mg-lista-fila[data-elegido="true"]{border-left:3px solid #72c9a4;padding-left:8px}
.igp-movimientos .mg-busqueda input{box-sizing:border-box;width:100%;min-height:44px;padding:10px;color:#142b49!important;background:#f8fafc!important;border:1px solid #8699b4;border-radius:8px;font-size:16px}
.igp-movimientos .mg-seleccionadas:empty{display:none}
.igp-movimientos .mg-navegacion{display:grid;gap:8px}
.igp-movimientos .mg-secundario,.igp-movimientos .mg-navegacion button+button{background:#344a65!important;font-size:13px}
.igp-movimientos .mg-resumen-grupo{display:grid;gap:5px;border-left:4px solid #94a3b8;padding:9px 10px;margin:5px 0;background:#203346;border-radius:6px}
.igp-movimientos .mg-resumen-grupo[data-accion="baja"]{border-left-color:#f7a4a4}
.igp-movimientos .mg-resumen-grupo[data-accion="alta"]{border-left-color:#72c9a4}
.igp-movimientos .mg-unidades h3{margin:5px 0}
.igp-movimientos .mg-instruccion{margin:0!important}
`;
