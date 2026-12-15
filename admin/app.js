/* App del dueño de TÉCNICO IT. Los datos que edita son los de ../datos.js. */
const { firebase: conexion, EQUIPOS, PC, inicial, copiar, normalizar, gs, escapar, tarifa } = window.TecnicoIT;
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];
const esDemo = !conexion || new URLSearchParams(location.search).has('demo');

/* =====================================================================
   Almacenes: Firebase o modo de prueba, con las mismas funciones
   ===================================================================== */
async function almacenFirebase() {
  const base = 'https://www.gstatic.com/firebasejs/12.6.0/firebase';
  const [{ initializeApp }, auth, fs] = await Promise.all([import(`${base}-app.js`), import(`${base}-auth.js`), import(`${base}-firestore.js`)]);
  const app = initializeApp(conexion);
  const sesion = auth.getAuth(app);
  sesion.languageCode = 'es';
  const db = fs.getFirestore(app);
  const config = fs.doc(db, 'publico', 'config');
  const pedidos = fs.collection(db, 'pedidos');
  return {
    observarSesion: (fn) => auth.onAuthStateChanged(sesion, fn),
    entrar: (correo, clave) => auth.signInWithEmailAndPassword(sesion, correo, clave),
    recuperar: (correo) => auth.sendPasswordResetEmail(sesion, correo),
    salir: () => auth.signOut(sesion),
    observarDatos: (fn, mal) => fs.onSnapshot(config, (d) => fn(d.exists() ? d.data() : null), mal),
    guardarDatos: (d) => fs.setDoc(config, { ...d, actualizado: fs.serverTimestamp() }),
    observarPedidos: (fn, mal) => fs.onSnapshot(fs.query(pedidos, fs.orderBy('creado', 'desc'), fs.limit(300)),
      (s) => fn(s.docs.map((d) => ({ ...d.data(), id: d.id, creado: d.data().creado?.toDate() ?? new Date() }))), mal),
    cambiarEstado: (id, estado) => fs.updateDoc(fs.doc(pedidos, id), { estado }),
    borrarPedido: (id) => fs.deleteDoc(fs.doc(pedidos, id))
  };
}

function almacenDemo() {
  const CLAVE = 'tecnicoit.demo';
  const hace = (min) => new Date(Date.now() - min * 60000);
  const comun = { aprox: false, estado: 'nuevo' };
  let pedidos = [
    { ...comun, id: 'a', creado: hace(12), servicio: 'PS4 FULL (Promo de Diciembre)', precio: 130000, transporte: 15000, total: 145000, km: 3.9, equipo: 'PS4', detalle: 'Hace mucho ruido', modalidad: 'A domicilio', zona: 'Centro', ubicacion: 'https://maps.google.com/?q=-25.282200,-57.635100', cuando: 'por la mañana', nombre: 'Cliente de ejemplo 1', apellido: 'Pérez', documento: '1234567', telefono: '0981 555 001' },
    { ...comun, id: 'b', creado: hace(190), servicio: 'PLAN PRO / GAMER', precio: 160000, transporte: 0, total: 160000, km: null, equipo: 'PC Gamer', detalle: '', modalidad: 'En el taller', zona: '', ubicacion: '', cuando: 'A coordinar', nombre: 'Cliente de ejemplo 2', apellido: 'Pérez', telefono: '0981 555 002' },
    { ...comun, id: 'c', creado: hace(1600), servicio: 'PLAN FULL + UPGRADE', precio: 220000, transporte: 35000, total: 255000, km: 21.5, equipo: 'Notebook', detalle: 'Consulta por SSD de 1 TB', modalidad: 'Retiro y entrega coordinada', zona: 'Villa Morra', ubicacion: 'https://maps.google.com/?q=-25.295000,-57.580000', cuando: 'por la tarde', nombre: 'Cliente de ejemplo 3', apellido: 'Pérez', documento: '4567890', telefono: '0981 555 003', estado: 'curso' }
  ];
  let avisarPedidos = () => {};
  let avisarDatos = () => {};
  return {
    observarSesion: (fn) => fn({}),
    salir: async () => {},
    observarDatos: (fn) => {
      avisarDatos = fn;
      let d = null;
      try { d = JSON.parse(localStorage.getItem(CLAVE)); } catch { /* sin almacenamiento */ }
      fn(d);
    },
    guardarDatos: async (d) => { localStorage.setItem(CLAVE, JSON.stringify(d)); avisarDatos(copiar(d)); },
    observarPedidos: (fn) => { avisarPedidos = () => fn([...pedidos]); avisarPedidos(); },
    cambiarEstado: async (id, estado) => { pedidos = pedidos.map((p) => p.id === id ? { ...p, estado } : p); avisarPedidos(); },
    borrarPedido: async (id) => { pedidos = pedidos.filter((p) => p.id !== id); avisarPedidos(); }
  };
}

/* =====================================================================
   Estado y utilidades
   ===================================================================== */
