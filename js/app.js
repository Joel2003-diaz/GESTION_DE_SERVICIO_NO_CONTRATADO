/* ============================================================
   Gestión de Procedimientos — app.js corregido
   ============================================================ */

const $  = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const state = {
  registros: [],
  editando: false,
  filtroEmpresa: 'Todas'
};

/* ==================== UTILIDADES ==================== */
function on(target, event, handler) {
  const el = typeof target === 'string' ? $(target) : target;
  if (!el) {
    console.warn(`[UI] Elemento no encontrado para "${event}":`, target);
    return null;
  }
  el.addEventListener(event, handler);
  return el;
}

function showToast(msg, tipo = 'success') {
  const t = $('#toast');
  if (!t) { console.warn('[Toast]', tipo, msg); return; }
  t.textContent = msg;
  t.className = `toast ${tipo}`;
  t.classList.remove('hidden');
  clearTimeout(showToast._tid);
  showToast._tid = setTimeout(() => t.classList.add('hidden'), 3000);
}

function abrirModal() {
  const m = $('#modal');
  if (m) m.classList.remove('hidden');
}

function cerrarModal() {
  const m = $('#modal');
  if (m) m.classList.add('hidden');
  limpiarFormulario();
}

function limpiarFormulario() {
  const form = $('#form-gestion');
  if (form) form.reset();

  const rowId = $('#row-id');
  if (rowId) rowId.value = '';

  state.editando = false;

  const title = $('#form-title');
  if (title) title.textContent = 'Registrar Nueva Gestión';

  const submit = $('#btn-submit');
  if (submit) submit.textContent = 'Guardar';

  $$('.invalid').forEach(el => el.classList.remove('invalid'));
}

function validarFormulario(data) {
  // CUPS se valida aparte (opcional pero, si viene, debe tener 6 dígitos)
  const requeridos = ['descripcion', 'empresa', 'valor', 'paquete', 'visto', 'documento', 'nombre', 'especialidad'];
  let ok = true;

  requeridos.forEach(campo => {
    const el = document.getElementById(campo);
    if (!el) return;
    const valor = String(data[campo] ?? '').trim();
    if (valor === '' || valor.startsWith('Selecciona')) {
      el.classList.add('invalid');
      ok = false;
    } else {
      el.classList.remove('invalid');
    }
  });

  return ok;
}

function formatoMoneda(valor) {
  if (valor === null || valor === undefined || String(valor).trim() === '') return '—';
  const n = Number(valor);
  if (!isFinite(n)) return String(valor);
  return n.toLocaleString('es-CO', {
    style: 'currency',
    currency: 'COP',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  });
}

function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Normaliza CUPS a 6 dígitos con ceros a la izquierda si son solo números
function normalizarCups(cups) {
  if (cups === null || cups === undefined) return '';
  const s = String(cups).trim();
  if (s === '') return '';
  if (/^\d+$/.test(s)) return s.padStart(6, '0');
  return s;
}

// Normaliza el valor monetario escrito por el usuario (ej: "50.000" -> "50000")
function normalizarValor(valor) {
  if (valor === null || valor === undefined) return '';
  let s = String(valor).trim().replace(/[^\d.,-]/g, '');
  if (s === '') return '';

  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');

  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (lastComma > -1) {
    const parts = s.split(',');
    if (parts.length === 2 && parts[1].length <= 2) s = parts[0] + '.' + parts[1];
    else s = s.replace(/,/g, '');
  } else if (lastDot > -1) {
    const parts = s.split('.');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
      s = s.replace(/\./g, '');
    }
  }

  const n = Number(s);
  return isFinite(n) ? String(n) : String(valor).trim();
}

