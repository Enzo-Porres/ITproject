/* Monitoreo de TÉCNICO IT: estado de las PC de los clientes que tienen instalado el agente
   (monitoreo/agente.ps1). Cada PC manda un reporte cada 15 minutos a Firestore. */
const { firebase: conexion, escapar } = window.TecnicoIT;
const $ = (sel) => document.querySelector(sel);
const esDemo = !conexion || new URLSearchParams(location.search).has('demo');
const URL_INSTALAR = 'https://enzo-porres.github.io/ITproject/monitoreo/instalar.ps1';
const CADA_MIN = 15;
const ENCENDIDO_MS = 35 * 60000; // sin reporte en 35 minutos: se considera apagada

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
    lote: (ops) => {
      const b = fs.writeBatch(db);
      for (const o of ops) {
        const ref = fs.doc(db, o.col, o.id);
        if (o.op === 'delete') b.delete(ref); else b.set(ref, o.datos);
      }
      return b.commit();
    },
    leerDias: async (codigo, dias) => (await Promise.all(dias.map((d) => fs.getDoc(fs.doc(db, 'monitoreo', codigo, 'dias', d)))))
      .flatMap((s) => s.exists() ? s.data().m ?? [] : []),
    listarDias: async (codigo) => (await fs.getDocs(fs.collection(db, 'monitoreo', codigo, 'dias'))).docs.map((d) => d.id)
  };
}

function almacenDemo() {
  const ahora = Date.now();
  const s = (ms) => Math.round(ms / 1000);
  // 24 horas de muestras: encendida de día, apagada de noche.
  const historia = (base, ruido, hasta, gpu) => {
    const m = [];
    for (let t = ahora - 24 * 3600000; t <= hasta; t += CADA_MIN * 60000) {
      const h = new Date(t).getHours();
      if (h < 7 || h > 22) continue;
      m.push({ t: s(t), c: Math.round(Math.max(1, Math.min(100, base + Math.sin(t / 2e6) * ruido + Math.random() * ruido))), r: Math.round(48 + Math.sin(t / 5e6) * 12), d: 71, k: null, p: Math.round(45 + Math.max(0, Math.sin(t / 2e6)) * 25), g: gpu ? Math.round(Math.max(0, Math.sin(t / 3e6) * 70)) : null, v: gpu ? Math.round(40 + Math.max(0, Math.sin(t / 3e6) * 30)) : null });
    }
    return m;
  };
  const datos = {
    clientes: [{ id: 'c1', nombre: 'Cliente de ejemplo 1', apellido: 'Pérez' }, { id: 'c2', nombre: 'Cliente de ejemplo 2', apellido: 'Gómez' }],
    equipos: [
      { id: 'PCG7K2', cliente: 'c1', nombre: 'PC Gamer', tipo: 'PC de escritorio' },
      { id: 'OF3M9Q', cliente: 'c2', nombre: 'PC de recepción', tipo: 'PC de escritorio' },
      { id: 'NB5H8R', cliente: 'c2', nombre: 'Notebook de la oficina', tipo: 'Notebook' }
    ],
    agentes: [{ id: 'PCG7K2', clave: 'K7M2Q9X4H3T8W5RA' }, { id: 'OF3M9Q', clave: 'P4V8N2D6J9S3E7GB' }],
    monitoreo: [
      { id: 'PCG7K2', visto: ahora - 4 * 60000, version: '1.3', host: 'PC-GAMER', usuario: 'PC-GAMER\\Juan', so: 'Microsoft Windows 11 Home (10.0.26100)',
        modelo: 'Placa ASUS TUF GAMING B550M-PLUS', cpuNombre: 'AMD Ryzen 5 5600 6-Core Processor', gpu: ['NVIDIA GeForce RTX 3060'], ip: '192.168.1.34',
        encendido: s(ahora - 3.2 * 3600000), cpu: 23, ram: 61, ramTotal: 15.9, temp: null, cpuTemp: 63, gpuUso: 64, gpuTemp: 71,
        discos: [{ u: 'C:', t: 465.1, l: 182.4 }, { u: 'D:', t: 931.5, l: 64.2 }],
        fisicos: [{ n: 'Samsung SSD 980 500GB', tipo: 'SSD', bus: 'NVMe', gb: 465.8, salud: 'Healthy', temp: 41, desgaste: 3, horas: 2810 },
          { n: 'WDC WD10EZEX-08WN4A0', tipo: 'HDD', bus: 'SATA', gb: 931.5, salud: 'Warning', temp: 38, desgaste: null, horas: 31200 }],
        bateria: null, antivirus: [{ n: 'Windows Defender', activo: true, alDia: true }], parche: new Date(ahora - 12 * 86400000).toLocaleDateString('sv'),
        cortes7d: 2, pantallazos30d: 0 },
      { id: 'OF3M9Q', visto: ahora - 19 * 3600000, version: '1.0', host: 'RECEPCION', usuario: 'RECEPCION\\Oficina', so: 'Microsoft Windows 10 Pro (10.0.19045)',
        modelo: 'Dell Inc. OptiPlex 3070', cpuNombre: 'Intel(R) Core(TM) i3-9100 CPU @ 3.60GHz', gpu: ['Intel(R) UHD Graphics 630'], ip: '192.168.0.20',
        encendido: s(ahora - 28 * 3600000), cpu: 8, ram: 74, ramTotal: 7.8, temp: 46, gpuUso: 2, gpuTemp: null,
        discos: [{ u: 'C:', t: 237.9, l: 11.6 }],
        fisicos: [{ n: 'KINGSTON SA400S37240G', tipo: 'SSD', bus: 'SATA', gb: 223.6, salud: 'Healthy', temp: 33, desgaste: 74, horas: 19400 }],
        bateria: null, antivirus: [{ n: 'Windows Defender', activo: false, alDia: false }], parche: new Date(ahora - 95 * 86400000).toLocaleDateString('sv'),
        cortes7d: 0, pantallazos30d: 1 }
    ]
  };
  const dias = { PCG7K2: historia(18, 14, ahora, true), OF3M9Q: historia(6, 6, ahora - 19 * 3600000) };
  const oyentes = {};
  const avisar = (col) => oyentes[col]?.(datos[col].map((x) => ({ ...x })));
  return {
    observarSesion: (fn) => fn({}),
    salir: async () => {},
    observar: (col, fn) => { oyentes[col] = fn; avisar(col); },
    lote: async (ops) => {
      for (const o of ops) {
        if (o.col.includes('/')) continue;
        if (o.col === 'solicitudes') {
          // Modo de prueba: la PC «responde» a los 5 segundos con un reporte nuevo.
          const a = datos.agentes.find((x) => x.clave === o.id);
          const m = datos.monitoreo.find((x) => x.id === a?.id);
          if (o.op === 'set' && m && Date.now() - m.visto < ENCENDIDO_MS) setTimeout(() => { m.visto = Date.now(); m.cpu = 5 + Math.round(Math.random() * 40); avisar('monitoreo'); }, 5000);
          continue;
        }
        const lista = datos[o.col];
        const i = lista.findIndex((x) => x.id === o.id);
        if (o.op === 'delete') { if (i >= 0) lista.splice(i, 1); if (o.col === 'monitoreo') delete dias[o.id]; continue; }
        if (i >= 0) lista[i] = { ...o.datos, id: o.id }; else lista.push({ ...o.datos, id: o.id });
      }
      new Set(ops.map((o) => o.col)).forEach(avisar);
    },
    leerDias: async (codigo) => dias[codigo] ?? [],
    listarDias: async () => []
  };
}

