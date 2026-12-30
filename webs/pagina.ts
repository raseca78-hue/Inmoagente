/** Las páginas de la web de una inmobiliaria. Todo lo que escribe el agente pasa por `esc`. */
import { rutaPiso, type WebConfig, type WebPiso } from '../src/lib/web-tipos';

export interface Sitio {
  config: WebConfig;
  pisos: WebPiso[];
  /** Comienzo de las rutas: «/rsc-inmobiliaria», o vacío con dominio propio. */
  base: string;
  origen: string;
  /** Web de RSC: lleva sus colores y letras (ver rsc.ts). */
  rsc?: boolean;
}

const V = '1';
export const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const miles = (n: number, dec = 0) => {
  const [e, d] = n.toFixed(dec).split('.');
  return e.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (d ? `,${d}` : '');
};
export const precio = (p: WebPiso) => p.precioCents === undefined ? 'Consultar precio' : `${miles(p.precioCents / 100, p.precioCents % 100 ? 2 : 0)} €${p.operacion === 'alquiler' ? '/mes' : ''}`;
export const metros = (n: number) => `${String(n).replace('.', ',')} m²`;
const parrafos = (t: string) => t.split(/\n+/).map((x) => x.trim()).filter(Boolean).map((x) => `<p>${esc(x)}</p>`).join('');
export const estado = (p: WebPiso) => p.estado === 'reservado' ? 'Reservado' : p.estado === 'cerrado' ? (p.operacion === 'venta' ? 'Vendido' : 'Alquilado') : p.operacion === 'venta' ? 'Se vende' : 'Se alquila';
export const foto = (s: Sitio, sha: string) => `${s.base}/foto/${sha}`;
export const enlace = (s: Sitio, p: WebPiso) => `${s.base}/${rutaPiso(p)}`;

export function numeroWhatsApp(tel: string): string {
  const d = tel.replace(/\D/g, '').replace(/^00/, '');
  return d.length === 9 ? `34${d}` : d;
}
export const wa = (s: Sitio, texto: string) => `https://wa.me/${numeroWhatsApp(s.config.telefono)}?text=${encodeURIComponent(texto)}`;

