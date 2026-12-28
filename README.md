# InmoAgente

App para el agente inmobiliario independiente: pisos con fotos, compradores, **nota de encargo** y **hoja de visita** firmadas con el dedo en el móvil, y PDF de cada documento listo para enviar por WhatsApp o correo.

Versión 1.6. Primer usuario: RSC Inmobiliaria.

## Qué hace
- **Pisos**: alta con datos, propietario y fotos (se reducen a 1600 px para no llenar el móvil).
- **Documentación del piso**: nota simple, certificado energético, IBI, escritura… en PDF o foto, con lista de lo que falta.
- **Nota de encargo**: precio de salida, honorarios (% o fijo, + IVA), exclusiva y duración. El propietario lee el texto, acepta la protección de datos y firma. Si tienes tu firma guardada, sale también la del agente.
- **Firma a distancia**: si no estás con el propietario, envíale la nota de encargo por WhatsApp. La firma en su móvil y te la devuelve con un enlace que la guarda en tu app.
- **Compradores**: qué buscan (zonas, habitaciones, presupuesto).
- **Coincidencias**: qué compradores encajan con cada piso y al revés, con botón para ofrecerlo por WhatsApp.
- **Ficha comercial en PDF** con fotos y precio para mandar a compradores (sin dirección exacta si quieres).
- **Hoja de visita**: el comprador firma que le enseñaste el piso, con plazo de intervención y, si quieres, tus honorarios como comprador. Puedes apuntar después su impresión (nota privada).
- **PDF** con cabecera del agente, texto firmado, firmas y un **registro de firma**: fecha y hora, dispositivo e **huella SHA-256**.
- **Integridad**: la app comprueba la huella cada vez que abres un documento y avisa si alguien lo ha alterado.
- **Contratos en PDF** (v0.8): sube un contrato ya redactado en PDF y mándalo a firmar a todas las partes (en tu móvil o por enlace). El PDF viaja cifrado por el servidor de InmoAgente, sin configurar nada.
- **Contratos** (v0.5): alquiler de vivienda, temporada y local, arras penitenciales y reserva/oferta de compra. Se rellenan con los datos del piso y de las partes, el texto se puede retocar y cada persona firma en tu móvil o con su propio enlace por WhatsApp. PDF con todas las firmas y el registro.
- **Enlace para propietarios** (v0.6): el propietario te manda los datos de su piso desde su móvil y lo das de alta con un toque.
- **Seguimiento** (v0.6): historial de llamadas, visitas y ofertas de cada cliente y piso, con recordatorios y lista «Para hoy» en Inicio.
- **Valoración por comparables** (v0.7): búsqueda filtrada en los portales, cálculo del precio o la renta con los comparables que elijas e informe en PDF para el propietario. Es orientativa, no una tasación oficial.
- **Agenda** (v0.10): citas con aviso de solapes, confirmación por WhatsApp y archivo para el calendario del móvil.
- **Logo propio** en los PDF y **dictado por voz** en las notas (v0.10).
- **Mi web** (v1.6): página pública con los pisos que elijas y un enlace para cada uno. Se actualiza sola al cambiar el piso en la app.
- **Panel**: totales, próximas visitas, últimos documentos y **encargos que vencen** en 30 días.
- **Copia de seguridad**: exportar e importar todo (fotos, firmas y notas pendientes incluidas) en un archivo, con aviso en Inicio cuando falta.
- Funciona **sin conexión** y se instala en el iPhone («Compartir › Añadir a pantalla de inicio»).

## Importante
- Los textos de los documentos son **borradores**. Que los revise un abogado antes de usarlos con clientes. Mientras no marques «textos revisados» en Ajustes (una casilla para encargo y visita, otra para contratos), el PDF lo indica.
- La firma es **firma electrónica simple** (trazo + fecha y hora + texto exacto + huella). Sirve como prueba, pero no es firma avanzada ni cualificada.
- Los datos están **solo en el móvil**. Haz copias de seguridad a menudo. El archivo va sin cifrar y lleva datos personales: no lo compartas.
- El dictado lo hace el reconocimiento de voz del navegador, que puede enviar el audio a Apple o Google.

## Arrancar en tu Mac (VS Code)
```bash
npm install
npm run dev        # abre http://localhost:5173
```

## Comprobar que todo funciona
```bash
npm run check      # linter + 162 pruebas unitarias + 22 recorridos E2E en móvil
```
Las capturas de pantalla de las pruebas quedan en `capturas/`.

## App de iPhone
Hace falta Node 24 o posterior, Xcode para iPhone y el SDK de Android (o Android Studio) para Android. Funciona en iOS 17 o posterior y en Android 8 o posterior.

Android: `npm run android` y después `cd android && ./gradlew assembleDebug` (APK de pruebas en `android/app/build/outputs/apk/debug/`).

Instalada desde Xcode, Pro está abierto. Para ver la app como un usuario gratis y probar la compra sin pagar: Ajustes › InmoAgente Pro › «Probar como usuario gratis». Los precios de prueba están en `ios/App/InmoAgente.storekit`.
```bash
npm ci
npm run ios                          # compila la web y la copia al proyecto
open ios/App/App.xcodeproj           # en Xcode: elegir el iPhone y pulsar ▶
```
Cada subida a la rama `app-ios` se compila y se abre en un simulador en GitHub (Actions › App de iPhone).

## Publicar en Cloudflare (web y firma a distancia)
```bash
npm run build && npx wrangler deploy
```

## Publicar las webs de los agentes
Es otro servidor, con otra dirección. Hay que publicarlo antes de sacar la app 1.6.
```bash
npx wrangler deploy -c wrangler.webs.toml
```
Dominio propio de un agente: añadirlo al Worker `inmoweb` en Cloudflare y apuntarlo en `DOMINIOS` (`wrangler.webs.toml`).

## Publicar en Netlify
```bash
npm run build      # genera la carpeta dist/
```
Sube `dist/` a un sitio nuevo de Netlify (arrastrando la carpeta o con `netlify deploy --prod --dir=dist`).

## Estructura
- `src/lib/` lógica pura y probada: dinero, NIF/NIE/CIF, fechas en hora de Madrid, textos legales, firma, huella, PDF.
- `src/db/` base de datos en el móvil (IndexedDB con Dexie) y copia de seguridad.
- `src/screens/` pantallas · `src/components/` piezas (lienzo de firma, campos…).
- `SPEC.md` qué debe hacer · `ARCHITECTURE.md` cómo está hecha · `IDEAS.md` siguientes pasos.
