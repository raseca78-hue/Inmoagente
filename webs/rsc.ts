/**
 * Portada propia de RSC Inmobiliaria (su diseño, su valorador y sus zonas). El resto de webs usan la de `pagina.ts`.
 * Los datos de la inmobiliaria y los pisos llegan de la app, como en las demás. Los estilos y el JS están en publico/estatico/rsc.
 */
import type { WebPiso } from '../src/lib/web-tipos';
import { enlace, esc, estado, foto, metros, numeroWhatsApp, ordenar, precio, wa, type Sitio } from './pagina';

export const SLUG_RSC = 'rsc-inmobiliaria';
const V = '1';

const llano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Zona del buscador según la localidad escrita en la app. */
export function zonaDe(localidad: string): string {
  const l = llano(localidad);
  if (/facinas|tahivilla|almarchal|zarzuela/.test(l)) return 'interior';
  if (/zahara|atlanterra/.test(l)) return 'zahara';
  if (/barbate|vejer|conil|canos|palmar/.test(l)) return 'janda';
  return /tarifa|bolonia|lentiscal|valdevaqueros|lances/.test(l) ? 'tarifa' : 'otra';
}
export function tipoDe(p: Pick<WebPiso, 'tipo' | 'titulo'>): string {
  if (/\bfinca\b/.test(llano(p.titulo))) return 'finca';
  return ({ Casa: 'casa', Chalet: 'casa', Piso: 'piso', Apartamento: 'piso', Ático: 'piso', Local: 'local', Parcela: 'parcela' } as Record<string, string>)[p.tipo] ?? 'otro';
}
const tilde = (t: string) => t.replace(/\bCadiz\b/g, 'Cádiz');
/** La frase de la app; si no dice dónde, se añade el sitio. */
const titular = (lema: string) => (/tarifa|cadiz/.test(llano(lema)) ? esc(tilde(lema)) : `${esc(lema.replace(/[.\s]+$/, ''))} en <em>Tarifa y Cádiz</em>`);

function ficha(s: Sitio, p: WebPiso): string {
  const url = esc(enlace(s, p));
  const n = p.fotos.length;
  const specs = [
    p.habitaciones && `🛏 <b>${p.habitaciones}</b> ${p.habitaciones === 1 ? 'dormitorio' : 'dormitorios'}`, p.banos && `🛁 <b>${p.banos}</b> ${p.banos === 1 ? 'baño' : 'baños'}`,
    p.m2 && `📐 <b>${metros(p.m2)}</b>`, `⚡ Certificado energético: <b>${esc(p.certificado)}</b>`,
  ].filter(Boolean).map((x) => `<span>${x}</span>`).join('');
  const msg = p.estado === 'cerrado' ? `Hola, he visto «${p.titulo}» y busco algo parecido.` : `Hola, quiero información y visita de «${p.titulo}» (${[p.ref && `Ref. ${p.ref}`, precio(p)].filter(Boolean).join(', ')}).\n${s.origen}${enlace(s, p)}`;
  return `<article class="card prop" data-op="${p.operacion}" data-zona="${zonaDe(p.localidad)}" data-tipo="${tipoDe(p)}" data-precio="${p.precioCents === undefined ? '' : p.precioCents / 100}" data-n="${n}" data-title="${esc(p.titulo)}" data-fotos="${esc(JSON.stringify(p.fotos.map((f) => foto(s, f))))}">
<div class="gal">${n ? `<img class="gal-main" src="${esc(foto(s, p.fotos[0]))}" alt="${esc(p.titulo)}" loading="lazy">` : ''}<span class="badge${p.estado === 'disponible' ? '' : ' no'}">${p.estado === 'disponible' ? (p.operacion === 'venta' ? 'Venta' : 'Alquiler') : estado(p)}</span>${n > 1 ? `<button type="button" class="gal-btn prev" aria-label="Foto anterior">‹</button><button type="button" class="gal-btn next" aria-label="Foto siguiente">›</button><span class="gal-count">1 / ${n}</span>` : ''}</div>
<div class="card-body"><p class="price">${esc(precio(p))}</p><h3><a href="${url}">${esc(p.titulo)}</a></h3><p class="prop-zone">${esc([p.localidad, p.ref ? `Ref. ${p.ref}` : ''].filter(Boolean).join(' · '))}</p><div class="specs">${specs}</div>${p.descripcion ? `<p class="prop-desc">${esc(p.descripcion)}</p>` : ''}<a class="prop-mas" href="${url}">Ver ficha completa</a>
<a class="btn btn-green prop-cta" href="${esc(wa(s, msg))}" target="_blank" rel="noopener">${p.estado === 'cerrado' ? 'Buscar algo parecido' : 'Pedir información y visita'}</a></div></article>`;
}

