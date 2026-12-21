import test from "node:test";
import assert from "node:assert/strict";
import {
  leerOperativosSelector,
  precargarOperativosSelector,
  invalidarLecturaSelectorOperativos
} from "../api/operativos-selector-api.js";
import { configurarModoEnsayo } from "../backend/infraestructura/ensayo/modo-ensayo.js";

const fecha = "2026-12-21";
const ahora = new Date(2026, 11, 21, 16, 0);
const programado = (key, datos = {}) => ({
  operativo_key: key, guardia_fecha: fecha, fecha_operativo: fecha,
  hora_desde: "16:00", hora_hasta: "18:00", lugar: key, tipo: "OCV",
  activo: true, sin_efecto: false, ...datos
});
const estado = (key, datos = {}) => ({
  operativo_key: key, guardia_fecha: fecha, hora_inicio: "16:00",
  hora_fin: "18:00", lugar: key, tipo_operativo: "OCV",
  estado: "EN_CURSO", ...datos
});
const tick = () => new Promise(resolve => setImmediate(resolve));
const respuesta = data => ({ ok: true, json: async () => data });

async function simular(t, funcion) {
  const realFetch = globalThis.fetch;
  const consultas = [];
  let programados = [programado("pendiente"), programado("iniciado"), programado("suspendido", {sin_efecto:true}), programado("terminado")];
  let estados = [estado("iniciado"), estado("terminado", {estado:"FINALIZADO", finalizado_evento_id:"fin"})];
  globalThis.fetch = url => {
    const u = new URL(url);
    const esProgramado = u.pathname.endsWith("programados_v2");
    const ultima = u.searchParams.has("limit");
    const rows = esProgramado ? programados.filter(r => !u.searchParams.has("sin_efecto") || r.sin_efecto === false)
      : ultima ? [estado("procedimiento-anterior", {estado:"EN_PROCEDIMIENTO", guardia_fecha:"2026-12-19"})]
      : estados;
    let resolve, reject;
    const espera = new Promise((r,j) => { resolve=r; reject=j; });
    consultas.push({u, resolver: () => resolve(respuesta(rows)), rechazar: reject,
      tipo: esProgramado ? "programados" : ultima ? "ultimos" : "estados"});
    return espera;
  };
  invalidarLecturaSelectorOperativos();
  try {
    await funcion({
      consultas,
      resolverTodas: () => consultas.forEach(c => c.resolver()),
      cambiarEstados: v => { estados = v; },
      cambiarProgramados: v => { programados = v; }
    });
  } finally {
    globalThis.fetch = realFetch;
    invalidarLecturaSelectorOperativos();
    configurarModoEnsayo(false);
  }
}

test("precarga en paralelo y una sola lectura de estados para INICIO, FINALIZADO y RELEVO", async t => {
  await simular(t, async ({consultas, resolverTodas}) => {
    const opciones = {guardiaFecha: fecha, ahora};
    const precarga = precargarOperativosSelector(opciones);
    const inicio = leerOperativosSelector("INICIA", opciones);
    const finaliza = leerOperativosSelector("FINALIZA", opciones);
    const relevo = leerOperativosSelector("MOVIMIENTOS", opciones);
    assert.equal(consultas.length, 4, "dos programaciones con filtros distintos, estados compartidos y procedimientos");
    assert.equal(consultas.filter(c => c.tipo === "estados").length, 1);
    assert.equal(consultas.filter(c => c.tipo === "ultimos").length, 1, "procedimientos se solicitan sin esperar estados");
    // El selector pendiente debe estar disponible aunque procedimientos tarde.
    consultas.filter(c => c.tipo !== "ultimos").forEach(c => c.resolver());
    assert.deepEqual((await inicio).map(o=>o.operativo_key), ["pendiente"]);
    assert.deepEqual((await relevo).map(o=>o.operativo_key), ["iniciado"]);
    resolverTodas();
    assert.deepEqual((await finaliza).map(o=>o.operativo_key), ["iniciado","procedimiento-anterior"]);
    await precarga;
    assert.equal(consultas.length, 4);
    const presencia = await leerOperativosSelector("PRESENCIA_ACTIVA", opciones);
    assert.deepEqual(presencia.map(o=>o.operativo_key), ["iniciado"]);
    assert.equal(consultas.length, 4);
  });
});

