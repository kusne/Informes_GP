import { obtenerCatalogoRecursosOperativos, presentarPersonalOperativo, modoEnsayoActivo } from "../../../api/app-api.js";
import { obtenerEstadoOperativoV2, dotacionVigenteOperativo } from "../../../api/persistencia-api.js";
import { consultarRecursosGuardiaV2 } from "../../../api/recursos-guardia-api.js";
import { tituloMovimientoUnificado, tiposInformeMovimiento, construirInformeMovimientoUnificado, listarOperativosMovimiento, guardarMovimientoUnificado, leerAsociacionesUnidades, crearDistribucionUnidades, origenUnidad, origenRecurso, accionesUnidad, accionesRecurso, planificarUnidades } from "../../../api/movimientos-unificados-api.js";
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
 let b=null,otro=null,asocB=[],distribucion=crearDistribucionUnidades(actual),guardando=false,guardado="",terminado=false;
 const estilos=crear("style");estilos.textContent=CSS_UNIDADES;panel.replaceChildren(estilos,crear("h2","MOVIMIENTOS POR UNIDAD"),
  crear("p","Organizá cada móvil con su personal y elementos. Si una unidad se retira, se retiran sus recursos asociados. Para conservarlos, movelos a otra unidad o a recursos generales."));
 const selector=select([["","Sin otro operativo registrado"],...otros.map(r=>[r.id,[r.tipo_nombre||r.tipo_operativo,r.lugar,r.hora_inicio].filter(Boolean).join(" · ")])],"","Otra patrulla");
 const lab=crear("label","Otra patrulla / operativo (opcional)");lab.append(selector);panel.append(lab);
 const zona=crear("div","","mg-unidades"),estado=crear("p","","mg-resultado"),resumen=crear("pre"),error=crear("p");error.dataset.error="";error.setAttribute("role","alert");estado.setAttribute("aria-live","polite");resumen.dataset.resumen="";resumen.style.whiteSpace="pre-wrap";
 const enviar=btn("Confirmar y enviar por WhatsApp",guardar),reintentar=btn("Volver a abrir WhatsApp",()=>{if(guardado)abrirWhatsappAppDirectamente(guardado);});reintentar.hidden=true;
 const tipoInforme=select([["","Automático"]],"","Tipo de informe institucional");
 const campoTipo=crear("label","Tipo de informe institucional");campoTipo.append(tipoInforme);campoTipo.hidden=true;
 const vista=crear("details","","mg-unidad"),textoPrevio=crear("pre");textoPrevio.style.whiteSpace="pre-wrap";textoPrevio.style.overflowWrap="anywhere";textoPrevio.dataset.resumen="";
 vista.append(crear("summary","Vista previa del informe para WhatsApp"),textoPrevio);vista.hidden=true;
 tipoInforme.addEventListener("change",()=>mostrar());
 panel.append(zona,crear("h3","Resultado previsto"),campoTipo,estado,resumen,vista,error,enviar,reintentar);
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
   const tipos=plan?tiposInformeMovimiento(plan.principal):[];
   for(const [v,t] of [["","Automático"],...tipos.map(t=>[t,t])]){const o=crear("option",t);o.value=v;tipoInforme.append(o);}
   tipoInforme.value=tipos.includes(elegido)?elegido:"";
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
  const d=crear("section","","mg-unidad");d.append(crear("h3","Agregar unidad interviniente"));
  const tipo=select([["moviles","Móvil"],["motos","Moto"]],"moviles","Tipo de unidad"),numero=select([],"","Unidad disponible");
  function actualizar(){
   const usados=new Set(distribucion.unidades.map(u=>u.numero));
   numero.replaceChildren();for(const [v,t] of [["","Seleccioná una unidad"],...unico(padron[tipo.value]||[]).filter(v=>!usados.has(v)).map(v=>[v,v])]){const opt=crear("option",t);opt.value=v;numero.append(opt);}
  }
  tipo.addEventListener("change",actualizar);actualizar();
  d.append(tipo,numero,btn("+ Agregar unidad",()=>{if(!numero.value)return;distribucion.unidades.push({tipo:tipo.value,numero:numero.value,accion:"alta"});pintar();}));return d;
 }
 function pintar(){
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
