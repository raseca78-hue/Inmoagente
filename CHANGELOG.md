# Cambios

## Webs (servidor), 30 de diciembre de 2026
- RSC Inmobiliaria tiene portada propia (`webs/rsc.ts` y `webs/publico/estatico/rsc`): buscador, galería, valorador, zonas y preguntas. Los pisos y los datos siguen llegando de la app. Las demás webs no cambian.

## 1.6.0 — sin publicar · Mi web
- **Web propia** (Ajustes › Mi web): portada con los pisos, filtros, página de cada piso con galería y WhatsApp, enlace para propietarios, aviso legal y privacidad. Se eligen dirección, textos y color; sale el logo de Ajustes. Va incluida en Pro (o en una agencia).
- **Publicar en mi web** en cada piso: título, certificado energético y estado (disponible, reservado, vendido o alquilado), con vista de cómo sale. Avisa si el título o la descripción dicen la calle o el teléfono del propietario.
- **Se actualiza sola**: cambiar precio, fotos o textos en la app cambia la web. Sin conexión, se manda al volver.
- Enlace de cada piso para copiar o mandar por WhatsApp, con foto y precio en la vista previa. Sigue valiendo si cambia el título.
- Nunca salen la dirección, la referencia catastral ni los datos del propietario.
- Solo el móvil que crea la web puede cambiarla. En una agencia, los demás ven y copian los enlaces.
- «Borrar todo» quita también la web de internet. Restaurar una copia antigua no pierde la web.
- Servidor nuevo y separado de la app (`webs/`, `wrangler.webs.toml`).
- **Preparar respuesta** (en «Para hoy» y en la ficha del cliente, con Pro): la IA lee los datos del piso y lo que pregunta el cliente y deja la respuesta escrita en su idioma. El agente la revisa y la envía por WhatsApp o la copia. La app quita antes nombres, teléfonos, emails, DNI y dirección, y enseña lo que se manda. El servicio de IA se puede cambiar sin tocar la app (`worker/ia.ts`).
- **Dos direcciones para el servidor**: si la operadora corta Cloudflare (días de fútbol), la app usa sola un puente en Netlify (`puente/`). Ninguna petición se queda colgada: avisa en segundos y «Preparar respuesta» se puede cancelar. Los enlaces a clientes salen con la dirección del puente.
- **Importar consultas** (Clientes): entiende los correos de Idealista tal como llegan, sin etiquetas, y varios pegados seguidos. Reconoce el piso por el código o la referencia del anuncio, no duplica clientes (mismo teléfono o email), apunta el mensaje en el seguimiento del cliente y del piso, y lo pone en «Para hoy» con WhatsApp preparado. Teléfonos extranjeros con su prefijo.

## 1.5.0 — 21/12/2026 · Modo equipo
- **Agencia compartida** (Ajustes › Equipo): el director crea la agencia e invita a su equipo con un enlace de un solo uso que caduca a los 7 días. Todos ven y cambian los mismos pisos, fotos, clientes, agenda, seguimientos, valoraciones, contratos y documentos. Hasta 25 personas.
- **Cifrado de extremo a extremo**: los datos, las fotos, los PDF y hasta los nombres de la agencia y de las personas se cifran en el móvil con una clave que solo tienen los móviles de la agencia. El servidor no puede leer nada.
- Sincroniza sola al abrir la app, unos segundos después de cada cambio y cada minuto; funciona sin conexión y envía lo pendiente al volver la cobertura. Si dos personas cambian lo mismo a la vez, se queda el último cambio.
- Papeles: director (invita, quita, cambia papeles y puede borrar la agencia) y agente. La agencia siempre tiene al menos un director.
- Al entrar se eligen juntar los datos del móvil con los de la agencia o empezar con los de la agencia. Al salir (o si te quitan) se elige conservar o borrar del móvil los datos de la agencia.
- En una agencia no hay límites de la versión gratis; para crearla hace falta InmoAgente Pro.
- Los datos de agente, la firma y el logo siguen siendo de cada móvil. Borrar todo saca antes al móvil de la agencia, y restaurar una copia no se permite dentro de una agencia, para no cambiar los datos del equipo.
- Política de privacidad actualizada.

