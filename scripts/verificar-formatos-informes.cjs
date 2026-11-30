/* Blindaje independiente de los hashes de código. Una autorización de cambios
 * de UI, lógica, persistencia o "todos" NO autoriza modificar textos. */
const cp=require("node:child_process"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const TIPOS=new Set(["inicio","finalizado","presencia-activa","acople","relevo","retiro","intercambio-moviles","intercambio-elementos","procedimiento","control-superior","alcoholemia-positiva","decreto-460-22","control-armas","retencion-licencia","requisa-vehicular"]);
const MOV=["acople","relevo","retiro","intercambio-moviles","intercambio-elementos"];
const CORPUS="scripts/corpus-formatos-informes.mjs",GUARD="scripts/verificar-formatos-informes.cjs",WORKFLOW=".github/workflows/procedimiento-tests.yml";
function autorizaciones(body=""){
 const m=body.match(/^\s*FORMATOS_AUTORIZADOS:[ \t]*(.+)$/im);
 if(!m)return new Set();
 const tipos=m[1].split(/[,;]/).map(s=>s.trim().toLowerCase()).filter(Boolean);
 if(!tipos.length||tipos.some(t=>!TIPOS.has(t)))throw Error("FORMATOS_AUTORIZADOS exige tipos concretos; «todos» no está permitido.");
 if(!/^\s*MOTIVO_CAMBIO_FORMATO:[ \t]*\S.{9,}$/im.test(body))throw Error("Falta MOTIVO_CAMBIO_FORMATO con la petición expresa del propietario.");
 return new Set(tipos);
}
function comparar(antes,despues,permitidos){
 const problemas=[],cambios=[];
 for(const [key,v] of Object.entries(antes)){
  const tipo=key.split("/")[0],w=despues[key];
  if(!w){problemas.push("Caso protegido eliminado: "+key);continue;}
  if(v.texto===w.texto)continue;
  const a=v.texto.split("\n"),b=w.texto.split("\n");let i=0;
  while(i<a.length&&i<b.length&&a[i]===b[i])i++;
  const detalle=key+" (línea "+(i+1)+")\n  ANTES: "+JSON.stringify(a[i]??"")+"\n  DESPUÉS: "+JSON.stringify(b[i]??"");
  cambios.push(detalle);
  if(!permitidos.has(tipo))problemas.push("Salida modificada sin autorización: "+detalle);
 }
 return {problemas,cambios};
}
function fuentesSalida(ruta){
 const m=ruta.match(/^backend\/dominio\/informes\/modelos\/([^/]+)\/salida-texto\.js$/);
 if(m)return [m[1]];
 if(/^backend\/dominio\/inicia\/(?:inicio-salida-texto-base|revision-inicio)\.js$/.test(ruta))return ["inicio","presencia-activa"];
 if(/^backend\/dominio\/finaliza\/(?:finalizado-salida-texto-base|dependencias-finalizado)\.js$/.test(ruta))return ["finalizado","presencia-activa"];
 const m2=ruta.match(/^backend\/dominio\/movimientos\/(acople|relevo|retiro)\/(?:informe|plantilla|observaciones)\.js$/);
 if(m2)return [m2[1]];
 if(/^backend\/dominio\/movimientos\/(?:unificado\/(?:informe|plantilla)|texto-movimiento)\.js$/.test(ruta))return MOV;
 if(/\/acople-observaciones\.js$/.test(ruta))return ["acople"];
 if(/\/relevo-observaciones\.js$/.test(ruta))return ["relevo"];
 if(/\/informe-especial-salida-texto\.js$/.test(ruta))return [...TIPOS].filter(t=>!MOV.includes(t)&&!["inicio","finalizado","presencia-activa"].includes(t));
 if(/\/compartido\/texto\/(?:formato-titulos-operativos|limpiar-observaciones)\.js$/.test(ruta))return [...TIPOS];
 return [];
}
function comprobarFuentes(rutas,permitidos,body,existia){
 const problemas=[];
 for(const ruta of rutas){
  const a=fuentesSalida(ruta);
  if(a.length&&!a.some(t=>permitidos.has(t)))problemas.push("Código de presentación modificado sin tipo autorizado: "+ruta);
  if(existia&&[GUARD,WORKFLOW,"scripts/verificar-alcance-informes.cjs","scripts/verificar-contratos-informes.cjs"].includes(ruta)&&!/^BLINDAJE_AUTORIZADO:[ \t]*\S.{9,}$/im.test(body))
   problemas.push("Cambio al propio blindaje sin autorización específica: "+ruta);
 }
 return problemas;
}
function ejecutar(){
 const root=path.resolve(process.env.FORMATOS_ROOT||process.cwd());
 const git=(args,opts={})=>cp.execFileSync("git",args,{cwd:root,encoding:"utf8",maxBuffer:64*1024*1024,...opts});
 const base=git(["rev-parse",process.env.BASE_REF||"origin/main"]).trim();
 const head=git(["rev-parse","HEAD"]).trim();
 if(base===head)throw Error("La comparación requiere dos revisiones distintas (BASE_REF).");
 const body=process.env.PR_BODY||"",permitidos=autorizaciones(body);
 const rutas=git(["diff","--name-only",base,head]).split(/\r?\n/).filter(Boolean);
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"blindaje-gp-")),anterior=path.join(tmp,"base");
 let creado=false;
 try{
  git(["worktree","add","--detach",anterior,base]);creado=true;
  const existia=fs.existsSync(path.join(anterior,GUARD));
  const fixtures=fs.existsSync(path.join(anterior,CORPUS))?path.join(anterior,CORPUS):path.join(root,CORPUS);
  const run=(script,dir)=>JSON.parse(cp.execFileSync(process.execPath,[script,dir],{cwd:dir,encoding:"utf8",env:{...process.env,TZ:"America/Argentina/Buenos_Aires"},maxBuffer:32*1024*1024}));
  const antes=run(fixtures,anterior),despues=run(fixtures,root);
  if(Object.keys(antes).length<TIPOS.size)throw Error("Corpus insuficiente.");
  for(const t of TIPOS)if(!Object.keys(antes).some(k=>k.startsWith(t+"/")))throw Error("Falta cobertura del formato "+t);
  const resultado=comparar(antes,despues,permitidos);
  // Además se impide borrar o sustituir los casos en el corpus nuevo.
  if(!fs.existsSync(path.join(root,CORPUS)))throw Error("Corpus de formatos eliminado.");
  const nuevo=run(path.join(root,CORPUS),root);
  const problemas=[...resultado.problemas,...comprobarFuentes(rutas,permitidos,body,existia),...comparar(despues,nuevo,permitidos).problemas];
  if(resultado.cambios.length)console.log("Diferencias de salida:\n"+resultado.cambios.join("\n"));
  if(problemas.length)throw Error("FORMATOS BLOQUEADOS:\n"+problemas.join("\n"));
  console.log("Blindaje de salida:",Object.keys(antes).length,"casos;",resultado.cambios.length,"cambios expresamente autorizados.");
 }finally{
  if(creado)git(["worktree","remove","--force",anterior]);
  fs.rmSync(tmp,{recursive:true,force:true});
 }
}
module.exports={autorizaciones,comparar,comprobarFuentes};
if(require.main===module){try{ejecutar();}catch(e){console.error(e.message);process.exitCode=1;}}
