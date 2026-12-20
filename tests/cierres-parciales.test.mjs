import test from 'node:test';
import assert from 'node:assert/strict';
import { procesarFinalizadoFormulario } from '../backend/aplicacion/procesamiento/procesar-finalizado.js';

test('la orden corta sale del título, se documenta una vez y el inicio permanece intacto', () => {
  const corta = 'O. S. G.P N°1001/26';
  const larga = 'O. OP G.P N°1002/26';
  const aviso = 'Siendo las 08:30 hs finalizó la orden N°1001/26.';
  const op = { tipo_nombre:'OCV Y ALCOHOLEMIA', hora_inicio:'07:00', hora_fin:'12:00',
    datos:{ ordenes_origen:[corta,larga], registro_original:{
      tipoFinalizado:'ALCOHOLEMIA', ordenesFinalizado:[larga], cierresInternosTemporal:[{texto:aviso}]
    }} };
  const original = structuredClone(op);
  for (const observaciones of ['Prueba', 'Prueba\n'+aviso]) {
    const {texto,supabasePayload} = procesarFinalizadoFormulario({
      operativoSeleccionado:op, formulario:{observaciones}
    });
    const titulo = texto.split('\n').find(l=>l.includes('Finaliza '));
    assert.match(titulo,/Alcoholemia.*1002\/26/i);
    assert.doesNotMatch(titulo,/OCV|1001\/26/i);
    assert.equal(texto.split(aviso).length,2);
    assert.equal(supabasePayload.observaciones,'Prueba\n'+aviso);
    assert.deepEqual(supabasePayload.datos.ordenes_origen,[larga]);
    assert.deepEqual(op,original);
  }
});
