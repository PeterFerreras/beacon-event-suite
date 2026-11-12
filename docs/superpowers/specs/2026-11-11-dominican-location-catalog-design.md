# Catálogo territorial fijo de República Dominicana

## Propósito

Sustituir los campos libres de ubicación por dos listas dependientes y nacionales en el formulario público: `Provincia` y `Municipio o distrito municipal`. El participante seleccionará primero la provincia y luego una demarcación válida dentro de ella.

## Fuente

El catálogo se basará en la publicación oficial **División Territorial 2021** de la Oficina Nacional de Estadística (ONE), que relaciona las provincias con sus municipios y distritos municipales: https://www.one.gob.do/publicaciones/2021/division-territorial-2021/

## Comportamiento

- `Provincia` mostrará el Distrito Nacional y las 31 provincias en orden alfabético.
- `Municipio o distrito municipal` permanecerá deshabilitado hasta seleccionar una provincia.
- Al cambiar la provincia, la segunda selección se limpiará automáticamente.
- El segundo campo mostrará juntos los municipios y distritos municipales oficiales correspondientes a la provincia seleccionada.
- Ambos campos seguirán siendo obligatorios y conservarán sus textos de ayuda accesibles.
- El servidor validará ambos valores contra el mismo catálogo fijo para evitar ubicaciones inventadas o combinaciones inválidas.

## Arquitectura

El catálogo vivirá como un módulo compartido de datos dentro del proyecto. El frontend lo usará para construir los dropdowns y el backend tendrá una representación equivalente para validar los envíos. No dependerá de Internet durante el registro ni se almacenará por evento.

La configuración administrativa dejará claro que la ubicación usa el catálogo nacional y no permitirá editar provincias o demarcaciones. La propiedad heredada `ubicaciones` se mantendrá vacía en el contrato para conservar compatibilidad con los eventos existentes.

## Alternativas consideradas

- Catálogo completo de barrios y sectores: descartado por su tamaño, nombres repetidos y mayor frecuencia de cambios.
- Lista configurable por evento: descartada porque el usuario eligió un catálogo nacional fijo.
- Provincia con municipio o distrito municipal: seleccionada por corresponder a la división territorial oficial y mantener un formulario manejable.

## Límites

- No se incluirán barrios, sub-barrios, secciones ni parajes.
- No se añadirá una API externa ni una migración de base de datos.
- El diseño CIAMI, el resto de los campos, la inscripción, la idempotencia y el QR no cambiarán.

## Verificación

Se comprobarán el listado completo de provincias, el filtrado dependiente, la limpieza al cambiar provincia, el estado deshabilitado inicial, el rechazo del servidor a combinaciones inválidas y los builds general y MonsterASP.