function marco(s: Sitio, o: { titulo: string; descripcion: string; ruta: string; imagen?: string }, cuerpo: string): string {
  const c = s.config;
  const sitio = [c.direccion, c.localidad].filter(Boolean).join(', ');
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(o.titulo)}</title><meta name="description" content="${esc(o.descripcion)}">
<link rel="canonical" href="${esc(s.origen + o.ruta)}">
<meta property="og:type" content="website"><meta property="og:locale" content="es_ES"><meta property="og:site_name" content="${esc(c.nombre)}">
<meta property="og:title" content="${esc(o.titulo)}"><meta property="og:description" content="${esc(o.descripcion)}"><meta property="og:url" content="${esc(s.origen + o.ruta)}">
${o.imagen ? `<meta property="og:image" content="${esc(s.origen + foto(s, o.imagen))}"><meta name="twitter:card" content="summary_large_image">` : ''}
<link rel="icon" href="${c.logo ? esc(foto(s, c.logo)) : '/estatico/casa.svg'}"><link rel="stylesheet" href="/estatico/web.css?v=${V}">${s.rsc ? '<link rel="stylesheet" href="/estatico/rsc/interior.css?v=1">' : ''}<script src="/estatico/web.js?v=${V}" defer></script></head>
<body class="c-${c.color}${s.rsc ? ' rsc' : ''}">
<header class="top"><div class="ancho"><a class="marca" href="${s.base || '/'}">${c.logo ? `<img src="${esc(foto(s, c.logo))}" alt="${esc(c.nombre)}">` : esc(c.nombre)}</a>
<nav aria-label="Principal"><a href="${s.base}/#viviendas">Viviendas</a>${c.captar ? `<a href="${s.base}/#vender">Vender</a>` : ''}<a href="${s.base}/#contacto">Contacto</a></nav></div></header>
${cuerpo}
<footer><div class="ancho"><span><b>${esc(c.nombre)}</b>${sitio ? `<br>${esc(sitio)}` : ''}</span><nav aria-label="Legal"><a href="${s.base}/aviso-legal">Aviso legal</a><a href="${s.base}/privacidad">Privacidad</a></nav></div></footer>
</body></html>`;
}

const ORDEN = { disponible: 0, reservado: 1, cerrado: 2 };
export const ordenar = (l: WebPiso[]) => [...l].sort((a, b) => ORDEN[a.estado] - ORDEN[b.estado] || b.desde.localeCompare(a.desde));

function ficha(s: Sitio, p: WebPiso): string {
  const m = [p.habitaciones ? `${p.habitaciones} dorm.` : p.tipo, p.banos ? `${p.banos} ${p.banos === 1 ? 'baño' : 'baños'}` : '', p.m2 ? metros(p.m2) : ''].filter(Boolean).join(' · ');
  return `<a class="ficha" href="${esc(enlace(s, p))}" data-op="${p.operacion}" data-zona="${esc(p.localidad)}" data-precio="${(p.precioCents ?? 0) / 100}" data-hab="${p.habitaciones ?? 0}"><span class="foto tejado">${p.fotos[0] ? `<img loading="lazy" src="${esc(foto(s, p.fotos[0]))}" alt="">` : ''}<span class="op${p.estado === 'disponible' ? '' : ' no'}">${estado(p)}</span></span><span class="linea"><span class="precio">${esc(precio(p))}</span><span class="zona">${esc(p.localidad)}</span></span><h3>${esc(p.titulo)}</h3><span class="medidas">${esc(m)}</span></a>`;
}

const opciones = (l: string[]) => l.map((x) => `<option>${esc(x)}</option>`).join('');

export function portada(s: Sitio): string {
  const c = s.config;
  const pisos = ordenar(s.pisos);
  const una = pisos.find((p) => p.fotos[0] && p.estado === 'disponible');
  const zonas = [...new Set(pisos.map((p) => p.localidad).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  const ops = new Set(pisos.map((p) => p.operacion));
  const filtros = pisos.length > 3;
  return marco(s, { titulo: c.localidad ? `${c.nombre}, ${c.localidad}` : c.nombre, descripcion: c.intro || c.lema, ruta: s.base || '/', imagen: una?.fotos[0] }, `<main>
