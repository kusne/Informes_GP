import { construirTextoInicioBase } from "./plantilla.js";
import { construirResumenRecursosOperativos, presentarPersonalOperativo, obtenerCatalogoRecursosOperativos } from "../../compartido/recursos/catalogo-recursos-operativos.js";
const movilidad=r=>[...(r?.moviles||[]),...(r?.motos||[])];
const personal=r=>(r?.personal||[]).map(x=>presentarPersonalOperativo(x).valor).join(" y ");
const equipos=r=>Object.entries(r?.elementos||{}).flatMap(([k,v])=>v.map(x=>k+" "+x)).join(" / ");
const rotular=(r,k)=>k==="personal"?personal(r):k==="movilidad"?movilidad(r).map(x=>"N° "+x).join(" / "):equipos(r);
const nombre={personal:"personal policial",movilidad:"móviles",elementos:"elementos"};
// El cálculo de recursos y el encabezado institucional son contratos distintos.
// Un acople puede incluir la salida de la dotación anterior. No publicar jamás
// una etiqueta técnica ("MOVIMIENTO COMBINADO"/"MOVIMIENTO DE RECURSOS").
export function tiposInformeMovimiento(m){
 const cs=m.clasificaciones||[],altas=m.incorporados||{},bajas=m.retirados||{};
 const hay=r=>(r.personal||[]).length||movilidad(r).length||Object.values(r.elementos||{}).some(v=>v.length);
 const tipos=[];
 if(hay(altas))tipos.push("ACOPLE");
 if(hay(bajas))tipos.push("RETIRO");
 for(const c of cs){
  if(c.tipo==="RELEVO")tipos.push("RELEVO "+c.alcance);
  if(c.tipo==="INTERCAMBIO")tipos.push(c.recurso==="movilidad"?"INTERCAMBIO DE MÓVILES":"INTERCAMBIO DE ELEMENTOS");
 }
 // RETIRO no debe ocultar altas; ACOPLE admite retiros según el modelo aprobado.
 return [...new Set(tipos)].filter(t=>t!=="RETIRO"||!hay(altas));
}
export function tituloMovimientoUnificado(m){
 const cs=m.clasificaciones||[],permitidos=tiposInformeMovimiento(m);
 if(m.tipo_informe_movimiento){
  if(!permitidos.includes(m.tipo_informe_movimiento))throw Error("El tipo de informe elegido no corresponde a los recursos modificados.");
  return m.tipo_informe_movimiento;
 }
 if(m.modo==="ACOPLE"||m.modo==="RETIRO")return m.modo;
 if(cs.length===1&&cs[0].tipo==="RELEVO")return "RELEVO "+cs[0].alcance;
 if(cs.length===1&&cs[0].tipo==="INTERCAMBIO")return cs[0].recurso==="movilidad"?"INTERCAMBIO DE MÓVILES":"INTERCAMBIO DE ELEMENTOS";
 // Incorporación conjunta de personal y unidad, aunque se retire otra unidad:
 // el ejemplo institucional del 30/11/2026 es un ACOPLE, no un relevo genérico.
 if(m.incorporados?.personal?.length&&movilidad(m.incorporados).length)return "ACOPLE";
 const intercambio=cs.find(c=>c.tipo==="INTERCAMBIO"&&c.recurso==="movilidad");
 if(intercambio)return "INTERCAMBIO DE MÓVILES";
 const relevo=cs.find(c=>c.tipo==="RELEVO");
 if(relevo)return "RELEVO "+relevo.alcance;
 if(cs.some(c=>c.tipo==="INTERCAMBIO"))return "INTERCAMBIO DE ELEMENTOS";
 if(permitidos.includes("ACOPLE"))return "ACOPLE";
 if(permitidos.includes("RETIRO"))return "RETIRO";
 throw Error("No se puede determinar un tipo de informe institucional.");
}
const enumerar=a=>a.length<=1?(a[0]||""):a.slice(0,-1).join(", ")+" y "+a.at(-1);
const equiposPresentados=r=>Object.entries(r?.elementos||{}).flatMap(([k,v])=>{
 const etiqueta=obtenerCatalogoRecursosOperativos().elementos.find(g=>g.clave===k)?.etiquetaSalida||k;
 return v.map(x=>etiqueta+" "+x);
});
function personalAcople(valor){
 const raw=String(valor??"").trim(),p=presentarPersonalOperativo(raw);
 // El modelo de ACOPLE identifica expresamente la función del subjefe.
 if(p.etiqueta==="SUBJEFE"||/^SUBJEFE\b/i.test(raw))return "Subjefe BMZCN Inspector Fertonani Sebastián";
 return p.valor;
}
function ordenarPersonalAcople(valores){
 const rangos=["COMISARIO GENERAL","COMISARIO MAYOR","COMISARIO SUPERVISOR","COMISARIO","SUBCOMISARIO","INSPECTOR","SUBINSPECTOR","OFICIAL PRINCIPAL","OFICIAL AUXILIAR","OFICIAL","SUBOFICIAL MAYOR","SUBOFICIAL PRINCIPAL","SUBOFICIAL","SARGENTO","CABO","AGENTE"];
 const prioridad=v=>{
  const p=presentarPersonalOperativo(v),n=String(v).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase();
  if(p.etiqueta==="JEFE"||/^JEFE\b/.test(n))return -2;
  if(p.etiqueta==="SUBJEFE"||/^SUBJEFE\b/.test(n))return -1;
  const i=rangos.findIndex(r=>n===r||n.startsWith(r+" "));return i<0?rangos.length:i;
 };
 return [...valores].sort((a,b)=>prioridad(a)-prioridad(b)).map(personalAcople);
}
export function redactarObservacionesAcopleUnificado(m,hora){
 const altas=m.incorporados||{},bajas=m.retirados||{},clases=[];
 if(altas.personal?.length)clases.push("personal policial");
 const unidades=movilidad(altas);
 if(unidades.length)clases.push(unidades.length===1?"móvil":"móviles");
 if(equiposPresentados(altas).length)clases.push("elementos");
 if(!clases.length)throw Error("ACOPLE requiere recursos incorporados.");
 let salida="Siendo las "+hora+" hs se realiza Acople de "+enumerar(clases)+" ut- supra";
 const nombres=(bajas.personal||[]).map(personalAcople),moviles=movilidad(bajas),elementos=equiposPresentados(bajas);
 const asignaciones=m.transporte_retiro||[];
 // Una sola unidad saliente y su efectivo: utilizar la narración breve
 // del ejemplo. Con varias unidades, consignar el vínculo confirmado.
 const retiros=[],asociados=new Set();
 if(moviles.length>1||asignaciones.some(x=>x.movil&&!moviles.includes(x.movil))){
  for(const numero of [...new Set(asignaciones.map(x=>x.movil).filter(Boolean))]){
   const personas=asignaciones.filter(x=>x.movil===numero).map(x=>{asociados.add(x.personal);return personalAcople(x.personal);});
   if(personas.length)retiros.push(enumerar(personas)+" con el móvil "+numero);
  }
 }
 const restantes=(bajas.personal||[]).filter(x=>!asociados.has(x)).map(personalAcople);
 if(restantes.length)retiros.push((restantes.length===1?"el ":"el personal policial ")+enumerar(restantes));
 const unidadesYaIndicadas=new Set(asignaciones.filter(x=>asociados.has(x.personal)).map(x=>x.movil));
 const otrosMoviles=moviles.filter(x=>!unidadesYaIndicadas.has(x));
 if(otrosMoviles.length)retiros.push((otrosMoviles.length===1?"el móvil ":"los móviles ")+enumerar(otrosMoviles));
 if(elementos.length)retiros.push(enumerar(elementos));
 if(retiros.length)salida+=" y "+(nombres.length+moviles.length+elementos.length>1?"se retira del Operativo ":"se retira del Operativo ")+enumerar(retiros);
 const visitas=m.intervinientes||{};
 const transitorios=[personal(visitas),movilidad(visitas).map(x=>"móvil "+x).join(" / "),equiposPresentados(visitas).join(" / ")].filter(Boolean);
 if(transitorios.length)salida+="; intervienen sin incorporarse "+enumerar(transitorios);
 // Cuando consta una asociación de equipo saliente, se identifica su unidad.
 for(const numero of [...new Set((m.elementos_por_unidad_retiro||[]).map(x=>x.unidad))]){
  const items=m.elementos_por_unidad_retiro.filter(x=>x.unidad===numero).map(x=>x.grupo.slice(10)+": "+x.valor);
  if(items.length)salida+="; con el móvil "+numero+" se retiran "+enumerar(items);
 }
 return salida+".";
}
export function redactarObservacionesUnificadas(m,hora){
 if(tituloMovimientoUnificado(m)==="ACOPLE")return redactarObservacionesAcopleUnificado(m,hora);
 const partes=[];
 for(const c of m.clasificaciones||[]){
  const k=c.recurso,sale=rotular(m.retirados,k),entra=rotular(m.incorporados,k),n=nombre[k];
  if(c.tipo==="INTERCAMBIO")partes.push("se realiza intercambio de "+n+": se retiran "+sale+" y quedan afectados "+entra);
  else if(c.tipo==="RELEVO")partes.push("se realiza relevo "+c.alcance.toLowerCase()+" de personal policial: se retira "+sale+" y se incorpora "+entra);
  else if(c.tipo==="ACOPLE")partes.push("se incorpora al operativo "+n+": "+entra);
  else if(c.tipo==="RETIRO")partes.push("se retira del operativo "+n+": "+sale);
 }
 const i=m.intervinientes||{},visitas=[personal(i),movilidad(i).map(x=>"móvil N° "+x).join(" / "),equipos(i)].filter(Boolean);
 let texto="Siendo las "+hora+" hs "+partes.join("; ")+".";
 const asignaciones=Array.isArray(m.transporte_retiro)?m.transporte_retiro:[];
 for(const numero of [...new Set(asignaciones.map(a=>a.movil).filter(Boolean))]){
  const nombres=asignaciones.filter(a=>a.movil===numero).map(a=>presentarPersonalOperativo(a.personal).valor);
  texto+=" En el móvil N° "+numero+" "+(nombres.length===1?"se retira ":"se retira el personal policial: ")+nombres.join(" y ")+ ".";
 }
 if(m.clasificaciones?.some(c=>c.recurso==="movilidad"&&c.tipo==="INTERCAMBIO")&&!m.retirados?.personal?.length)texto+=" No se retira personal policial del operativo.";
 for(const numero of [...new Set((m.elementos_por_unidad_retiro||[]).map(x=>x.unidad))]){
  const items=m.elementos_por_unidad_retiro.filter(x=>x.unidad===numero).map(x=>x.grupo.slice(10)+": "+x.valor);
  texto+=" Con el móvil N° "+numero+" se retiran los elementos "+items.join(" / ")+ ".";
 }
 for(const numero of [...new Set((m.intervinientes_por_unidad||[]).map(x=>x.unidad))]){
  const personas=m.intervinientes_por_unidad.filter(x=>x.unidad===numero&&x.grupo==="personal").map(x=>presentarPersonalOperativo(x.valor).valor);
  const unidadSale=[...movilidad(m.retirados),...movilidad(m.intervinientes)].includes(numero);
  if(personas.length&&unidadSale)texto+=" Se retira con el móvil N° "+numero+" "+personas.join(" y ")+", sin haberse incorporado a la dotación.";
 }
 if(visitas.length)texto+=" Intervienen "+visitas.join("; ")+", sin incorporarse a la dotación del operativo.";
 texto+=" La dotación consignada queda afectada al operativo.";
 return texto;
}
// El catálogo proporciona opciones, no reemplaza el texto institucional ya declarado.
// Copiar literalmente cada renglón no modificado que coincida con la dotación anterior.
function elementosInformeMovimiento(m, operativo, generado) {
 const datos=operativo.datos||{};
 const ultimo=(Array.isArray(datos.movimientos_recursos)?datos.movimientos_recursos:[]).at(-1);
 const bloque=String(ultimo?.texto||"").match(/^\*Elementos:\*[ \t]*\r?\n([\s\S]*?)(?=^\*Observaciones:\*)/m)?.[1];
 const fuente=bloque||datos.inicio_snapshot?.elementos||operativo.elementos||"";
 if(typeof fuente!=="string")return generado;
 const lineas=fuente.split(/\r?\n/);
 const clave=v=>String(v).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
 const ids=v=>v.map(clave).filter(Boolean).sort().join("|");
 const catalogo=obtenerCatalogoRecursosOperativos().elementos;
 const salida=generado.split("\n").map(linea=>{
  const grupo=catalogo.find(g=>linea.startsWith(g.etiquetaSalida+":"));
  if(!grupo)return linea;
  const antes=m.anterior?.elementos?.[grupo.clave]||[], despues=m.vigente?.elementos?.[grupo.clave]||[];
  if(ids(antes)!==ids(despues))return linea;
  const previa=lineas.find(l=>clave(l.split(":")[0])===clave(grupo.etiquetaSalida));
  if(!previa)return linea;
  const valores=previa.slice(previa.indexOf(":")+1).split(/[\/,]/).map(x=>x.trim()).filter(Boolean);
  return ids(valores)===ids(antes)?previa:linea;
 });
 // Las categorías adicionales de la dotación no deben desaparecer del parte.
 for(const [k,v] of Object.entries(m.vigente?.elementos||{}))
  if(!catalogo.some(g=>g.clave===k)&&v.length)salida.push(k+": "+v.join(" / "));
 return salida.join("\n");
}

export function construirInformeMovimientoUnificado(m,operativo,hora){
 const datos=operativo.datos||{},inicio=datos.inicio_snapshot||{};
 const titulo=tituloMovimientoUnificado(m);
 const resumen=construirResumenRecursosOperativos(titulo==="ACOPLE"?{...m.vigente,personal:ordenarPersonalAcople(m.vigente.personal)}:m.vigente);
 return construirTextoInicioBase({prefijoTitulo:titulo,
 horarioReporte:(!operativo.hora_inicio&&!operativo.hora_fin)?hora+" HS":"",
 fecha_operativo:datos.fecha_operativo||inicio.fecha_operativo||operativo.guardia_fecha,
 hora_inicio:operativo.hora_inicio,hora_fin:operativo.hora_fin,lugar:operativo.lugar,
 tipo_operativo:operativo.tipo_operativo,operativo,
 formulario:{...resumen,elementos:elementosInformeMovimiento(m,operativo,resumen.elementos),observaciones:redactarObservacionesUnificadas(m,hora)}});
}
