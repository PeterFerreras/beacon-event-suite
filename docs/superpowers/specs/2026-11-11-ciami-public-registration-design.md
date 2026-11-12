# Formulario público CIAMI

## Propósito

Adaptar el formulario público de inscripción al Congreso Internacional de Actualización Ministerial CIAMI 2026 para que una persona externa entienda el evento y complete sus datos con facilidad. Esta tercera prueba usará la opción 1: una experiencia dividida con el afiche oficial y el formulario. El formulario seguirá obteniendo del evento su nombre, descripción, fechas, lugar, campo de institución, provincias, sectores y cargos.

## Alcance

- Usar un contenedor central y responsivo dividido en un panel visual para el afiche y un panel funcional para el formulario.
- Aplicar la identidad visual del afiche mediante azul profundo, azul luminoso, blanco, amarillo lima y acentos magenta.
- Mostrar el afiche oficial suministrado como pieza visual principal sin recrear su contenido en HTML.
- Mantener en el panel del formulario una cabecera compacta con el nombre dinámico, la descripción configurada, las fechas y el lugar.
- Mantener los logos institucionales existentes y mostrar el logo configurado para el evento cuando esté disponible.
- Añadir una explicación breve debajo de cada campo para indicar qué dato debe introducir el participante y para qué se usará.
- Agrupar visualmente los datos personales, la ubicación y la información ministerial.
- Mejorar los estados de carga, error, campos deshabilitados y confirmación sin cambiar la API ni las reglas de registro.
- Conservar el comportamiento responsivo. Dos columnas en pantallas amplias y una columna en móvil.

## Contenido de ayuda

- Cédula o documento. Documento que el participante presentará al ingresar.
- Nombre completo. Nombre y apellidos como deben aparecer en el registro.
- Teléfono. Número donde la organización puede contactar al participante.
- Correo electrónico. Dirección de contacto del participante.
- Provincia. Provincia donde reside o desarrolla su labor ministerial.
- Sector. Sector correspondiente a la provincia seleccionada.
- Institución. Iglesia o institución a la que pertenece, usando la etiqueta configurada por el evento.
- Cargo. Función que desempeña dentro de su iglesia o institución.

## Dirección visual

La página usará un fondo azul profundo. En escritorio, el contenedor principal se dividirá aproximadamente en 40 % para el afiche y 60 % para el formulario. El panel del afiche tendrá fondo azul, conservará la proporción completa de la imagen y podrá permanecer visible durante el desplazamiento del formulario cuando el alto disponible lo permita. El panel derecho será blanco, más ancho y orientado a la lectura y captura de datos.

En móvil, el afiche completo aparecerá primero como una pieza plegable o compacta, seguido por el formulario en una sola columna. El formulario no repetirá todo el contenido promocional del afiche: solo mostrará la información dinámica necesaria para confirmar el evento. Los controles mantendrán la identidad CIAMI mediante azul, amarillo lima y magenta, sin sacrificar contraste.

## Enfoques considerados

- Experiencia dividida con afiche y formulario. Seleccionada para esta tercera prueba porque ofrece la presencia visual más fuerte y permite comparar el registro directamente con la pieza oficial.
- Encabezado promocional y formulario ancho. Fue la segunda implementación; mejora la jerarquía sin depender de una imagen, pero tiene menos fidelidad directa al afiche.
- Formulario temático compacto. Fue la primera implementación y se conserva como referencia; ofrece menos impacto promocional, pero mayor compactación vertical.

## Límites

Esta iteración no incorpora nuevas columnas de configuración, nuevos endpoints ni un editor de temas. La identidad CIAMI se aplicará al formulario público actual. La arquitectura conservará los datos dinámicos del evento para que una siguiente iteración pueda convertir el tema en configuración general.

## Verificación

La implementación se comprobará en escritorio y móvil. Se verificará la lectura del contenido, el orden de tabulación, las relaciones entre etiquetas y ayudas, la selección dependiente de provincia y sector, el envío del formulario y la pantalla final con el QR.