/* =====================================================================
   Datos y utilidades
   ===================================================================== */
const ALFABETO = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const nuevaClave = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => ALFABETO[b % ALFABETO.length]).join('');
const verClave = (c) => (c ?? '').match(/.{1,4}/g)?.join('-') ?? '';

let almacen;
let clientes = [], equipos = [], agentes = [], monitoreo = [];
const cargados = new Set();
let filtro = 'todos';
// Reportes pedidos desde esta pantalla: código → hora del pedido (ms).
const pedidos = {};
const ESPERA_MS = 3 * 60000;

const equipo = (id) => equipos.find((e) => e.id === id);
const cliente = (id) => clientes.find((c) => c.id === id);
const completo = (c) => [c?.nombre, c?.apellido].filter(Boolean).join(' ');
const estadoDe = (id) => monitoreo.find((m) => m.id === id);
const ms = (v) => v?.toMillis?.() ?? v ?? 0;
const encendida = (m) => m && Date.now() - ms(m.visto) < ENCENDIDO_MS;
const nombreEquipo = (id) => equipo(id)?.nombre ?? `Equipo ${id}`;

const hace = (t) => {
  const min = Math.round((Date.now() - t) / 60000);
  if (min < 2) return 'hace un momento';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} días`;
};
const HORA = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
const fechaHora = (t) => new Date(t).toLocaleString('es-PY', { day: '2-digit', month: '2-digit', ...HORA });
const verFecha = (iso) => iso ? iso.split('-').reverse().join('/') : '';
const duracion = (seg) => {
  const h = Math.floor(seg / 3600);
  return h >= 48 ? `${Math.floor(h / 24)} días` : h >= 1 ? `${h} h ${Math.floor(seg % 3600 / 60)} min` : `${Math.floor(seg / 60)} min`;
};
const usoDisco = (d) => d.t > 0 ? Math.round((1 - d.l / d.t) * 100) : 0;
const num = (n) => Number(n ?? 0).toLocaleString('es-PY', { maximumFractionDigits: 1 });
const SALUD = { Healthy: ['ok', 'Bien'], Warning: ['alerta', 'Con problemas'], Unhealthy: ['mal', 'Fallando'], Unknown: ['', 'Sin datos'] };

// Avisos para el técnico, del más grave al más leve.
function avisos(m) {
  if (!m) return [];
  const a = [];
  const dias = (Date.now() - ms(m.visto)) / 86400000;
  if (dias >= 3) a.push(['alerta', `No reporta ${hace(ms(m.visto))}`]);
  for (const d of m.discos ?? []) {
    const u = usoDisco(d);
    if (u >= 90) a.push(['mal', `Disco ${d.u} casi lleno: ${u} % usado, quedan ${num(d.l)} GB`]);
    else if (u >= 80) a.push(['alerta', `Disco ${d.u} al ${u} %: quedan ${num(d.l)} GB`]);
  }
  for (const f of m.fisicos ?? []) {
    if (f.salud === 'Unhealthy') a.push(['mal', `${f.n}: Windows informa que está fallando. Hacé copia de seguridad.`]);
    else if (f.salud === 'Warning') a.push(['alerta', `${f.n}: Windows informa problemas de salud`]);
    if (f.desgaste >= 90) a.push(['mal', `${f.n}: desgaste del ${f.desgaste} %`]);
    else if (f.desgaste >= 70) a.push(['alerta', `${f.n}: desgaste del ${f.desgaste} %`]);
    if (f.temp >= 60) a.push(['alerta', `${f.n}: temperatura alta (${f.temp} °C)`]);
  }
  if (m.temp >= 85) a.push(['mal', `Temperatura del sistema muy alta: ${m.temp} °C`]);
  else if (m.temp >= 75) a.push(['alerta', `Temperatura del sistema alta: ${m.temp} °C`]);
  if (m.cpuTemp >= 90) a.push(['mal', `Procesador muy caliente: ${m.cpuTemp} °C`]);
  else if (m.cpuTemp >= 80) a.push(['alerta', `Procesador caliente: ${m.cpuTemp} °C`]);
  if (m.gpuTemp >= 90) a.push(['mal', `Placa de video muy caliente: ${m.gpuTemp} °C`]);
  else if (m.gpuTemp >= 82) a.push(['alerta', `Placa de video caliente: ${m.gpuTemp} °C`]);
  const av = m.antivirus ?? [];
  if (!av.length) a.push(['mal', 'No se detectó ningún antivirus']);
  else if (!av.some((x) => x.activo)) a.push(['mal', `Antivirus desactivado (${av.map((x) => x.n).join(', ')})`]);
  else if (!av.some((x) => x.activo && x.alDia)) a.push(['alerta', 'Antivirus desactualizado']);
  if (m.pantallazos30d > 0) a.push([m.pantallazos30d > 2 ? 'mal' : 'alerta', `${m.pantallazos30d} ${m.pantallazos30d === 1 ? 'pantallazo azul' : 'pantallazos azules'} en los últimos 30 días`]);
  if (m.cortes7d > 0) a.push(['alerta', `${m.cortes7d} ${m.cortes7d === 1 ? 'apagado inesperado' : 'apagados inesperados'} en 7 días (corte de luz, fuente o cuelgue)`]);
  if (m.ram >= 90) a.push(['alerta', `Memoria RAM al ${m.ram} %`]);
  if (m.bateria?.salud != null && m.bateria.salud < 60) a.push(['alerta', `Batería gastada: rinde el ${m.bateria.salud} % de su capacidad original`]);
  if (m.parche && (Date.now() - new Date(m.parche)) / 86400000 > 60) a.push(['alerta', `Windows sin actualizaciones desde el ${verFecha(m.parche)}`]);
  return a.sort((x, y) => (x[0] === 'mal' ? 0 : 1) - (y[0] === 'mal' ? 0 : 1));
}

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
const copiar = async (texto) => {
  try { await navigator.clipboard.writeText(texto); avisar('Copiado'); } catch { avisar('No se pudo copiar: mantené apretado el texto para copiarlo.'); }
};

/* =====================================================================
   Rutas: #CODIGO, #instalar=CODIGO, #activar
   ===================================================================== */
function leerRuta() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (!h) return { vista: 'lista' };
  if (h === 'activar') return { vista: 'activar' };
  if (h.startsWith('instalar=')) return { vista: 'instalar', codigo: h.slice(9) };
  return { vista: 'equipo', codigo: h.toUpperCase() };
}
const ir = (hash, reemplazar = false) => {
  const url = `${location.pathname}${location.search}${hash ? `#${hash}` : ''}`;
  if (reemplazar) history.replaceState(null, '', url); else history.pushState(null, '', url);
  pintar();
};

/* =====================================================================
   Lista
   ===================================================================== */
const verEstado = (m) => !m ? '<span class="estado off">Esperando el primer reporte</span>'
  : encendida(m) ? '<span class="estado on">Encendida</span>'
  : `<span class="estado off">Apagada · último reporte ${hace(ms(m.visto))}</span>`;
const marcas = (lista, max = 3) => lista.length ? `<div class="marcas">${lista.slice(0, max).map(([c, t]) => `<span class="marca ${c}">${escapar(t)}</span>`).join('')}${lista.length > max ? `<span class="marca">+${lista.length - max} más</span>` : ''}</div>` : '';

function tarjeta(a) {
  const m = estadoDe(a.id);
  const e = equipo(a.id);
  const disco = m?.discos?.length ? Math.max(...m.discos.map(usoDisco)) : null;
  return `<a class="tarjeta" href="#${a.id}">
    <div class="linea"><b>${escapar(nombreEquipo(a.id))}</b><span class="codigo">${a.id}</span></div>
    <span class="suave">${escapar(completo(cliente(e?.cliente)) || (e ? 'Sin cliente' : 'No está en el inventario'))}</span>
    ${verEstado(m)}
    ${m ? `<div class="metricas"><span>CPU <b>${m.cpu ?? '–'} %${m.cpuTemp != null ? ` · ${m.cpuTemp} °C` : ''}</b></span><span>RAM <b>${m.ram ?? '–'} %</b></span>${disco != null ? `<span>Disco <b>${disco} %</b></span>` : ''}${m.gpuUso != null ? `<span>GPU <b>${m.gpuUso} %${m.gpuTemp != null ? ` · ${m.gpuTemp} °C` : ''}</b></span>` : ''}${m.temp != null ? `<span>Temp. <b>${m.temp} °C</b></span>` : ''}</div>` : ''}
    ${marcas(avisos(m))}</a>`;
}

function verLista() {
  const conAvisos = agentes.filter((a) => avisos(estadoDe(a.id)).length);
  const prendidas = agentes.filter((a) => encendida(estadoDe(a.id)));
  const grupos = { todos: agentes, avisos: conAvisos, encendidas: prendidas };
  const lista = [...grupos[filtro]].sort((a, b) => avisos(estadoDe(b.id)).length - avisos(estadoDe(a.id)).length
    || nombreEquipo(a.id).localeCompare(nombreEquipo(b.id), 'es'));
  return `<div class="filtros tres" role="group" aria-label="Filtrar">${[['todos', 'Todas'], ['avisos', 'Con avisos'], ['encendidas', 'Encendidas']]
    .map(([k, v]) => `<button type="button" data-filtro="${k}" aria-pressed="${filtro === k}"><b>${grupos[k].length}</b>${v}</button>`).join('')}</div>
  <a class="btn principal" href="#activar">Activar el monitoreo en un equipo</a>
  <div class="lista">${lista.map(tarjeta).join('') || `<p class="vacio">${agentes.length ? 'No hay equipos en esta lista.'
    : 'Todavía no hay equipos monitoreados. Tocá «Activar el monitoreo en un equipo» para empezar.'}</p>`}</div>`;
}

/* =====================================================================
   Ficha de un equipo
   ===================================================================== */
const filas = (pares) => `<dl>${pares.filter(([, v]) => v).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
const nivel = (p, alerta, mal) => p >= mal ? 'mal' : p >= alerta ? 'alerta' : '';
const barra = (titulo, p, detalle, alerta = 80, mal = 90) => `<div class="barra"><div class="linea"><b>${titulo}</b><span>${detalle}</span></div>
  <div class="pista" role="meter" aria-label="${titulo}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p}"><i class="${nivel(p, alerta, mal)}" style="width:${Math.max(1, Math.min(100, p))}%"></i></div></div>`;

let historial = { codigo: null, visto: 0, muestras: null };

async function cargarHistorial(codigo, visto) {
  if (historial.codigo === codigo && historial.visto === visto) return;
  historial = { codigo, visto, muestras: historial.codigo === codigo ? historial.muestras : null };
  const hoy = new Date();
  const dias = [new Date(hoy - 86400000), hoy].map((d) => d.toISOString().slice(0, 10));
  try {
    const muestras = (await almacen.leerDias(codigo, dias)).filter((x) => x.t * 1000 > Date.now() - 86400000).sort((a, b) => a.t - b.t);
    if (historial.codigo !== codigo) return;
    historial.muestras = muestras;
  } catch (error) {
    console.error(error);
    historial.muestras = [];
  }
  const caja = $('#graficos');
  if (caja) { caja.innerHTML = graficos(historial.muestras); activarGraficos(); }
}

// Un gráfico por medida (no se mezclan escalas). Los huecos de más de 40 min cortan la línea.
function grafico(muestras, clave, titulo, unidad, max) {
  const puntos = muestras.filter((x) => x[clave] != null);
  if (!puntos.length) return '';
  // El ancho real del gráfico, para que el texto se vea del mismo tamaño en el celular y en la PC.
  const W = Math.max(280, Math.round(($('#contenido')?.clientWidth ?? 600) - 40)), H = 150, izq = 34, der = 8, arr = 10, abj = 24;
  const fin = Date.now(), ini = fin - 86400000;
  const x = (t) => izq + (t * 1000 - ini) / (fin - ini) * (W - izq - der);
  const y = (v) => arr + (1 - v / max) * (H - arr - abj);
  let d = '', previo = null;
  for (const p of puntos) {
    d += `${previo && p.t - previo.t <= 40 * 60 ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p[clave]).toFixed(1)}`;
    previo = p;
  }
  const marcasX = [];
  const primera = new Date(ini); primera.setMinutes(0, 0, 0); primera.setHours(Math.ceil((primera.getHours() + 1) / 6) * 6);
  for (let t = +primera; t < fin; t += 6 * 3600000) marcasX.push(t);
  const vals = puntos.map((p) => p[clave]);
  const prom = Math.round(vals.reduce((s, v) => s + v, 0) / vals.length);
  return `<section class="tarjeta"><h3>${titulo}</h3>
    <div class="grafico" data-clave="${clave}" data-unidad="${unidad}" data-puntos='${JSON.stringify(puntos.map((p) => [p.t, p[clave]]))}'
      data-geo="${[W, H, izq, der, arr, abj, ini, fin, max].join(',')}">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${titulo} de las últimas 24 horas: promedio ${prom} ${unidad}, máximo ${Math.max(...vals)} ${unidad}">
        ${[0, max / 2, max].map((v) => `<line class="rejilla" x1="${izq}" x2="${W - der}" y1="${y(v)}" y2="${y(v)}"/><text class="eje" x="${izq - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('')}
        ${marcasX.map((t) => `<text class="eje" x="${x(t / 1000)}" y="${H - 6}" text-anchor="middle">${new Date(t).toLocaleTimeString('es-PY', HORA)}</text>`).join('')}
        <path class="serie" d="${d}"/>
        <line class="guia" hidden y1="${arr}" y2="${H - abj}"/><circle class="punto" r="5" hidden/>
        <rect x="${izq}" y="0" width="${W - izq - der}" height="${H}" fill="transparent"/>
      </svg><div class="tip" hidden></div></div>
    <p class="resumen">Promedio ${prom} ${unidad} · máximo ${Math.max(...vals)} ${unidad} · ${puntos.length} reportes</p></section>`;
}
const graficos = (m) => m === null ? '<p class="suave">Cargando las últimas 24 horas…</p>'
  : !m.length ? '<p class="vacio">Sin reportes en las últimas 24 horas.</p>'
  : grafico(m, 'c', 'Uso de CPU', '%', 100) + grafico(m, 'p', 'Temperatura de la CPU', '°C', 100) + grafico(m, 'r', 'Uso de memoria RAM', '%', 100) + grafico(m, 'g', 'Uso de la placa de video (GPU)', '%', 100)
  + grafico(m, 'v', 'Temperatura de la GPU', '°C', 100) + grafico(m, 'k', 'Temperatura del sistema (ACPI)', '°C', 100);

function activarGraficos() {
  for (const g of document.querySelectorAll('.grafico')) {
    const puntos = JSON.parse(g.dataset.puntos);
    const [W, H, izq, der, arr, abj, ini, fin, max] = g.dataset.geo.split(',').map(Number);
    const svg = g.querySelector('svg'), guia = g.querySelector('.guia'), punto = g.querySelector('.punto'), tip = g.querySelector('.tip');
    const mover = (ev) => {
      const r = svg.getBoundingClientRect();
      const t = ini + ((ev.clientX - r.left) / r.width * W - izq) / (W - izq - der) * (fin - ini);
      const [pt, v] = puntos.reduce((a, b) => Math.abs(b[0] * 1000 - t) < Math.abs(a[0] * 1000 - t) ? b : a);
      const px = izq + (pt * 1000 - ini) / (fin - ini) * (W - izq - der);
      const py = arr + (1 - v / max) * (H - arr - abj);
      guia.setAttribute('x1', px); guia.setAttribute('x2', px); punto.setAttribute('cx', px); punto.setAttribute('cy', py);
      // En SVG, «hidden» es solo un atributo: no tiene la propiedad .hidden de HTML.
      for (const el of [guia, punto, tip]) el.removeAttribute('hidden');
      tip.textContent = `${new Date(pt * 1000).toLocaleTimeString('es-PY', HORA)} · ${v} ${g.dataset.unidad}`;
      tip.style.left = `${Math.min(Math.max(px / W * r.width, 60), r.width - 60)}px`;
      tip.style.top = `${py / H * r.height - 38}px`;
    };
    svg.addEventListener('pointermove', mover);
    svg.addEventListener('pointerdown', mover);
    svg.addEventListener('pointerleave', () => { for (const el of [guia, punto, tip]) el.setAttribute('hidden', ''); });
  }
}

// Botón para que la PC reporte ya, sin esperar los 15 minutos (agente 1.3 o posterior).
function pedirReporte(codigo, m) {
  if (!(parseFloat(m.version) >= 1.3)) return `<p class="suave chico">Para pedir reportes al momento, actualizá el agente en esa PC (opción A del instalador).</p>`;
  const p = pedidos[codigo];
  if (p && ms(m.visto) < p) {
    const seg = Math.round((Date.now() - p) / 1000);
    if (Date.now() - p < ESPERA_MS) return `<p class="estado-pedido" role="status">Reporte pedido hace ${seg < 60 ? `${seg} s` : `${Math.floor(seg / 60)} min`}. Esperando a la PC… Si está encendida, responde en menos de un minuto.</p>`;
    delete pedidos[codigo];
    return `<p class="error" role="status">La PC no respondió en 3 minutos: puede estar apagada o sin internet.</p>
      <button class="btn" type="button" data-accion="pedir-reporte" data-id="${codigo}">Volver a pedir</button>`;
  }
  return `<button class="btn principal" type="button" data-accion="pedir-reporte" data-id="${codigo}">Pedir un reporte ahora</button>`;
}

function verEquipo(codigo) {
  const a = agentes.find((x) => x.id === codigo);
  const m = estadoDe(codigo);
  if (!a && !m) return `<a class="volver" href="#">‹ Monitoreo</a><p class="vacio">Este equipo no tiene el monitoreo activado.</p>
    ${equipo(codigo) ? `<button class="btn principal" type="button" data-accion="activar" data-id="${codigo}">Activar el monitoreo</button>` : ''}`;
  const e = equipo(codigo);
  const cl = cliente(e?.cliente);
  const cabeza = `<a class="volver" href="#">‹ Monitoreo</a>
  <section class="tarjeta">
    <div class="linea"><h2>${escapar(nombreEquipo(codigo))}</h2><span class="codigo">${codigo}</span></div>
    ${filas([
      ['Cliente', escapar(completo(cl)) || (e ? 'Sin cliente' : 'No está en el inventario')],
      ['Estado', verEstado(m)],
      ['Reporte', m ? `${fechaHora(ms(m.visto))} (${hace(ms(m.visto))})` : ''],
      ['Encendida', m && encendida(m) && m.encendido ? `hace ${duracion(Date.now() / 1000 - m.encendido)}` : ''],
      ['Usuario', escapar(m?.usuario)],
      ['Red', m ? escapar([m.host, m.ip].filter(Boolean).join(' · ')) : '']
    ])}
    ${a && m ? pedirReporte(codigo, m) : ''}
  </section>`;
  const acciones = `<section class="tarjeta"><h3>Opciones</h3><div class="acciones">
    <a class="btn" href="#instalar=${codigo}">Instalar o actualizar el agente</a>
    ${e ? `<a class="btn" href="../inventario/${esDemo ? '?demo' : ''}#${codigo}">Ver en el inventario</a>` : ''}
    ${a ? `<button class="btn" type="button" data-accion="cambiar-clave" data-id="${codigo}">Cambiar la clave</button>` : ''}
    <button class="btn peligro" type="button" data-accion="desactivar" data-id="${codigo}">Desactivar el monitoreo</button></div></section>`;
  if (!m) return `${cabeza}<p class="vacio">Todavía no llegó ningún reporte. Instalá el agente en la PC con las instrucciones.</p>${acciones}`;
  if (!a) return `${cabeza}<p class="vacio">El monitoreo de este equipo está desactivado: los datos son del último reporte.</p>${acciones}`;

  queueMicrotask(() => cargarHistorial(codigo, ms(m.visto)));
  const lista = avisos(m);
  const bat = m.bateria;
  const av = (m.antivirus ?? []).map((x) => `${escapar(x.n)} ${x.activo ? (x.alDia ? '<span class="marca ok">Activo</span>' : '<span class="marca alerta">Desactualizado</span>') : '<span class="marca mal">Desactivado</span>'}`).join('<br>');
  return `${cabeza}
  ${lista.length ? `<section class="tarjeta"><h3>Avisos (${lista.length})</h3><ul class="avisos">${lista.map(([c, t]) => `<li class="${c}">${escapar(t)}</li>`).join('')}</ul></section>` : '<p class="marca ok" style="justify-self:start">Sin avisos: todo en orden</p>'}
  <section class="tarjeta"><h3>${encendida(m) ? 'Ahora' : 'En el último reporte'}</h3><div class="barras">
    ${m.cpu != null ? barra('CPU', m.cpu, `${m.cpu} %`, 90, 101) : ''}
    ${m.cpuTemp != null ? barra('Temperatura de la CPU', m.cpuTemp, `${m.cpuTemp} °C`, 80, 90) : ''}
    ${m.ram != null ? barra('Memoria RAM', m.ram, `${m.ram} % de ${num(m.ramTotal)} GB`, 90, 101) : ''}
    ${(m.discos ?? []).map((d) => barra(`Disco ${escapar(d.u)}`, usoDisco(d), `quedan ${num(d.l)} de ${num(d.t)} GB`)).join('')}
    ${m.gpuUso != null ? barra('Placa de video (GPU)', m.gpuUso, `${m.gpuUso} %`, 101, 101) : ''}
    ${m.gpuTemp != null ? barra('Temperatura de la GPU', m.gpuTemp, `${m.gpuTemp} °C`, 82, 90) : ''}
    ${m.temp != null ? barra('Temperatura del sistema', m.temp, `${m.temp} °C (sensor ACPI)`, 75, 85) : ''}
    ${bat ? barra('Batería', bat.carga, `${bat.carga} %${bat.enchufada ? ' · enchufada' : ''}`, 101, 101) : ''}
  </div></section>
  <div id="graficos" class="lista">${graficos(historial.codigo === codigo ? historial.muestras : null)}</div>
  ${m.fisicos?.length ? `<section class="tarjeta"><h3>Discos</h3><div class="discos">${m.fisicos.map((f) => `<div class="disco">
      <b>${escapar(f.n)}</b><span class="suave chico">${escapar([f.tipo, f.bus, f.gb ? `${num(f.gb)} GB` : ''].filter(Boolean).join(' · '))}</span>
      <div class="marcas"><span class="marca ${SALUD[f.salud]?.[0] ?? ''}">Salud: ${SALUD[f.salud]?.[1] ?? escapar(f.salud)}</span>
        ${f.temp != null ? `<span class="marca ${f.temp >= 60 ? 'alerta' : ''}">${f.temp} °C</span>` : ''}
        ${f.desgaste != null ? `<span class="marca ${nivel(f.desgaste, 70, 90)}">Desgaste ${f.desgaste} %</span>` : ''}
        ${f.horas ? `<span class="marca">${num(f.horas)} h de uso</span>` : ''}</div></div>`).join('')}</div>
    <p class="resumen">Algunos discos no informan temperatura ni desgaste.</p></section>` : ''}
  <section class="tarjeta"><h3>Sistema</h3>${filas([
    ['Windows', escapar(m.so)],
    ['Modelo', escapar(m.modelo)],
    ['Procesador', escapar(m.cpuNombre)],
    ['Video', escapar((m.gpu ?? []).join(', '))],
    ['RAM', m.ramTotal ? `${num(m.ramTotal)} GB` : ''],
    ['Antivirus', av || '<span class="marca mal">No detectado</span>'],
    ['Último parche', m.parche ? verFecha(m.parche) : 'Sin datos'],
    ['Batería', bat?.salud != null ? `Rinde el ${bat.salud} % de su capacidad original` : ''],
    ['Apagados', `${m.cortes7d ?? 0} inesperados en 7 días`],
    ['Pantallazos', `${m.pantallazos30d ?? 0} en 30 días`],
    ['Agente', `Versión ${escapar(m.version)}`]
  ])}</section>
  ${acciones}`;
}

/* =====================================================================
   Activar e instalar
   ===================================================================== */
function verActivar() {
  const libres = equipos.filter((e) => !agentes.some((a) => a.id === e.id)).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  return `<a class="volver" href="#">‹ Monitoreo</a>
  <section class="tarjeta"><h2>Activar el monitoreo</h2>
    <p>Elegí el equipo del inventario. Se crea una clave solo para esa PC y después te muestro cómo instalar el agente.</p>
    ${libres.length ? `<div class="campo"><label for="elegir-equipo">Equipo</label><select id="elegir-equipo">
      ${libres.map((e) => `<option value="${e.id}">${escapar(e.nombre)}${cliente(e.cliente) ? ` (${escapar(completo(cliente(e.cliente)))})` : ''} · ${e.id}</option>`).join('')}</select></div>
      <button class="btn principal" type="button" data-accion="activar-elegido">Activar</button>`
    : `<p class="vacio">${equipos.length ? 'Todos los equipos del inventario ya tienen el monitoreo activado.' : 'Primero cargá el equipo en el inventario.'}</p>
      <a class="btn" href="../inventario/${esDemo ? '?demo' : ''}#nuevo=equipo">Cargar un equipo en el inventario</a>`}
  </section>`;
}

const archivoCmd = (codigo, clave) => [
  '@echo off',
  `title Monitoreo TECNICO IT - equipo ${codigo}`,
  'rem Instala el agente de monitoreo de TECNICO IT. Pide permiso de administrador.',
  'net session >nul 2>&1 || (powershell -NoProfile -Command "Start-Process -FilePath \'%~f0\' -Verb RunAs" & exit /b)',
  `powershell -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol='Tls12'; $env:TIT_CODIGO='${codigo}'; $env:TIT_CLAVE='${clave}'; irm ${URL_INSTALAR} | iex"`,
  'echo.',
  'pause',
  ''
].join('\r\n');

function verInstalar(codigo) {
  const a = agentes.find((x) => x.id === codigo);
  if (!a) return `<a class="volver" href="#">‹ Monitoreo</a><p class="vacio">Este equipo no tiene el monitoreo activado.</p>`;
  return `<a class="volver" href="#${codigo}">‹ ${escapar(nombreEquipo(codigo))}</a>
  <section class="tarjeta"><h2>Instalar el agente</h2>
    <p>Hacelo en la PC del cliente, con internet. Funciona en Windows 10 y 11.</p>
    <p class="suave">Para leer la temperatura del procesador también instala LibreHardwareMonitor y su driver firmado PawnIO (unos 10 MB). Si la PC ya tenía PawnIO, lo usa sin tocarlo.</p>
    <div class="datos-agente"><div><span class="suave">Código</span><span class="clave">${codigo}</span></div>
      <div><span class="suave">Clave</span><span class="clave">${verClave(a.clave)}</span></div></div>
  </section>
  <section class="tarjeta"><h3>Opción 1: con el instalador</h3>
    <ol class="pasos">
      <li>Descargá el instalador y pasalo a la PC (pendrive, WhatsApp Web o correo).</li>
      <li>Abrilo con doble clic. Si Windows avisa «Windows protegió su PC», tocá <b>Más información → Ejecutar de todas formas</b>, y aceptá el permiso de administrador.</li>
      <li>Cuando diga «Listo», cerrá la ventana y <b>borrá el instalador</b>: tiene la clave adentro.</li>
    </ol>
    <button class="btn principal" type="button" data-accion="descargar" data-id="${codigo}">Descargar instalador</button>
  </section>
  <section class="tarjeta"><h3>Opción 2: escribiendo un comando</h3>
    <ol class="pasos">
      <li>En la PC, hacé clic derecho en Inicio y elegí <b>Terminal (Administrador)</b> o <b>Windows PowerShell (Administrador)</b>.</li>
      <li>Escribí este comando y apretá Enter:<code class="comando">irm ${URL_INSTALAR.replace('https://', '')} | iex</code></li>
      <li>Cuando lo pida, escribí el código <b>${codigo}</b> y la clave <b>${verClave(a.clave)}</b> (los guiones son opcionales).</li>
    </ol>
    <button class="btn" type="button" data-accion="copiar-comando">Copiar el comando</button>
  </section>
  <section class="tarjeta"><h3>Para actualizar o quitar el agente</h3>
    <p>Usá el mismo comando de la opción 2. Si la PC ya lo tiene, te pregunta si querés actualizarlo, cambiar la clave o quitarlo.</p>
    <p class="suave">El agente solo envía datos de estado cada 15 minutos. No permite ver la pantalla, ni manejar la PC, ni leer archivos.</p>
  </section>`;
}

/* =====================================================================
   Pintar y eventos
   ===================================================================== */
function pintar() {
  if (!['equipos', 'agentes', 'monitoreo'].every((c) => cargados.has(c))) { $('#contenido').innerHTML = '<p class="vacio">Cargando…</p>'; return; }
  const r = leerRuta();
  const html = r.vista === 'activar' ? verActivar() : r.vista === 'instalar' ? verInstalar(r.codigo) : r.vista === 'equipo' ? verEquipo(r.codigo) : verLista();
  const y = scrollY;
  $('#contenido').innerHTML = html;
  activarGraficos();
  if (pintar.ultima === location.hash) scrollTo(0, y); else scrollTo(0, 0);
  pintar.ultima = location.hash;
}
addEventListener('popstate', pintar);
// La hora relativa («hace 5 min») y el estado encendida/apagada cambian solos.
let vueltas = 0;
setInterval(() => {
  vueltas++;
  // Cada minuto, o cada 5 segundos mientras se espera un reporte pedido.
  if ((vueltas % 12 && !Object.keys(pedidos).length) || $('#app').hidden || document.visibilityState !== 'visible'
    || document.querySelector('.grafico .tip:not([hidden])')) return;
  pintar();
}, 5000);

async function activar(codigo) {
  if (await guardarLote([{ op: 'set', col: 'agentes', id: codigo, datos: { clave: nuevaClave(), creado: new Date().toISOString() } }], 'Monitoreo activado')) ir(`instalar=${codigo}`, true);
}

$('#contenido').addEventListener('click', async (ev) => {
  const f = ev.target.closest('[data-filtro]');
  if (f) { filtro = f.dataset.filtro; pintar(); return; }
  const b = ev.target.closest('[data-accion]');
  if (!b) return;
  const { accion, id } = b.dataset;
  switch (accion) {
    case 'activar-elegido': await activar($('#elegir-equipo').value); break;
    case 'activar': await activar(id); break;
    case 'copiar-comando': await copiar(`irm ${URL_INSTALAR} | iex`); break;
    case 'descargar': {
      const a = agentes.find((x) => x.id === id);
      const url = URL.createObjectURL(new Blob([archivoCmd(id, a.clave)], { type: 'application/octet-stream' }));
      const enlace = Object.assign(document.createElement('a'), { href: url, download: `monitoreo-${id}.cmd` });
      document.body.append(enlace); enlace.click(); enlace.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      break;
    }
    case 'pedir-reporte': {
      const a = agentes.find((x) => x.id === id);
      if (!a) break;
      const ahora = Date.now();
      b.disabled = true;
      if (await guardarLote([{ op: 'set', col: 'solicitudes', id: a.clave, datos: { codigo: id, pedido: ahora } }], encendida(estadoDe(id)) ? 'Reporte pedido' : 'Reporte pedido. La PC figura apagada: va a responder cuando se encienda.')) {
        pedidos[id] = ahora;
      }
      pintar();
      break;
    }
    case 'cambiar-clave':
      if (await confirmar('La PC deja de reportar hasta que vuelvas a instalar el agente con la clave nueva. Sirve si alguien vio la clave.', 'Cambiar')) {
        const vieja = agentes.find((x) => x.id === id)?.clave;
        if (await guardarLote([{ op: 'set', col: 'agentes', id, datos: { clave: nuevaClave(), creado: new Date().toISOString() } },
          ...(vieja ? [{ op: 'delete', col: 'solicitudes', id: vieja }] : [])], 'Clave cambiada')) ir(`instalar=${id}`);
      }
      break;
    case 'desactivar':
      if (await confirmar(`¿Desactivar el monitoreo de ${nombreEquipo(id)}? Se borran sus reportes y la PC deja de poder enviarlos. Para sacar el agente de la PC, usá la opción «Quitar» del instalador.`, 'Desactivar')) {
        let dias = [];
        try { dias = await almacen.listarDias(id); } catch (error) { console.error(error); }
        const clave = agentes.find((x) => x.id === id)?.clave;
        const ops = [{ op: 'delete', col: 'agentes', id }, { op: 'delete', col: 'monitoreo', id }, ...(clave ? [{ op: 'delete', col: 'solicitudes', id: clave }] : []), ...dias.map((d) => ({ op: 'delete', col: `monitoreo/${id}/dias`, id: d }))];
        if (await guardarLote(ops.slice(0, 450), 'Monitoreo desactivado')) ir('', true);
      }
      break;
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
  ({ clientes: () => { clientes = lista; }, equipos: () => { equipos = lista; }, agentes: () => { agentes = lista; }, monitoreo: () => { monitoreo = lista; } })[col]();
  if (col === 'monitoreo') {
    for (const [codigo, p] of Object.entries(pedidos)) {
      const m = estadoDe(codigo);
      if (m && ms(m.visto) >= p) { delete pedidos[codigo]; avisar(`Llegó el reporte de ${nombreEquipo(codigo)}`); }
    }
  }
  cargados.add(col);
  // No repintar mientras se mira un punto del gráfico o se elige un equipo.
  if (document.activeElement?.id === 'elegir-equipo') return;
  pintar();
};

if (esDemo) $('#ir-inventario').href = '../inventario/?demo';

try {
  almacen = esDemo ? almacenDemo() : await almacenFirebase();
  almacen.observarSesion((usuario) => {
    escuchas.forEach((cortar) => cortar?.());
    escuchas = [];
    cargados.clear();
    historial = { codigo: null, visto: 0, muestras: null };
    $('#cargando').hidden = true;
    $('#ingreso').hidden = Boolean(usuario);
    $('#app').hidden = !usuario;
    $('#contenido').replaceChildren();
    if (!usuario) return;
    $('#aviso-demo').hidden = !esDemo;
    $('#salir').hidden = esDemo;
    pintar();
    const alFallar = (error) => avisar(mensajeError(error));
    escuchas = ['clientes', 'equipos', 'agentes', 'monitoreo'].map((col) => almacen.observar(col, recibir(col), alFallar));
  });
} catch (error) {
  $('#cargando').textContent = mensajeError(error);
}