<section class="hero"><div class="ancho${una ? '' : ' sola'}"><div class="txt"><h1>${esc(c.lema)}</h1>${c.intro ? `<p>${esc(c.intro)}</p>` : ''}<a class="boton sol" href="#viviendas">Ver viviendas</a></div>
${una ? `<a class="casa tejado" href="${esc(enlace(s, una))}"><img src="${esc(foto(s, una.fotos[0]))}" alt=""><span class="pie"><b>${esc(una.titulo)}</b><strong>${esc(precio(una))}</strong></span></a>` : ''}</div></section>
<section class="lista" id="viviendas"><div class="ancho"><h2>Viviendas y locales</h2>
${filtros ? `<form class="filtros" id="filtros" hidden>${ops.size > 1 ? '<label>Quiero<select id="f-op"><option value="">Ver todo</option><option value="venta">Comprar</option><option value="alquiler">Alquilar</option></select></label>' : ''}
${zonas.length > 1 ? `<label>Zona<select id="f-zona"><option value="">Todas</option>${opciones(zonas)}</select></label>` : ''}
<label>Precio máximo<input id="f-precio" type="text" inputmode="numeric" placeholder="Sin límite"></label>
<label>Dormitorios<select id="f-hab"><option value="0">Da igual</option><option value="1">1 o más</option><option value="2">2 o más</option><option value="3">3 o más</option><option value="4">4 o más</option></select></label></form><p id="cuantas" role="status" class="zona"></p>` : ''}
${pisos.length ? `<div class="rejilla" id="rejilla">${pisos.map((p) => ficha(s, p)).join('')}</div>` : ''}
<div class="nada" id="nada"${pisos.length ? ' hidden' : ''}><p>${pisos.length ? 'Ahora mismo no hay nada así.' : 'Estamos preparando los primeros anuncios.'} Dinos qué buscas y te avisamos cuando entre.</p><a class="boton" href="${esc(wa(s, 'Hola, busco casa y no he visto lo que quiero en la web. Busco: '))}" target="_blank" rel="noopener">Decir qué busco</a></div></div></section>
${c.captar ? `<section class="vender" id="vender"><div class="ancho"><div><h2>¿Quieres vender o alquilar tu casa?</h2><p>Mándanos los datos y te llamamos. Tu dirección exacta no se publica.</p></div><a class="boton" href="${esc(c.captar)}" target="_blank" rel="noopener">Contarnos cómo es</a></div></section>` : ''}
<section class="quien" id="contacto"><div class="ancho${c.sobre ? '' : ' sola'}">${c.sobre ? `<div class="txt"><h2>Quiénes somos</h2>${parrafos(c.sobre)}</div>` : ''}
<div class="placa tejado"><strong>Hablamos cuando quieras</strong><a href="tel:${esc(c.telefono.replace(/[^\d+]/g, ''))}">${esc(c.telefono)}</a><a href="mailto:${esc(c.email)}">${esc(c.email)}</a><a class="boton sol" href="${esc(wa(s, `Hola, os escribo desde la web de ${c.nombre}.`))}" target="_blank" rel="noopener">Escribir por WhatsApp</a></div></div></section></main>`);
}

export function paginaPiso(s: Sitio, p: WebPiso): string {
  const c = s.config;
  const url = s.origen + enlace(s, p);
  const datos = [p.m2 && [metros(p.m2), 'superficie'], p.habitaciones && [p.habitaciones, p.habitaciones === 1 ? 'dormitorio' : 'dormitorios'], p.banos && [p.banos, p.banos === 1 ? 'baño' : 'baños'], [p.tipo, 'tipo'], p.operacion === 'alquiler' && p.amueblado !== undefined && [p.amueblado ? 'Sí' : 'No', 'amueblado']].filter(Boolean) as [string | number, string][];
  const cert = p.certificado.length === 1 ? `<span class="letra l-${p.certificado}">${p.certificado}</span>` : esc(p.certificado.toLowerCase());
  const resumen = [precio(p), p.localidad, p.habitaciones ? `${p.habitaciones} dormitorios` : '', p.m2 ? metros(p.m2) : ''].filter(Boolean).join(' · ');
  const fl = (d: string) => `<svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><path d="${d}"/></svg>`;
  return marco(s, { titulo: `${p.titulo}${p.localidad ? `, ${p.localidad}` : ''}`, descripcion: resumen, ruta: enlace(s, p), imagen: p.fotos[0] }, `<main class="detalle"><div class="ancho"><a class="volver" href="${s.base}/#viviendas">Volver a las viviendas</a>