// Deja siempre los mismos campos en el mismo orden: Firestore los devuelve
// en otro orden y, al comparar, parecería que hay cambios.
const ordenar = (d) => {
  const n = normalizar(d);
  const vacio = (modelo, k) => k === 'visible' ? true : typeof modelo[k] === 'string' ? '' : typeof modelo[k] === 'boolean' ? false : Array.isArray(modelo[k]) ? [] : null;
  const como = (modelo, x) => Object.fromEntries(Object.keys(modelo).map((k) => [k, x[k] ?? vacio(modelo, k)]));
  const { taller } = n.negocio;
  return {
    negocio: { ...como(inicial.negocio, n.negocio), taller: taller ? { lat: taller.lat, lng: taller.lng } : null },
    transporte: {
      kmMaximo: n.transporte.kmMaximo,
      retiro: como(inicial.transporte.retiro, n.transporte.retiro),
      domicilio: como(inicial.transporte.domicilio, n.transporte.domicilio)
    },
    planes: n.planes.map((p) => como(inicial.planes[0], p)),
    promos: { ...como(inicial.promos, n.promos), lista: n.promos.lista.map((p) => como(inicial.promos.lista[0], p)) }
  };
};

let almacen;
let guardado = ordenar(null);    // lo publicado
let borrador = copiar(guardado); // lo que se está editando
let pedidos = [];
let seccion = 'pedidos';
let filtro = 'nuevo';
let buscado = '';                // búsqueda de pedidos por nombre, cédula o teléfono
const abiertos = new Set();      // tarjetas desplegadas

const hayCambios = () => JSON.stringify(guardado) !== JSON.stringify(borrador);
const leerRuta = (ruta) => ruta.split('.').reduce((o, k) => o?.[k], borrador);
const escribirRuta = (ruta, valor) => {
  const claves = ruta.split('.');
  const ultima = claves.pop();
  claves.reduce((o, k) => o[k], borrador)[ultima] = valor;
};

let relojToast;
const avisar = (texto) => {
  $('#toast').textContent = texto;
  $('#toast').classList.add('visible');
  clearTimeout(relojToast);
  relojToast = setTimeout(() => $('#toast').classList.remove('visible'), 3200);
};

const confirmar = (texto, boton) => new Promise((listo) => {
  const d = $('#dialogo');
  $('#dialogo-texto').textContent = texto;
  $('#dialogo-si').textContent = boton;
  d.returnValue = 'no';
  d.addEventListener('close', () => listo(d.returnValue === 'si'), { once: true });
  d.showModal();
});

const mensajeError = (error) => {
  console.error(error);
  return error?.code === 'permission-denied'
    ? 'Esta cuenta no tiene permiso. Revisá el UID en las reglas de Firestore.'
    : 'No se pudo conectar. Revisá tu internet y probá de nuevo.';
};

/* =====================================================================
   Campos: cada uno apunta a una ruta de "borrador"
   ===================================================================== */
const idCampo = (ruta) => `c-${ruta.replaceAll('.', '-')}`;
const numeroEditable = (v, tipo) => v === null || v === undefined || Number.isNaN(v) ? ''
  : tipo === 'km' ? String(v).replace('.', ',') : String(v).replace(/\B(?=(\d{3})+$)/g, '.');

const campo = (ruta, titulo, { tipo = 'texto', ayuda = '', unidad = '', max = 120 } = {}) => {
  const id = idCampo(ruta);
  const valor = leerRuta(ruta);
  const comun = `id="${id}" data-ruta="${ruta}" data-tipo="${tipo}" aria-describedby="${id}-e"`;
  const control = tipo === 'lineas' ? `<textarea ${comun} maxlength="1500">${escapar((valor ?? []).join('\n'))}</textarea>`
    : tipo === 'parrafo' ? `<textarea ${comun} maxlength="${max}">${escapar(valor)}</textarea>`
    : tipo === 'texto' ? `<input ${comun} maxlength="${max}" value="${escapar(valor)}">`
    : `<input ${comun} inputmode="${tipo === 'km' ? 'decimal' : 'numeric'}" maxlength="12" value="${numeroEditable(valor, tipo)}">`;
  return `<div class="campo"><label for="${id}">${titulo}</label>
    ${unidad ? `<div class="unidad">${control}<span>${unidad}</span></div>` : control}
    ${ayuda ? `<small>${ayuda}</small>` : ''}<p class="error" id="${id}-e"></p></div>`;
};

const llave = (ruta, titulo, ayuda = '') => `<label class="llave"><span>${titulo}${ayuda ? `<small>${ayuda}</small>` : ''}</span>
  <input type="checkbox" role="switch" data-ruta="${ruta}" data-tipo="llave" ${leerRuta(ruta) ? 'checked' : ''}></label>`;

const equipos = (ruta) => `<fieldset><legend>Equipos para los que sirve</legend>
  <div class="opciones" id="${idCampo(ruta)}" data-equipos="${ruta}">${EQUIPOS.map((e) => `<label><input type="checkbox" value="${e}" ${leerRuta(ruta)?.includes(e) ? 'checked' : ''}>${e}</label>`).join('')}</div>
  <p class="error" id="${idCampo(ruta)}-e"></p></fieldset>`;