## 1.4.0 — 19/12/2026 · App de Android e importar de portales
- **Importar de Idealista o Fotocasa** (Pisos): se pega el anuncio copiado del portal, o se abre un archivo con varios pisos, y la app saca tipo, operación, precio, metros, habitaciones, baños, dirección, descripción, referencia y enlace. Avisa de los pisos que ya tienes y respeta el límite de la versión gratis.
- **Fotos de tus anuncios**: si el paquete trae las fotos de tus anuncios, la app las descarga y las guarda en cada piso. A un piso que ya tenías sin fotos se le pueden añadir solo las fotos.
- Marca **«Para captar»** para los pisos de particulares que todavía no son de tu cartera. Sale en la lista y en la ficha, y se quita al editar el piso.
- La ficha del piso guarda el enlace del anuncio («Ver el anuncio en Idealista») y la referencia en el portal.
- **App de Android** (Android 8 o posterior) con el mismo código: fotos, escáner, dictado, avisos, compartir PDF, copias de seguridad y enlaces `inmoagente://`. Icono y pantalla de inicio propios.
- En Android todavía no se vende Pro: funciona como la versión gratis hasta que se publique en Google Play con su sistema de pagos.
- Face ID, el escáner de Apple y las compras siguen siendo solo del iPhone; en Android se usa el escáner de la app.
- Comprobación automática: GitHub compila el APK, lo abre en un emulador y recorre alta de piso, subir un contrato y Ajustes.

## 1.3.0 — 18/12/2026 · Preparada para la App Store
- **InmoAgente Pro** (suscripción de Apple, mensual o anual): pisos y documentos sin límite. Gratis: 2 pisos y 3 documentos para firmar. Lo ya guardado se ve siempre, y subir documentos ya firmados no cuenta.
- El límite se mira antes de empezar: nadie pierde lo que ya ha rellenado. Un contrato que no cabe queda como borrador.
- Ajustes: suscripción, **restaurar compras**, gestionar la suscripción, ayuda, política de privacidad y condiciones.
- Páginas públicas `/privacidad` y `/soporte`, que exige Apple.
- Manifiesto de privacidad de iOS. La app necesita iOS 17 o posterior.
- En la web no se vende nada: se usa con los límites de la versión gratis. Quien firma desde un enlace no tiene límite.

## 1.2.0 — 17/12/2026 · Subir documentos ya firmados
- **Subir documento ya firmado** (Inicio, Contratos, pisos y clientes): se elige un PDF o se escanea el papel, y la app lee qué es, quién lo firma, cuándo y de qué piso. Propone dónde guardarlo y, si faltan, da de alta el piso y el cliente. Todo se puede corregir antes de guardar.
- Los contratos salen en Contratos, en su piso y en la ficha del cliente. Una nota de encargo subida cuenta como encargo del piso y avisa cuando vence. La nota simple, el IBI y demás van a la documentación del piso.
- La lectura se hace en el móvil: el PDF no se envía a ningún sitio. Un escaneo sin texto se rellena a mano.
- El mismo archivo no se guarda dos veces, y los documentos subidos van en la copia de seguridad.

## 1.1.0 — 17/12/2026 · Responder a una firma y escáner de documentos
- **«No estoy de acuerdo»**: quien recibe un contrato o una nota de encargo puede no firmar y decir qué cambiaría. El motivo llega solo a la app, como una firma. Si cambia de opinión, firma con el mismo enlace.
- **Los enlaces caducan**: 15 días por defecto; en Ajustes se elige 7, 15, 30 o 60. Caducado, no se puede firmar y el cliente te pide otro con un botón. Una firma hecha fuera de plazo no se guarda. Los enlaces enviados antes de esta versión no caducan.
- **Recordar**: a los 3 días sin firmar, la app lo marca y prepara el mensaje de WhatsApp. En el iPhone, además, avisa a las 10:00.
- **Escáner**: encuentra la hoja en la foto, la recorta, la pone recta y quita las sombras. Las esquinas se corrigen con el dedo, con lupa. Sirve para contratos en papel y para la documentación del piso (varias hojas en un PDF). En el iPhone se abre el escáner de Apple.
- El escáner de la web es código propio, sin bibliotecas: todo pasa en el móvil.
- Servidor: el buzón de firmas pasa a un almacén que da siempre el último dato. Con el anterior, una firma podía tardar un minuto en verse (detectado al probar lo publicado en Cloudflare).