export function portadaRsc(s: Sitio): string {
  const c = s.config;
  const pisos = ordenar(s.pisos);
  const libres = pisos.filter((p) => p.estado !== 'cerrado').length;
  const cuantos = (op: WebPiso['operacion']) => pisos.filter((p) => p.operacion === op).length;
  const sitio = esc([c.direccion, c.localidad].filter(Boolean).join(', '));
  const tel = `tel:${esc(c.telefono.replace(/[^\d+]/g, ''))}`;
  const verTel = esc(c.telefono.replace(/^(?:\+|00)34\s*/, '').replace(/^(\d{3})(\d{2})(\d{2})(\d{2})$/, '$1 $2 $3 $4'));
  const url = s.origen + (s.base || '/');
  const titulo = `${c.nombre} · Casas en venta y alquiler en Tarifa y Cádiz`;
  const desc = 'Casas y pisos en venta y alquiler en Tarifa, Tahivilla, Facinas, Zahara de los Atunes y la provincia de Cádiz. Valora tu vivienda gratis.';
  const datos = JSON.stringify({ '@context': 'https://schema.org', '@type': 'RealEstateAgent', name: c.nombre, url, telephone: c.telefono, email: c.email, image: `${s.origen}/estatico/rsc/compartir.jpg`, address: { '@type': 'PostalAddress', streetAddress: c.direccion, addressLocality: c.localidad, addressRegion: 'Cádiz', addressCountry: 'ES' } }).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light"><meta name="theme-color" content="#17352a">
<title>${esc(titulo)}</title><meta name="description" content="${desc}"><link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="website"><meta property="og:locale" content="es_ES"><meta property="og:site_name" content="${esc(c.nombre)}"><meta property="og:title" content="${esc(titulo)}"><meta property="og:description" content="${desc}"><meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(s.origen)}/estatico/rsc/compartir.jpg"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${c.logo ? esc(foto(s, c.logo)) : '/estatico/casa.svg'}"><link rel="stylesheet" href="/estatico/rsc/rsc.css?v=${V}"><script src="/estatico/rsc/rsc.js?v=${V}" defer></script>
<script type="application/ld+json">${datos}</script></head>
<body data-wa="${numeroWhatsApp(c.telefono)}" data-correo="${esc(c.email)}">
<header>
  <div class="wrap header-in">
    <a class="logo" href="#inicio" aria-label="${esc(c.nombre)}, inicio">${c.logo ? `<img src="${esc(foto(s, c.logo))}" alt="">` : `<span class="logo-text"><b>${esc(c.nombre)}</b></span>`}</a>
    <nav class="main" aria-label="Principal">
      <a href="#viviendas">Viviendas</a>
      <a href="#vender">Vender</a>
      <a href="#zonas">Zonas</a>
      <a href="#valorar">Valorar mi casa</a>
      <a href="#contacto">Contacto</a>
    </nav>
    <div class="header-cta">
      <a class="header-phone" href="${tel}">${verTel}</a>
      <a class="btn btn-mustard" href="#vender">Vender mi casa</a>
    </div>
  </div>
</header>