/* ==================== BÚSQUEDA ==================== */
function normalizar(texto) {
  return String(texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function coincideBusqueda(registro, termino) {
  const palabras = normalizar(termino).split(' ').filter(Boolean);
  if (palabras.length === 0) return true;
  const campos = [
    normalizar(registro.cups),
    normalizar(registro.descripcion),
    normalizar(registro.empresa),
    normalizar(registro.especialidad)
  ].join(' ');
  return palabras.every(p => campos.includes(p));
}

/* ==================== SIDEBAR (EMPRESAS) ==================== */
function renderSidebar() {
  const lista = $('#lista-empresas');
  const badgeTotal = $('#badge-total');

  if (badgeTotal) {
    badgeTotal.textContent = state.registros.length;
    badgeTotal.setAttribute('data-count', state.registros.length);
  }

  if (!lista) return;

  const conteo = {};
  state.registros.forEach(r => {
    const emp = r.empresa || 'Sin Empresa';
    conteo[emp] = (conteo[emp] || 0) + 1;
  });

  const empresasOrdenadas = Object.keys(conteo).sort();

  lista.innerHTML = empresasOrdenadas.map(emp => `
    <button class="sidebar-item ${state.filtroEmpresa === emp ? 'active' : ''}" data-empresa="${escapeHtml(emp)}">
      <div class="item-left">
        <span class="dot"></span>
        <span>${escapeHtml(emp)}</span>
      </div>
      <span class="badge" data-count="${conteo[emp]}">${conteo[emp]}</span>
    </button>
  `).join('');

  const btnTodas = $('#btn-filtro-todas');
  if (btnTodas) btnTodas.classList.toggle('active', state.filtroEmpresa === 'Todas');
}

/* ==================== TABLA ==================== */
function renderTabla(filtroTexto = '') {
  const tbody = $('#tbody');
  if (!tbody) return;

  let datos = state.registros.slice();

  if (state.filtroEmpresa !== 'Todas') {
    datos = datos.filter(r => (r.empresa || 'Sin Empresa') === state.filtroEmpresa);
  }

  datos = datos.filter(r => coincideBusqueda(r, filtroTexto));

  if (datos.length === 0) {
    tbody.innerHTML = `<tr class="empty-row"><td colspan="10" class="empty">No se encontraron registros.</td></tr>`;
    return;
  }

  tbody.innerHTML = datos.map(r => `
    <tr>
      <td class="clickable" data-id="${escapeHtml(r.rowId)}">${escapeHtml(r.cups) || '—'}</td>
      <td class="clickable" data-id="${escapeHtml(r.rowId)}" title="${escapeHtml(r.descripcion)}">${escapeHtml(r.descripcion) || '—'}</td>
      <td class="clickable" data-id="${escapeHtml(r.rowId)}">${escapeHtml(r.especialidad) || '—'}</td>
      <td class="clickable" data-id="${escapeHtml(r.rowId)}">${escapeHtml(r.empresa) || '—'}</td>
      <td class="clickable" data-id="${escapeHtml(r.rowId)}">${escapeHtml(formatoMoneda(r.valor)) || '—'}</td>
      <td class="clickable" data-id="${escapeHtml(r.rowId)}" title="${escapeHtml(r.paquete)}">${escapeHtml(r.paquete) || '—'}</td>
      <td class="clickable" data-id="${escapeHtml(r.rowId)}">${escapeHtml(r.visto) || '—'}</td>
      <td class="clickable" data-id="${escapeHtml(r.rowId)}">${escapeHtml(r.documento) || '—'}</td>
      <td class="clickable" data-id="${escapeHtml(r.rowId)}">${escapeHtml(r.nombre) || '—'}</td>
      <td class="actions-cell">
        <button class="btn edit" data-action="editar" data-id="${escapeHtml(r.rowId)}">✏️ Editar</button>
        <button class="btn danger" data-action="eliminar" data-id="${escapeHtml(r.rowId)}">🗑️ Eliminar</button>
      </td>
    </tr>
  `).join('');
}

/* ==================== MODAL DETALLE ==================== */
function abrirDetalle(rowId) {
  const r = state.registros.find(x => String(x.rowId) === String(rowId));
  if (!r) return;

  const campos = [
    ['Código CUPS', r.cups],
    ['Descripción', r.descripcion],
    ['Especialidad', r.especialidad],
    ['Empresa', r.empresa],
    ['Valor', formatoMoneda(r.valor)],
    ['Paquete Qx', r.paquete],
    ['Visto bueno por', r.visto],
    ['Documento paciente', r.documento],
    ['Nombre paciente', r.nombre]
  ];

  const cont = $('#detalle-contenido');
  if (cont) {
    cont.innerHTML = campos.map(([label, valor]) => `
      <dt>${escapeHtml(label)}</dt><dd>${escapeHtml(valor) || '—'}</dd>
    `).join('');
  }

  const title = $('#detalle-title');
  if (title) title.textContent = `Detalle de ${r.nombre || 'la gestión'}`;

  const modal = $('#modal-detalle');
  if (modal) modal.classList.remove('hidden');
}

function cerrarDetalle() {
  const m = $('#modal-detalle');
  if (m) m.classList.add('hidden');
}

/* ==================== CRUD ==================== */
async function cargarDatos() {
  const tbody = $('#tbody');
  try {
    const res = await API.listar();
    const arr = (res && Array.isArray(res.data)) ? res.data : [];

    state.registros = arr
      .filter(r => r && typeof r === 'object')
      .map(r => ({ ...r, cups: normalizarCups(r.cups) }));

    renderSidebar();
    const search = $('#search');
    renderTabla(search ? search.value : '');
  } catch (err) {
    console.error('[cargarDatos]', err);
    showToast('Error al cargar datos: ' + err.message, 'error');
    if (tbody) {
      tbody.innerHTML = `<tr class="empty-row"><td colspan="10" class="empty">⚠️ No se pudo conectar con la API: ${escapeHtml(err.message)}</td></tr>`;
    }
  }
}

async function guardar(e) {
  e.preventDefault();

  const getVal = (id) => {
    const el = document.getElementById(id);
    return el ? String(el.value ?? '').trim() : '';
  };

  const data = {
    cups: getVal('cups'),
    descripcion: getVal('descripcion'),
    empresa: getVal('empresa'),
    valor: normalizarValor(getVal('valor')),
    paquete: getVal('paquete'),
    visto: getVal('visto'),
    documento: getVal('documento'),
    nombre: getVal('nombre'),
    especialidad: getVal('especialidad')
  };

  const cupsEl = $('#cups');
  if (data.cups !== '') {
    data.cups = normalizarCups(data.cups);
    if (!/^\d{6}$/.test(data.cups)) {
      if (cupsEl) cupsEl.classList.add('invalid');
      showToast('El CUPS debe tener 6 dígitos (ej: 053202).', 'error');
      return;
    }
  }
  if (cupsEl) cupsEl.classList.remove('invalid');

  if (!validarFormulario(data)) {
    showToast('Complete los campos obligatorios.', 'error');
    return;
  }

  try {
    if (state.editando) {
      const rowIdEl = $('#row-id');
      data.rowId = rowIdEl ? rowIdEl.value : '';
      await API.actualizar(data);
      showToast('Registro actualizado ✅');
    } else {
      await API.crear(data);
      showToast('Registro creado ✅');
    }
    cerrarModal();
    await cargarDatos();
  } catch (err) {
    console.error('[guardar]', err);
    showToast('Error al guardar: ' + err.message, 'error');
  }
}

function cargarEnFormulario(rowId) {
  const r = state.registros.find(x => String(x.rowId) === String(rowId));
  if (!r) return;

  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val ?? '';
  };

  setVal('row-id', r.rowId);
  setVal('cups', normalizarCups(r.cups));
  setVal('descripcion', r.descripcion);
  setVal('empresa', r.empresa);
  setVal('valor', r.valor);
  setVal('paquete', r.paquete);
  setVal('visto', r.visto);
  setVal('documento', r.documento);
  setVal('nombre', r.nombre);
  setVal('especialidad', r.especialidad);

  state.editando = true;

  const title = $('#form-title');
  if (title) title.textContent = 'Editar Gestión';

  const submit = $('#btn-submit');
  if (submit) submit.textContent = 'Actualizar';

  abrirModal();
}

async function eliminar(rowId) {
  const r = state.registros.find(x => String(x.rowId) === String(rowId));
  const nombre = r ? r.nombre : 'este registro';
  if (!confirm(`¿Eliminar definitivamente la gestión de "${nombre}"?`)) return;

  try {
    await API.eliminar(rowId);
    showToast('Registro eliminado 🗑️');
    await cargarDatos();
  } catch (err) {
    console.error('[eliminar]', err);
    showToast('Error al eliminar: ' + err.message, 'error');
  }
}

/* ==================== EVENTOS ==================== */
document.addEventListener('DOMContentLoaded', () => {
  try {
    const overlay = document.createElement('div');
    overlay.className = 'sidebar-overlay';
    document.body.appendChild(overlay);

    const sidebar = $('#sidebar');
    const toggleSidebar = () => {
      if (!sidebar) return;
      sidebar.classList.toggle('open');
      overlay.classList.toggle('active');
    };

    on('#btn-toggle-sidebar', 'click', toggleSidebar);
    on('#btn-close-sidebar', 'click', toggleSidebar);
    overlay.addEventListener('click', toggleSidebar);

    const sidebarEl = $('.sidebar');
    if (sidebarEl) {
      sidebarEl.addEventListener('click', (e) => {
        const btn = e.target.closest('.sidebar-item');
        if (!btn) return;

        state.filtroEmpresa = btn.dataset.empresa || 'Todas';

        $$('.sidebar-item').forEach(el => el.classList.remove('active'));
        btn.classList.add('active');

        if (window.innerWidth <= 900) toggleSidebar();

        const search = $('#search');
        renderTabla(search ? search.value : '');
      });
    }

    // Botón "Todas las Empresas" por si no tiene la clase .sidebar-item
    on('#btn-filtro-todas', 'click', (e) => {
      const btn = e.currentTarget;
      if (btn && btn.classList.contains('sidebar-item')) return; // ya lo maneja el listener del sidebar

      state.filtroEmpresa = 'Todas';
      $$('.sidebar-item').forEach(el => el.classList.remove('active'));
      if (btn) btn.classList.add('active');
      if (window.innerWidth <= 900) toggleSidebar();

      const search = $('#search');
      renderTabla(search ? search.value : '');
    });

    on('#btn-nueva', 'click', () => { limpiarFormulario(); abrirModal(); });
    on('#btn-refresh', 'click', cargarDatos);

    on('#btn-close', 'click', cerrarModal);
    on('#btn-cancel', 'click', cerrarModal);
    on('#modal', 'click', (e) => { if (e.target && e.target.id === 'modal') cerrarModal(); });

    on('#btn-close-detalle', 'click', cerrarDetalle);
    on('#btn-cerrar-detalle', 'click', cerrarDetalle);
    on('#modal-detalle', 'click', (e) => { if (e.target && e.target.id === 'modal-detalle') cerrarDetalle(); });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const modal = $('#modal');
      if (modal && !modal.classList.contains('hidden')) cerrarModal();
      const detalle = $('#modal-detalle');
      if (detalle && !detalle.classList.contains('hidden')) cerrarDetalle();
    });

    on('#form-gestion', 'submit', guardar);

    on('#search', 'input', (e) => renderTabla(e.target.value));

    on('#tbody', 'click', (e) => {
      const btn = e.target.closest('button[data-action]');
      if (btn) {
        const { action, id } = btn.dataset;
        if (action === 'editar') cargarEnFormulario(id);
        if (action === 'eliminar') eliminar(id);
        return;
      }
      const celda = e.target.closest('td.clickable');
      if (celda) abrirDetalle(celda.dataset.id);
    });
  } catch (err) {
    console.error('[Init]', err);
    showToast('Error de inicialización: ' + err.message, 'error');
  } finally {
    // Siempre intentar cargar datos, aunque algún elemento de UI falte
    cargarDatos();
  }
});
