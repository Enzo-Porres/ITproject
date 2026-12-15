/* Inventario de TÉCNICO IT: clientes, sus equipos y los componentes de cada equipo,
   cada uno con una etiqueta QR. Usa las mismas cuentas que la app del dueño. */
const { firebase: conexion, escapar, leerPublicado, inicial } = window.TecnicoIT;
const $ = (sel) => document.querySelector(sel);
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
  return {
    observarSesion: (fn) => auth.onAuthStateChanged(sesion, fn),
    entrar: (correo, clave) => auth.signInWithEmailAndPassword(sesion, correo, clave),
    recuperar: (correo) => auth.sendPasswordResetEmail(sesion, correo),
    salir: () => auth.signOut(sesion),
    observar: (col, fn, mal) => fs.onSnapshot(fs.collection(db, col), (s) => fn(s.docs.map((d) => ({ ...d.data(), id: d.id }))), mal),
    // ops: [{ op: 'set' | 'update' | 'delete', col, id, datos }], todo o nada.
    lote: (ops) => {
      const b = fs.writeBatch(db);
      for (const o of ops) {
        const ref = fs.doc(db, o.col, o.id);
        if (o.op === 'delete') b.delete(ref); else if (o.op === 'update') b.update(ref, o.datos); else b.set(ref, o.datos);
      }
      return b.commit();
    },
    leerPedidos: async () => (await fs.getDocs(fs.query(fs.collection(db, 'pedidos'), fs.orderBy('creado', 'desc'), fs.limit(60)))).docs.map((d) => d.data())
  };
}

function almacenDemo() {
  const hoy = new Date();
  const fecha = (meses) => new Date(hoy.getFullYear(), hoy.getMonth() - meses, hoy.getDate()).toLocaleDateString('sv');
  const datos = {
    clientes: [
      { id: 'c1', nombre: 'Cliente de ejemplo 1', apellido: 'Pérez', documento: '1234567', telefono: '0981 555 001', notas: '' },
      { id: 'c2', nombre: 'Cliente de ejemplo 2', apellido: 'Gómez', documento: '80012345-6', telefono: '0981 555 002', notas: 'Oficina contable, 3 puestos' }
    ],
    equipos: [
      { id: 'PCG7K2', cliente: 'c1', nombre: 'PC Gamer', tipo: 'PC de escritorio', entregado: fecha(11), notas: '' },
      { id: 'OF3M9Q', cliente: 'c2', nombre: 'PC de recepción', tipo: 'PC de escritorio', entregado: fecha(2), notas: '' }
    ],
    componentes: [
      { id: 'R5X8NA', equipo: 'PCG7K2', tipo: 'Procesador', marca: 'AMD', modelo: 'Ryzen 5 5600', detalle: '6 núcleos', serie: '9HT2041A', instalado: fecha(11), garantia: 12, proveedor: 'Proveedor A', notas: '', estado: 'instalado' },
      { id: 'G4TR3D', equipo: 'PCG7K2', tipo: 'Placa de video', marca: 'MSI', modelo: 'RTX 3060 Ventus', detalle: '12 GB', serie: '602-V397', instalado: fecha(11), garantia: 36, proveedor: 'Proveedor A', notas: '', estado: 'instalado' },
      { id: 'M8EM2K', equipo: 'PCG7K2', tipo: 'Memoria RAM', marca: 'Kingston', modelo: 'Fury Beast', detalle: '2 × 8 GB DDR4 3200', serie: '', instalado: fecha(11), garantia: 6, proveedor: '', notas: '', estado: 'instalado' },
      { id: 'S2DK9P', equipo: 'OF3M9Q', tipo: 'Disco SSD', marca: 'Samsung', modelo: '980', detalle: '500 GB NVMe', serie: 'S64DNX0R', instalado: fecha(2), garantia: 24, proveedor: '', notas: '', estado: 'instalado' },
      { id: 'F6UE4W', equipo: '', tipo: 'Fuente', marca: 'Corsair', modelo: 'CV550', detalle: '550 W', serie: '', instalado: '', garantia: 24, proveedor: 'Proveedor B', notas: '', estado: 'stock' }
    ].map((c) => ({ ...c, historial: [] }))
  };
  const oyentes = {};
  const avisar = (col) => oyentes[col]?.(datos[col].map((x) => ({ ...x })));
  return {
    observarSesion: (fn) => fn({}),
    salir: async () => {},
    observar: (col, fn) => { oyentes[col] = fn; avisar(col); },
    lote: async (ops) => {
      for (const o of ops) {
        const lista = datos[o.col];
        const i = lista.findIndex((x) => x.id === o.id);
        if (o.op === 'delete') { if (i >= 0) lista.splice(i, 1); continue; }
        const nuevo = { ...(o.op === 'update' ? lista[i] : {}), ...o.datos, id: o.id };
        if (i >= 0) lista[i] = nuevo; else lista.push(nuevo);
      }
      new Set(ops.map((o) => o.col)).forEach(avisar);
    },
    leerPedidos: async () => [
      { nombre: 'Cliente de ejemplo 3', apellido: 'Benítez', documento: '4567890', telefono: '0981 555 003', equipo: 'Notebook' },
      { nombre: 'Cliente de ejemplo 4', apellido: 'Duarte', telefono: '0981 555 004', equipo: 'PC Gamer' }
    ]
  };
}

/* =====================================================================
   Datos y utilidades
   ===================================================================== */
const TIPOS_EQUIPO = ['PC de escritorio', 'Notebook', 'Consola', 'Servidor', 'Otro'];
const TIPOS_COMPONENTE = ['Procesador', 'Placa madre', 'Memoria RAM', 'Disco SSD', 'Disco HDD', 'Placa de video', 'Fuente',
  'Gabinete', 'Refrigeración', 'Monitor', 'Periférico', 'Otro'];
const ESTADOS = { instalado: 'Instalado', stock: 'En stock', retirado: 'Retirado' };

// Códigos de 6 caracteres sin letras ni números que se confunden (0/O, 1/I/L).
const ALFABETO = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const CODIGO_OK = /^[2-9A-HJKMNP-Z]{6}$/;
const limpiarCodigo = (t) => String(t ?? '').split('#').pop().toUpperCase().replace(/^TIT-?/, '').replace(/[^0-9A-Z]/g, '');

