# InmoAgente — Especificación v0.1

## Objetivo
App móvil para un agente inmobiliario independiente (primer usuario: RSC Inmobiliaria) que registra pisos, compradores y visitas, y recoge en el móvil la **firma** de la nota de encargo y de la hoja de visita, generando un PDF de cada documento firmado.

## Usuarios
- **Agente** (único usuario en esta versión). Los datos se guardan solo en su dispositivo.
- **Propietario** y **comprador** solo firman en el móvil del agente; no usan la app.

## Historias de usuario y criterios de aceptación

### H1. Datos del agente
Como agente quiero guardar mis datos profesionales para que salgan en los documentos.
- Dado que abro Ajustes, cuando guardo nombre comercial, titular, NIF, dirección, teléfono y email, entonces aparecen en la cabecera de los PDF.
- Dado que faltan nombre comercial o titular, cuando intento crear un documento, entonces la app me avisa y me lleva a Ajustes.

### H2. Alta de un piso
Como agente quiero dar de alta un piso con su propietario y fotos para tenerlo todo junto.
- Dado el formulario de alta, cuando relleno título y dirección (obligatorios) y guardo, entonces el piso aparece en la lista de pisos.
- Puedo indicar tipo, precio, m², habitaciones, baños, descripción y datos del propietario (nombre, DNI/NIE, teléfono, email).
- Puedo añadir fotos desde la cámara o galería; se reducen a un máximo de 1600 px para no llenar el móvil, y puedo borrarlas.
- Un precio o m² negativos o no numéricos se rechazan con un mensaje claro.
- Puedo editar el piso y borrarlo solo tras confirmar.

### H3. Nota de encargo firmada
Como agente quiero que el propietario firme la nota de encargo en mi móvil para tener el encargo por escrito.
- Dado un piso con propietario (nombre y DNI), cuando abro «Nota de encargo», indico precio de salida, honorarios (% o importe fijo, + IVA), exclusiva sí/no y duración en meses, entonces veo el texto del documento con esos datos.
- El propietario firma con el dedo; «Borrar» limpia la firma; no se puede firmar con el lienzo vacío.
- Debe marcarse la casilla de aceptación del tratamiento de datos.
- Al firmar se guarda el documento con fecha y hora, el texto exacto firmado y la imagen de la firma; ya no se puede modificar.
- Puedo descargar o compartir (WhatsApp, correo…) el PDF firmado.

### H4. Compradores
Como agente quiero apuntar compradores y lo que buscan.
- Nombre obligatorio; teléfono, email, DNI/NIE, zonas, habitaciones mínimas, presupuesto máximo y notas opcionales.
- Puedo editar y borrar (con confirmación).

### H5. Hoja de visita firmada
Como agente quiero que el comprador firme que le enseñé el piso para proteger mi comisión.
- Dado un piso y un comprador, cuando creo la visita con fecha y hora, entonces se muestra el texto de la hoja de visita.
- El comprador firma y acepta el tratamiento de datos; se guarda con fecha y hora y no se puede modificar.
- Después puedo apuntar su impresión (nota privada, no sale en el PDF).
- Puedo descargar o compartir el PDF firmado.
- La visita aparece en la ficha del piso y en la del comprador.

### H6. Panel
Como agente quiero ver de un vistazo mi actividad.
- El inicio muestra nº de pisos, compradores, documentos firmados y las próximas visitas.

### H7. Copia de seguridad
Como agente no quiero perder mis datos.
- Puedo exportar todo (incluidas fotos y firmas) a un archivo JSON y volver a importarlo. Importar pide confirmación porque sustituye los datos actuales.

### H8. Contratos (v0.5)
Como agente quiero redactar contratos de alquiler y compraventa y que los firmen todas las partes, en persona o a distancia.
- Tipos: alquiler de vivienda (LAU), de temporada (uso distinto de vivienda, con causa obligatoria), de local, arras penitenciales (art. 1454 CC) y reserva/oferta de compra con depósito.
- Dado un piso y/o un cliente, cuando creo el contrato, entonces se rellenan dirección, propietario (arrendador/vendedor) y cliente (arrendatario/comprador). Puedo añadir más personas por parte (máximo 8 en total).
- Los datos se validan (DNI/NIE/CIF, importes, fechas, garantía ≤ 2 meses en vivienda, arras < precio, causa en temporada).
- El texto se genera al momento con los datos; puedo editarlo, quitar y añadir párrafos. Si lo edito, deja de regenerarse solo (puedo volver a generarlo).
- «Preparar para firmar» congela título, texto, partes y datos del agente con una huella SHA-256. Mientras nadie haya firmado puedo volver a borrador (los enlaces dejan de valer).
- Cada persona firma en el móvil del agente o con su enlace por WhatsApp. La firma que vuelve se guarda solo si su huella coincide con el contrato y la persona enviados; abrir el enlace dos veces no duplica; anular el enlace invalida la firma posterior.
- Cuando han firmado todos, el contrato queda «Firmado». El PDF lleva todas las firmas y el registro (fecha y hora, en persona o a distancia, teléfono del envío, dispositivo, huellas). La app comprueba las huellas al abrirlo.
- Un contrato con firmas no se puede borrar ni cambiar, y el piso que lo tiene tampoco se puede borrar.