<main id="inicio">

  <!-- HERO -->
  <section class="hero">
    <div class="hero-bg"><img src="/estatico/rsc/portada.webp" alt="Playa de Los Lances y el pueblo de Tarifa, en Cádiz" fetchpriority="high"></div>
    <div class="wrap hero-in">
      <p class="eyebrow">Tarifa · Tahivilla · Provincia de Cádiz</p>
      <h1>${titular(c.lema)}</h1>
      ${c.intro ? `<p class="hero-sub">${esc(tilde(c.intro))}</p>` : ''}

      <form class="search-card" id="searchForm" aria-label="Buscador de viviendas">
        <div class="search-tabs" role="tablist" aria-label="Operación">
          <button type="button" class="tab" role="tab" aria-selected="true" data-op="comprar">Comprar</button>
          <button type="button" class="tab" role="tab" aria-selected="false" data-op="alquilar">Alquilar</button>
          <button type="button" class="tab" role="tab" aria-selected="false" data-op="vender">Vender</button>
        </div>
        <div class="search-grid">
          <div class="field">
            <label for="sZona">Zona</label>
            <select id="sZona"><option value="">Toda la provincia</option><option value="tarifa">Tarifa y El Lentiscal</option><option value="zahara">Zahara · Atlanterra</option><option value="interior">Facinas, Tahivilla e interior</option><option value="janda">Barbate · Vejer · Conil</option></select>
          </div>
          <div class="field">
            <label for="sTipo">Tipo</label>
            <select id="sTipo"><option value="">Cualquiera</option><option value="casa">Casa o chalet</option><option value="piso">Piso o ático</option><option value="finca">Finca</option><option value="local">Local u oficina</option><option value="parcela">Parcela</option></select>
          </div>
          <div class="field">
            <label for="sPresu">Presupuesto</label>
            <select id="sPresu"><option value="">Cualquiera</option></select>
          </div>
          <button class="btn btn-green" type="submit">Ver viviendas</button>
        </div>
        <p class="search-note">¿No encuentras lo que buscas? Te avisamos cuando entre algo que encaje, sin compromiso.</p>
      </form>

      <div class="hero-stats">
        ${libres ? `<div><b>${libres} ${libres === 1 ? 'inmueble' : 'inmuebles'}</b><span>en cartera ahora mismo, con fotos reales</span></div>` : ''}
        <div><b>Toda Cádiz</b><span>con base en ${sitio}</span></div>
        <div><b>Valoración gratis</b><span>al momento en la web y completa en tu casa</span></div>
      </div>
    </div>
  </section>

  <div class="trust">
    <div class="wrap trust-in">
      <div><span class="ico" aria-hidden="true">📷</span><b>Fotos reales, sin maquillar</b><p>Cada ficha con las fotos de la vivienda tal como está, para que no pierdas viajes.</p></div>
      <div><span class="ico" aria-hidden="true">🧮</span><b>Valoración comparada</b><p>Precio estimado según el m² de tu zona, el tamaño y el estado de tu casa.</p></div>
      <div><span class="ico" aria-hidden="true">📍</span><b>Conocemos cada zona</b><p>Tarifa, Zahara, Atlanterra, Tahivilla y el interior gaditano, calle a calle.</p></div>
      <div><span class="ico" aria-hidden="true">🤝</span><b>De principio a notaría</b><p>Precio, arras, papeles y firma: te acompañamos en todo el proceso.</p></div>
    </div>
  </div>

  <!-- VIVIENDAS -->
  <section id="viviendas">
    <div class="wrap">
      <div class="sec-head">
        <p class="eyebrow">Viviendas y locales</p>
        <h2>En cartera ahora mismo</h2>
        <p>Con fotos reales y su ficha completa. Pulsa en las fotos para verlas en grande y pregúntanos por la que te interese.</p>
      </div>
      <div class="seg" role="group" aria-label="Filtrar por operación" id="propFilter"${pisos.length ? '' : ' hidden'}>
        <button type="button" aria-pressed="true" data-f="todas">Todas (${pisos.length})</button>
        <button type="button" aria-pressed="false" data-f="venta">En venta (${cuantos('venta')})</button>
        <button type="button" aria-pressed="false" data-f="alquiler">En alquiler (${cuantos('alquiler')})</button>
      </div>
      <div class="find" id="findBar" role="status" tabindex="-1" hidden>
        <p id="findText"></p>
        <div><a class="btn btn-green" id="findWa" href="#" target="_blank" rel="noopener">Avisadme por WhatsApp</a>
        <button type="button" class="btn btn-outline" id="findReset">Ver todas</button></div>
        <p class="privacy-note">Se abre WhatsApp con el mensaje preparado; no se envía nada hasta que tú lo envíes. <a href="${s.base}/privacidad">Política de privacidad</a>.</p>
      </div>
      ${pisos.length ? `<div class="cards" id="propGrid">${pisos.map((p) => ficha(s, p)).join('')}</div>` : '<p class="vacio">Estamos preparando los primeros anuncios. Dinos qué buscas y te avisamos.</p>'}
      <div class="empty-banner banda">
        <div>
          <h3>${pisos.length ? '¿Ninguna encaja con lo que buscas?' : '¿Qué estás buscando?'}</h3>
          <p>Cuéntanos tu zona, presupuesto y qué necesitas. En cuanto entre una vivienda que encaje, te escribimos por WhatsApp antes de publicarla en portales.</p>
        </div>
        <form id="alertForm">
          <div class="form-grid">
            <div class="field full"><label for="aTexto">Qué buscas</label>
              <input id="aTexto" type="text" placeholder="Ej.: casa de 3 dormitorios en Tarifa, hasta 350.000 €" required></div>
            <div class="field full"><label for="aNombre">Tu nombre</label>
              <input id="aNombre" type="text" placeholder="Nombre" autocomplete="name"></div>
          </div>
          <div class="form-actions"><button class="btn btn-green" type="submit">Avisadme por WhatsApp</button></div>
          <p class="privacy-note">Se abrirá WhatsApp con el mensaje preparado y no se enviará nada hasta que tú lo envíes. Al enviarlo aceptas que guardemos tu búsqueda y tu nombre solo para avisarte de viviendas que encajen. <a href="${s.base}/privacidad">Política de privacidad</a>.</p>
        </form>
      </div>
    </div>
  </section>

  <!-- VENDER -->
  <section class="vender" id="vender">
    <div class="wrap">
      <div class="sec-head">
        <p class="eyebrow">Vender o alquilar</p>
        <h2>¿Quieres vender o alquilar tu casa?</h2>
        <p>Mándanos los datos y te llamamos con una valoración honesta: a qué precio se venden hoy casas como la tuya en tu zona, y qué pequeños arreglos pueden subir ese precio. Tu dirección exacta no se publica.</p>
      </div>
      <div class="vender-grid">
        <div>
          <div class="steps">
            <div class="step"><span class="step-n">1</span><div><h3>Valoración sin compromiso</h3><p>Visitamos tu vivienda, la medimos y la comparamos con ventas reales de la zona. Sin inflar el precio para captarte.</p></div></div>
            <div class="step"><span class="step-n">2</span><div><h3>Presentación que vende</h3><p>Fotos cuidadas y una ficha completa, con los puntos fuertes de tu casa bien contados desde el primer día.</p></div></div>
            <div class="step"><span class="step-n">3</span><div><h3>Compradores filtrados</h3><p>Publicamos en los principales portales y atendemos cada visita. Solo te traemos ofertas serias, con financiación comprobada.</p></div></div>
            <div class="step"><span class="step-n">4</span><div><h3>Arras y notaría</h3><p>Preparamos el contrato de arras, revisamos la documentación y te acompañamos hasta la firma.</p></div></div>
          </div>
        </div>
        <form class="form-card" id="sellForm" aria-label="Formulario para vender o alquilar tu casa">
          <h3>Cuéntanos cómo es tu casa</h3>
          <p>En menos de un minuto. Te respondemos por WhatsApp o llamada, como prefieras.</p>
          <div class="seg" role="group" aria-label="Quiero">
            <button type="button" aria-pressed="true" data-want="vender">Quiero vender</button>
            <button type="button" aria-pressed="false" data-want="alquilar">Quiero alquilar</button>
            <button type="button" aria-pressed="false" data-want="valorar">Solo valorar</button>
          </div>
          <div class="form-grid">
            <div class="field"><label for="vTipo">Tipo de inmueble</label>
              <select id="vTipo"><option>Casa</option><option>Piso / apartamento</option><option>Ático</option><option>Finca o casa de campo</option><option>Local comercial</option><option>Parcela</option></select></div>
            <div class="field"><label for="vZona">Población / zona</label>
              <input id="vZona" type="text" placeholder="Ej.: Tarifa, Tahivilla, Zahara…" required></div>
            <div class="field"><label for="vM2">Metros aprox.</label>
              <input id="vM2" type="number" min="10" max="5000" placeholder="Ej.: 120"></div>
            <div class="field"><label for="vHab">Dormitorios</label>
              <select id="vHab"><option>1</option><option selected>2</option><option>3</option><option>4</option><option>5 o más</option></select></div>
            <div class="field"><label for="vEstado">Estado</label>
              <select id="vEstado"><option>Para entrar a vivir</option><option>Buen estado, algún arreglo</option><option>Necesita reforma</option><option>Reforma integral</option></select></div>
            <div class="field"><label for="vPrecio">Precio que tienes en mente (€)</label>
              <input id="vPrecio" type="number" min="0" step="1000" placeholder="Opcional"></div>
            <div class="field"><label for="vNombre">Tu nombre</label>
              <input id="vNombre" type="text" placeholder="Nombre" autocomplete="name" required></div>
            <div class="field"><label for="vTel">Tu teléfono</label>
              <input id="vTel" type="tel" placeholder="6XX XX XX XX" autocomplete="tel" required></div>
            <div class="field full"><label for="vMsg">Algo más que debamos saber</label>
              <textarea id="vMsg" placeholder="Garaje, terraza, vistas, urgencia, herencia, inquilino…"></textarea></div>
          </div>
          <div class="form-actions">
            <button class="btn btn-mustard" type="submit">Enviar por WhatsApp</button>
            <button class="btn btn-outline" type="button" id="sellMail">Enviar por correo</button>
          </div>
          <p class="privacy-note">Sin compromiso y sin publicar tu dirección exacta. Al pulsar «Enviar» se abrirá WhatsApp o tu correo con el mensaje preparado: no se envía nada hasta que tú lo envíes. Al enviarlo aceptas que ${esc(c.nombre)} use tu nombre, tu teléfono y los datos de tu vivienda solo para responderte y, si tú quieres, gestionar la venta o el alquiler. No cedemos tus datos a terceros salvo obligación legal. Puedes pedir su eliminación en cualquier momento. <a href="${s.base}/privacidad">Política de privacidad</a>.</p>
          ${c.captar ? `<p class="mas-datos"><a href="${esc(c.captar)}" target="_blank" rel="noopener">Prefiero rellenar la ficha completa</a></p>` : ''}
        </form>
      </div>
    </div>
  </section>

  <!-- VALORAR -->
  <section id="valorar">
    <div class="wrap">
      <div class="sec-head">
        <p class="eyebrow">Valora tu vivienda</p>
        <h2>¿Cuánto vale tu casa hoy?</h2>
        <p>Cuéntanos cómo es y te damos una estimación al momento, a partir del precio del metro cuadrado en tu zona. Es orientativa: el valor bueno te lo damos gratis visitando tu casa.</p>
      </div>
      <div class="val-grid">
        <form class="form-card val-form" id="valForm" aria-label="Herramienta de valoración de vivienda">
          <div class="form-grid">
            <div class="field full"><label for="valZona">Zona / pueblo</label>
              <select id="valZona">
                <option value="tarifa">Tarifa (casco, Los Lances y alrededores)</option>
                <option value="lentiscal">Campo de Tarifa: El Lentiscal, Bolonia, Valdevaqueros…</option>
                <option value="zahara">Zahara de los Atunes · Atlanterra</option>
                <option value="facinas">Facinas</option>
                <option value="tahivilla">Tahivilla y campo interior</option>
                <option value="provincia">Barbate, Vejer, Conil u otra zona de Cádiz</option>
              </select></div>
            <div class="field"><label for="valTipo">Tipo de vivienda</label>
              <select id="valTipo">
                <option value="casa">Casa / chalet</option>
                <option value="piso">Piso / apartamento</option>
                <option value="atico">Ático</option>
                <option value="finca">Finca / casa de campo</option>
                <option value="local">Local / oficina</option>
              </select></div>
            <div class="field"><label for="valM2">Superficie construida (m²)</label>
              <input id="valM2" type="number" min="20" max="2000" step="1" value="100" inputmode="numeric"></div>
            <div class="field" id="valParcelaBox"><label for="valParcela">Parcela total (m²), si tiene</label>
              <input id="valParcela" type="number" min="0" max="500000" step="1" placeholder="Opcional" inputmode="numeric"></div>
            <div class="field"><label for="valDorm">Dormitorios</label>
              <select id="valDorm"><option>1</option><option>2</option><option selected>3</option><option>4</option><option>5</option><option>6 o más</option></select></div>
            <div class="field"><label for="valBanos">Baños</label>
              <select id="valBanos"><option>1</option><option selected>2</option><option>3</option><option>4 o más</option></select></div>
            <div class="field full"><label for="valEstado">Estado de la vivienda</label>
              <select id="valEstado">
                <option value="reformada">Reformada / como nueva</option>
                <option value="bueno" selected>Buen estado, para entrar a vivir</option>
                <option value="actualizar">A actualizar (cocina/baños antiguos)</option>
                <option value="reforma">Necesita reforma importante</option>
              </select></div>
          </div>
          <p class="field rotulo"><label>Extras que tiene</label></p>
          <div class="seg" id="valExtras" role="group" aria-label="Extras de la vivienda">
            <button type="button" aria-pressed="false" data-x="terraza">Terraza / balcón</button>
            <button type="button" aria-pressed="false" data-x="patio">Patio o jardín</button>
            <button type="button" aria-pressed="false" data-x="garaje">Garaje</button>
            <button type="button" aria-pressed="false" data-x="vistas">Vistas al mar</button>
            <button type="button" aria-pressed="false" data-x="piscina">Piscina</button>
            <button type="button" aria-pressed="false" data-x="chimenea">Chimenea</button>
            <button type="button" aria-pressed="false" data-x="trastero">Trastero</button>
            <button type="button" aria-pressed="false" data-x="ascensor">Ascensor</button>
            <button type="button" aria-pressed="false" data-x="turistica">Licencia turística</button>
          </div>
          <div class="field"><label for="valNombre">Tu nombre (opcional, para enviarte la valoración completa)</label>
            <input id="valNombre" type="text" placeholder="Nombre" autocomplete="name"></div>
        </form>

        <div class="val-out" aria-live="polite">
          <p class="eyebrow ojo-mostaza">Estimación orientativa</p>
          <p class="val-range" id="valRange">—</p>
          <p class="val-mid" id="valMid">—</p>
          <h3 class="serif val-h">Cómo sale esa cifra</h3>
          <ul class="val-break" id="valBreak"></ul>
          <h3 class="serif val-h">Referencia de tu zona</h3>
          <ul class="val-break" id="valComps"></ul>
          <p class="val-note">Estimación automática y orientativa: parte de precios por m² publicados para tu zona, algo rebajados porque lo que se anuncia suele cerrarse por menos, y los ajusta por tamaño, estado, extras y parcela. No es una tasación oficial ni una oferta de compra: el valor real depende de la calle exacta, la orientación, la planta y el estado que se ve en la visita.</p>
          <p class="val-note">La estimación se calcula en tu propio navegador: no se guarda ni se envía nada. Solo si pulsas uno de estos botones se abrirá WhatsApp o tu correo con los datos de tu vivienda para pedirnos la valoración completa, y no se enviará hasta que tú lo envíes. <a href="${s.base}/privacidad">Política de privacidad</a>.</p>
          <div class="form-actions">
            <a class="btn btn-mustard" id="valWa" href="#" target="_blank" rel="noopener">Valoración completa gratis por WhatsApp</a>
            <a class="btn btn-ghost" id="valMail" href="#">Enviar por correo</a>
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- ZONAS -->
  <section class="zonas" id="zonas">
    <div class="wrap">
      <div class="sec-head">
        <p class="eyebrow">Dónde trabajamos</p>
        <h2>De la playa al campo, toda la provincia de Cádiz</h2>
        <p>Cada zona se compra y se vende distinto. Esto es lo que mejor conocemos — y si tu casa o tu búsqueda está en otro punto de la provincia, también vamos.</p>
      </div>
      <div class="zone-grid">
        <a class="zone" href="#viviendas" data-zone="tarifa">
          <img loading="lazy" src="/estatico/rsc/zona1.webp" alt="Vista aérea de la playa de Los Lances y Tarifa">
          <span class="zone-in"><h3>Tarifa y Los Lances</h3><p>Casco antiguo, primera línea y barrios residenciales. El mercado más demandado de la zona, también para alquiler vacacional.</p><span class="go">Ver viviendas aquí →</span></span>
        </a>
        <a class="zone" href="#viviendas" data-zone="zahara">
          <img loading="lazy" src="/estatico/rsc/zona2.webp" alt="Playa de Zahara de los Atunes, en Cádiz">
          <span class="zone-in"><h3>Zahara · Atlanterra</h3><p>Apartamentos y villas junto a algunas de las mejores playas de Cádiz. Segunda residencia e inversión con alta demanda.</p><span class="go">Ver viviendas aquí →</span></span>
        </a>
        <a class="zone zone-plain" href="#viviendas" data-zone="interior">
          <span class="zone-in">
            <p class="eyebrow ojo-mostaza">Nuestra casa</p>
            <h3>Tahivilla y el interior</h3>
            <p>Casas de pueblo, fincas y parcelas en Tahivilla, Facinas, Vejer, Barbate y el campo gaditano. Precios más accesibles que en la costa y casas con patio y encanto de pueblo.</p>
            <span class="go">Ver viviendas aquí →</span>
          </span>
        </a>
      </div>
    </div>
  </section>

  <!-- SERVICIOS -->
  <section>
    <div class="wrap">
      <div class="sec-head">
        <p class="eyebrow">Servicios</p>
        <h2>Todo lo que rodea a tu casa, en un solo sitio</h2>
      </div>
      <div class="serv-grid">
        <div class="serv"><span class="ico" aria-hidden="true">🏠</span><h3>Compraventa</h3><p>Valoración, publicación, visitas, negociación, arras y notaría. Para compradores, búsqueda activa también de viviendas que aún no están en portales.</p></div>
        <div class="serv"><span class="ico" aria-hidden="true">🔑</span><h3>Alquiler</h3><p>Larga temporada y alquiler con garantías: selección de inquilino, contrato en regla y seguimiento durante todo el arrendamiento.</p></div>
        <div class="serv"><span class="ico" aria-hidden="true">🧮</span><h3>Valoración de tu vivienda</h3><p>Estimación al momento en la web y valoración completa y gratuita en tu casa, comparada con ventas y viviendas de tu zona.</p></div>
        <div class="serv"><span class="ico" aria-hidden="true">📐</span><h3>Asesoría de compra y venta</h3><p>Precio de mercado, qué papeles hacen falta y cuánto vas a pagar de gastos e impuestos. Pregunta sin compromiso.</p></div>
        <div class="serv"><span class="ico" aria-hidden="true">🏪</span><h3>Locales y parcelas</h3><p>Locales comerciales, naves y suelo en Tarifa y la provincia, con revisión de licencia y uso antes de firmar.</p></div>
        <div class="serv"><span class="ico" aria-hidden="true">📄</span><h3>Trámites</h3><p>Certificado energético, nota simple, catastro, plusvalía e impuestos de la compraventa explicados en cristiano, sin letra pequeña.</p></div>
      </div>
    </div>
  </section>

  <!-- FAQ -->
  <section class="sin-arriba">
    <div class="wrap">
      <div class="sec-head">
        <p class="eyebrow">Preguntas frecuentes</p>
        <h2>Lo que más nos preguntan</h2>
      </div>
      <div class="faq">
        <details><summary>¿Cuánto cuesta que valoréis mi casa?</summary><p>Nada. La visita y la valoración son gratuitas y sin compromiso. Te decimos a qué precio se está vendiendo de verdad en tu zona y tú decides si quieres que la pongamos a la venta con nosotros.</p></details>
        <details><summary>¿Publicáis mi dirección exacta?</summary><p>No. Publicamos la zona y las características de la vivienda, nunca su dirección. Las visitas se conciertan siempre contigo y con compradores identificados.</p></details>
        <details><summary>No veo ninguna vivienda que encaje conmigo. ¿Qué hago?</summary><p>Cuéntanos qué buscas por WhatsApp o en «¿Ninguna encaja con lo que buscas?». Avisamos antes a quienes nos han dejado su búsqueda cuando entra una vivienda nueva.</p></details>
        <details><summary>¿Cómo calculáis la valoración de la web?</summary><p>Partimos de precios por metro cuadrado publicados para tu zona, algo rebajados porque lo que se anuncia suele cerrarse por menos, y los ajustamos por tipo de vivienda, tamaño, estado, extras y parcela. Es una estimación orientativa: la valoración completa, gratuita y sin compromiso, te la damos visitando tu casa.</p></details>
        <details><summary>¿Trabajáis solo en Tarifa?</summary><p>Nuestra base está en ${sitio}, y trabajamos toda la provincia de Cádiz: Tarifa, Zahara de los Atunes, Atlanterra, Barbate, Vejer, Conil y el interior.</p></details>
        <details><summary>¿Qué gastos tiene comprar una vivienda en Andalucía?</summary><p>Además del precio: el ITP (7 % en Andalucía para vivienda usada), notaría, registro y gestoría. En cada operación te hacemos la cuenta completa antes de firmar las arras, para que no haya sorpresas.</p></details>
      </div>
    </div>
  </section>

  ${c.sobre ? `<section class="sin-arriba"><div class="wrap sobre"><h2>Quiénes somos</h2>${c.sobre.split(/\n+/).filter(Boolean).map((x) => `<p>${esc(x)}</p>`).join('')}</div></section>` : ''}
  <!-- CONTACTO -->
  <section id="contacto" class="sin-arriba">
    <div class="wrap">
      <div class="contact-house">
        <h2>Hablamos cuando quieras</h2>
        <p>Para vender, comprar, alquilar o simplemente saber cuánto vale tu casa. Sin compromiso y sin prisa.</p>
        <div class="contact-lines">
          <a href="${tel}">📞 ${verTel}</a>
          <a href="mailto:${esc(c.email)}">✉️ ${esc(c.email)}</a>
          <span>📍 ${sitio}</span>
        </div>
        <div class="contact-btns">
          <a class="btn btn-mustard" href="${esc(wa(s, `Hola, os escribo desde la web de ${c.nombre}. Quiero información.`))}" target="_blank" rel="noopener">Escribir por WhatsApp</a>
          <a class="btn btn-ghost" href="${tel}">Llamar ahora</a>
        </div>
      </div>
    </div>
  </section>
