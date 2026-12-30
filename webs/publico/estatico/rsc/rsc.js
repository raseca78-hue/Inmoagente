/* Buscador, galería, formularios y valorador de la portada de RSC. */
(function(){
"use strict";
var WA = document.body.dataset.wa, CORREO = document.body.dataset.correo;
function waLink(text){ return "https://wa.me/" + WA + "?text=" + encodeURIComponent(text); }
/* Buscador: filtra las fichas de la web */
var op = "comprar";
var tabs = document.querySelectorAll(".tab");
var PRESU = {
  comprar: [["0-150000","Hasta 150.000 €"],["150000-300000","150.000 – 300.000 €"],["300000-500000","300.000 – 500.000 €"],["500000-","Más de 500.000 €"]],
  alquilar: [["0-600","Hasta 600 €/mes"],["600-1000","600 – 1.000 €/mes"],["1000-","Más de 1.000 €/mes"]]
};
function ponPresu(){
  document.getElementById("sPresu").innerHTML = '<option value="">Cualquiera</option>' +
    PRESU[op].map(function(p){ return '<option value="' + p[0] + '">' + p[1] + '</option>'; }).join("");
}
ponPresu();
tabs.forEach(function(t){
  t.addEventListener("click", function(){
    var nueva = t.getAttribute("data-op");
    if(nueva === "vender"){ document.getElementById("vender").scrollIntoView({behavior:"smooth"}); return; }
    tabs.forEach(function(x){ x.setAttribute("aria-selected","false"); });
    t.setAttribute("aria-selected","true");
    if(nueva !== op){ op = nueva; ponPresu(); }
  });
});
function mostrar(cumple){
  var n = 0;
  document.querySelectorAll(".card.prop").forEach(function(c){ var si = cumple(c); c.style.display = si ? "" : "none"; if(si) n++; });
  return n;
}
function marca(f){
  document.querySelectorAll("#propFilter button").forEach(function(x){ x.setAttribute("aria-pressed", x.getAttribute("data-f") === f ? "true" : "false"); });
}
function elegido(id){ var s = document.getElementById(id); return {v:s.value, t:s.options[s.selectedIndex].text}; }
function buscar(cualquierOperacion){
  var z = elegido("sZona"), t = elegido("sTipo"), p = elegido("sPresu"), r = p.v ? p.v.split("-") : null;
  var dop = op === "alquilar" ? "alquiler" : "venta";
  var n = mostrar(function(c){
    var precio = c.getAttribute("data-precio") === "" ? -1 : Number(c.getAttribute("data-precio"));
    return (cualquierOperacion || c.getAttribute("data-op") === dop) && (!z.v || c.getAttribute("data-zona") === z.v) &&
      (!t.v || c.getAttribute("data-tipo") === t.v) && (!r || (precio >= Number(r[0]) && (!r[1] || precio <= Number(r[1]))));
  });
  marca(cualquierOperacion ? "todas" : dop);
  var que = [cualquierOperacion ? "Venta y alquiler" : (op === "alquilar" ? "Alquilar" : "Comprar"), z.t];
  if(t.v) que.push(t.t);
  if(p.v) que.push(p.t);
  document.getElementById("findText").textContent = (n === 0 ? "Ahora mismo no tenemos nada así" : n === 1 ? "1 inmueble encaja" : n + " inmuebles encajan") + " · " + que.join(" · ");
  document.getElementById("findWa").href = waLink("Hola, os escribo desde la web. Busco: " + que.join(", ") + ". ¿Me avisáis cuando entre algo que encaje?");
  document.getElementById("findBar").hidden = false;
  document.getElementById("viviendas").scrollIntoView();
  document.getElementById("propFilter").scrollIntoView({block:"start"});
}
document.getElementById("searchForm").addEventListener("submit", function(e){ e.preventDefault(); buscar(false); });
document.getElementById("findReset").addEventListener("click", function(){
  document.getElementById("findBar").hidden = true; marca("todas"); mostrar(function(){ return true; });
});

/* Alerta de búsqueda */
document.getElementById("alertForm").addEventListener("submit", function(e){
  e.preventDefault();
  var texto = document.getElementById("aTexto").value.trim();
  var nombre = document.getElementById("aNombre").value.trim();
  var msg = "Hola, soy " + (nombre || "un cliente") + ". Busco: " + texto + ". Avisadme cuando entre algo así, por favor.";
  window.open(waLink(msg), "_blank");
});

/* Zonas -> enseña los inmuebles de esa zona */
document.querySelectorAll("[data-zone]").forEach(function(z){
  z.addEventListener("click", function(e){
    e.preventDefault();
    document.getElementById("sZona").value = z.getAttribute("data-zone");
    document.getElementById("sTipo").value = ""; document.getElementById("sPresu").value = "";
    buscar(true);
  });
});

/* Formulario vender */
var want = "vender";
document.querySelectorAll('.seg[aria-label="Quiero"] button').forEach(function(b){
  b.addEventListener("click", function(){
    document.querySelectorAll('.seg[aria-label="Quiero"] button').forEach(function(x){ x.setAttribute("aria-pressed","false"); });
    b.setAttribute("aria-pressed","true");
    want = b.getAttribute("data-want");
  });
});
function sellText(){
  var precio = document.getElementById("vPrecio").value;
  var m2 = document.getElementById("vM2").value;
  var lines = [
    "Hola, soy " + document.getElementById("vNombre").value.trim() + ".",
    "Quiero " + (want === "valorar" ? "una valoración de mi casa" : want + " mi casa") + ".",
    "Tipo: " + document.getElementById("vTipo").value,
    "Zona: " + document.getElementById("vZona").value.trim(),
    m2 ? "Metros aprox.: " + m2 + " m²" : null,
    "Dormitorios: " + document.getElementById("vHab").value,
    "Estado: " + document.getElementById("vEstado").value,
    precio ? "Precio que tengo en mente: " + Number(precio).toLocaleString("es-ES") + " €" : null,
    "Mi teléfono: " + document.getElementById("vTel").value.trim(),
    document.getElementById("vMsg").value.trim() ? "Notas: " + document.getElementById("vMsg").value.trim() : null
  ].filter(Boolean);
  return lines.join("\n");
}
document.getElementById("sellForm").addEventListener("submit", function(e){
  e.preventDefault();
  window.open(waLink(sellText()), "_blank");
});
document.getElementById("sellMail").addEventListener("click", function(){
  var form = document.getElementById("sellForm");
  if(!form.reportValidity()) return;
  window.location.href = "mailto:" + CORREO + "?subject=" +
    encodeURIComponent("Quiero " + want + " mi casa — RSC Inmobiliaria") +
    "&body=" + encodeURIComponent(sellText());
});


/* Galería de propiedades + filtro */
var lb = document.getElementById("lightbox"), lbImg = document.getElementById("lbImg"),
    lbCount = document.getElementById("lbCount"), lbCard = null;
function galSet(card, i){
  var n = Number(card.getAttribute("data-n"));
  i = ((i % n) + n) % n;
  card.setAttribute("data-i", i);
  var src = card._fotos[i];
  card.querySelector(".gal-main").src = src;
  var c = card.querySelector(".gal-count"); if(c) c.textContent = (i+1) + " / " + n;
  return src;
}
document.querySelectorAll(".card.prop").forEach(function(card){
  card.setAttribute("data-i","0");
  card._fotos = JSON.parse(card.getAttribute("data-fotos") || "[]");
  var prev = card.querySelector(".prev"), next = card.querySelector(".next");
  if(prev) prev.addEventListener("click", function(){ galSet(card, Number(card.getAttribute("data-i"))-1); });
  if(next) next.addEventListener("click", function(){ galSet(card, Number(card.getAttribute("data-i"))+1); });
  card.querySelector(".gal").addEventListener("click", function(e){
    if(e.target.closest(".gal-btn") || !card._fotos.length) return;
    lbCard = card;
    lbImg.src = card.querySelector(".gal-main").src;
    lbImg.alt = "Foto de " + card.getAttribute("data-title");
    lbCount.textContent = (Number(card.getAttribute("data-i"))+1) + " / " + card.getAttribute("data-n") + " · " + card.getAttribute("data-title");
    var varias = card._fotos.length > 1 ? "" : "none";
    document.getElementById("lbPrev").style.display = varias; document.getElementById("lbNext").style.display = varias;
    lb.classList.add("open"); document.getElementById("lbClose").focus();
  });
});
function lbStep(d){
  if(!lbCard) return;
  lbImg.src = galSet(lbCard, Number(lbCard.getAttribute("data-i"))+d);
  lbCount.textContent = (Number(lbCard.getAttribute("data-i"))+1) + " / " + lbCard.getAttribute("data-n") + " · " + lbCard.getAttribute("data-title");
}
document.getElementById("lbPrev").addEventListener("click", function(){ lbStep(-1); });
document.getElementById("lbNext").addEventListener("click", function(){ lbStep(1); });
document.getElementById("lbClose").addEventListener("click", function(){ lb.classList.remove("open"); });
lb.addEventListener("click", function(e){ if(e.target === lb) lb.classList.remove("open"); });
document.addEventListener("keydown", function(e){
  if(!lb.classList.contains("open")) return;
  if(e.key === "Escape") lb.classList.remove("open");
  if(e.key === "ArrowLeft") lbStep(-1);
  if(e.key === "ArrowRight") lbStep(1);
});
/* Deslizar con el dedo */
function deslizar(el, fn){
  var x = null, y = 0;
  el.addEventListener("touchstart", function(e){ x = e.touches.length === 1 ? e.touches[0].clientX : null; y = e.touches[0].clientY; }, {passive:true});
  el.addEventListener("touchend", function(e){
    if(x === null) return;
    var dx = e.changedTouches[0].clientX - x, dy = e.changedTouches[0].clientY - y; x = null;
    if(Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) fn(dx < 0 ? 1 : -1);
  }, {passive:true});
}
document.querySelectorAll(".card.prop").forEach(function(card){
  if(card._fotos.length > 1) deslizar(card.querySelector(".gal"), function(d){ galSet(card, Number(card.getAttribute("data-i"))+d); });
});
deslizar(lbImg, function(d){ if(lbCard && lbCard._fotos.length > 1) lbStep(d); });
document.querySelectorAll("#propFilter button").forEach(function(b){
  b.addEventListener("click", function(){
    document.querySelectorAll("#propFilter button").forEach(function(x){ x.setAttribute("aria-pressed","false"); });
    b.setAttribute("aria-pressed","true");
    document.getElementById("findBar").hidden = true;
    var f = b.getAttribute("data-f");
    mostrar(function(c){ return f === "todas" || c.getAttribute("data-op") === f; });
  });
});

/* Valorador de vivienda: referencias públicas €/m² (idealista / Gloval, 2026), algo rebajadas.
   "suelo" = €/m² que se suma por la parcela que excede de lo construido (primeros 1.000 m²; el resto a 2 €/m²).
   Son valores orientativos: cámbialos aquí si tu experiencia en la zona dice otra cosa. */
var ZONAS = {
  tarifa:   { base:4000, suelo:250, label:"Tarifa (casco y Los Lances)",
    ref:"Tarifa: 4.489 €/m² de oferta (idealista, oct. 2026) y 3.934 €/m² de valor medio (Gloval, 2025)." },
  lentiscal:{ base:3000, suelo:30, label:"Campo de Tarifa (El Lentiscal, Bolonia…)",
    ref:"Casas en Tarifa y Vejer: 3.252 €/m² de oferta (CASAFARI, T3 2026)." },
  zahara:   { base:4000, suelo:250, label:"Zahara de los Atunes · Atlanterra",
    ref:"Zahara de los Atunes: 4.586 €/m² de oferta (idealista, oct. 2026)." },
  facinas:  { base:2400, suelo:180, label:"Facinas",
    ref:"Interior de Tarifa (Facinas): en torno a 2.450 €/m² en escritura de pisos (Notariado, 2026); las casas cotizan algo por debajo." },
  tahivilla:{ base:1900, suelo:90, label:"Tahivilla y campo interior",
    ref:"Provincia de Cádiz: 2.554 €/m² de oferta (idealista, oct. 2026), con el interior por debajo de la costa." },
  provincia:{ base:2550, suelo:100, label:"Barbate, Vejer, Conil y resto de Cádiz",
    ref:"Barbate 2.815 €/m² y provincia de Cádiz 2.554 €/m² de oferta (idealista, oct. 2026)." }
};
var TIPO = { casa:[0,"Casa / chalet"], piso:[5,"Piso / apartamento"], atico:[12,"Ático"], finca:[-15,"Finca / casa de campo"], local:[-10,"Local / oficina"] };
var ESTADO = { reformada:[12,"Reformada / como nueva"], bueno:[0,"Buen estado"], actualizar:[-12,"A actualizar"], reforma:[-28,"Necesita reforma importante"] };
var EXTRAS = { terraza:[4,"Terraza / balcón"], patio:[5,"Patio o jardín"], garaje:[4,"Garaje"], vistas:[10,"Vistas al mar"],
               piscina:[5,"Piscina"], chimenea:[2,"Chimenea"], trastero:[2,"Trastero"], ascensor:[3,"Ascensor"], turistica:[6,"Licencia turística"] };
function num(n){ return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "."); }
function eur(n){ return num(Math.round(n/1000)*1000) + " €"; }
function pct(p){ return (p>0?"+":"") + p + " %"; }
var valState = {};
function valorar(){
  var zonaK = document.getElementById("valZona").value, zona = ZONAS[zonaK];
  var tipoK = document.getElementById("valTipo").value;
  var estadoK = document.getElementById("valEstado").value;
  var m2 = Math.max(20, Math.min(2000, Number(document.getElementById("valM2").value) || 0));
  var dorm = document.getElementById("valDorm").value, banos = document.getElementById("valBanos").value;
  var extras = [];
  document.querySelectorAll("#valExtras button[aria-pressed='true']").forEach(function(b){ extras.push(b.getAttribute("data-x")); });

  var rows = [["Precio de partida en " + zona.label, num(zona.base) + " €/m²"]];
  var factor = 1;
  function adj(p, label){ if(p !== 0){ factor *= (1 + p/100); rows.push([label, pct(p)]); } }
  adj(TIPO[tipoK][0], "Tipo: " + TIPO[tipoK][1]);
  adj(ESTADO[estadoK][0], "Estado: " + ESTADO[estadoK][1]);
  /* Dormitorios/baños en relación con el tamaño: más estancias por m², algo más de valor */
  var dormN = dorm === "6 o más" ? 6 : Number(dorm), banosN = banos === "4 o más" ? 4 : Number(banos);
  if(m2 > 120) adj(Math.round((Math.pow(m2/120, -0.2) - 1)*100), "Tamaño: a más metros, menos precio por m²");
  var ratio = m2 / Math.max(1, dormN);
  if(ratio < 22) adj(-4, dorm + " dormitorios en " + m2 + " m² (estancias pequeñas)");
  if(banosN >= 2 && dormN >= 3) adj(3, banos + " baños");
  else if(banosN === 1 && dormN >= 4) adj(-3, "Solo 1 baño para " + dorm + " dormitorios");
  extras.forEach(function(x){ adj(EXTRAS[x][0], EXTRAS[x][1]); });

  var m2price = zona.base * factor;
  var parcela = (tipoK === "casa" || tipoK === "finca") ? Math.max(0, Number(document.getElementById("valParcela").value) || 0) : 0;
  var libre = Math.max(0, parcela - m2), eurSuelo = tipoK === "finca" ? Math.min(30, zona.suelo) : zona.suelo;
  var valSuelo = Math.min(libre, 1000) * eurSuelo + Math.max(0, libre - 1000) * 2;
  document.getElementById("valParcelaBox").style.display = (tipoK === "casa" || tipoK === "finca") ? "" : "none";
  var mid = m2price * m2 + valSuelo, lo = mid * 0.85, hi = mid * 1.15;
  rows.push(["Precio estimado de tu vivienda", num(m2price) + " €/m²"]);
  rows.push(["Superficie", m2 + " m²"]);
  if(valSuelo > 0) rows.push(["Parcela libre: " + num(libre) + " m²", "+" + eur(valSuelo)]);

  document.getElementById("valRange").textContent = eur(lo) + " – " + eur(hi);
  document.getElementById("valMid").textContent = "Valor central estimado: " + eur(mid) + " · " +
    TIPO[tipoK][1] + " de " + m2 + " m², " + dorm + " dorm. y " + banos + " baño(s) en " + zona.label + ".";
  document.getElementById("valBreak").innerHTML = rows.map(function(r){
    return "<li><span>" + r[0] + "</span><b>" + r[1] + "</b></li>"; }).join("");
  document.getElementById("valComps").innerHTML = "<li><span>" + zona.ref + "</span></li>";

  var nombre = document.getElementById("valNombre").value.trim();
  var extrasTxt = extras.length ? extras.map(function(x){ return EXTRAS[x][1]; }).join(", ") : "sin extras señalados";
  var msg = "Hola" + (nombre ? ", soy " + nombre : "") + ". He valorado mi vivienda en la web de RSC Inmobiliaria y quiero la valoración completa y gratuita.\n" +
    "Zona: " + zona.label + "\nTipo: " + TIPO[tipoK][1] + "\nSuperficie: " + m2 + " m²\nDormitorios: " + dorm + " · Baños: " + banos +
    (parcela ? "\nParcela: " + num(parcela) + " m²" : "") + "\nEstado: " + ESTADO[estadoK][1] + "\nExtras: " + extrasTxt +
    "\nEstimación de la web: " + eur(lo) + " – " + eur(hi) + " (central " + eur(mid) + ").";
  document.getElementById("valWa").href = waLink(msg);
  document.getElementById("valMail").href = "mailto:" + CORREO + "?subject=" +
    encodeURIComponent("Valoración completa de mi vivienda — RSC Inmobiliaria") + "&body=" + encodeURIComponent(msg);
}
document.querySelectorAll("#valExtras button").forEach(function(b){
  b.addEventListener("click", function(){
    b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") === "true" ? "false" : "true");
    valorar();
  });
});
["valZona","valTipo","valM2","valParcela","valDorm","valBanos","valEstado","valNombre"].forEach(function(id){
  document.getElementById(id).addEventListener("input", valorar);
  document.getElementById(id).addEventListener("change", valorar);
});
valorar();
})();