### H9. Seguimiento de contactos (v0.6)
- En cada cliente y piso puedo apuntar llamada, WhatsApp, visita, reunión, oferta o nota, con texto y, si quiero, un recordatorio (mañana, en 3 días, en una semana u otro día) y qué hay que hacer.
- Inicio muestra «Para hoy»: recordatorios de hoy y atrasados, con llamar, WhatsApp, «Hecho» y «Mañana».
- Al borrar un cliente o un piso se borra su historial. La copia de seguridad lo incluye.

### H10. Captación por enlace (v0.6)
- En Pisos creo un enlace con mis datos y mi teléfono. El propietario lo abre (sin ver la app del agente), indica venta o alquiler, sus datos y los del inmueble, y acepta el tratamiento de datos.
- Al enviar, se abre WhatsApp con un enlace de vuelta a mi teléfono. Al abrirlo veo la ficha y la doy de alta como piso con su propietario y una nota en el seguimiento. Abrirlo otra vez no lo duplica.

### H11. Valoración por comparables (v0.7)
- Desde un piso abro «Valorar el piso»: elijo venta o alquiler, los metros (se rellenan del piso) y la rebaja por negociar (5 % en venta, 0 % en alquiler por defecto).
- Botones que abren la búsqueda en Idealista, Fotocasa, pisos.com y Habitaclia filtrada por operación, tipo, localidad, habitaciones y metros. Los pisos de mi cartera en la misma localidad con precio y metros se pueden añadir con un toque.
- Cada comparable: origen, precio, metros, habitaciones y si es mejor (−10 %), similar o peor (+10 %).
- Con 3 o más: valor = mediana del €/m² ajustado × metros (redondeado a 1.000 € en venta y 10 € en alquiler); horquilla = mín.–máx. (percentiles 25–75 con 5 o más). Los que se apartan más de un 35 % de la mediana se marcan y no se usan si quedan 3.
- Informe en PDF con el resultado, los comparables y el método, indicando que no es una tasación oficial. Puedo usar el resultado como precio del piso. Se guarda una valoración por piso.
- Fuera de alcance: obtener precios automáticamente de los portales (sin API pública; su API oficial es solo para socios).

### H12. Contrato en PDF ya redactado (v0.8)
Como agente quiero subir un contrato redactado fuera de la app y que lo firmen todas las partes, en persona o a distancia.
- Dado un PDF válido, cuando lo subo, entonces veo nombre, páginas y tamaño, puedo ver sus páginas y el título se propone a partir del nombre del archivo. Un archivo que no es PDF o protegido con contraseña se rechaza con un mensaje claro.
- Cuando lo preparo para firmar, entonces el PDF queda fijado por su huella SHA-256 junto con las partes y su papel (arrendador/arrendatario, vendedor/comprador, propietario/agente o escritos a mano).
- Dado un enlace caducado, cuando el cliente lo abre, entonces no puede firmar y puede pedir otro; la firma en persona sigue disponible.
- Dado un enlace en vigor, cuando el cliente pulsa «No estoy de acuerdo» y escribe el motivo, entonces el agente lo ve y el documento sigue sin firmar.
- Cuando envío un enlace, entonces el PDF se sube cifrado una sola vez; quien firma lo descarga, se comprueba su huella y ve todas las páginas antes de firmar.
- Cuando han firmado todos, entonces la copia del servidor se borra y el PDF firmado contiene las páginas originales y la hoja de firmas con el registro.

## Fuera de alcance (v0.1)
- Sincronización entre dispositivos, cuentas y varios agentes (Supabase, v0.2).
- Coincidencias automáticas piso–comprador, ficha comercial PDF, ofertas y cierre.
- Publicación en portales. Firma electrónica avanzada o cualificada.
- Publicación en App Store / Google Play (después, con Capacitor).

## Requisitos legales
- **RGPD**: datos mínimos; casilla de consentimiento en cada documento firmado; exportar y borrar datos.
- **Firma**: firma electrónica simple (trazo + fecha/hora + texto exacto firmado). Válida como prueba, pero no es firma avanzada.
- **Textos legales**: los textos de nota de encargo y hoja de visita son **borradores** y deben ser revisados por un abogado antes de su uso real. El PDF lo indica mientras no se marque como revisado en Ajustes.
