# Regla permanente: formatos institucionales de Informes GP

El propietario ha establecido que ninguna actualización de interfaz, dashboard, persistencia, sincronización, cálculo de recursos o infraestructura autoriza cambiar el texto de los informes. No reformatear, mejorar la redacción, renombrar títulos, cambiar mayúsculas, signos, abreviaturas, saltos, orden ni encabezados por iniciativa propia.

El texto completo que se envía por WhatsApp y se registra es un contrato. Sólo puede cambiar cuando el propietario solicita expresamente modificar ese formato particular. El permiso para trabajar en un informe no equivale a permiso para modificar su salida.

- Mantener los modelos de salida independientes de UI y lógica interna.
- Toda modificación de formato requiere en el PR `FORMATOS_AUTORIZADOS: <tipo concreto>` y `MOTIVO_CAMBIO_FORMATO: <solicitud expresa del propietario>`. No usar «todos». No declarar un permiso que el propietario no haya concedido.
- `INFORMES_AUTORIZADOS` controla alcance del código y **no** autoriza cambios de texto.
- Los cambios de salida de otros tipos siguen bloqueados aunque uno esté autorizado.
- Comparar las salidas completas del mismo corpus de casos con la revisión base, además de ejecutar `npm run check:todo`. No regenerar expectativas para hacer pasar una regresión. No eliminar casos.
- No fusionar ni publicar si falla el blindaje. No desactivar las comprobaciones. Cambios al propio blindaje requieren autorización expresa separada (`BLINDAJE_AUTORIZADO: <motivo>`).
- Si se detecta una regresión no solicitada, preservar el formato previo, corregir la lógica y repetir las pruebas.
- La autorización de una modificación puntual no es autorización permanente para cambios futuros.

Tipos: inicio, finalizado, presencia-activa, acople, relevo, retiro, intercambio-moviles, intercambio-elementos, procedimiento, control-superior, alcoholemia-positiva, decreto-460-22, control-armas, retencion-licencia, requisa-vehicular.

Regla establecida el 30/11/2026.

## Control obligatorio de integración (todos los agentes, incluido OpenCode)

- Antes de editar, leer el contrato de salida y las pruebas existentes; modificar únicamente el aspecto autorizado. En WhatsApp los asteriscos de apertura/cierre son delimitadores, no parte del rótulo. Para O.OP 2288/26 reemplazar sólo la palabra de inicio/finalización por RELEVO y conservar el resto del mensaje, sin tocar persistencia ni estados.
- Para este caso ejecutar `node --test tests/whatsapp-relevo-2288.test.mjs` antes de preparar el PR. Para cualquier corrección ejecutar además `npm run check:todo` sobre la revisión candidata; si no hay entorno local disponible, dejarlo expresamente indicado y esperar el CI completo. No considerar la tarea aprobada por un resultado parcial.
- Verificar el diff y las autorizaciones del PR antes de enviar la revisión; si falla un check, consultar el log y corregir la causa en la rama del PR, conservando los casos y expectativas que protegen formatos no autorizados. No modificar pruebas, contratos, workflows o protecciones únicamente para obtener verde.
- `mergeable` significa que no hay conflictos de fusión, no que el PR esté aprobado. Verificar el último SHA del PR, todos los pasos de `regression` aprobados (incluidos alcance y formatos), ausencia de Checks pendientes y la revisión requerida por GitHub. Si falta una revisión, solicitarla al responsable autorizado; no autoaprobar ni usar `--admin`, `--force`, push directo a `main` o desactivar protecciones para eludirla.
- Informar commit, resultados reales y estado de integración/publicación. Sólo publicar con autorización del propietario; no anunciar cambios en producción mientras el PR siga abierto.