test("un cambio Realtime o envío invalida la tanda y excluye el operativo recién iniciado", async t => {
  await simular(t, async ({consultas, resolverTodas, cambiarEstados}) => {
    const opciones = {guardiaFecha: fecha, ahora};
    const primera = leerOperativosSelector("INICIA", opciones);
    resolverTodas();
    assert.equal((await primera).length, 1);
    cambiarEstados([estado("pendiente"), estado("iniciado"), estado("terminado", {estado:"FINALIZADO"})]);
    invalidarLecturaSelectorOperativos();
    const segunda = leerOperativosSelector("INICIA", opciones);
    assert.equal(consultas.length, 4);
    resolverTodas();
    assert.equal((await segunda).length, 0);
  });
});

test("la tanda vence a los 10 segundos y no se comparte entre guardias", async t => {
  await simular(t, async ({consultas, resolverTodas}) => {
    const primera = leerOperativosSelector("INICIA", {ahora, guardiaFecha:fecha});
    resolverTodas(); await primera;
    const segunda = leerOperativosSelector("INICIA", {ahora: new Date(+ahora+10000), guardiaFecha:fecha});
    assert.equal(consultas.length, 4);
    resolverTodas(); await segunda;
    const tercera = leerOperativosSelector("INICIA", {ahora: new Date(+ahora+10001), guardiaFecha:"2026-12-22"});
    assert.equal(consultas.length, 6);
    assert.ok(consultas.slice(4).every(c => c.u.searchParams.get("guardia_fecha") === "eq.2026-12-22"));
    resolverTodas(); await tercera;
  });
});

test("la tolerancia de guardia anterior se consulta en paralelo y termina al mediodía", async t => {
  await simular(t, async ({consultas, resolverTodas}) => {
    const antes = new Date(2026,11,21,11,59,59);
    const primero = leerOperativosSelector("FINALIZA", {ahora:antes,guardiaFecha:fecha});
    assert.equal(consultas.length, 5);
    assert.equal(consultas.filter(c=>c.u.searchParams.get("guardia_fecha")==="eq.2026-12-20").length,2);
    resolverTodas(); await primero;
    const segundo = leerOperativosSelector("FINALIZA", {ahora:new Date(+antes+1000),guardiaFecha:fecha});
    assert.equal(consultas.length, 8);
    assert.equal(consultas.slice(5).filter(c=>c.u.searchParams.get("guardia_fecha")==="eq.2026-12-20").length,0);
    resolverTodas(); await segundo;
  });
});

test("las peticiones fallidas se reintentan y el modo ensayo no consulta producción", async t => {
  await simular(t, async ({consultas, resolverTodas}) => {
    const opciones = {guardiaFecha:fecha, ahora};
    const primera=leerOperativosSelector("INICIA", opciones);
    consultas.find(c=>c.tipo==="programados").rechazar(new Error("red simulada"));
    consultas.find(c=>c.tipo==="estados").resolver();
    await primera;
    await tick();
    const segunda=leerOperativosSelector("INICIA", opciones);
    assert.equal(consultas.length,3,"se reintenta solamente la consulta fallida");
    resolverTodas(); assert.deepEqual((await segunda).map(o=>o.operativo_key),["pendiente"]);
    await precargarOperativosSelector({...opciones, ensayo:true});
    configurarModoEnsayo(true);
    await leerOperativosSelector("INICIA", opciones);
    assert.equal(consultas.length,3);
  });
});