let almacen;
let clientes = [], equipos = [], componentes = [];
const cargados = new Set();
let seccion = 'equipos';
let filtroComp = 'todos';
const busqueda = { equipos: '', componentes: '', clientes: '' };
let pedidosRecientes = null;
let whatsappNegocio = inicial.negocio.whatsapp;
const etiquetas = { modo: 'blanco', id: '', cantidad: 12, tam: 't-m', whatsapp: true, blancos: [] };

const porCodigo = (c) => equipos.find((e) => e.id === c) ?? componentes.find((x) => x.id === c);
const nuevoCodigo = () => {
  let c;
  do c = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => ALFABETO[b % ALFABETO.length]).join('');
  while (porCodigo(c));
  return c;
};
const nuevoId = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => ALFABETO[b % ALFABETO.length]).join('');

const cliente = (id) => clientes.find((c) => c.id === id);
// Nombre completo de un cliente o de un pedido (los anteriores al apellido no lo tienen).
const completo = (c) => [c?.nombre, c?.apellido].filter(Boolean).join(' ');
const porCliente = (a, b) => completo(a).localeCompare(completo(b), 'es');
const equipo = (id) => equipos.find((e) => e.id === id);
const componentesDe = (id) => componentes.filter((c) => c.equipo === id);
const nombreComp = (c) => [c.marca, c.modelo].filter(Boolean).join(' ') || c.tipo;
const sinTildes = (t) => String(t ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
// También compara sin puntos, guiones ni espacios: «1.234.567» encuentra «1234567».
const soloLetrasNumeros = (t) => sinTildes(t).replace(/[^0-9a-z]/g, '');
const coincide = (texto, ...campos) => {
  const t = sinTildes(texto).trim();
  if (!t) return true;
  const c = soloLetrasNumeros(t);
  return campos.some((x) => sinTildes(x).includes(t) || (c.length >= 3 && soloLetrasNumeros(x).includes(c)));
};
// Cédula con puntos de miles; un RUC u otro documento queda como se escribió.
const verDocumento = (d) => /^\d{4,}$/.test(d ?? '') ? d.replace(/\B(?=(\d{3})+$)/g, '.') : d ?? '';
const conDocumento = (c) => completo(c) + (c?.documento ? ` · ${verDocumento(c.documento)}` : '');
const porNombre = (a, b) => (a.nombre ?? '').localeCompare(b.nombre ?? '', 'es');

const hoy = () => new Date().toLocaleDateString('sv'); // AAAA-MM-DD en hora local
const verFecha = (iso) => iso ? iso.split('-').reverse().join('/') : '';
const internacional = (t) => {
  const n = String(t ?? '').replace(/\D/g, '');
  return n.startsWith('0') ? `595${n.slice(1)}` : /^9\d{8}$/.test(n) ? `595${n}` : n;
};
const telefonoLocal = (n) => {
  const d = String(n ?? '').replace(/\D/g, '');
  const l = d.startsWith('595') ? `0${d.slice(3)}` : d;
  return l.length === 10 ? `${l.slice(0, 4)} ${l.slice(4, 7)} ${l.slice(7)}` : l;
};

// Garantía: desde la fecha de instalación, por la cantidad de meses cargada.
function garantia(c) {
  if (!c.instalado || !c.garantia) return null;
  const [a, m, d] = c.instalado.split('-').map(Number);
  const fin = new Date(a, m - 1 + Number(c.garantia), d);
  const dias = Math.ceil((fin - new Date(new Date().toDateString())) / 86400000);
  const f = verFecha(fin.toLocaleDateString('sv'));
  return dias < 0 ? { clase: 'mal', texto: `Garantía vencida el ${f}` }
    : dias <= 30 ? { clase: 'alerta', texto: `Garantía hasta el ${f}` }
    : { clase: 'ok', texto: `Garantía hasta el ${f}` };
}
const marcaGarantia = (c) => { const g = garantia(c); return g ? `<span class="marca ${g.clase}">${g.texto}</span>` : ''; };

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
    ? 'Esta cuenta no tiene permiso. Revisá las reglas de Firestore.'
    : 'No se pudo conectar. Revisá tu internet y probá de nuevo.';
};
const guardarLote = async (ops, texto) => {
  try { await almacen.lote(ops); if (texto) avisar(texto); return true; } catch (error) { avisar(mensajeError(error)); return false; }
};
const nota = (texto) => ({ f: hoy(), t: texto });

/* =====================================================================
   Rutas: #CODIGO, #cliente=ID, #nuevo=equipo&cliente=ID, #editar=componente:CODIGO
   ===================================================================== */
function leerRuta() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (!h) return { vista: 'lista' };
  if (!h.includes('=')) return { vista: 'codigo', codigo: limpiarCodigo(h) };
  const p = new URLSearchParams(h);
  if (p.has('nuevo')) return { vista: 'form', tipo: p.get('nuevo'), p };
  if (p.has('editar')) { const [tipo, id] = p.get('editar').split(':'); return { vista: 'form', tipo, id, p }; }
  if (p.has('cliente')) return { vista: 'cliente', id: p.get('cliente') };
  return { vista: 'lista' };
}
const ir = (hash, reemplazar = false) => {
  const url = `${location.pathname}${location.search}${hash ? `#${hash}` : ''}`;
  if (reemplazar) history.replaceState(null, '', url); else history.pushState(null, '', url);
  pintar();
};

/* =====================================================================
   Listas
   ===================================================================== */
const buscador = (clave, texto) => `<div class="buscar"><input type="search" id="buscar" data-busca="${clave}" value="${escapar(busqueda[clave])}" placeholder="${texto}" aria-label="${texto}" autocomplete="off"></div>`;

const tarjetaEquipo = (e) => {
  const cl = cliente(e.cliente);
  const n = componentesDe(e.id).length;
  return `<a class="tarjeta" href="#${e.id}"><div class="linea"><b>${escapar(e.nombre)}</b><span class="codigo">${e.id}</span></div>
    <span class="suave">${escapar(completo(cl) || 'Sin cliente')} · ${escapar(e.tipo)} · ${n} ${n === 1 ? 'componente' : 'componentes'}</span></a>`;
};
const tarjetaComponente = (c, conEquipo = true) => {
  const e = equipo(c.equipo);
  const donde = c.estado === 'retirado' ? 'Retirado' : e ? `En ${escapar(e.nombre)}` : 'En stock';
  return `<a class="tarjeta" href="#${c.id}"><div class="linea"><b>${escapar(c.tipo)}: ${escapar(nombreComp(c))}</b><span class="codigo">${c.id}</span></div>
    <span class="suave">${[c.detalle ? escapar(c.detalle) : '', conEquipo ? donde : ''].filter(Boolean).join(' · ')}</span>${marcaGarantia(c)}</a>`;
};

