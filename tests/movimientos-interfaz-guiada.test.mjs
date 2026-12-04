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
