# Cambios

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
