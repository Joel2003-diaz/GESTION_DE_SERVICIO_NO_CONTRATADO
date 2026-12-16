/**
 * Capa de comunicación con Google Apps Script.
 * Usa fetch con Content-Type: text/plain para evitar preflight CORS,
 * ya que Apps Script no maneja bien las peticiones preflight OPTIONS.
 * Incluye timeout y validación de respuesta JSON.
 */
const API = {
  async _request(method, params = {}) {
    let url = CONFIG.API_URL;
    const options = { method, redirect: 'follow' };

    if (method === 'GET') {
      const qs = new URLSearchParams(params).toString();
      if (qs) url += '?' + qs;
    } else {
      options.headers = { 'Content-Type': 'text/plain;charset=utf-8' };
      options.body = JSON.stringify(params);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    options.signal = controller.signal;

    let res;
    try {
      res = await fetch(url, options);
    } catch (err) {
      if (err && err.name === 'AbortError') {
        throw new Error('Tiempo de espera agotado al conectar con la API.');
      }
      throw new Error('No se pudo conectar con la API: ' + (err && err.message ? err.message : err));
    } finally {
      clearTimeout(timer);
    }

    if (!res.ok) throw new Error('HTTP ' + res.status);

    const texto = await res.text();
    let data;
    try {
      data = JSON.parse(texto);
    } catch (_) {
      throw new Error(
        'La API no devolvió JSON válido. Revisa que el Web App esté desplegado como "Cualquier persona" y con la versión correcta.'
      );
    }

    if (data && data.error) throw new Error(data.error);
    return data || {};
  },

  listar() {
    return this._request('GET', { action: 'listar' });
  },

  crear(registro) {
    return this._request('POST', { action: 'crear', ...registro });
  },

  actualizar(registro) {
    return this._request('POST', { action: 'actualizar', ...registro });
  },

  eliminar(rowId) {
    return this._request('POST', { action: 'eliminar', rowId });
  }
};