## 1.0.0 — 17/12/2026 · App de iPhone y firma a distancia propia
- **App de iPhone** (Capacitor), uniendo la versión del Mac del 2/12 con la web 0.10. Los datos de las dos se conservan al actualizar.
- **La firma a distancia es de InmoAgente**: ya no hace falta PresuFirma ni pegar ninguna clave. El servidor propio (`worker/`) solo guarda datos cifrados que no puede leer.
- **La firma llega sola**: cuando el cliente firma, la app la recoge al abrirla, al volver a ella y cada minuto, la comprueba y avisa. WhatsApp queda de reserva si no hay conexión.
- En el iPhone: **Face ID** al abrir (en Ajustes), **avisos** de citas, recordatorios y encargos que vencen, dictado con el reconocimiento de iOS y enlaces que se abren en la app.
- **Venta o alquiler** en pisos y clientes, con fianza, amueblado y disponibilidad; nota de encargo y hoja de visita de alquiler; referencia catastral y enlaces al Catastro y al Registro; importar consultas de portales; agenda por meses. (Venía de la versión del Mac.)
- Los contratos en PDF ya enviados con PresuFirma se siguen pudiendo firmar.
- Base de datos v9 con migración automática.

## 0.10.0 — 17/12/2026 · Agenda, logo, dictado y copia de seguridad
- **Agenda** (pestaña nueva): citas de visita, captación, firma, llamada u otras, con piso, cliente, lugar y duración. Semana con los días ocupados, próximas y pasadas, y los recordatorios del seguimiento. Avisa si dos citas se pisan.
- En cada cita: confirmar por **WhatsApp** con el mensaje ya escrito (la dirección solo si tú quieres), llamar, cómo llegar, **añadirla al calendario del móvil** (avisa una hora antes) y pasar a la hoja de visita.
- **Tu logo** en los PDF: documentos, contratos, fichas y valoraciones. Se elige en Ajustes. Es solo presentación: no cambia lo firmado ni su huella.
- **Dictar** en notas, descripciones y seguimiento. Si el móvil no lo permite, la app lo explica.
- **Aviso de copia de seguridad** en Inicio: enseguida si hay firmas sin copiar, o a los 7 días si hay otros cambios.
- La copia incluye ahora las **notas de encargo pendientes de firma** y la agenda: si restauras en otro móvil, la firma que llegue después se guarda. Las copias antiguas se siguen pudiendo restaurar.
- **Corregido**: la casilla «textos revisados» quitaba también el aviso de borrador de los contratos. Ahora los contratos tienen la suya.
- Ajustes pasa a la rueda de arriba a la derecha, en Inicio. La versión que se enseña es siempre la real.
- Base de datos v8 con migración automática.

## 0.9.0 — 10/12/2026 · Contratos en papel con fotos
- En **Contrato en PDF ya redactado** ahora también puedes **hacer fotos de cada hoja** de un contrato en papel (o elegirlas de la galería). Se ven en orden, puedes añadir más o quitar alguna, y con un botón se **unen en un PDF** (una hoja por página, en A4 vertical o apaisado según la foto). Ese PDF se firma igual que cualquier otro: en tu móvil o por enlace de WhatsApp.
- Las fotos se enderezan solas y se reducen para que el PDF no pese demasiado. Hasta 30 hojas por contrato.

## 0.8.0 — 10/12/2026 · Contratos en PDF ya redactados
- Nuevo tipo **Contrato en PDF ya redactado**: subes un contrato hecho fuera de la app (Word, Google Docs…, exportado a PDF), indicas quién firma (arrendador y arrendatario, vendedor y comprador, propietario y agente u otros) y lo firman todas las partes, **en tu móvil o con su propio enlace por WhatsApp**.
- El PDF queda fijado por su **huella SHA-256**: la hoja de firmas la recoge y cada firma se comprueba contra ella.
- Para firmar a distancia, el PDF se sube **cifrado** (AES-256) al servidor de PDF de PresuFirma y solo puede abrirlo quien tiene el enlace; quien firma ve todas las páginas en su móvil. Al firmar todos, la copia del servidor se borra. Hace falta pegar en Ajustes la clave de PresuFirma.
- **PDF firmado** = las páginas originales sin tocar + la hoja de firmas con el registro de firma.
- Base de datos v7; la copia de seguridad incluye los PDF.

## 0.7.0 — 09/12/2026 · Valoración por comparables
- **Valorar el piso** (en cada piso): venta o alquiler. Botones que abren la búsqueda en Idealista, Fotocasa, pisos.com y Habitaclia ya filtrada por operación, tipo, localidad, habitaciones y metros, y botón para añadir pisos parecidos de tu propia cartera.
- Metes de 3 a 6 comparables (precio, metros y si son mejores, similares o peores) y la app calcula el precio o la renta recomendada: mediana del €/m² ajustado, con rebaja por negociación y horquilla. Avisa de los comparables muy distintos y no los usa.
- **Informe en PDF** para enseñar al propietario, y botón para usar el resultado como precio del piso.
- Base de datos v6; la copia de seguridad incluye las valoraciones.