// Convierte lo escrito al valor que se guarda. Un número inválido queda en NaN y lo marca la validación.
const interpretar = (el) => {
  const t = el.value.trim();
  switch (el.dataset.tipo) {
    case 'llave': return el.checked;
    case 'lineas': return t.split('\n').map((l) => l.trim()).filter(Boolean);
    case 'km': return t === '' ? null : /^\d+([.,]\d+)?$/.test(t) ? Number(t.replace(',', '.')) : NaN;
    case 'gs': return t === '' ? null : /^[\d.\s]+$/.test(t) ? Number(t.replace(/\D/g, '')) : NaN;
    default: return t;
  }
};

/* =====================================================================
   Sección: pedidos
   ===================================================================== */
const ESTADOS = { nuevo: 'Nuevos', curso: 'En curso', terminado: 'Listos', cancelado: 'Cancelados' };

const fecha = (d) => {
  const min = Math.round((Date.now() - d) / 60000);
  if (min < 1) return 'recién';
  if (min < 60) return `hace ${min} min`;
  const hora = d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit', hour12: false });
  const dia = new Date().toDateString() === d.toDateString() ? 'hoy' : d.toLocaleDateString('es', { weekday: 'short', day: 'numeric', month: 'short' });
  return `${dia}, ${hora}`;
};

// Número con código de país para wa.me: 0981… y 981… son de Paraguay.
const internacional = (t) => {
  const n = String(t ?? '').replace(/\D/g, '');
  return n.startsWith('0') ? `595${n.slice(1)}` : /^9\d{8}$/.test(n) ? `595${n}` : n;
};

// Los pedidos los puede escribir cualquiera desde la página: todo se escapa y solo se enlaza a Google Maps.
const tarjetaPedido = (p) => {
  const mapaOk = /^https:\/\/maps\.google\.com\/\?q=-?[\d.]+,-?[\d.]+$/.test(p.ubicacion);
  const km = typeof p.km === 'number' ? ` (${String(p.km).replace('.', ',')} km${p.aprox ? ', aprox.' : ''})` : '';
  const filas = [
    ['Teléfono', p.telefono ? `<a href="tel:+${internacional(p.telefono)}">${escapar(p.telefono)}</a> · <a href="https://wa.me/${internacional(p.telefono)}" target="_blank" rel="noopener">WhatsApp</a>` : ''],
    ['Cédula', escapar(/^\d{4,}$/.test(p.documento ?? '') ? p.documento.replace(/\B(?=(\d{3})+$)/g, '.') : p.documento)],
    ['Equipo', escapar(p.equipo)],
    ['Detalle', escapar(p.detalle)],
    ['Modalidad', escapar(p.modalidad)],
    ['Zona', escapar(p.zona)],
    ['Ubicación', mapaOk ? `<a href="${escapar(p.ubicacion)}" target="_blank" rel="noopener">Abrir en Google Maps</a>` : ''],
    ['Cuándo', escapar(p.cuando)],
    ['Servicio', escapar(gs(p.precio))],
    ['Transporte', p.transporte === 0 ? 'Sin costo' : escapar(gs(p.transporte) + km)]
  ].filter(([, v]) => v);
  const boton = (estado, texto, clase = '') => `<button class="btn ${clase}" type="button" data-pedido="${escapar(p.id)}" data-estado="${estado}">${texto}</button>`;
  const acciones = p.estado === 'nuevo' ? boton('curso', 'Aceptar', 'principal') + boton('cancelado', 'Cancelar')
    : p.estado === 'curso' ? boton('terminado', 'Marcar como listo', 'principal') + boton('nuevo', 'Volver a nuevos') + boton('cancelado', 'Cancelar')
    : boton('curso', 'Reabrir') + boton('borrar', 'Eliminar', 'peligro');
  return `<article class="tarjeta">
    <div class="pedido-cabeza">
      <div><h2>${escapar([p.nombre, p.apellido].filter(Boolean).join(' '))}</h2><p class="suave">${escapar(p.servicio)}${buscado ? ` · ${ESTADOS[p.estado] ?? ''}` : ''}</p></div>
      <div><p class="total">${escapar(gs(p.total))}</p><p class="suave chico">${fecha(p.creado)}</p></div>
    </div>
    <dl>${filas.map(([t, v]) => `<div><dt>${t}</dt><dd>${v}</dd></div>`).join('')}</dl>
    <div class="acciones">${acciones}</div>
  </article>`;
};

