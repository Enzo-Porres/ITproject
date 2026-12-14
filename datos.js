/* =====================================================================
   TÉCNICO IT: datos compartidos por la página (index.html) y la app del
   dueño (admin/). Acá van la conexión a Firebase y los valores iniciales.
   Cuando el dueño guarda cambios en su app, mandan los de Firebase.
   ===================================================================== */
window.TecnicoIT = (() => {
  'use strict';

  // Configuración web del proyecto de Firebase (ver GUIA-FIREBASE.md).
  // No es secreta: la seguridad la dan las reglas de firestore.rules.
  // Con null, la página usa los valores iniciales y la app abre en modo de prueba.
  const firebase = {
    apiKey: 'AIzaSyDwCl06rLR-ngj6qWI9kGFOMRAYYJn0JZI',
    authDomain: 'tecnico-it.firebaseapp.com',
    projectId: 'tecnico-it',
    appId: '1:360098961861:web:a8f1f57eadc785632793ac'
  };

  const PC = ['PC de escritorio', 'Notebook', 'PC Gamer'];
  const EQUIPOS = [...PC, 'PS4', 'PS5'];

  const inicial = {
    negocio: {
      whatsapp: '595992596451',
      instagram: 'tecnicoit.py',
      titulo: 'Mantenimiento para tu PC, notebook o consola',
      intro: 'Limpieza interna, pasta térmica y optimización para que tu equipo trabaje a buena temperatura. Elegís el plan y coordinamos por WhatsApp.',
      aviso: 'Entrega rápida en el día y garantía',
      taller: { lat: -25.287263, lng: -57.664298 }
    },
    // kmMaximo se mide de ida; null = sin límite. El retiro se cobra por ida y vuelta, el domicilio solo por la ida.
    transporte: {
      kmMaximo: 20,
      retiro: { kmBase: 8, precioBase: 15000, kmExtra: 4, precioExtra: 5000 },
      domicilio: { kmBase: 5, precioBase: 15000, kmExtra: 5, precioExtra: 5000 }
    },
    planes: [
      {
        id: 'esencial', nombre: 'PLAN ESENCIAL', precio: 100000, equipos: PC, destacado: false, visible: true,
        incluye: ['Limpieza interna de polvo y coolers', 'Cambio de pasta térmica estándar', 'Revisión general de funcionamiento']
      },
      {
        id: 'pro', nombre: 'PLAN PRO / GAMER', precio: 160000, equipos: PC, destacado: true, visible: true,
        incluye: ['Limpieza física profunda (desarme completo)', 'Pasta térmica Arctic MX-4 en CPU y GPU', 'Optimización de BIOS, Windows y reducción de lag', 'Pruebas de temperatura antes y después']
      },
      {
        id: 'full', nombre: 'PLAN FULL + UPGRADE', precio: 220000, equipos: PC, destacado: false, visible: true,
        incluye: ['Todo lo del Plan Pro (Arctic MX-4 + Tuning)', 'Instalación limpia de Windows + programas esenciales', 'Mano de obra incluida para instalar SSD o RAM (consultar stock de piezas disponibles)']
      }
    ],
    promos: {
      activas: true,
      temporada: 'Diciembre',
      intro: 'Precios especiales de temporada para PS4, PS5 y para dos equipos juntos.',
      lista: [
        {
          id: 'ps4', nombre: 'PS4 FULL', detalle: '', antes: 150000, precio: 130000, nota: '', equipos: ['PS4'], dibujo: 'ps4', visible: true,
          incluye: ['Limpieza profunda interna', 'Pasta térmica Arctic MX-4', 'Revisión de pads y lectora']
        },
        {
          id: 'ps5', nombre: 'PS5 FULL', detalle: '', antes: 350000, precio: 280000, nota: '', equipos: ['PS5'], dibujo: 'ps5', visible: true,
          incluye: ['Desarme y limpieza total', 'Metal Líquido Conductonaut', 'Control térmico y ruido']
        },
        {
          id: 'combo', nombre: 'Combo Promo Diciembre', detalle: '2 Mantenimientos Plan Pro', antes: null, precio: 290000, nota: 'Precio por los 2 equipos', equipos: PC, dibujo: 'combo', visible: true,
          incluye: ['Limpieza en cada equipo', 'Pasta térmica Arctic MX-4 en cada equipo', 'Tuning + testeo en cada equipo']
        }
      ]
    }
  };

  const copiar = (x) => JSON.parse(JSON.stringify(x));

  // Completa lo que falte con los valores iniciales, para que un dato incompleto no rompa la página.
  const normalizar = (d) => {
    const base = copiar(inicial);
    if (!d || typeof d !== 'object') return base;
    const planes = Array.isArray(d.planes) ? d.planes : base.planes;
    return {
      negocio: { ...base.negocio, ...d.negocio },
      transporte: {
        kmMaximo: d.transporte?.kmMaximo === undefined ? base.transporte.kmMaximo : d.transporte.kmMaximo,
        retiro: { ...base.transporte.retiro, ...d.transporte?.retiro },
        domicilio: { ...base.transporte.domicilio, ...d.transporte?.domicilio }
      },
      planes,
      promos: { ...base.promos, ...d.promos, lista: Array.isArray(d.promos?.lista) ? d.promos.lista : base.promos.lista }
    };
  };

  const gs = (n) => n === null || n === undefined ? 'A confirmar' : 'Gs. ' + String(n).replace(/\B(?=(\d{3})+$)/g, '.');
  const escapar = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

  // precioBase cubre hasta kmBase; después se suma precioExtra por cada kmExtra (o fracción).
  const tarifa = (t, km) => t.precioBase + Math.max(0, Math.ceil((km - t.kmBase) / t.kmExtra)) * t.precioExtra;

  /* ---------- Firestore por REST: la página pública no necesita el SDK ---------- */
  const leerValor = (v) => {
    if ('mapValue' in v) return leerCampos(v.mapValue.fields ?? {});
    if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(leerValor);
    if ('integerValue' in v) return Number(v.integerValue);
    if ('nullValue' in v) return null;
    return Object.values(v)[0];
  };
  const leerCampos = (c) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, leerValor(v)]));
  // Solo textos, números, booleanos y null: es todo lo que lleva un pedido.
  const escribirValor = (v) => v === null ? { nullValue: null }
    : typeof v === 'boolean' ? { booleanValue: v }
    : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
    : { stringValue: String(v) };

  const ruta = () => `projects/${firebase.projectId}/databases/(default)/documents`;
  const api = (resto) => `https://firestore.googleapis.com/v1/${ruta()}${resto}?key=${encodeURIComponent(firebase.apiKey)}`;

  // Devuelve los datos publicados, o null si el dueño todavía no guardó nada.
  const leerPublicado = async () => {
    const corte = new AbortController();
    const reloj = setTimeout(() => corte.abort(), 8000);
    try {
      const r = await fetch(api('/publico/config'), { signal: corte.signal, cache: 'no-store' });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`Firestore ${r.status}`);
      return leerCampos((await r.json()).fields ?? {});
    } finally { clearTimeout(reloj); }
  };

  // keepalive: el envío termina aunque el celular salte a WhatsApp.
  const guardarPedido = async (id, pedido) => {
    const r = await fetch(api(':commit'), {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        writes: [{
          update: { name: `${ruta()}/pedidos/${id}`, fields: Object.fromEntries(Object.entries(pedido).map(([k, v]) => [k, escribirValor(v)])) },
          updateTransforms: [{ fieldPath: 'creado', setToServerValue: 'REQUEST_TIME' }],
          currentDocument: { exists: false }
        }]
      })
    });
    if (!r.ok) throw new Error(`Firestore ${r.status}`);
  };

  return { firebase, EQUIPOS, PC, inicial, copiar, normalizar, gs, escapar, tarifa, leerPublicado, guardarPedido };
})();