// Si lo buscado es un código que no existe, ofrece registrarlo: sirve para etiquetas impresas en blanco.
const codigoLibre = (texto) => {
  const c = limpiarCodigo(texto);
  if (!CODIGO_OK.test(c) || porCodigo(c)) return '';
  return `<div class="tarjeta"><p>El código <span class="codigo">${c}</span> no está registrado.</p>
    <div class="acciones"><a class="btn" href="#nuevo=equipo&codigo=${c}">Registrar como equipo</a><a class="btn" href="#nuevo=componente&codigo=${c}">Registrar como componente</a></div></div>`;
};

function resultados() {
  const q = busqueda[seccion];
  if (seccion === 'equipos') {
    const lista = equipos.filter((e) => coincide(q, e.nombre, e.id, e.tipo, completo(cliente(e.cliente)), cliente(e.cliente)?.documento,
      ...componentesDe(e.id).flatMap((c) => [c.id, nombreComp(c), c.serie]))).sort(porNombre);
    return codigoLibre(q) + (lista.length ? lista.map(tarjetaEquipo).join('')
      : `<p class="vacio">${equipos.length ? 'No hay equipos que coincidan.' : 'Todavía no hay equipos. Tocá «Nuevo equipo» para cargar el primero.'}</p>`);
  }
  if (seccion === 'componentes') {
    const lista = componentes.filter((c) => (filtroComp === 'todos' || c.estado === filtroComp)
      && coincide(q, c.id, c.tipo, c.marca, c.modelo, c.detalle, c.serie, c.proveedor, equipo(c.equipo)?.nombre))
      .sort((a, b) => a.tipo.localeCompare(b.tipo, 'es') || nombreComp(a).localeCompare(nombreComp(b), 'es'));
    return codigoLibre(q) + (lista.length ? lista.map((c) => tarjetaComponente(c)).join('') : '<p class="vacio">No hay componentes en esta lista.</p>');
  }
  const lista = clientes.filter((c) => coincide(q, completo(c), c.documento, c.telefono, c.notas)).sort(porCliente);
  return lista.length ? lista.map((c) => {
    const n = equipos.filter((e) => e.cliente === c.id).length;
    return `<a class="tarjeta" href="#cliente=${encodeURIComponent(c.id)}"><b>${escapar(completo(c))}</b>
      <span class="suave">${[escapar(verDocumento(c.documento)), escapar(c.telefono), `${n} ${n === 1 ? 'equipo' : 'equipos'}`].filter(Boolean).join(' · ')}</span></a>`;
  }).join('') : `<p class="vacio">${clientes.length ? 'No hay clientes que coincidan.' : 'Todavía no hay clientes.'}</p>`;
}

function verLista() {
  if (seccion === 'etiquetas') return verEtiquetas();
  const cuenta = (e) => componentes.filter((c) => c.estado === e).length;
  const arriba = {
    equipos: `${buscador('equipos', 'Buscar equipo, cliente, cédula o código')}<a class="btn principal" href="#nuevo=equipo">Nuevo equipo</a>`,
    componentes: `<div class="filtros" role="group" aria-label="Filtrar">${[['todos', 'Todos', componentes.length], ...Object.entries(ESTADOS).map(([k, v]) => [k, v, cuenta(k)])]
      .map(([k, v, n]) => `<button type="button" data-filtro="${k}" aria-pressed="${filtroComp === k}"><b>${n}</b>${v}</button>`).join('')}</div>
      ${buscador('componentes', 'Buscar modelo, serie o código')}<a class="btn principal" href="#nuevo=componente">Nuevo componente en stock</a>`,
    clientes: `${buscador('clientes', 'Buscar por nombre, apellido o cédula')}<a class="btn principal" href="#nuevo=cliente">Nuevo cliente</a>`
  }[seccion];
  return `${arriba}<div class="lista" id="resultados">${resultados()}</div>`;
}

/* =====================================================================
   Fichas
   ===================================================================== */