// Busca sin importar tildes, mayúsculas ni los puntos de la cédula o los espacios del teléfono.
const plano = (t) => String(t ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const coincidePedido = (p, q) => {
  const texto = plano(q).trim();
  const cifras = texto.replace(/[^0-9a-z]/g, '');
  return plano(`${p.nombre} ${p.apellido ?? ''}`).includes(texto)
    || (cifras.length >= 3 && [p.documento, p.telefono].some((x) => plano(x).replace(/[^0-9a-z]/g, '').includes(cifras)));
};

// Con algo escrito en el buscador se busca en todos los estados.
const listaPedidos = () => {
  const visibles = buscado.trim() ? pedidos.filter((p) => coincidePedido(p, buscado)) : pedidos.filter((p) => p.estado === filtro);
  return visibles.map(tarjetaPedido).join('') || `<p class="vacio">${buscado.trim() ? 'No hay pedidos de ese cliente.' : filtro === 'nuevo' ? 'No hay pedidos nuevos.' : 'No hay pedidos en este estado.'}</p>`;
};

const verPedidos = () => `<div class="filtros" role="group" aria-label="Estado de los pedidos">
      ${Object.entries(ESTADOS).map(([e, t]) => `<button type="button" data-filtro="${e}" aria-pressed="${e === filtro && !buscado.trim()}"><b>${pedidos.filter((p) => p.estado === e).length}</b>${t}</button>`).join('')}
    </div>
    <input class="buscar" type="search" id="buscar-pedido" value="${escapar(buscado)}" placeholder="Buscar por nombre, apellido o cédula" aria-label="Buscar pedidos por nombre, apellido o cédula" autocomplete="off">
    <p class="ayuda">Un pedido se guarda cuando el cliente toca «Enviar» en la página. Si no te llegó el WhatsApp, puede que no lo haya mandado: escribile vos.</p>
    <div class="lista-pedidos" id="lista-pedidos">${listaPedidos()}</div>`;

/* =====================================================================
   Secciones: planes y promos
   ===================================================================== */
const accionesItem = (lista, i, total) => `<div class="acciones">
  <button class="btn" type="button" data-mover="${lista}.${i}" data-hacia="-1" ${i === 0 ? 'disabled' : ''}>Subir</button>
  <button class="btn" type="button" data-mover="${lista}.${i}" data-hacia="1" ${i === total - 1 ? 'disabled' : ''}>Bajar</button>
  <button class="btn peligro" type="button" data-quitar="${lista}.${i}">Eliminar</button></div>`;

const desplegable = (p, cuerpo) => `<details class="tarjeta" data-id="${escapar(p.id)}" ${abiertos.has(p.id) ? 'open' : ''}>
  <summary><h3>${escapar(p.nombre) || 'Sin nombre'}</h3>
    <span class="suave">${Number.isFinite(p.precio) ? gs(p.precio) : 'Sin precio'}${p.visible ? '' : ' · Oculto'}${p.destacado ? ' · Destacado' : ''}</span></summary>
  <div class="cuerpo">${cuerpo}</div></details>`;

const verPlanes = () => `${borrador.planes.map((p, i) => desplegable(p, `
    ${llave(`planes.${i}.visible`, 'Visible en la página')}
    ${llave(`planes.${i}.destacado`, 'Destacado', 'Se marca como «el más elegido»')}
    <div class="fila">${campo(`planes.${i}.nombre`, 'Nombre', { max: 60 })}${campo(`planes.${i}.precio`, 'Precio en guaraníes', { tipo: 'gs' })}</div>
    ${campo(`planes.${i}.incluye`, 'Qué incluye', { tipo: 'lineas', ayuda: 'Una línea por cada punto.' })}
    ${equipos(`planes.${i}.equipos`)}
    ${accionesItem('planes', i, borrador.planes.length)}`)).join('')}
  <button class="btn" type="button" data-agregar="planes">Agregar un plan</button>`;

const DIBUJOS = { ps4: 'PS4', ps5: 'PS5', pc: 'Una PC', combo: 'Dos PC', notebook: 'Notebook' };

const verPromos = () => `<section class="tarjeta">
    ${llave('promos.activas', 'Mostrar las promos en la página', 'Vale para todos los clientes')}
    ${campo('promos.temporada', 'Temporada', { max: 30, ayuda: 'Aparece como «Promos de …». Si una promo lleva este nombre, también se actualiza.' })}
    ${campo('promos.intro', 'Texto de presentación', { tipo: 'parrafo', max: 200 })}
  </section>
  ${borrador.promos.lista.map((p, i) => {
    const base = `promos.lista.${i}`;
    const idDibujo = idCampo(`${base}.dibujo`);
    return desplegable(p, `
    ${llave(`${base}.visible`, 'Visible en la página')}
    <div class="fila">${campo(`${base}.nombre`, 'Nombre', { max: 60 })}${campo(`${base}.detalle`, 'Aclaración (opcional)', { max: 80 })}</div>
    <div class="fila">${campo(`${base}.precio`, 'Precio de promo', { tipo: 'gs' })}${campo(`${base}.antes`, 'Precio anterior (opcional)', { tipo: 'gs', ayuda: 'Se muestra tachado, con el ahorro.' })}</div>
    ${campo(`${base}.nota`, 'Etiqueta (opcional)', { max: 40, ayuda: 'Reemplaza a «Ahorrás Gs. …».' })}
    ${campo(`${base}.incluye`, 'Qué incluye', { tipo: 'lineas', ayuda: 'Una línea por cada punto.' })}
    ${equipos(`${base}.equipos`)}
    <div class="campo"><label for="${idDibujo}">Dibujo</label><select id="${idDibujo}" data-ruta="${base}.dibujo">
      ${Object.entries(DIBUJOS).map(([v, t]) => `<option value="${v}" ${p.dibujo === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    ${accionesItem('promos.lista', i, borrador.promos.lista.length)}`);
  }).join('')}
  <button class="btn" type="button" data-agregar="promos.lista">Agregar una promo</button>`;

/* =====================================================================
   Sección: transporte
   ===================================================================== */
const tramo = (clave, titulo, cuenta) => `<section class="tarjeta">
  <div><h2>${titulo}</h2><p class="suave">${cuenta}</p></div>
  <div class="fila">${campo(`transporte.${clave}.kmBase`, 'Primer tramo: hasta', { tipo: 'km', unidad: 'km' })}${campo(`transporte.${clave}.precioBase`, 'Cuesta', { tipo: 'gs', unidad: 'Gs.' })}</div>
  <div class="fila">${campo(`transporte.${clave}.kmExtra`, 'Después, por cada', { tipo: 'km', unidad: 'km más' })}${campo(`transporte.${clave}.precioExtra`, 'Se suma', { tipo: 'gs', unidad: 'Gs.' })}</div></section>`;

const verTransporte = () => `<section class="tarjeta">
    ${campo('transporte.kmMaximo', 'Distancia máxima de atención', { tipo: 'km', unidad: 'km de ida', ayuda: 'Se mide desde el taller y vale para las dos modalidades. Dejalo vacío para no poner límite.' })}</section>
  ${tramo('retiro', 'Retiro y entrega', 'Se cobra por los kilómetros de ida y vuelta.')}
  ${tramo('domicilio', 'A domicilio', 'Se cobra solo por los kilómetros de ida.')}
  <section class="tarjeta"><h2>Así queda el precio</h2><table id="ejemplos"></table></section>`;

const pintarEjemplos = () => {
  if (!$('#ejemplos')) return;
  const { kmMaximo, retiro, domicilio } = borrador.transporte;
  const valido = (t) => Object.values(t).every((n) => Number.isFinite(n)) && t.kmExtra > 0;
  const celda = (t, km) => valido(t) ? gs(tarifa(t, km)) : '—';
  $('#ejemplos').innerHTML = `<thead><tr><th scope="col">Distancia al cliente</th><th scope="col">Retiro y entrega</th><th scope="col">A domicilio</th></tr></thead>
    <tbody>${[3, 5, 10, 15, 20, 30].map((km) => `<tr><td>${km} km</td>${Number.isFinite(kmMaximo) && km > kmMaximo
      ? '<td colspan="2" class="suave">Fuera de zona</td>'
      : `<td>${celda(retiro, km * 2)}</td><td>${celda(domicilio, km)}</td>`}</tr>`).join('')}</tbody>`;
};

/* =====================================================================
   Sección: negocio
   ===================================================================== */
const verNegocio = () => `<section class="tarjeta"><h2>Contacto</h2><div class="fila">
    ${campo('negocio.whatsapp', 'WhatsApp que recibe los pedidos', { max: 20, ayuda: 'Con código de país, sin el +. Ej.: 595992596451' })}
    ${campo('negocio.instagram', 'Usuario de Instagram', { max: 31, ayuda: 'Sin la @.' })}</div></section>
  <section class="tarjeta"><h2>Textos de la portada</h2>
    ${campo('negocio.titulo', 'Título', { max: 80 })}
    ${campo('negocio.intro', 'Presentación', { tipo: 'parrafo', max: 300 })}
    ${campo('negocio.aviso', 'Barra superior', { max: 80 })}</section>
  <section class="tarjeta"><div><h2>Ubicación del taller</h2>
    <p class="suave">Desde acá se mide la distancia. Tocá el mapa o arrastrá el pin. Este punto queda a la vista en los datos públicos de la página.</p></div>
    <div id="mapa" role="group" aria-label="Mapa del taller"></div>
    <button class="btn" type="button" id="aca-estoy">Usar mi ubicación actual</button></section>`;

let mapa = null;
let cargaLeaflet = null;
let moverTaller = () => {};
const CDN = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet';
const cargar = (etiqueta, datos) => new Promise((ok, mal) => {
  document.head.append(Object.assign(document.createElement(etiqueta), datos, { crossOrigin: 'anonymous', onload: ok, onerror: mal }));
});

async function abrirMapa() {
  try {
    cargaLeaflet ??= Promise.all([
      cargar('link', { rel: 'stylesheet', integrity: 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=', href: `${CDN}.css` }),
      cargar('script', { integrity: 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=', src: `${CDN}.js` })
    ]);
    await cargaLeaflet;
  } catch {
    cargaLeaflet = null;
    if ($('#mapa')) $('#mapa').outerHTML = '<p class="error">No se pudo cargar el mapa. Revisá tu internet y volvé a entrar a esta sección.</p>';
    return;
  }
  if (!$('#mapa') || mapa) return; // ya se cambió de sección
  const punto = borrador.negocio.taller ?? { lat: -25.2867, lng: -57.6333 };
  mapa = L.map('mapa', { scrollWheelZoom: false }).setView(punto, 16);
  mapa.attributionControl.setPrefix(false);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }).addTo(mapa);
  const pin = L.marker(punto, {
    draggable: true, alt: 'Taller',
    icon: L.divIcon({ className: 'pin', iconSize: [38, 46], iconAnchor: [19, 45], html: '<svg viewBox="0 0 38 46" width="38" height="46"><path d="M19 45C10 32 3 26 3 17a16 16 0 0 1 32 0c0 9-7 15-16 28z" fill="#0077FF" stroke="#fff" stroke-width="2.5"/><circle cx="19" cy="17" r="6" fill="#fff"/></svg>' })
  }).addTo(mapa);
  moverTaller = (p, centrar) => {
    const { lat, lng } = L.latLng(p.lat, p.lng).wrap();
    pin.setLatLng([lat, lng]);
    if (centrar) mapa.setView([lat, lng], 17);
    borrador.negocio.taller = { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
    pintarGuardar();
  };
  mapa.on('click', (ev) => moverTaller(ev.latlng));
  pin.on('dragend', () => moverTaller(pin.getLatLng()));
}

/* =====================================================================
   Pintado
   ===================================================================== */
const SECCIONES = {
  pedidos: ['Pedidos', verPedidos], planes: ['Planes', verPlanes], promos: ['Promos', verPromos],
  transporte: ['Transporte', verTransporte], negocio: ['Negocio', verNegocio]
};

function pintar() {
  const [titulo, ver] = SECCIONES[seccion];
  $('#titulo-seccion').textContent = titulo;
  if (mapa) { mapa.remove(); mapa = null; }
  $('#contenido').innerHTML = ver();
  $$('[data-seccion]').forEach((b) => b.dataset.seccion === seccion ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  pintarEjemplos();
  if (seccion === 'negocio') abrirMapa();
  pintarGuardar();
}

function pintarGuardar(texto = 'Hay cambios sin publicar') {
  $('#guardar').hidden = !hayCambios();
  $('#guardar-texto').textContent = texto;
}

function pintarGlobo() {
  const n = pedidos.filter((p) => p.estado === 'nuevo').length;
  $('#globo').hidden = !n;
  $('#globo').textContent = n;
  document.title = `${n ? `(${n}) ` : ''}TÉCNICO IT: administración`;
}

/* =====================================================================
   Validación: { seccion, ruta, texto, id }
   ===================================================================== */
function validar() {
  const errores = [];
  const d = borrador;
  const mal = (sec, ruta, texto, id) => errores.push({ seccion: sec, ruta, texto, id });
  const precio = (n) => Number.isInteger(n) && n > 0 && n < 100000000;
  const revisar = (sec, base, p) => {
    if (!p.nombre) mal(sec, `${base}.nombre`, 'Escribí un nombre.', p.id);
    if (!precio(p.precio)) mal(sec, `${base}.precio`, 'Escribí un precio válido, por ejemplo 100.000.', p.id);
    if (!p.incluye.length) mal(sec, `${base}.incluye`, 'Escribí al menos un punto.', p.id);
    if (!p.equipos.length) mal(sec, `${base}.equipos`, 'Elegí al menos un equipo.', p.id);
  };
  d.planes.forEach((p, i) => revisar('planes', `planes.${i}`, p));
  if (!d.promos.temporada) mal('promos', 'promos.temporada', 'Escribí la temporada.');
  d.promos.lista.forEach((p, i) => {
    revisar('promos', `promos.lista.${i}`, p);
    if (p.antes !== null && (!precio(p.antes) || p.antes <= p.precio)) mal('promos', `promos.lista.${i}.antes`, 'Tiene que ser mayor que el precio de promo.', p.id);
  });
  const { kmMaximo } = d.transporte;
  if (kmMaximo !== null && !(kmMaximo > 0)) mal('transporte', 'transporte.kmMaximo', 'Escribí los kilómetros o dejalo vacío.');
  for (const k of ['retiro', 'domicilio']) {
    const t = d.transporte[k];
    for (const c of ['kmBase', 'precioBase', 'kmExtra', 'precioExtra']) {
      const ok = c.startsWith('km') ? t[c] > 0 : Number.isInteger(t[c]) && t[c] >= 0 && t[c] < 100000000;
      if (!ok) mal('transporte', `transporte.${k}.${c}`, c.startsWith('km') ? 'Escribí los kilómetros.' : 'Escribí el precio.');
    }
  }
  if (!/^\d{10,15}$/.test(d.negocio.whatsapp)) mal('negocio', 'negocio.whatsapp', 'Solo números, con código de país. Ej.: 595992596451');
  if (!/^[\w.]{1,30}$/.test(d.negocio.instagram)) mal('negocio', 'negocio.instagram', 'Escribí el usuario sin la @.');
  if (!d.negocio.titulo) mal('negocio', 'negocio.titulo', 'Escribí un título.');
  return errores;
}

const mostrarErrores = (errores) => {
  seccion = errores[0].seccion;
  errores.forEach((e) => { if (e.id) abiertos.add(e.id); });
  pintar();
  for (const { ruta, texto } of errores) {
    const aviso = document.getElementById(`${idCampo(ruta)}-e`);
    if (!aviso) continue; // está en otra sección
    aviso.textContent = texto;
    document.getElementById(idCampo(ruta)).setAttribute('aria-invalid', 'true');
  }
  const primero = document.getElementById(idCampo(errores[0].ruta));
  (primero.dataset.equipos ? primero.querySelector('input') : primero).focus({ preventScroll: true });
  primero.scrollIntoView({ block: 'center' });
  pintarGuardar(errores.length === 1 ? 'Falta corregir un dato' : `Falta corregir ${errores.length} datos`);
};

/* =====================================================================
   Eventos
   ===================================================================== */
$('#pestanas').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-seccion]');
  if (!b) return;
  seccion = b.dataset.seccion;
  pintar();
  scrollTo(0, 0);
});

$('#contenido').addEventListener('input', (ev) => {
  const el = ev.target;
  if (el.id === 'buscar-pedido') {
    buscado = el.value;
    $('#lista-pedidos').innerHTML = listaPedidos();
    $$('[data-filtro]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filtro === filtro && !buscado.trim())));
    return;
  }
  const grupo = el.closest('[data-equipos]');
  const conError = grupo ?? el;
  if (grupo) escribirRuta(grupo.dataset.equipos, [...grupo.querySelectorAll(':checked')].map((c) => c.value));
  else if (el.dataset.ruta) escribirRuta(el.dataset.ruta, interpretar(el));
  else return;
  conError.removeAttribute('aria-invalid');
  const aviso = document.getElementById(`${conError.id}-e`);
  if (aviso) aviso.textContent = '';
  // Un solo plan destacado a la vez.
  if (el.dataset.ruta?.endsWith('.destacado') && el.checked) {
    borrador.planes.forEach((p, i) => { p.destacado = el.dataset.ruta === `planes.${i}.destacado`; });
    $$('[data-ruta$=".destacado"]').forEach((c) => { c.checked = c === el; });
  }
  pintarEjemplos();
  pintarGuardar();
});

$('#contenido').addEventListener('change', (ev) => {
  const el = ev.target;
  if (['gs', 'km'].includes(el.dataset.tipo)) {
    const v = leerRuta(el.dataset.ruta);
    if (!Number.isNaN(v)) el.value = numeroEditable(v, el.dataset.tipo);
  }
  // Al cambiar la temporada se renombran las promos que la mencionan.
  if (el.dataset.ruta === 'promos.temporada') {
    const antes = el.defaultValue;
    const ahora = borrador.promos.temporada;
    if (antes && ahora && antes !== ahora) {
      borrador.promos.lista.forEach((p) => { p.nombre = p.nombre.replaceAll(antes, ahora); });
      pintar();
    }
  }
});

$('#contenido').addEventListener('toggle', (ev) => {
  const { id } = ev.target.dataset;
  if (id) ev.target.open ? abiertos.add(id) : abiertos.delete(id);
}, true);

async function cambiarPedido(b) {
  const { pedido: id, estado } = b.dataset;
  if (estado === 'borrar' && !await confirmar('¿Eliminar este pedido? No se puede recuperar.', 'Eliminar')) return;
  if (estado === 'cancelado' && !await confirmar('¿Cancelar este pedido? Después lo podés reabrir.', 'Cancelar pedido')) return;
  b.disabled = true;
  try {
    await (estado === 'borrar' ? almacen.borrarPedido(id) : almacen.cambiarEstado(id, estado));
    avisar(estado === 'borrar' ? 'Pedido eliminado' : `Pedido pasado a «${ESTADOS[estado]}»`);
  } catch (error) {
    b.disabled = false;
    avisar(mensajeError(error));
  }
}

async function cambiarLista(b) {
  const claves = (b.dataset.mover ?? b.dataset.quitar).split('.');
  const i = Number(claves.pop());
  const lista = leerRuta(claves.join('.'));
  if (b.dataset.quitar) {
    if (!await confirmar(`¿Eliminar «${lista[i].nombre || 'sin nombre'}»? Se quita de la página cuando publiques.`, 'Eliminar')) return;
    lista.splice(i, 1);
  } else lista.splice(i + Number(b.dataset.hacia), 0, lista.splice(i, 1)[0]);
  pintar();
}

function agregar(ruta) {
  const id = `n${Date.now().toString(36)}`;
  const modelo = ruta === 'planes' ? ordenar(null).planes[0] : ordenar(null).promos.lista[0];
  const nuevo = { ...modelo, id, nombre: '', precio: null, equipos: [...PC], incluye: [], visible: true };
  if (ruta !== 'planes') Object.assign(nuevo, { detalle: '', antes: null, nota: '', dibujo: 'pc' });
  leerRuta(ruta).push(nuevo);
  abiertos.add(id);
  pintar();
  $(`[data-id="${id}"] [data-ruta$=".nombre"]`).focus();
}

function ubicarTaller() {
  if (!navigator.geolocation) return avisar('Este navegador no permite ubicarte.');
  avisar('Buscando tu ubicación…');
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => moverTaller({ lat: coords.latitude, lng: coords.longitude }, true),
    () => avisar('No pudimos ubicarte. Marcá el punto en el mapa.'),
    { enableHighAccuracy: true, timeout: 12000 }
  );
}

$('#contenido').addEventListener('click', (ev) => {
  const b = ev.target.closest('button');
  if (!b) return;
  if (b.dataset.filtro) {
    filtro = b.dataset.filtro;
    buscado = '';
    pintar();
    $(`[data-filtro="${filtro}"]`).focus();
  } else if (b.dataset.pedido) cambiarPedido(b);
  else if (b.dataset.mover || b.dataset.quitar) cambiarLista(b);
  else if (b.dataset.agregar) agregar(b.dataset.agregar);
  else if (b.id === 'aca-estoy') ubicarTaller();
});

$('#descartar').addEventListener('click', async () => {
  if (!await confirmar('¿Descartar los cambios sin publicar?', 'Descartar')) return;
  borrador = copiar(guardado);
  pintar();
});

$('#publicar').addEventListener('click', async () => {
  const errores = validar();
  if (errores.length) return mostrarErrores(errores);
  const b = $('#publicar');
  b.disabled = true;
  b.textContent = 'Publicando…';
  try {
    const enviado = copiar(borrador);
    await almacen.guardarDatos(enviado);
    guardado = enviado;
    pintarGuardar();
    avisar(esDemo ? 'Guardado solo en este dispositivo' : 'Publicado. Los clientes ya lo ven.');
  } catch (error) { avisar(mensajeError(error)); }
  b.disabled = false;
  b.textContent = 'Publicar';
});

addEventListener('beforeunload', (ev) => { if (hayCambios()) ev.preventDefault(); });

$('#form-ingreso').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const b = ev.target.querySelector('[type=submit]');
  $('#error-ingreso').textContent = '';
  b.disabled = true;
  try {
    await almacen.entrar($('#correo').value.trim(), $('#clave').value);
    $('#clave').value = '';
  } catch (error) {
    $('#error-ingreso').textContent = error.code === 'auth/too-many-requests' ? 'Demasiados intentos. Esperá unos minutos.'
      : /credential|password|user|email/.test(error.code) ? 'El correo o la contraseña no son correctos.' : mensajeError(error);
  }
  b.disabled = false;
});

$('#olvide').addEventListener('click', async () => {
  const correo = $('#correo').value.trim();
  if (!correo) {
    $('#error-ingreso').textContent = 'Escribí tu correo y volvé a tocar acá.';
    $('#correo').focus();
    return;
  }
  try {
    await almacen.recuperar(correo);
    avisar('Si la cuenta existe, te llega un correo para cambiarla.');
  } catch (error) { $('#error-ingreso').textContent = mensajeError(error); }
});

$('#salir').addEventListener('click', async () => {
  if (hayCambios() && !await confirmar('Hay cambios sin publicar. ¿Salir igual?', 'Salir')) return;
  borrador = copiar(guardado);
  almacen.salir();
});

/* =====================================================================
   Inicio
   ===================================================================== */
let escuchas = [];
const alFallar = (error) => avisar(mensajeError(error));

function recibirDatos(d) {
  const editando = hayCambios();
  const nuevo = ordenar(d);
  if (JSON.stringify(nuevo) === JSON.stringify(guardado)) return;
  guardado = nuevo;
  if (!editando) {
    borrador = copiar(nuevo);
    if (seccion !== 'pedidos') pintar();
  } else if (hayCambios()) avisar('Los datos se cambiaron desde otro dispositivo. Si publicás, se reemplazan.');
  pintarGuardar();
}

let pedidosCargados = false;
function recibirPedidos(lista) {
  const conocidos = new Set(pedidos.map((p) => p.id));
  if (pedidosCargados && lista.some((p) => p.estado === 'nuevo' && !conocidos.has(p.id))) avisar('Llegó un pedido nuevo');
  pedidosCargados = true;
  pedidos = lista;
  pintarGlobo();
  if (seccion !== 'pedidos') return;
  // Si está escribiendo en el buscador, se actualiza solo la lista para no sacarle el foco.
  if (document.activeElement?.id === 'buscar-pedido') $('#lista-pedidos').innerHTML = listaPedidos();
  else pintar();
}

if (esDemo) $('#ir-inventario').href = '../inventario/?demo';

try {
  almacen = esDemo ? almacenDemo() : await almacenFirebase();
  almacen.observarSesion((usuario) => {
    escuchas.forEach((cortar) => cortar?.());
    escuchas = [];
    pedidosCargados = false;
    pedidos = [];
    $('#cargando').hidden = true;
    $('#ingreso').hidden = Boolean(usuario);
    $('#app').hidden = !usuario;
    $('#contenido').replaceChildren();
    if (!usuario) return;
    $('#aviso-demo').hidden = !esDemo;
    $('#salir').hidden = esDemo;
    pintar();
    escuchas = [almacen.observarDatos(recibirDatos, alFallar), almacen.observarPedidos(recibirPedidos, alFallar)];
  });
} catch (error) {
  $('#cargando').textContent = mensajeError(error);
}
