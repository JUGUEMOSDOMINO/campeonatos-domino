// Respuestas, errores, CORS y lectura del cuerpo.
import { LIMITES } from './limites.js';

const MENSAJES = {
  licencia_no_valida: 'Licencia no válida',
  token_no_valido: 'Token no válido',
  demasiados_intentos: 'Demasiados intentos, prueba más tarde',
  entrada_en_pausa: 'La entrada con la licencia está en pausa. Avisa a la mesa de control.',
  limite_diario: 'Demasiados envíos hoy con esta licencia',
  origen_no_permitido: 'Origen no permitido',
  jornada_no_abierta: 'La jornada todavía no está abierta',
  jornada_cerrada: 'La jornada está cerrada',
  mesa_ajena: 'Esa no es tu mesa',
  version_vieja: 'Hay una versión más reciente de tu envío',
  peticion_invalida: 'Petición no válida',
  falta_visto: 'Falta lo que viste al aceptar. Recarga el panel: esta versión es antigua.',
  cambiado: 'Ese envío ha cambiado desde que lo viste. No se ha cambiado nada: míralo otra vez.',
  sobre_mal_formado: 'Sobre mal formado',
  marca_mal_formada: 'Marca mal formada',
  sobre_grande: 'El sobre es demasiado grande',
  cuerpo_grande: 'Petición demasiado grande',
  tipo_no_soportado: 'Hace falta application/json',
  no_encontrado: 'No existe',
  metodo_no_permitido: 'Método no permitido',
  ya_enviado: 'Ya has enviado el resultado y no se puede cambiar. Tu compañero o la otra pareja pueden enviar el resultado correcto antes de que acabe la jornada.',
  elegir_persona: 'Hay varias personas con esas cuatro cifras: elige quién eres',
  no_envia: 'En tu equipo envía otra persona',
  acta_incompleta: 'El acta tiene que llevar las 7 mesas',
  mesa_decidida: 'Esa mesa ya está decidida y no se puede cambiar',
  demasiados_cambios: 'Esa mesa se ha cambiado demasiadas veces. Avisa a la Mesa de Control Informático.',
  alineacion_cerrada: 'La alineación ya no se puede cambiar desde el móvil. Avisa a la Mesa de Control Informático.',
  sin_alineaciones: 'En este campeonato la alineación no se entrega por el móvil',
  forma_en_uso: 'Hay una ronda abierta con envíos: ciérrala antes de cambiar la forma de envío',
  sin_forma: 'Falta elegir la forma de envío',
  configuracion: 'Error de configuración',
  error_interno: 'Error interno',
};

export class Rechazo extends Error {
  constructor(status, error, extra = {}) { super(error); this.status = status; this.error = error; this.extra = extra; }
}
export const rechazar = (status, error, extra) => { throw new Rechazo(status, error, extra); };

export function respuesta(c, status, cuerpo, { cache = 'no-store' } = {}) {
  const h = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff', Vary: 'Origin' });
  if (c.origenOk) h.set('Access-Control-Allow-Origin', LIMITES.origen);
  // `cuerpo` es un objeto (se pasa a JSON), un texto que ya es JSON (la copia de la caché) o null.
  return new Response(cuerpo === null ? null : typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo), { status, headers: h });
}
export const enError = (c, r) => respuesta(c, r.status, { error: r.error, mensaje: MENSAJES[r.error] || r.error, ...r.extra });

// Pregunta previa de CORS: solo con el origen de la web.
export function previa(c) {
  const r = respuesta(c, 204, null);
  r.headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE');
  r.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  r.headers.set('Access-Control-Max-Age', '600');
  return r;
}

export async function leerJson(request, max) {
  if (!/^application\/json\s*(;|$)/i.test(request.headers.get('Content-Type') || '')) rechazar(415, 'tipo_no_soportado');
  const largo = request.headers.get('Content-Length');
  if (largo !== null && +largo > max) rechazar(413, 'cuerpo_grande');
  const lector = request.body ? request.body.getReader() : null;
  const trozos = []; let total = 0;
  while (lector) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.length;
    if (total > max) { await lector.cancel(); rechazar(413, 'cuerpo_grande'); }
    trozos.push(value);
  }
  const todo = new Uint8Array(total); let o = 0;
  for (const t of trozos) { todo.set(t, o); o += t.length; }
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(todo)); } catch (e) { return rechazar(400, 'peticion_invalida'); }
}

// Un objeto con exactamente estas claves (las opcionales pueden faltar). Cualquier otra cosa: 400.
export function objeto(v, obligatorias, opcionales = []) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) rechazar(400, 'peticion_invalida');
  const ks = Object.keys(v);
  if (!obligatorias.every((k) => ks.includes(k)) || !ks.every((k) => obligatorias.includes(k) || opcionales.includes(k))) rechazar(400, 'peticion_invalida');
  return v;
}