const filas = (pares) => `<dl>${pares.filter(([, v]) => v).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
const contacto = (t) => t ? `<a href="tel:+${internacional(t)}">${escapar(t)}</a> · <a href="https://wa.me/${internacional(t)}" target="_blank" rel="noopener">WhatsApp</a>` : '';

function verEquipo(e) {
  const cl = cliente(e.cliente);
  const comps = componentesDe(e.id).sort((a, b) => TIPOS_COMPONENTE.indexOf(a.tipo) - TIPOS_COMPONENTE.indexOf(b.tipo));
  const stock = componentes.filter((c) => c.estado === 'stock');
  return `<a class="volver" href="#">‹ Equipos</a>
  <section class="tarjeta">
    <div class="linea"><h2>${escapar(e.nombre)}</h2><span class="codigo">${e.id}</span></div>
    ${filas([
      ['Cliente', cl ? `<a href="#cliente=${encodeURIComponent(cl.id)}">${escapar(completo(cl))}</a>` : 'Sin cliente'],
      ['Teléfono', contacto(cl?.telefono)],
      ['Tipo', escapar(e.tipo)],
      ['Entregado', verFecha(e.entregado)],
      ['Notas', escapar(e.notas)]
    ])}
    <div class="acciones">
      <a class="btn" href="#editar=equipo:${e.id}">Editar</a>
      <button class="btn" type="button" data-accion="imprimir-equipo" data-id="${e.id}">Imprimir etiquetas</button>
      <a class="btn" href="../monitoreo/${esDemo ? '?demo' : ''}#${e.id}">Monitoreo</a>
      <button class="btn peligro" type="button" data-accion="borrar-equipo" data-id="${e.id}">Eliminar</button>
    </div>
  </section>
  <h2>Componentes (${comps.length})</h2>
  <a class="btn principal" href="#nuevo=componente&equipo=${e.id}">Agregar componente nuevo</a>
  ${stock.length ? `<div class="mover"><div class="campo"><label for="desde-stock">O instalar uno que está en stock</label>
    <select id="desde-stock">${stock.map((c) => `<option value="${c.id}">${escapar(c.tipo)}: ${escapar(nombreComp(c))} (${c.id})</option>`).join('')}</select></div>
    <button class="btn" type="button" data-accion="instalar" data-id="${e.id}">Instalar</button></div>` : ''}
  <div class="lista">${comps.map((c) => tarjetaComponente(c, false)).join('') || '<p class="vacio">Este equipo todavía no tiene componentes cargados.</p>'}</div>`;
}

function verComponente(c) {
  const e = equipo(c.equipo);
  const g = garantia(c);
  const destinos = equipos.filter((x) => x.id !== c.equipo).sort(porNombre);
  return `${e ? `<a class="volver" href="#${e.id}">‹ ${escapar(e.nombre)}</a>` : '<a class="volver" href="#" data-accion="a-componentes">‹ Componentes</a>'}
  <section class="tarjeta">
    <div class="linea"><h2>${escapar(c.tipo)}: ${escapar(nombreComp(c))}</h2><span class="codigo">${c.id}</span></div>
    ${filas([
      ['Estado', c.estado === 'instalado' && e ? `Instalado en <a href="#${e.id}">${escapar(e.nombre)}</a>` : ESTADOS[c.estado] ?? ''],
      ['Detalle', escapar(c.detalle)],
      ['N.º de serie', escapar(c.serie)],
      ['Instalado', verFecha(c.instalado)],
      ['Garantía', g ? `<span class="marca ${g.clase}">${g.texto.replace('Garantía ', '')}</span>` : c.garantia ? `${c.garantia} meses (falta la fecha)` : ''],
      ['Proveedor', escapar(c.proveedor)],
      ['Notas', escapar(c.notas)]
    ])}
    <div class="acciones">
      <a class="btn" href="#editar=componente:${c.id}">Editar</a>
      <button class="btn" type="button" data-accion="imprimir-componente" data-id="${c.id}">Imprimir etiqueta</button>
    </div>
  </section>
  <section class="tarjeta"><h3>${c.estado === 'retirado' ? 'Volver a usar' : 'Mover'}</h3>
    <div class="mover"><div class="campo"><label for="destino">Pasar a</label><select id="destino">
      ${c.equipo || c.estado === 'retirado' ? '<option value="">En stock (sin equipo)</option>' : ''}
      ${destinos.map((x) => `<option value="${x.id}">${escapar(x.nombre)}${cliente(x.cliente) ? ` (${escapar(completo(cliente(x.cliente)))})` : ''}</option>`).join('')}
    </select></div><button class="btn" type="button" data-accion="mover" data-id="${c.id}">Mover</button></div>
    <div class="acciones">
      ${c.estado !== 'retirado' ? `<button class="btn" type="button" data-accion="retirar" data-id="${c.id}">Retirar (dañado o devuelto)</button>` : ''}
      <button class="btn peligro" type="button" data-accion="borrar-componente" data-id="${c.id}">Eliminar</button>
    </div>
  </section>
  ${c.historial?.length ? `<section class="tarjeta"><h3>Historial</h3><ol class="historial">${[...c.historial].reverse().map((h) => `<li>${verFecha(h.f)}: ${escapar(h.t)}</li>`).join('')}</ol></section>` : ''}`;
}

function verCliente(cl) {
  const suyos = equipos.filter((e) => e.cliente === cl.id).sort(porNombre);
  return `<a class="volver" href="#" data-accion="a-clientes">‹ Clientes</a>
  <section class="tarjeta"><h2>${escapar(completo(cl))}</h2>
    ${filas([['Cédula o RUC', escapar(verDocumento(cl.documento))], ['Teléfono', contacto(cl.telefono)], ['Notas', escapar(cl.notas)]])}
    <div class="acciones"><a class="btn" href="#editar=cliente:${encodeURIComponent(cl.id)}">Editar</a>
      <button class="btn peligro" type="button" data-accion="borrar-cliente" data-id="${escapar(cl.id)}">Eliminar</button></div>
  </section>
  <h2>Equipos (${suyos.length})</h2>
  <a class="btn principal" href="#nuevo=equipo&cliente=${encodeURIComponent(cl.id)}">Nuevo equipo para este cliente</a>
  <div class="lista">${suyos.map(tarjetaEquipo).join('') || '<p class="vacio">Este cliente todavía no tiene equipos.</p>'}</div>`;
}

const verCodigo = (codigo) => {
  if (!CODIGO_OK.test(codigo)) return '<a class="volver" href="#">‹ Volver</a><p class="vacio">Ese código no es válido.</p>';
  return `<a class="volver" href="#">‹ Volver</a><h2>Etiqueta nueva</h2><p>¿Dónde pegaste esta etiqueta?</p>${codigoLibre(codigo)}`;
};

/* =====================================================================
   Formularios
   ===================================================================== */
const opciones = (lista, actual) => lista.map((v) => `<option ${v === actual ? 'selected' : ''}>${escapar(v)}</option>`).join('');
const entrada = (name, titulo, valor = '', { tipo = 'text', ayuda = '', max = 120, req = false, extra = '' } = {}) => `<div class="campo">
  <label for="f-${name}">${titulo}${req ? '' : ' <span class="suave">(opcional)</span>'}</label>
  ${tipo === 'area' ? `<textarea id="f-${name}" name="${name}" maxlength="600">${escapar(valor)}</textarea>`
    : `<input id="f-${name}" name="${name}" type="${tipo}" maxlength="${max}" value="${escapar(valor)}" ${req ? 'required' : ''} ${extra}>`}
  ${ayuda ? `<small>${ayuda}</small>` : ''}</div>`;
const elegir = (name, titulo, html) => `<div class="campo"><label for="f-${name}">${titulo}</label><select id="f-${name}" name="${name}">${html}</select></div>`;
const campoCodigo = (codigo, fijo) => entrada('codigo', 'Código de la etiqueta', codigo, {
  max: 10, req: true, extra: `autocapitalize="characters" autocomplete="off" ${fijo ? 'readonly' : ''}`,
  ayuda: fijo ? 'El código no se puede cambiar.' : 'Ya viene uno nuevo. Si pegaste una etiqueta impresa en blanco, escribí el código que tiene.'
});
const desdePedido = () => `<div class="campo"><label for="f-pedido">Tomar los datos de un pedido <span class="suave">(opcional)</span></label>
  <select id="f-pedido" data-pedidos><option value="">${pedidosRecientes ? 'Elegí un pedido' : 'Cargando pedidos…'}</option>
  ${(pedidosRecientes ?? []).map((p, i) => `<option value="${i}">${escapar(conDocumento(p))} · ${escapar(p.telefono || 'sin teléfono')} · ${escapar(p.equipo)}</option>`).join('')}</select></div>`;

function verForm({ tipo, id, p }) {
  const titulo = { equipo: 'equipo', componente: 'componente', cliente: 'cliente' }[tipo];
  if (!titulo) return '<p class="vacio">No se encontró lo que buscabas.</p>';
  const actual = id ? { equipo, componente: (x) => componentes.find((c) => c.id === x), cliente }[tipo](id) : null;
  if (id && !actual) return '<a class="volver" href="#">‹ Volver</a><p class="vacio">Esto ya no existe: puede que lo hayan eliminado.</p>';
  const v = actual ?? {};
  const codigo = id ?? (limpiarCodigo(p.get('codigo') ?? '') || nuevoCodigo());
  let cuerpo;
  if (tipo === 'cliente') {
    cuerpo = `${id ? '' : desdePedido()}<div class="fila">${entrada('nombre', 'Nombre', v.nombre, { req: true, max: 80 })}${entrada('apellido', 'Apellido', v.apellido, { max: 80, ayuda: 'Si es una empresa, dejalo vacío.' })}</div>
      <div class="fila">${entrada('documento', 'Cédula o RUC', v.documento, { max: 20, extra: 'autocomplete="off"' })}${entrada('telefono', 'Teléfono', v.telefono, { tipo: 'tel', max: 25 })}</div>${entrada('notas', 'Notas', v.notas, { tipo: 'area' })}`;
  } else if (tipo === 'equipo') {
    const elegido = v.cliente ?? p.get('cliente') ?? '';
    cuerpo = `${campoCodigo(codigo, Boolean(id) || p.has('codigo'))}
      ${entrada('nombre', 'Nombre del equipo', v.nombre, { req: true, max: 80, ayuda: 'Por ejemplo: PC Gamer de Juan, Notebook de la oficina.' })}
      ${elegir('cliente', 'Cliente', `<option value="">Sin cliente</option><option value="__nuevo">+ Cliente nuevo</option>
        ${[...clientes].sort(porCliente).map((c) => `<option value="${escapar(c.id)}" ${c.id === elegido ? 'selected' : ''}>${escapar(conDocumento(c))}</option>`).join('')}`)}
      <fieldset class="nuevo-cliente" id="nuevo-cliente" hidden><legend>Cliente nuevo</legend>${desdePedido()}
        <div class="fila">${entrada('cnombre', 'Nombre del cliente', '', { max: 80 })}${entrada('capellido', 'Apellido', '', { max: 80 })}</div><div class="fila">${entrada('cdocumento', 'Cédula o RUC', '', { max: 20, extra: 'autocomplete="off"' })}${entrada('ctelefono', 'Teléfono', '', { tipo: 'tel', max: 25 })}</div></fieldset>
      <div class="fila">${elegir('tipo', 'Tipo', opciones(TIPOS_EQUIPO, v.tipo))}${entrada('entregado', 'Fecha de entrega', v.entregado ?? (id ? '' : hoy()), { tipo: 'date' })}</div>
      ${entrada('notas', 'Notas', v.notas, { tipo: 'area' })}`;
  } else {
    const donde = v.equipo ?? p.get('equipo') ?? '';
    cuerpo = `${campoCodigo(codigo, Boolean(id) || p.has('codigo'))}
      ${elegir('tipo', 'Tipo de componente', opciones(TIPOS_COMPONENTE, v.tipo))}
      <div class="fila">${entrada('marca', 'Marca', v.marca, { max: 40 })}${entrada('modelo', 'Modelo', v.modelo, { req: true, max: 80 })}</div>
      ${entrada('detalle', 'Detalle', v.detalle, { max: 80, ayuda: 'Capacidad, velocidad o lo que lo identifique: 16 GB DDR4 3200, 1 TB NVMe, 650 W.' })}
      ${entrada('serie', 'Número de serie', v.serie, { max: 60 })}
      ${v.estado === 'retirado' ? '' : elegir('equipo', 'Equipo', `<option value="">En stock (sin equipo)</option>
        ${[...equipos].sort(porNombre).map((e) => `<option value="${e.id}" ${e.id === donde ? 'selected' : ''}>${escapar(e.nombre)}${cliente(e.cliente) ? ` (${escapar(completo(cliente(e.cliente)))})` : ''}</option>`).join('')}`)}
      <div class="fila">${entrada('instalado', 'Fecha de instalación', v.instalado ?? (id ? '' : hoy()), { tipo: 'date', ayuda: 'La garantía se cuenta desde esta fecha.' })}
        ${entrada('garantia', 'Garantía en meses', v.garantia ?? '', { tipo: 'number', extra: 'min="0" max="120" inputmode="numeric"' })}</div>
      ${entrada('proveedor', 'Proveedor', v.proveedor, { max: 80 })}
      ${entrada('notas', 'Notas', v.notas, { tipo: 'area' })}`;
  }
  return `<form class="tarjeta" id="form" data-tipo="${tipo}" data-id="${escapar(id ?? '')}" novalidate>
    <h2>${id ? 'Editar' : 'Nuevo'} ${titulo}</h2>${cuerpo}
    <p class="error" id="error-form" role="alert"></p>
    <div class="acciones"><button class="btn" type="button" data-accion="cancelar">Cancelar</button><button class="btn principal" type="submit">Guardar</button></div>
  </form>`;
}

async function guardarForm(form) {
  const d = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v).trim()]));
  const { tipo, id } = form.dataset;
  const error = (texto, campo) => { $('#error-form').textContent = texto; form.querySelector(`[name=${campo}]`)?.focus(); };
  const telOk = (t) => !t || /^[0-9 ()+.-]{6,25}$/.test(t);
  // Una cédula no puede repetirse entre clientes: evita cargar dos veces a la misma persona.
  const repetido = (doc, propio) => doc && clientes.find((c) => c.id !== propio && soloLetrasNumeros(c.documento) === soloLetrasNumeros(doc));
  const ops = [];
  let destino;

  if (tipo === 'cliente') {
    if (!d.nombre) return error('Escribí el nombre del cliente.', 'nombre');
    if (!telOk(d.telefono)) return error('El teléfono solo puede tener números y espacios.', 'telefono');
    const otro = repetido(d.documento, id);
    if (otro) return error(`Esa cédula ya es de ${completo(otro)}.`, 'documento');
    const cid = id || nuevoId();
    ops.push({ op: id ? 'update' : 'set', col: 'clientes', id: cid, datos: { nombre: d.nombre, apellido: d.apellido, documento: d.documento, telefono: d.telefono, notas: d.notas, ...(id ? {} : { creado: new Date().toISOString() }) } });
    destino = `cliente=${encodeURIComponent(cid)}`;
  } else {
    const codigo = limpiarCodigo(d.codigo);
    if (!id) {
      if (!CODIGO_OK.test(codigo)) return error('El código tiene que tener 6 letras o números, sin 0, 1, I, L ni O.', 'codigo');
      if (porCodigo(codigo)) return error('Ese código ya está usado en otro equipo o componente.', 'codigo');
    }
    if (tipo === 'equipo') {
      if (!d.nombre) return error('Escribí un nombre para el equipo.', 'nombre');
      let cid = d.cliente;
      if (cid === '__nuevo') {
        if (!d.cnombre) return error('Escribí el nombre del cliente nuevo.', 'cnombre');
        if (!telOk(d.ctelefono)) return error('El teléfono solo puede tener números y espacios.', 'ctelefono');
        const otro = repetido(d.cdocumento);
        if (otro) return error(`Esa cédula ya es de ${completo(otro)}: elegilo en la lista de clientes.`, 'cdocumento');
        cid = nuevoId();
        ops.push({ op: 'set', col: 'clientes', id: cid, datos: { nombre: d.cnombre, apellido: d.capellido, documento: d.cdocumento, telefono: d.ctelefono, notas: '', creado: new Date().toISOString() } });
      }
      const datos = { nombre: d.nombre, cliente: cid, tipo: d.tipo, entregado: d.entregado, notas: d.notas };
      ops.push(id ? { op: 'update', col: 'equipos', id, datos } : { op: 'set', col: 'equipos', id: codigo, datos: { ...datos, creado: new Date().toISOString() } });
      destino = id || codigo;
    } else {
      if (!d.modelo) return error('Escribí el modelo.', 'modelo');
      const meses = d.garantia === '' ? null : Number(d.garantia);
      if (meses !== null && !(Number.isInteger(meses) && meses >= 0 && meses <= 120)) return error('La garantía va en meses enteros, de 0 a 120.', 'garantia');
      const antes = id ? componentes.find((c) => c.id === id) : null;
      const datos = { tipo: d.tipo, marca: d.marca, modelo: d.modelo, detalle: d.detalle, serie: d.serie, instalado: d.instalado, garantia: meses, proveedor: d.proveedor, notas: d.notas };
      if (antes?.estado !== 'retirado') {
        datos.equipo = d.equipo ?? '';
        datos.estado = datos.equipo ? 'instalado' : 'stock';
      }
      const historial = [...(antes?.historial ?? [])];
      if (!antes) historial.push(nota(datos.equipo ? `Registrado en ${equipo(datos.equipo)?.nombre}` : 'Registrado en stock'));
      else if ('equipo' in datos && datos.equipo !== antes.equipo) historial.push(nota(datos.equipo ? `Movido a ${equipo(datos.equipo)?.nombre}` : 'Pasado a stock'));
      datos.historial = historial;
      ops.push(id ? { op: 'update', col: 'componentes', id, datos } : { op: 'set', col: 'componentes', id: codigo, datos: { ...datos, creado: new Date().toISOString() } });
      destino = id || codigo;
    }
  }
  form.querySelector('[type=submit]').disabled = true;
  if (await guardarLote(ops, 'Guardado')) ir(destino, true);
  else form.querySelector('[type=submit]').disabled = false;
}

/* =====================================================================
   Etiquetas QR
   ===================================================================== */
const urlCodigo = (c) => `${location.origin}${location.pathname}#${c}`;
const qr = (texto) => {
  if (typeof qrcode !== 'function') return '';
  const q = qrcode(0, 'M');
  q.addData(texto);
  q.make();
  return q.createSvgTag({ cellSize: 1, margin: 2, scalable: true });
};
const etiqueta = (codigo, linea) => `<div class="etiqueta ${etiquetas.tam}"><div class="qr">${qr(urlCodigo(codigo))}</div><div class="texto">
  <b>TÉCNICO IT</b><code>${codigo}</code>${linea ? `<span class="desc">${escapar(linea)}</span>` : ''}
  ${etiquetas.whatsapp && whatsappNegocio ? `<span>Soporte ${escapar(telefonoLocal(whatsappNegocio))}</span>` : ''}</div></div>`;

