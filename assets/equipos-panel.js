/* Campeonato por equipos en la mesa de control: qué se ha leído, las comprobaciones, los avisos del Excel (solo aquí: no se publican) y la clasificación.
   La usa assets/publicar.js en «Destino y revisión». Todo lo del Excel se pinta como texto. Ninguna licencia sale en pantalla. */
(function () {
  'use strict';
  const revision = ({ json: j, raw, avisosTorneo, partida, el, cuadro, listaVals, ETIQ }) => {
    const t = j.torneo, jo = j.jornada, equipo = new Map(j.equipos.map((e) => [e.id, e.nombre]));
    const jugados = j.encuentros.filter((x) => x.visitante != null && x.estado !== 'anulado');
    const resumen = el('div', { class: 'resumen' },
      cuadro(t.nombre || '—', 'Campeonato'), cuadro(`${jo.numero || '—'} de ${t.n_jornadas || '—'}`, 'Jornada' + (jo.completa ? ' (completa)' : ' (en juego)')),
      cuadro(`${window.Equipos.decididas(j)} / ${jugados.length * 7}`, 'mesas con resultado'), cuadro(j.equipos.length, 'equipos'));
    const bloquea = partida.vals.some((x) => x.gravedad === 'bloquea');
    const avisos = window.Equipos.avisos(raw);
    const donde = (a) => [a.ronda != null ? 'Ronda ' + a.ronda : null, a.equipo != null ? equipo.get(a.equipo) : null, a.mesa != null ? 'mesa ' + a.mesa : null].filter(Boolean).join(' · ');
    return [resumen,
      avisosTorneo.length ? el('ul', { class: 'vals' }, avisosTorneo.map((x) => el('li', { class: x.gravedad }, el('span', { class: 'cod' }, x.cod), el('b', null, ETIQ[x.gravedad] + ': '), x.msg))) : null,
      el('ul', { class: 'vals' }, listaVals(partida)),
      avisos.length ? [el('h3', { class: 'subtitulo' }, 'Avisos del Excel'), el('p', { class: 'nota' }, 'Solo se ven aquí. No se publican.'),
        el('ul', { class: 'vals', id: 'avisos-excel' }, avisos.map((a) => el('li', { class: 'avisa' }, donde(a) ? el('b', null, donde(a) + ': ') : null, a.texto)))] : null,
      !bloquea && j.clasificacion_equipos.length ? [el('p', { class: 'nota sep-12' }, 'Clasificación de equipos leída del Excel:'), el('div', { class: 'tabla-caja' }, el('table', { class: 'clasi' },
        el('thead', null, el('tr', null, el('th', null, '#'), el('th', { class: 'izq' }, 'Equipo'), el('th', null, 'Puntos'), el('th', null, 'Partidas'))),
        el('tbody', null, j.clasificacion_equipos.map((f) => el('tr', null, el('td', null, f.puesto), el('td', { class: 'pareja' }, el('span', { class: 'nom' }, equipo.get(f.equipo))), el('td', { class: 'gan' }, f.puntos), el('td', null, f.pg + '-' + f.pp))))))] : null];
  };
  window.EquiposPanel = { revision };
})();
