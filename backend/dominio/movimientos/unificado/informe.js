import { construirTextoInicioBase } from "./plantilla.js";
import { construirResumenRecursosOperativos, presentarPersonalOperativo, obtenerCatalogoRecursosOperativos } from "../../compartido/recursos/catalogo-recursos-operativos.js";
const movilidad=r=>[...(r?.moviles||[]),...(r?.motos||[])];
const personal=r=>(r?.personal||[]).map(x=>presentarPersonalOperativo(x).valor).join(" y ");
const equipos=r=>Object.entries(r?.elementos||{}).flatMap(([k,v])=>v.map(x=>k+" "+x)).join(" / ");
const rotular=(r,k)=>k==="personal"?personal(r):k==="movilidad"?movilidad(r).map(x=>"N° "+x).join(" / "):equipos(r);
const nombre={personal:"personal policial",movilidad:"móviles",elementos:"elementos"};
export function tituloMovimientoUnificado(m){
 const cs=m.clasificaciones||[];
 if(cs.length===1&&cs[0].tipo==="RELEVO")return "RELEVO "+cs[0].alcance;
 if(cs.length===1&&cs[0].tipo==="INTERCAMBIO")return cs[0].recurso==="movilidad"?"INTERCAMBIO DE MÓVILES":"INTERCAMBIO DE ELEMENTOS";
 if(m.modo==="ACOPLE"||m.modo==="RETIRO")return m.modo;
 return "MOVIMIENTO DE RECURSOS";
}
export function redactarObservacionesUnificadas(m,hora){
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
 const resumen=construirResumenRecursosOperativos(m.vigente);
 return construirTextoInicioBase({prefijoTitulo:tituloMovimientoUnificado(m),
 horarioReporte:(!operativo.hora_inicio&&!operativo.hora_fin)?hora+" HS":"",
 fecha_operativo:datos.fecha_operativo||inicio.fecha_operativo||operativo.guardia_fecha,
 hora_inicio:operativo.hora_inicio,hora_fin:operativo.hora_fin,lugar:operativo.lugar,
 tipo_operativo:operativo.tipo_operativo,operativo,
 formulario:{...resumen,elementos:elementosInformeMovimiento(m,operativo,resumen.elementos),observaciones:redactarObservacionesUnificadas(m,hora)}});
}
