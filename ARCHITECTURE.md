# Arquitectura — InmoAgente v0.1

## Tecnología
- **Vite + React + TypeScript (strict)**: app web instalable (PWA), lista para empaquetar con Capacitor.
- **Dexie (IndexedDB)**: datos en el dispositivo, sin servidor ni coste.
- **jsPDF**: genera los PDF en el propio móvil.
- **pdf-lib** y **pdf.js** (v0.8): leen y enseñan los contratos en PDF subidos, y les añaden la hoja de firmas.
- **React Router (HashRouter)**: funciona en cualquier hosting estático (Netlify) y dentro de Capacitor.
- **vite-plugin-pwa**: manifiesto, service worker y aviso de nueva versión.
- Firma: componente propio sobre `<canvas>` con eventos de puntero (sin librería).

## Modelo de datos (esquema v1)
| Tabla | Campos clave |
|---|---|
| `settings` | `id='agent'`, nombreComercial, titular, nif, direccion, localidad, telefono, email, textosRevisados |
| `properties` | id, titulo, direccion, localidad, tipo, precioCents?, m2?, habitaciones?, banos?, descripcion, propietario{nombre,dni,telefono,email}, createdAt, updatedAt |
| `photos` | id, propertyId, blob, orden, createdAt |
| `buyers` | id, nombre, dni, telefono, email, zonas, habMin?, presupuestoMaxCents?, notas, createdAt, updatedAt |
| `documents` | id, kind ('encargo' \| 'visita'), propertyId, buyerId?, titulo, parrafos[], agente (copia), firmaPng, consentimiento, signedAt, visitAt?, notaPrivada |

- Ids: `crypto.randomUUID()`. Fechas: ISO en UTC; se muestran en Europe/Madrid.
- Dinero: céntimos enteros.
- **Documentos firmados inmutables**: se guarda una copia del texto exacto y de los datos del agente en el momento de la firma. Solo `notaPrivada` de una visita se puede cambiar después.
- v8: `citas` (agenda) y `meta` (última copia de seguridad y cuántas filas tenía; no va en la copia). El aviso de copia compara recuentos, no fechas: una firma a distancia puede llegar días después de hacerse.
- El logo (`settings.logoPng`) se pasa al generar el PDF; no se guarda en los documentos ni viaja en los enlaces.
- Desde v4–v7 hay además `contratos`, `actividades`, `valoraciones` y `archivos` (PDF de contratos redactados fuera, por su huella SHA-256). Cada versión del esquema solo añade tablas: los datos anteriores no cambian.
- **Contratos en PDF (v0.8)**: el contrato congelado (`final`) incluye `pdf {sha256, nombre, paginas}`, que entra en su huella. Para firmar a distancia, el PDF se cifra en el móvil (AES-GCM 256) y se sube al Worker de PresuFirma (`POST /pdf` con la clave de PresuFirma, guardada en Ajustes); el enlace lleva servidor, id y clave de descifrado detrás del «#». Quien firma comprueba la huella del PDF descargado. Al quedar firmado por todos, se borra del servidor.
- Borrar un piso con documentos firmados no está permitido (hay que conservar la prueba); sin documentos, se borra con sus fotos.

## Carpetas
```
src/
  lib/        lógica pura (dinero, NIF, validaciones, textos legales, firma, fechas, copia de seguridad, PDF)
  db/         Dexie: esquema y operaciones
  components/ piezas de interfaz (lienzo de firma, campos, cabecera, menú)
  screens/    pantallas
tests/        Vitest (lógica) + e2e/ (Playwright, viewport 390×844)
```

## Pantallas
Inicio · Pisos (lista, alta/edición, detalle) · Nota de encargo (condiciones → texto → firma) · Compradores (lista, alta/edición, detalle) · Nueva visita (piso + comprador → texto → firma) · Documento firmado (PDF, compartir, nota privada) · Ajustes (datos del agente, copia de seguridad, borrar todo).

## Offline
Todo funciona sin conexión: datos en IndexedDB y la app en caché del service worker. Se pide `navigator.storage.persist()` para que el navegador no borre los datos.