## 0.6.0 — 09/12/2026 · Captación y seguimiento
- **Enlace para propietarios** (en Pisos): lo compartes por WhatsApp, redes o tu web. El propietario rellena los datos de su piso (venta o alquiler) y te llegan por WhatsApp; con un toque das de alta el piso, sin repetirlo si abres el enlace dos veces.
- **Seguimiento** en cada cliente y cada piso: llamadas, WhatsApp, visitas, reuniones, ofertas y notas, con recordatorio para volver a contactar.
- **Para hoy** en Inicio: a quién llamar hoy (y lo atrasado), con botones de llamar, WhatsApp, hecho y pasar a mañana.
- Base de datos v5 con migración automática; la copia de seguridad incluye el seguimiento.


## 0.5.0 — 09/12/2026 · Contratos
- Nueva pestaña **Contratos**: alquiler de vivienda, de temporada y de local, arras penitenciales y reserva/oferta de compra.
- Se **rellenan solos** con el piso, su propietario, el cliente y las condiciones (renta, fianza, IRAV, precio, arras, fechas…). El texto se ve al momento y **se puede retocar** cláusula a cláusula.
- Varias personas por parte (dos compradores, dos inquilinos…).
- **Preparar para firmar** congela el texto con su huella SHA-256. Cada persona firma **en tu móvil o con su propio enlace por WhatsApp**; su firma vuelve por WhatsApp y la app comprueba que es exactamente el contrato enviado.
- **PDF** con todas las firmas y el registro de firma (fecha, hora, dispositivo, teléfono del envío y huellas). Quien firma a distancia puede descargar su copia.
- Mientras nadie haya firmado, el contrato puede volver a borrador. Los contratos con firmas no se borran.
- Los contratos de cada piso y de cada cliente aparecen en su ficha; los que esperan firmas, en Inicio.
- «Compradores» pasa a llamarse **Clientes** (también inquilinos).
- Base de datos v4 con migración automática; la copia de seguridad incluye los contratos.

## 0.4.0 — 30/11/2026
- **Coincidencias piso–comprador**: cada piso muestra qué compradores encajan (zona, habitaciones y presupuesto, con hasta un 10 % de margen) y cada comprador qué pisos le encajan. Avisa de los que ya lo han visitado.
- **Ofrecer por WhatsApp** con el mensaje ya escrito.
- Aviso en Inicio cuando un piso encaja con compradores que aún no lo han visto.
- **Ficha comercial en PDF** para compradores: fotos, precio, características, descripción y tus datos. Por defecto sin la dirección exacta.
- Firma a distancia: el registro de firma guarda **a qué teléfono y cuándo se envió el enlace**, y entra en la huella del documento (las huellas de documentos anteriores no cambian).

## 0.3.0 — 30/11/2026
- **Firma a distancia por WhatsApp**: la nota de encargo se puede enviar al propietario con un enlace. La lee y firma en su móvil, y devuelve la firma con otro enlace que la guarda en la app del agente. Sin servidor: los datos van dentro del enlace.
- La app comprueba que el texto firmado es exactamente el enviado (huella SHA-256) y no guarda la misma firma dos veces.
- En Inicio: «Esperando firma» (reenviar o anular) y «Recibir firma» para pegar un enlace.
- El PDF indica cuando la firma se hizo a distancia. El propietario puede descargar su copia.
- **Honorarios**: en la nota de encargo y en la hoja de visita se cobran en el momento de la firma de la compraventa. Se quita la referencia al contrato de arras.
- Base de datos v3 con migración automática.

## 0.2.0 — 28/11/2026
- **Documentación del piso**: adjuntar nota simple, certificado energético, IBI, escritura, recibos de comunidad, planos y más, en PDF o foto (también con la cámara).
- Lista de documentos imprescindibles con «Tengo» / «Falta».
- Ver, enviar (WhatsApp, correo…) y borrar cada documento.
- Los documentos entran en la copia de seguridad. Las copias de la 0.1 se siguen pudiendo restaurar.
- Base de datos v2 con migración automática: no se pierde nada de la 0.1.

## 0.1.0 — 28/11/2026
Primera versión.
- Datos del agente y firma del agente guardada.
- Pisos con propietario y fotos.
- Nota de encargo firmada en pantalla (exclusiva, duración, honorarios % o fijo).
- Compradores.
- Hoja de visita firmada en pantalla, con nota privada posterior.
- PDF con firmas, registro de firma y huella SHA-256; comprobación de integridad en la app.
- Panel con próximas visitas, últimos documentos y encargos que vencen.
- Copia de seguridad (exportar/importar) y borrado total.
- Funciona sin conexión e instalable como app (PWA).