</main>

<footer>
  <div class="wrap">
    <div class="footer-in">
      <div>
        <b>${esc(c.nombre)}</b>
        <p class="pie-dir">${sitio}<br><a href="${tel}">${verTel}</a> · <a href="mailto:${esc(c.email)}">${esc(c.email)}</a></p>
      </div>
      <nav aria-label="Legal"><a href="${s.base}/aviso-legal">Aviso legal</a> &nbsp;·&nbsp; <a href="${s.base}/privacidad">Privacidad y cookies</a></nav>
    </div>
  </div>
</footer>

<div class="lightbox" id="lightbox" role="dialog" aria-modal="true" aria-label="Galería de fotos">
  <div>
    <img id="lbImg" alt="">
    <div class="lb-bar">
      <button type="button" id="lbPrev" aria-label="Foto anterior">‹</button>
      <span id="lbCount"></span>
      <button type="button" id="lbNext" aria-label="Foto siguiente">›</button>
      <button type="button" id="lbClose">Cerrar ✕</button>
    </div>
  </div>
</div>

<nav class="mobile-bar" aria-label="Contacto rápido">
  <a class="call" href="${tel}">📞 Llamar</a>
  <a class="wa" href="${esc(wa(s, 'Hola, quiero información sobre una vivienda.'))}" target="_blank" rel="noopener">WhatsApp</a>
  <a class="sell" href="#vender">Vender</a>
</nav>
</body></html>`;
}
