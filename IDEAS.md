# Ideas sacadas de proyectos de código abierto (GitHub, >1.000 estrellas)

Consultado el 28/11/2026. Solo se han tomado **ideas**, no código: DocuSeal, Documenso y OpenSign tienen licencia AGPL, que obligaría a publicar el código de InmoAgente si se copiara.

| Proyecto | Estrellas | Qué es |
|---|---|---|
| [twentyhq/twenty](https://github.com/twentyhq/twenty) | ~61.600 | CRM abierto |
| [monicahq/monica](https://github.com/monicahq/monica) | ~25.800 | CRM personal de contactos |
| [docusealco/docuseal](https://github.com/docusealco/docuseal) | ~19.200 | Firma de documentos (alternativa a DocuSign) |
| [documenso/documenso](https://github.com/documenso/documenso) | ~15.900 | Firma de documentos |
| [Dexie.js](https://github.com/dexie/Dexie.js) | ~14.700 | Base de datos en el navegador (ya la usamos) |
| [szimek/signature_pad](https://github.com/szimek/signature_pad) | ~12.100 | Lienzo de firma (licencia MIT) |
| [OpenSignLabs/OpenSign](https://github.com/OpenSignLabs/OpenSign) | ~7.400 | Firma de documentos |
| [pdfme/pdfme](https://github.com/pdfme/pdfme) | ~5.100 | Plantillas de PDF con diseñador |
| [microrealestate/microrealestate](https://github.com/microrealestate/microrealestate) | ~1.250 | Gestión de alquileres |

## Ya incorporado en v0.1
- **Registro de firma con huella SHA-256** (registro de auditoría y certificado de OpenSign/DocuSeal).
- **Varios firmantes**: el agente añade su firma guardada (DocuSeal).
- **Aviso de encargos que vencen** (recordatorios de DocuSeal).

## Próximas versiones
1. **Firma a distancia por enlace** (DocuSeal, OpenSign): el propietario firma desde su móvil con un código enviado por SMS o email. Necesita servidor (Supabase, v0.2).
2. **Coincidencias piso–comprador** y aviso «ofrecer por WhatsApp» (la idea de la maqueta).
3. **Plantillas de documentos editables** (pdfme, plantillas de microrealestate): cambiar los textos legales cuando los revise el abogado sin tocar el código.
4. **Historial de actividad** por piso y comprador: llamadas, visitas, ofertas (Twenty, Monica).
5. **Trazo con grosor variable** según la velocidad (signature_pad, MIT): firma más natural.
6. **Ficha comercial del piso en PDF** con fotos para enviar a compradores.
7. ~~**Caducidad y rechazo de documentos** con motivo (OpenSign).~~ Hecho en la 1.1.

## Segunda búsqueda (17/12/2026)
| Proyecto | Estrellas | Licencia | Para qué |
|---|---|---|---|
| [puffinsoft/jscanify](https://github.com/puffinsoft/jscanify) | ~1.800 | MIT | Escáner de documentos. Idea usada en la 1.1 con código propio: su base, OpenCV, ocupa más de 10 MB |
| [LibPDF-js/core](https://github.com/LibPDF-js/core) | ~1.900 | MIT (beta) | Sellar los PDF con certificado y sello de tiempo |
| [naptha/tesseract.js](https://github.com/naptha/tesseract.js) | ~38.900 | Apache-2.0 | Leer texto de una foto (DNI) |
| [mpetroff/pannellum](https://github.com/mpetroff/pannellum) | ~4.900 | MIT | Visitas en 360° |

Pendiente: plantillas de contrato editables (microrealestate), sellado de PDF, leer el DNI y visitas en 360°.
