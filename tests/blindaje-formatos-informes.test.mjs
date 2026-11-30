import test from "node:test";
import assert from "node:assert/strict";
import guard from "../scripts/verificar-formatos-informes.cjs";
const a={"acople/caso":{texto:"*ACOPLE*\n\nObservaciones"},"retiro/caso":{texto:"*RETIRO*"}};
test("cambiar sólo un espacio o encabezado bloquea una actualización visual",()=>{
 for(const texto of ["*ACOPLE*\nObservaciones","*MOVIMIENTO DE RECURSOS*\n\nObservaciones"]){
  const r=guard.comparar(a,{...a,"acople/caso":{texto}},guard.autorizaciones("INFORMES_AUTORIZADOS: todos"));
  assert.equal(r.problemas.length,1);
 }
});
test("sólo permite el formato específicamente autorizado",()=>{
 const permitidos=guard.autorizaciones("FORMATOS_AUTORIZADOS: acople\nMOTIVO_CAMBIO_FORMATO: El propietario solicita modificar ACOPLE");
 const r=guard.comparar(a,{"acople/caso":{texto:"Nuevo acople"},"retiro/caso":{texto:"Nuevo retiro"}},permitidos);
 assert.equal(r.cambios.length,2);assert.equal(r.problemas.length,1);assert.match(r.problemas[0],/retiro/);
});
test("no hay autorización genérica ni sin motivo",()=>{
 assert.throws(()=>guard.autorizaciones("FORMATOS_AUTORIZADOS: todos"),/concretos/);
 assert.throws(()=>guard.autorizaciones("FORMATOS_AUTORIZADOS: acople"),/MOTIVO/);
});
test("eliminar un caso no está permitido incluso con autorización del formato",()=>{
 assert.equal(guard.comparar(a,{},new Set(["acople","retiro"])).problemas.length,2);
});
test("editar renderizador o desactivar el blindaje requiere autorización propia",()=>{
 const rutas=["backend/dominio/movimientos/unificado/informe.js",".github/workflows/procedimiento-tests.yml"];
 assert.equal(guard.comprobarFuentes(rutas,new Set(),"INFORMES_AUTORIZADOS: todos",true).length,2);
 assert.equal(guard.comprobarFuentes(rutas,new Set(["acople"]),"",true).length,1);
});
