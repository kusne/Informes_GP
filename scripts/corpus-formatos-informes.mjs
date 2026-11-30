// Casos deterministas de salida real. No sustituir el generador por una
// plantilla de prueba. El verificador ejecuta ESTE MISMO corpus contra ambas
// versiones y compara los bytes completos, incluidos espacios y saltos.
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const root=resolve(process.argv[2]||".");
const cargar=p=>import(pathToFileURL(resolve(root,p)).href);
const {construirTextoInicioBase:inicio}=await cargar("backend/dominio/inicia/inicio-salida-texto-base.js");
const {construirTextoFinalizadoBase:finaliza}=await cargar("backend/dominio/finaliza/finalizado-salida-texto-base.js");
const {prepararRevisionInicioOperativo:revision}=await cargar("backend/dominio/inicia/revision-inicio.js");
const {construirTextoInformeEspecial:especial}=await cargar("backend/dominio/informes/informe-especial-salida-texto.js");
const {planificarTransferencias}=await cargar("backend/dominio/compartido/recursos/transferencias-unificadas.js");
const {construirInformeMovimientoUnificado:movimiento}=await cargar("backend/dominio/movimientos/unificado/informe.js");
const {crearDistribucionUnidades,planificarUnidades}=await cargar("backend/dominio/compartido/recursos/unidades-movimientos.js");
const {calcularMovimientoRecursos}=await cargar("backend/dominio/compartido/recursos/movimientos-recursos.js");
const {textoMovimiento}=await cargar("backend/dominio/movimientos/texto-movimiento.js");
const fecha="2026-11-30",hora="19:52";
const elementos="Escopetas: /\nHt: N°08\nPda: 67/68\nImpresoras: 64\nAlómetros: ARTL-0425\nAlcoholímetros: ARLM-0536";
const personal="Subinspector Prueba Uno\nOficial de Policia Prueba Dos";
const op={id:"op-prueba",operativo_key:"op-prueba",estado:"EN_CURSO",guardia_fecha:fecha,tipo_nombre:"OCV Y ALCOHOLEMIA",tipo_operativo:"OCV",hora_inicio:"18:30",hora_fin:"20:30",lugar:"RN168 KM18, TUNEL SUBFLUVIAL",datos:{fecha_operativo:fecha,ordenes_origen:["O.S. G.P N°2326/26","O. OP G.P N°2327/26"],inicio_snapshot:{personal,moviles_motos:"12428",elementos}}};
const entrada={operativo:op,fecha_operativo:fecha,fecha:fecha+"T19:52:00-03:00",tipo_operativo:"OCV",hora_inicio:op.hora_inicio,hora_fin:op.hora_fin,lugar:op.lugar,formulario:{personal,moviles_motos:"12428",elementos,observaciones:"Sin novedad"}};
const resultados={};
function caso(tipo,nombre,fn){
 const key=tipo+"/"+nombre;
 try{const salida=fn();if(typeof salida!=="string"||!salida.trim())throw Error("Salida vacía o no textual");resultados[key]={texto:salida};}
 catch(e){throw Error(key+": "+e.message,{cause:e});}
}
caso("inicio","normal",()=>inicio(entrada));
caso("inicio","jefe-y-subjefe",()=>inicio({...entrada,formulario:{...entrada.formulario,personal:"JEFE\nSUBJEFE"}}));
caso("presencia-activa","inicio-lluvia",()=>inicio({...entrada,formulario:{...entrada.formulario,presencia_activa:true,presencia_activa_motivo:"LLUVIA"}}));
caso("presencia-activa","inicio-otros",()=>inicio({...entrada,formulario:{...entrada.formulario,presencia_activa:true,presencia_activa_motivo:"OTROS",presencia_activa_otro:"Motivo de prueba"}}));
const fin={...entrada,formulario:{...entrada.formulario,vehiculos:8,personas:10,test_alometro:10,test_alcoholimetro:3,positiva_sancionable:1,positiva_no_sancionable:1,graduaciones_sancionable:["0,80"],graduaciones_no_sancionable:["0,20"],actas:3,requisas:2,qrz:1,qrz_documentos:["00000000"],dominio:1,dominio_items:["ABC123"],remision:1,retencion:1,prohibicion_circulacion:1,cesion_conduccion:1,ver_items:true,numerales:"(01) 1464",detalles:"(01) 1464 Prueba\n(02) 1464 Prueba"}};
caso("finalizado","resultados-medidas-items-detalles",()=>finaliza(fin));
caso("finalizado","sin-novedad",()=>finaliza(entrada));
caso("finalizado","patrullaje",()=>finaliza({...fin,tipo_operativo:"PATRULLAJE",operativo:{...op,tipo_operativo:"PATRULLAJE",tipo_nombre:"PATRULLAJE"},formulario:{...fin.formulario,decreto_460_22:2}}));
caso("presencia-activa","finalizado-lluvia",()=>finaliza({...entrada,formulario:{...entrada.formulario,presencia_activa:true,presencia_activa_motivo:"LLUVIA",observaciones:"lluvia"}}));
const original=inicio(entrada),editable={...op,personal,moviles_motos:"12428",elementos,observaciones:"Sin novedad",texto_salida:original,datos:{...op.datos,inicio_snapshot:{...op.datos.inicio_snapshot,observaciones:"Sin novedad"}}};
caso("inicio","corregir-solo-movil",()=>revision({operativo:editable,accion:"CORRECCION",formulario:{...editable.datos.inicio_snapshot,moviles_motos:"8105"},fecha:entrada.fecha}).texto);
caso("inicio","ampliacion-dependencia",()=>revision({operativo:editable,accion:"AMPLIACION",dependencias:[{nombre:"SUB BASE UOR3",personal:"Oficial Externo Prueba",moviles:"10138"}],fecha:entrada.fecha}).texto);
const a={personal:["Subinspector Prueba Uno","Oficial de Policia Prueba Dos"],moviles:["12428"],motos:[],elementos:{ht:["N°08"],pda:["67","68"],impresoras:["64"],alometros:["ARTL-0425"],alcoholimetros:["ARLM-0536"]}};
const b={personal:["SUBJEFE"],moviles:["8105"],motos:[],elementos:{ht:["N°06"]}};
const conTexto={...op,elementos};
function mov(tipo,nombre,cambios,seleccion){
 caso(tipo,nombre,()=>{
  const m=planificarTransferencias({actual:a,...cambios}).principal;
  if(seleccion)m.tipo_informe_movimiento=seleccion;
  return movimiento(m,conTexto,hora);
 });
}
mov("acople","personal",{altas:{personal:["SUBJEFE"]}});
mov("acople","movil",{altas:{moviles:["8105"]}});
mov("acople","elementos",{altas:{elementos:{ht:["N°06"]}}});
mov("acople","personal-movil-con-retiro",{altas:{personal:["SUBJEFE"],moviles:["8105"]},bajas:{personal:[a.personal[1]],moviles:["12428"]}});
mov("relevo","parcial",{altas:{personal:["SUBJEFE"]},bajas:{personal:[a.personal[1]]}});
mov("relevo","total",{altas:{personal:["SUBJEFE"]},bajas:{personal:a.personal}});
mov("retiro","personal",{bajas:{personal:[a.personal[1]]}});
mov("retiro","elementos",{bajas:{elementos:{ht:["N°08"]}}});
mov("intercambio-moviles","solo-moviles",{altas:{moviles:["8105"]},bajas:{moviles:["12428"]}});
mov("intercambio-elementos","solo-equipos",{altas:{elementos:{ht:["N°06"]}},bajas:{elementos:{ht:["N°08"]}}});
caso("acople","tarjetas-con-retiro",()=>{
 const d=crearDistribucionUnidades(a,null,[{grupo:"personal",valor:a.personal[1],unidad:"12428"}]);
 d.unidades[0].accion="baja";
 d.unidades.push({tipo:"moviles",numero:"8105",accion:"alta"});
 d.recursos.push({grupo:"personal",valor:"SUBJEFE",unidad:"8105",accion:""});
 const r=planificarUnidades({actual:a,distribucion:d,asociacionesActual:[{grupo:"personal",valor:a.personal[1],unidad:"12428"}]});
 return movimiento(r.plan.principal,conTexto,hora);
});
caso("acople","transferencia-entre-patrullas",()=>{
 const d=crearDistribucionUnidades(a,b,[{grupo:"personal",valor:a.personal[1],unidad:"12428"}],[{grupo:"personal",valor:"SUBJEFE",unidad:"8105"}]);
 d.unidades[0].accion="transferir";d.unidades[1].accion="alta";
 return movimiento(planificarUnidades({actual:a,otro:b,distribucion:d,asociacionesActual:[{grupo:"personal",valor:a.personal[1],unidad:"12428"}],asociacionesOtro:[{grupo:"personal",valor:"SUBJEFE",unidad:"8105"}]}).plan.principal,conTexto,hora);
});
for(const [tipo,seleccion] of [["ACOPLE",{personal:["SUBJEFE"],moviles:["8105"]}],["RELEVO",{personal:["SUBJEFE"],moviles:["8105"]}],["RETIRO",{personal:[a.personal[1]],moviles:["12428"]}]]){
 caso(tipo.toLowerCase(),"generador-original",()=>textoMovimiento(calcularMovimientoRecursos({modo:tipo,actual:a,seleccion}),op,hora));
}
const base={operativo:op,lugar:op.lugar,fecha:entrada.fecha,fecha_informe:fecha,hora_informe:hora,fotos:[],formulario:{hecho:"PROCEDIMIENTO POR HECHO DE PRUEBA",fecha_hecho:fecha,hora_hecho:hora,lugar_hecho:op.lugar,localidad:"Santa Fe",personal,moviles:"12428",observaciones:"Relato de prueba",tipo_vehiculo:"AUTO",marca:"Marca",modelo_vehiculo:"Modelo",dominio:"ABC123",conductor:"Persona Prueba",dni:"00000000",clase:"B1",numero_acta:"000123",juzgado:"RINCON",codigos_infraccion:"9119, 4084",lugar_procedimiento:op.lugar}};
function esp(modelo,nombre,formulario={},calculos={},fotos=[]){
 caso(modelo.toLowerCase().replaceAll("_","-"),nombre,()=>especial({...base,modelo,formulario:{...base.formulario,...formulario},calculos,fotos}));
}
esp("PROCEDIMIENTO","normal");
esp("CONTROL_SUPERIOR","acople",{autoridad_subjefe:true,movil_12428:true,se_acopla:true});
esp("CONTROL_SUPERIOR","retiro",{autoridad_jefe:true,movil_12428:true,se_acopla:false});
esp("ALCOHOLEMIA_POSITIVA","sancionable",{medida_retencion:true,medida_remision:true,clase:"B1"},{resultado:0.8,sancionable:true,codigo_sancionable:"1464"});
esp("ALCOHOLEMIA_POSITIVA","profesional",{clase:"D1"},{resultado:0.2,sancionable:true,codigo_sancionable:"2033"});
esp("ALCOHOLEMIA_POSITIVA","no-sancionable",{clase:"B1"},{resultado:0.2,sancionable:false});
esp("DECRETO_460_22","motovehiculo",{tipo_vehiculo:"MOTO"});
esp("CONTROL_ARMAS","sin-novedad",{cantidad_armas:1,tipo_arma:"ESCOPETA",documentacion_armas:"SIN NOVEDAD",resultado_procedimiento:"CONTINÚA SU MARCHA"});
for(const motivo of ["VENCIDA_MAS_6_MESES","VENCIDA_MENOS_6_MESES","CADUCA_CAMBIO_DATOS","MAL_OTORGADA"])esp("RETENCION_LICENCIA",motivo.toLowerCase(),{motivo_licencia:motivo,fecha_vencimiento:"2025-10-01",clase_licencia:"B1",retencion_licencia:true,prohibicion_circular:true});
esp("REQUISA_VEHICULAR","masculino",{genero:"MASCULINO"});
esp("REQUISA_VEHICULAR","femenino",{genero:"FEMENINO"});
process.stdout.write(JSON.stringify(resultados));