function listaEtiquetas() {
  const { modo, id } = etiquetas;
  if (modo === 'blanco') {
    while (etiquetas.blancos.length < etiquetas.cantidad) {
      const c = nuevoCodigo();
      if (!etiquetas.blancos.includes(c)) etiquetas.blancos.push(c);
    }
    etiquetas.blancos.length = etiquetas.cantidad;
    return etiquetas.blancos.map((c) => etiqueta(c, ''));
  }
  if (modo === 'componente') {
    const c = componentes.find((x) => x.id === id);
    return c ? [etiqueta(c.id, `${c.tipo}: ${nombreComp(c)}`)] : [];
  }
  const e = equipo(id);
  return e ? [etiqueta(e.id, e.nombre), ...componentesDe(e.id).map((c) => etiqueta(c.id, `${c.tipo}: ${nombreComp(c)}`))] : [];
}

function verEtiquetas() {
  const { modo, id, cantidad, tam, whatsapp } = etiquetas;
  const lista = listaEtiquetas();
  const radio = (v, t) => `<label><input type="radio" name="modo" value="${v}" ${modo === v ? 'checked' : ''} data-etq="modo">${t}</label>`;
  return `<section class="tarjeta">
    <fieldset><legend>Qué imprimir</legend><div class="opciones">${radio('blanco', 'Códigos en blanco')}${radio('equipo', 'Un equipo')}${radio('componente', 'Un componente')}</div></fieldset>
    ${modo === 'blanco' ? `<div class="campo"><label for="e-cantidad">Cantidad</label><input id="e-cantidad" type="number" min="1" max="120" inputmode="numeric" value="${cantidad}" data-etq="cantidad">
      <small>Se pegan primero y se registran después: al escanear un código en blanco, la app te pregunta qué es.</small></div>` : ''}
    ${modo === 'equipo' ? elegirEtq('Equipo', [...equipos].sort(porNombre).map((e) => [e.id, `${e.nombre} (${componentesDe(e.id).length} componentes)`]), 'Sale la etiqueta del equipo y una por cada componente.') : ''}
    ${modo === 'componente' ? elegirEtq('Componente', componentes.map((c) => [c.id, `${c.tipo}: ${nombreComp(c)} (${c.id})`])) : ''}
    <div class="campo"><label for="e-tam">Tamaño</label><select id="e-tam" data-etq="tam">
      ${[['t-c', 'Chica: 38 × 19 mm'], ['t-m', 'Mediana: 50 × 25 mm'], ['t-g', 'Grande: 64 × 32 mm']].map(([v, t]) => `<option value="${v}" ${tam === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <label class="llave"><span>Mostrar el WhatsApp de soporte<small>${escapar(telefonoLocal(whatsappNegocio))}</small></span><input type="checkbox" role="switch" data-etq="whatsapp" ${whatsapp ? 'checked' : ''}></label>
    <div class="acciones">${modo === 'blanco' ? '<button class="btn" type="button" data-accion="otros-codigos">Otros códigos</button>' : ''}
      <button class="btn principal" type="button" data-accion="imprimir" ${lista.length ? '' : 'disabled'}>Imprimir ${lista.length} ${lista.length === 1 ? 'etiqueta' : 'etiquetas'}</button></div>
    <p class="ayuda">Imprimí en hoja A4 adhesiva, con escala al 100 % y sin «ajustar a la página». En el iPhone: Compartir → Imprimir.</p>
  </section>
  <section class="tarjeta"><h2>Vista previa</h2>${typeof qrcode === 'function' ? '' : '<p class="error">No se pudo cargar el generador de QR. Revisá tu internet y recargá.</p>'}
    <div class="hoja">${lista.join('') || '<p style="color:#000">Elegí qué imprimir.</p>'}</div></section>`;
}
function elegirEtq(titulo, items, ayuda = '') {
  if (!items.some(([v]) => v === etiquetas.id)) etiquetas.id = items[0]?.[0] ?? '';
  return `<div class="campo"><label for="e-id">${titulo}</label><select id="e-id" data-etq="id">${items.map(([v, t]) => `<option value="${v}" ${v === etiquetas.id ? 'selected' : ''}>${escapar(t)}</option>`).join('')}</select>
    ${ayuda ? `<small>${ayuda}</small>` : ''}</div>`;
}
function imprimir() {
  $('#impresion').innerHTML = listaEtiquetas().join('');
  window.print();
}
const prepararEtiquetas = (modo, id) => { Object.assign(etiquetas, { modo, id }); seccion = 'etiquetas'; ir(''); };

/* =====================================================================
   Pintar
   ===================================================================== */
const TITULOS = { equipos: 'Equipos', componentes: 'Componentes', clientes: 'Clientes', etiquetas: 'Etiquetas' };

function pintar() {
  if (cargados.size < 3) { $('#contenido').innerHTML = '<p class="vacio">Cargando inventario…</p>'; return; }
  ultimaRuta = location.href;
  const r = leerRuta();
  let html, marcar = seccion, titulo = TITULOS[seccion];
  if (r.vista === 'codigo') {
    const e = equipo(r.codigo);
    const c = componentes.find((x) => x.id === r.codigo);
    html = e ? verEquipo(e) : c ? verComponente(c) : verCodigo(r.codigo);
    marcar = c ? 'componentes' : 'equipos';
    titulo = e ? 'Equipo' : c ? 'Componente' : 'Código';
  } else if (r.vista === 'cliente') {
    const cl = cliente(r.id);
    html = cl ? verCliente(cl) : '<a class="volver" href="#">‹ Volver</a><p class="vacio">Este cliente ya no existe.</p>';
    marcar = 'clientes';
    titulo = 'Cliente';
  } else if (r.vista === 'form') {
    html = verForm(r);
    titulo = r.id ? 'Editar' : 'Nuevo';
    if ((r.tipo === 'cliente' || r.tipo === 'equipo') && !pedidosRecientes) cargarPedidos();
  } else html = verLista();
  $('#titulo-seccion').textContent = titulo;
  document.querySelectorAll('#pestanas button').forEach((b) => b.toggleAttribute('aria-current', b.dataset.seccion === marcar));
  $('#contenido').innerHTML = html;
  if (r.vista === 'form') {
    actualizarNuevoCliente();
    if (!r.id) $('#form [name=nombre], #form [name=modelo]')?.focus({ preventScroll: true });
  }
}

const actualizarNuevoCliente = () => {
  const s = $('#f-cliente');
  if (s) $('#nuevo-cliente').hidden = s.value !== '__nuevo';
};

async function cargarPedidos() {
  pedidosRecientes = [];
  try {
    const vistos = new Set();
    pedidosRecientes = (await almacen.leerPedidos()).filter((p) => {
      const clave = `${sinTildes(completo(p))}|${String(p.telefono ?? '').replace(/\D/g, '')}`;
      if (vistos.has(clave)) return false;
      vistos.add(clave);
      return true;
    });
  } catch (error) { console.error(error); }
  document.querySelectorAll('[data-pedidos]').forEach((s) => {
    s.outerHTML = desdePedido().match(/<select[\s\S]*<\/select>/)[0];
  });
}

/* =====================================================================
   Eventos
   ===================================================================== */
$('#pestanas').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-seccion]');
  if (!b) return;
  seccion = b.dataset.seccion;
  ir('');
  scrollTo(0, 0);
});

// Al tocar un enlace #… llegan los dos eventos: se pinta una sola vez.
let ultimaRuta = '';
const alNavegar = () => { if (location.href !== ultimaRuta) pintar(); };
addEventListener('hashchange', alNavegar);
addEventListener('popstate', alNavegar);

$('#contenido').addEventListener('input', (ev) => {
  const t = ev.target;
  if (t.dataset.busca) {
    busqueda[t.dataset.busca] = t.value;
    $('#resultados').innerHTML = resultados();
  } else if (t.dataset.etq === 'cantidad') {
    const n = Number(t.value);
    if (Number.isInteger(n) && n >= 1 && n <= 120) { etiquetas.cantidad = n; refrescarEtiquetas(); }
  }
});

const refrescarEtiquetas = () => {
  const foco = document.activeElement?.id;
  $('#contenido').innerHTML = verEtiquetas();
  if (foco) document.getElementById(foco)?.focus();
};

$('#contenido').addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.id === 'f-cliente') actualizarNuevoCliente();
  if (t.dataset.pedidos !== undefined && t.value !== '') {
    const p = pedidosRecientes[Number(t.value)];
    const caja = t.closest('fieldset') ?? t.closest('form');
    const pre = caja.id === 'nuevo-cliente' ? 'c' : '';
    for (const k of ['nombre', 'apellido', 'documento', 'telefono']) caja.querySelector(`[name=${pre}${k}]`).value = p[k] ?? '';
  }
  const k = t.dataset.etq;
  if (k && k !== 'cantidad') {
    etiquetas[k] = t.type === 'checkbox' ? t.checked : t.value;
    refrescarEtiquetas();
  }
});

$('#contenido').addEventListener('submit', (ev) => {
  ev.preventDefault();
  guardarForm(ev.target);
});

$('#contenido').addEventListener('click', async (ev) => {
  const filtro = ev.target.closest('[data-filtro]');
  if (filtro) { filtroComp = filtro.dataset.filtro; pintar(); return; }
  const b = ev.target.closest('[data-accion]');
  if (!b) return;
  const { accion, id } = b.dataset;
  const c = componentes.find((x) => x.id === id);
  switch (accion) {
    case 'a-componentes': case 'a-clientes':
      ev.preventDefault(); seccion = accion.slice(2); ir(''); break;
    case 'cancelar':
      history.back();
      break;
    case 'imprimir-equipo': prepararEtiquetas('equipo', id); break;
    case 'imprimir-componente': prepararEtiquetas('componente', id); break;
    case 'imprimir': imprimir(); break;
    case 'otros-codigos': etiquetas.blancos = []; refrescarEtiquetas(); break;
    case 'instalar': {
      const s = componentes.find((x) => x.id === $('#desde-stock').value);
      if (s) await guardarLote([{ op: 'update', col: 'componentes', id: s.id, datos: { equipo: id, estado: 'instalado', historial: [...(s.historial ?? []), nota(`Instalado en ${equipo(id)?.nombre}`)] } }], 'Componente instalado');
      break;
    }
    case 'mover': {
      const destino = $('#destino').value;
      const texto = destino ? `Movido a ${equipo(destino)?.nombre}` : 'Pasado a stock';
      await guardarLote([{ op: 'update', col: 'componentes', id, datos: { equipo: destino, estado: destino ? 'instalado' : 'stock', historial: [...(c.historial ?? []), nota(texto)] } }], texto);
      break;
    }
    case 'retirar':
      if (await confirmar('El componente queda como retirado, sin equipo. Usalo para piezas dañadas, devueltas o en garantía.', 'Retirar')) {
        await guardarLote([{ op: 'update', col: 'componentes', id, datos: { equipo: '', estado: 'retirado', historial: [...(c.historial ?? []), nota(`Retirado${equipo(c.equipo) ? ` de ${equipo(c.equipo).nombre}` : ''}`)] } }], 'Componente retirado');
      }
      break;
    case 'borrar-componente':
      if (await confirmar(`¿Eliminar ${nombreComp(c)} (${id}) para siempre? Se pierde su historial. Si solo se dañó, mejor retiralo.`, 'Eliminar')
        && await guardarLote([{ op: 'delete', col: 'componentes', id }], 'Componente eliminado')) ir(c.equipo || '', true);
      break;
    case 'borrar-equipo': {
      const e = equipo(id);
      const comps = componentesDe(id);
      const aviso = comps.length ? ` Sus ${comps.length} componentes pasan a stock.` : '';
      if (await confirmar(`¿Eliminar el equipo ${e.nombre}?${aviso}`, 'Eliminar')) {
        const ops = [{ op: 'delete', col: 'equipos', id },
          ...comps.map((x) => ({ op: 'update', col: 'componentes', id: x.id, datos: { equipo: '', estado: 'stock', historial: [...(x.historial ?? []), nota(`Pasado a stock al eliminar ${e.nombre}`)] } }))];
        if (await guardarLote(ops, 'Equipo eliminado')) { seccion = 'equipos'; ir('', true); }
      }
      break;
    }
    case 'borrar-cliente': {
      const suyos = equipos.filter((e) => e.cliente === id);
      if (suyos.length) { avisar('Primero eliminá sus equipos o pasalos a otro cliente.'); break; }
      if (await confirmar(`¿Eliminar a ${completo(cliente(id))}?`, 'Eliminar') && await guardarLote([{ op: 'delete', col: 'clientes', id }], 'Cliente eliminado')) {
        seccion = 'clientes'; ir('', true);
      }
      break;
    }
  }
});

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
  if (!correo) { $('#error-ingreso').textContent = 'Escribí tu correo y volvé a tocar acá.'; $('#correo').focus(); return; }
  try { await almacen.recuperar(correo); avisar('Si la cuenta existe, te llega un correo para cambiarla.'); } catch (error) { $('#error-ingreso').textContent = mensajeError(error); }
});

$('#salir').addEventListener('click', () => almacen.salir());

/* =====================================================================
   Inicio
   ===================================================================== */
let escuchas = [];
const recibir = (col) => (lista) => {
  ({ clientes: () => { clientes = lista; }, equipos: () => { equipos = lista; }, componentes: () => { componentes = lista.map((c) => ({ historial: [], estado: c.equipo ? 'instalado' : 'stock', ...c })); } })[col]();
  cargados.add(col);
  // No repintar mientras se escribe en un formulario o en el buscador.
  if ($('#form')) return;
  if ($('#buscar') && document.activeElement === $('#buscar')) { $('#resultados').innerHTML = resultados(); return; }
  pintar();
};

if (esDemo) $('#ir-pedidos').href = '../admin/?demo';
if (esDemo) $('#ir-monitoreo').href = '../monitoreo/?demo';
leerPublicado?.().then((d) => { if (d?.negocio?.whatsapp) whatsappNegocio = d.negocio.whatsapp; }).catch(() => {});

try {
  almacen = esDemo ? almacenDemo() : await almacenFirebase();
  almacen.observarSesion((usuario) => {
    escuchas.forEach((cortar) => cortar?.());
    escuchas = [];
    cargados.clear();
    pedidosRecientes = null;
    $('#cargando').hidden = true;
    $('#ingreso').hidden = Boolean(usuario);
    $('#app').hidden = !usuario;
    $('#contenido').replaceChildren();
    if (!usuario) return;
    $('#aviso-demo').hidden = !esDemo;
    $('#salir').hidden = esDemo;
    pintar();
    const alFallar = (error) => avisar(mensajeError(error));
    escuchas = ['clientes', 'equipos', 'componentes'].map((col) => almacen.observar(col, recibir(col), alFallar));
  });
} catch (error) {
  $('#cargando').textContent = mensajeError(error);
}