${p.fotos.length ? `<div class="galeria" id="galeria"><div class="carril" id="carril" tabindex="0" role="region" aria-label="Fotos">${p.fotos.map((f, i) => `<img src="${esc(foto(s, f))}"${i > 1 ? ' loading="lazy"' : ''} alt="${esc(p.titulo)}, foto ${i + 1}">`).join('')}</div>${p.fotos.length > 1 ? `<button type="button" id="ant" aria-label="Foto anterior" hidden>${fl('M14 3l-8 8 8 8')}</button><button type="button" id="sig" aria-label="Foto siguiente" hidden>${fl('M8 3l8 8-8 8')}</button>` : ''}<span class="cuenta" id="cuenta">1 de ${p.fotos.length}</span></div>` : ''}
<h1>${esc(p.titulo)}</h1><div class="dos"><div class="cuerpo"><div class="datos">${datos.map(([a, b]) => `<div><b>${esc(a)}</b><span>${esc(b)}</span></div>`).join('')}</div>${parrafos(p.descripcion)}</div>
<aside class="compra"><span class="op${p.estado === 'disponible' ? '' : ' no'}">${estado(p)}</span><span class="p">${esc(precio(p))}</span><span>${esc([p.localidad, p.ref ? `Ref. ${p.ref}` : ''].filter(Boolean).join(' · '))}</span>
<a class="boton sol" href="${esc(wa(s, p.estado === 'cerrado' ? `Hola, he visto «${p.titulo}» y busco algo parecido. ¿Podemos hablar?` : `Hola, me interesa «${p.titulo}» (${precio(p)}). ¿Podemos hablar?\n${url}`))}" target="_blank" rel="noopener">${p.estado === 'cerrado' ? 'Buscar algo parecido' : 'Preguntar por WhatsApp'}</a><button type="button" class="boton claro" id="compartir" data-titulo="${esc(p.titulo)}" hidden>Compartir</button>
<small class="cert">Certificado energético: ${cert}</small>${c.gastos ? `<small>${esc(c.gastos)}</small>` : ''}</aside></div></div></main>`);
}

const legal = (s: Sitio, titulo: string, ruta: string, cuerpo: string) => marco(s, { titulo: `${titulo}. ${s.config.nombre}`, descripcion: `${titulo} de ${s.config.nombre}`, ruta: `${s.base}/${ruta}` }, `<main class="legal"><div class="ancho"><h1>${titulo}</h1>${cuerpo}</div></main>`);
const quien = (c: WebConfig) => `${esc(c.titular)}${c.nombre === c.titular ? '' : ` (${esc(c.nombre)})`}, NIF ${esc(c.nif)}${c.direccion || c.localidad ? `, ${esc([c.direccion, c.localidad].filter(Boolean).join(', '))}` : ''}. Teléfono ${esc(c.telefono)}. Correo ${esc(c.email)}`;

export function avisoLegal(s: Sitio): string {
  const c = s.config;
  return legal(s, 'Aviso legal', 'aviso-legal', `<h2>Titular</h2><p>${quien(c)}.</p><h2>Anuncios</h2><p>La información de cada inmueble es orientativa y se basa en lo que facilita la propiedad. No forma parte de ningún contrato.${c.gastos ? ` ${esc(c.gastos)}` : ''}</p>${s.rsc ? '<h2>Valorador</h2><p>La valoración de la web es una estimación orientativa. No es una tasación oficial ni una oferta de compra.</p>' : ''}<h2>Contenido</h2><p>Los textos, el logo y las fotos no se pueden copiar sin permiso.</p>`);
}
export function privacidad(s: Sitio): string {
  const c = s.config;
  return legal(s, 'Política de privacidad', 'privacidad', `<h2>Responsable</h2><p>${quien(c)}.</p><h2>Qué datos y para qué</h2><p>Los que nos das por teléfono, correo, WhatsApp o el formulario, para contestarte y ayudarte a comprar, vender o alquilar.</p><h2>Por qué podemos usarlos</h2><p>Porque nos das tu consentimiento o porque nos pides un servicio.</p><h2>Cuánto tiempo</h2><p>Mientras dure la gestión y, después, los plazos que marque la ley.</p><h2>Con quién se comparten</h2><p>Con nadie más, salvo obligación legal. Si escribes por WhatsApp se aplican también sus condiciones. La web está alojada en Cloudflare, que trata la dirección IP de quien la visita para poder mostrarla.</p><h2>Tus derechos</h2><p>Puedes pedir ver, corregir o borrar tus datos, limitar su uso, oponerte o llevártelos, escribiendo a ${esc(c.email)}. También puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).</p>${s.rsc ? '<h2>Valorador y formularios</h2><p>La valoración se calcula en tu navegador. Los formularios preparan un mensaje de WhatsApp o de correo y no se envía nada hasta que tú lo envías.</p>' : ''}<h2>Cookies</h2><p>Esta web no usa cookies de seguimiento ni de publicidad.</p>`);
}

export function noEncontrada(s?: Sitio): string {
  const cuerpo = `<main class="legal"><div class="ancho"><h1>${s ? 'Este anuncio ya no está' : 'Página no encontrada'}</h1><p>${s ? 'Puede que se haya vendido o alquilado.' : 'Revisa que el enlace esté completo.'}</p>${s ? `<p><a class="boton" href="${s.base}/#viviendas">Ver las demás viviendas</a></p>` : ''}</div></main>`;
  if (s) return marco(s, { titulo: `Anuncio no disponible. ${s.config.nombre}`, descripcion: s.config.nombre, ruta: s.base || '/' }, cuerpo);
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Página no encontrada</title><link rel="stylesheet" href="/estatico/web.css?v=${V}"></head><body class="c-grafito">${cuerpo}</body></html>`;
}
