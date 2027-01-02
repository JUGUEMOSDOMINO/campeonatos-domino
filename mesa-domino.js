// === COLOCACIÓN DE LAS FICHAS EN LA MESA ===
// Solo cuentas, sin dibujar nada: se prueba sin navegador (pruebas/probar_dispositivos.cjs).
// La ficha de salida está en el centro del tablero desde que se pone hasta que acaba la mano; los brazos salen de ella y van doblando por donde quede sitio.
// El carro es una serpiente de filas: el brazo derecho avanza y, si no le queda sitio, sube una fila; el izquierdo, al revés, baja; si por su lado no hay hueco, al otro.
// La mesa en vertical es lo mismo girado un cuarto de vuelta. Cada ficha lleva «k», su puesto contando desde la salida (0): negativo a la izquierda.
const ColocarMesa = (() => {
    const FICHA_MAX = 42;      // lado corto de la ficha, en px
    const FICHA_INICIO = 24;   // con qué tamaño se empieza, aunque más adelante no quepan todas y haya que encoger
    const EXTREMO_MIN = 22;    // los dos extremos donde se juega nunca bajan de aquí
    const MARGEN = 4;
    const RESERVA = 2;         // al encoger se deja sitio para estas fichas más: así se encoge pocas veces
    const HOLGURA = 0.94;      // del tamaño con el que caben las 28 se usa algo menos: así casi nunca hay que volver a doblar
    const INTENTOS = 1500;     // tope al buscar dónde doblar
    const DESHACER = 28;       // cuántas fichas del final de un brazo se pueden recolocar antes que encogerlo todo
    const TEMPRANO = [0, 0.3, 0.15, 0.4];   // si no caben, se prueba a doblar antes: cuando la punta ya está a esa parte del ancho desde el centro (0: en la pared)

    const union = (S) => Math.max(1, Math.round(S / 10) / 2);   // hueco entre dos fichas seguidas
    const aire = (S) => S * 0.34;                               // hueco mínimo entre dos que no lo son: mucho mayor, para que no parezcan unidas
    const separadas = (a, b, d) => a.x - b.x - b.w >= d || b.x - a.x - a.w >= d || a.y - b.y - b.h >= d || b.y - a.y - a.h >= d;
    const VERTICAL = { U: true, D: true };
    const vista = (c) => c.extremo || c;   // lo que se ve: la ficha del extremo puede ir más grande
    const alturas = (cajas) => [Math.min(...cajas.map((c) => vista(c).y)), Math.max(...cajas.map((c) => vista(c).y + vista(c).h))];

    const bajar = (cajas, dy) => cajas.map((c) => ({ ...c, y: c.y + dy, extremo: c.extremo && { ...c.extremo, y: c.extremo.y + dy } }));

    // La caja de una ficha puesta detrás de «ult», que avanzaba hacia «va», siguiendo hacia «dir» (R, L, U o D)
    function junto(ult, va, dir, doble, S) {
        const g = union(S), tumbada = !!VERTICAL[dir] === doble;   // los dobles, cruzados
        const w = tumbada ? 2 * S : S, h = tumbada ? S : 2 * S;
        let cx = ult.x + ult.w / 2, cy = ult.y + ult.h / 2;
        if (va !== dir) {   // al doblar se sigue por la mitad por la que salía la ficha
            if (va === 'R') cx = ult.x + ult.w - S / 2; else if (va === 'L') cx = ult.x + S / 2;
            else if (va === 'U') cy = ult.y + S / 2; else cy = ult.y + ult.h - S / 2;
        }
        const x = dir === 'R' ? ult.x + ult.w + g : dir === 'L' ? ult.x - g - w : cx - w / 2;
        const y = dir === 'D' ? ult.y + ult.h + g : dir === 'U' ? ult.y - g - h : cy - h / 2;
        return { x, y, w, h, dir };
    }

    // La ficha del extremo a tamaño f, creciendo desde el lado por el que está unida: centrada o, si no cabe, corrida a un lado
    function agrandada(c, dir, f, corre) {
        const w = c.w * f, h = c.h * f, dx = c.w - w, dy = c.h - h;
        return {
            w, h,
            x: dir === 'R' ? c.x : dir === 'L' ? c.x + dx : c.x + dx * corre,
            y: dir === 'D' ? c.y : dir === 'U' ? c.y + dy : c.y + dy * corre
        };
    }

    // Busca sitio a las fichas de «cola» sin tocar las «fijas». Devuelve todas las cajas, o null si con este tamaño no caben.
    // «seguir»: para cuántas fichas más tiene que quedarle salida a cada extremo. «libre»: la mesa puede correrse (pantallas pequeñas);
    // solo cuenta entonces lo que ocupe de alto, no dónde esté. «temprano»: ver TEMPRANO.
    function buscar(S, A, B, fijas, cola, seguir, libre = false, temprano = 0) {
        const d = aire(S), g = union(S) - 0.01, f = Math.max(1, EXTREMO_MIN / S);
        const puestas = fijas.map((c) => ({ ...c, extremo: null }));
        const ultimo = [Math.min(0, ...puestas.map((c) => c.k), ...cola.map((c) => c.k)), Math.max(0, ...puestas.map((c) => c.k), ...cola.map((c) => c.k))];
        const sola = ultimo[0] === ultimo[1];
        let quedan = INTENTOS;

        const de = (k) => puestas.find((c) => c.k === k);
        const va = (c, brazo) => (c.k === 0 ? (brazo > 0 ? 'R' : 'L') : c.dir);
        function cabe(c, k, alto = B) {
            if (c.x < 0 || c.x + c.w > A || (!libre && (c.y < -0.01 || c.y + c.h > B + 0.01))) return false;
            for (let i = puestas.length - 1; i >= 0; i--) {
                const o = puestas[i], v = vista(o);
                if (libre && (v.y + v.h - c.y > alto || c.y + c.h - v.y > alto)) return false;
                if (o.k !== k && !separadas(c, v, o.k - k > 1 || k - o.k > 1 ? d : g)) return false;
            }
            return true;
        }
        function salidas(ult, brazo, doble) {
            const dir = va(ult, brazo);
            if (!VERTICAL[dir]) {
                if (doble) return [dir];
                const giros = brazo > 0 ? ['U', 'D'] : ['D', 'U'];
                return temprano && Math.abs(ult.x + ult.w / 2 - A / 2) > A * temprano ? [...giros, dir] : [dir, ...giros];
            }
            let k = ult.k;
            while (VERTICAL[va(de(k), brazo)]) k -= brazo;
            const vuelta = va(de(k), brazo) === 'R' ? 'L' : 'R';
            return [vuelta, dir, vuelta === 'R' ? 'L' : 'R'];
        }
        // ¿Podrán ponerse detrás de «c» las «n» fichas siguientes, sean dobles o no?
        function sigue(c, brazo, n) {
            return !n || (c.doble ? [false] : [false, true]).every((doble) => salidas(c, brazo, doble).some((dir) => {
                const otra = { k: c.k + brazo, doble, ...junto(c, va(c, brazo), dir, doble, S) };
                if (!cabe(otra, otra.k, Infinity)) return false;
                puestas.push(otra);
                const bien = sigue(otra, brazo, n - 1);
                puestas.pop();
                return bien;
            }));
        }
        // Remata un brazo: su última ficha, a la vista aunque las demás sean pequeñas
        function rematar(c, brazo) {
            if (sola) return true;
            if (!sigue(c, brazo, seguir)) return false;
            if (Math.min(c.w, c.h) >= EXTREMO_MIN - 0.01) return true;   // ya se ve grande (la salida, siempre)
            for (const corre of [0.5, 0, 1]) {
                const grande = agrandada(c, va(c, brazo), f, corre);
                if (cabe(grande, c.k)) { c.extremo = grande; return true; }
            }
            return false;
        }
        function probar(i) {
            if (i === cola.length) return true;
            const { k, doble } = cola[i], brazo = Math.sign(k), ult = de(k - brazo);
            for (const dir of salidas(ult, brazo, doble)) {
                if (--quedan < 0) return false;
                const c = { k, doble, ...junto(ult, va(ult, brazo), dir, doble, S) };
                if (!cabe(c, k)) continue;
                puestas.push(c);
                if ((!ultimo.includes(k) || rematar(c, brazo)) && probar(i + 1)) return true;
                puestas.pop();
            }
            return false;
        }
        for (const brazo of [-1, 1]) {   // un brazo sin fichas nuevas ya tiene su extremo puesto
            const c = de(ultimo[brazo > 0 ? 1 : 0]);
            if (c && !rematar(c, brazo)) return null;
        }
        return probar(0) ? puestas : null;
    }

    const A_LO_ANCHO = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9, 0, 1];   // dónde puede ir la salida si la mesa puede correrse

    // Todo desde cero con un tamaño. «fichas»: [{ k, doble }]; «reserva»: cuántas más tienen que caber detrás
    function desdeCero(S, A, B, fichas, reserva, libre) {
        const salida = fichas.find((t) => t.k === 0);
        const g = libre ? 1 : Math.max(1, EXTREMO_MIN / S);   // en el centro, la salida se ve siempre al menos como un extremo: así no cambia de sitio al encoger
        const w = g * (salida.doble ? S : 2 * S), h = g * (salida.doble ? 2 * S : S);
        const brazo = (s) => {
            const l = fichas.filter((t) => t.k * s > 0).sort((a, b) => Math.abs(a.k) - Math.abs(b.k));
            const n = l.length, mas = s > 0 ? Math.ceil(reserva / 2) : Math.floor(reserva / 2);
            for (let i = 1; i <= mas; i++) l.push({ k: s * (n + i), doble: i % 4 === 2 });
            return l;
        };
        const der = brazo(1), izq = brazo(-1);
        const colas = [[...der, ...izq], [...izq, ...der], [...der, ...izq].sort((a, b) => Math.abs(a.k) - Math.abs(b.k))];
        for (const temprano of TEMPRANO) {
            for (const p of libre ? A_LO_ANCHO : [0.5]) {
                const centro = { k: 0, doble: salida.doble, x: (A - w) * p, y: (B - h) / 2, w, h, dir: 'R' };
                for (const cola of colas) {
                    let r = buscar(S, A, B, [centro], cola, 0, libre, temprano);
                    if (!r) continue;
                    if (libre) {   // centrado contando con las de reserva, para que luego no haya que mover lo puesto
                        const [y0, y1] = alturas(r);
                        r = bajar(r, (B - y0 - y1) / 2);
                    }
                    if (reserva) r = buscar(S, A, B, r.filter((c) => fichas.some((t) => t.k === c.k)), [], 0, libre, temprano);
                    if (r) return r;
                }
            }
            if (libre) break;
        }
        return null;
    }

    // Cuenta rápida para no buscar con tamaños imposibles: ¿dan de sí las filas que caben, aunque se llenen enteras?
    function daDeSi(S, A, B, fichas, reserva) {
        const g = union(S), filas = Math.floor((B - S) / (2 * S + g)) + 1, dobles = fichas.filter((t) => t.doble).length + reserva / 4;
        return (fichas.length + reserva) * (2 * S + g) - (dobles + filas - 1) * S <= filas * (A + g);
    }

    function mayor(desde, A, B, fichas, reserva, libre) {
        for (let S = desde; S >= 4; S -= 0.5) {
            if (!daDeSi(S, A, B, fichas, reserva)) continue;
            const cajas = desdeCero(S, A, B, fichas, reserva, libre);
            if (cajas) return { S, cajas };
        }
        return null;
    }

    // Con qué tamaño caben 28 fichas corrientes: si es grande, se usa desde el principio y no hay que encoger nunca
    const medidas = new Map();
    function inicial(A, B) {
        const clave = `${A}x${B}`;
        if (!medidas.has(clave)) {
            const r = mayor(Math.ceil(FICHA_MAX / HOLGURA), A, B, Array.from({ length: 28 }, (_, i) => ({ k: i - 14, doble: i % 4 === 1 })), 0);
            medidas.set(clave, Math.min(FICHA_MAX, Math.max(FICHA_INICIO, r ? Math.floor(r.S * HOLGURA) : 0)));
        }
        return medidas.get(clave);
    }

    // tablero: las fichas de izquierda a derecha ({ isDouble, isCenter }); ancho y alto del hueco, en px; «vertical»: la salida se pone de pie y los brazos
    // van arriba y abajo; «antes»: lo que se devolvió en la jugada anterior (o null), para mover lo menos posible lo que ya está puesto.
    // Devuelve «fichas», en el orden del tablero: { x, y, w, h } en px dentro del hueco, «dir» (hacia dónde avanza) y si es un extremo; S es el lado corto;
    // «libre», si la mesa se ha corrido y la salida ya no está en el centro. «piso»: lado corto por debajo del cual antes que encoger se corre la mesa.
    function colocar(tablero, ancho, alto, vertical = false, antes = null, piso = 0) {
        const salida = Math.max(0, tablero.findIndex((t) => t.isCenter));
        const fichas = tablero.map((t, i) => ({ k: i - salida, doble: !!t.isDouble }));
        const A = Math.max(60, (vertical ? alto : ancho) - 2 * MARGEN), B = Math.max(60, (vertical ? ancho : alto) - 2 * MARGEN);
        const { S, cajas, libre } = (antes && seguirDe(antes, fichas, A, B, vertical)) || deNuevo(fichas, A, B, antes && parecido(antes, A, B, vertical) ? antes.S : null, piso);

        const GIRO = { R: 'D', D: 'L', L: 'U', U: 'R' };
        const puntas = [fichas[0].k, fichas.at(-1).k];
        const enPantalla = cajas.slice().sort((a, b) => a.k - b.k).map((c) => {
            const { x, y, w, h } = vista(c);
            const q = vertical ? { x: B - y - h, y: x, w: h, h: w, dir: GIRO[c.dir] } : { x, y, w, h, dir: c.dir };
            return { ...q, x: q.x + MARGEN, y: q.y + MARGEN, extremo: puntas.includes(c.k) };
        });
        return { S, fichas: enPantalla, cajas, A, B, vertical, libre };
    }

    const parecido = (antes, A, B, vertical) => antes.vertical === vertical && Math.abs(antes.A - A) < A * 0.15 && Math.abs(antes.B - B) < B * 0.3;

    // La jugada anterior más una ficha, sin tocar lo puesto. Si no hay sitio, recoloca como mucho las últimas del brazo; si tampoco, null
    function seguirDe(antes, fichas, A, B, vertical) {
        const puesta = (t) => antes.cajas.find((c) => c.k === t.k && c.doble === t.doble);
        const nuevas = fichas.filter((t) => !puesta(t));
        if (!parecido(antes, A, B, vertical) || nuevas.length > 1 || fichas.length !== antes.cajas.length + nuevas.length) return null;
        const libre = antes.libre, dx = libre ? 0 : (A - antes.A) / 2, dy = libre ? 0 : (B - antes.B) / 2;   // si el hueco cambia algo, la salida sigue en su centro
        const correr = (c) => c && { ...c, x: c.x + dx, y: c.y + dy };
        const cajas = dx || dy ? antes.cajas.map((c) => ({ ...correr(c), extremo: correr(c.extremo) })) : antes.cajas;
        const [y0, y1] = alturas(cajas);
        if (y1 - y0 > B || cajas.some((c) => vista(c).x < 0 || vista(c).x + vista(c).w > A) || (!libre && (y0 < -0.01 || y1 > B + 0.01))) return null;
        const queda = (r) => ({ S: antes.S, cajas: libre ? deslizar(r, antes.S, A, B) : r, libre });
        if (!nuevas.length) return queda(cajas);
        const brazo = Math.sign(nuevas[0].k), largo = Math.abs(nuevas[0].k) - 1;
        for (let m = 0; m <= Math.min(largo, DESHACER); m++) {
            const fijas = cajas.filter((c) => c.k * brazo <= largo - m);
            const cola = fichas.filter((t) => t.k * brazo > largo - m).sort((a, b) => Math.abs(a.k) - Math.abs(b.k));
            for (const seguir of m ? [1, 0] : [3, 2, 1, 0]) {
                const r = buscar(antes.S, A, B, fijas, cola, seguir, libre);
                if (r) return queda(r);
            }
        }
        return null;
    }

    // Solo con la mesa corrida: si algo se sale por arriba o por abajo, se desliza todo a la vez: al centro o, si lo libre solo da para una fila, hacia el brazo que va a doblar antes
    function deslizar(cajas, S, A, B) {
        const [y0, y1] = alturas(cajas), libre = B - (y1 - y0), fila = 2 * S + aire(S);
        if (y0 >= -0.01 && y1 <= B + 0.01) return cajas;
        const queda = (brazo) => {   // lo que le falta al brazo para llegar a la pared
            const c = cajas.reduce((a, b) => (b.k * brazo > a.k * brazo ? b : a)), dir = c.k ? c.dir : brazo > 0 ? 'R' : 'L';
            return VERTICAL[dir] ? A : dir === 'R' ? A - c.x - c.w : c.x;
        };
        return bajar(cajas, (libre >= fila && libre < 2 * fila ? (queda(1) < queda(-1) ? libre : 0) : libre / 2) - y0);
    }

    // Todo otra vez. «S»: el tamaño que llevaba la mesa, si ya había una; no se agranda a mitad de una mano. «piso»: ver colocar()
    function deNuevo(fichas, A, B, S, piso) {
        const desde = S || inicial(A, B), mas = Math.min(28 - fichas.length, RESERVA);
        const probar = (libre) => {
            const cajas = !S && desdeCero(desde, A, B, fichas, 0, libre);
            const r = (cajas && { S: desde, cajas }) || mayor(desde, A, B, fichas, mas, libre) || mayor(desde, A, B, fichas, 0, libre);
            return r && { ...r, libre };
        };
        let r = probar(false);
        if (!r || r.S < piso) {
            const corrida = probar(true);
            if (corrida && (!r || corrida.S > r.S)) r = { ...corrida, cajas: deslizar(corrida.cajas, corrida.S, A, B) };
        }
        return r || enFila(fichas, A, B);
    }

    // Último recurso, para un guardado raro: todas en una fila, lo grandes que quepan, con la salida en el centro
    function enFila(fichas, A, B) {
        const S = Math.min(B / 2, A / (5 * fichas.length));
        return { S, libre: false, cajas: fichas.map((t) => { const w = t.doble ? S : 2 * S, h = t.doble ? 2 * S : S; return { k: t.k, doble: t.doble, x: A / 2 - S + t.k * 2.5 * S + (2 * S - w) / 2, y: (B - h) / 2, w, h, dir: t.k < 0 ? 'L' : 'R' }; }) };
    }
    return { colocar };
})();
// === FIN COLOCACIÓN ===

// === INICIO BLOQUE 1 DE 4 ===
// En Node (las pruebas) solo están las cuentas; en la página, además, el juego.
// Empieza cuando la web avisa de que se ha escrito la contraseña y entrega la estrategia de los bots, ya descifrada (assets/web.js). Es lo único que el juego toma del resto de la web.
// Si la estrategia está dañada o es de otra versión, lo dice y no empieza.
if (typeof module !== 'undefined') module.exports = ColocarMesa;
else document.addEventListener('extra-listo', (ev) => {
    // Con los datos de los bots dañados no se juega. El error que salga trae trozos de la estrategia: a la consola va solo un texto fijo
    const avisarDañados = (que) => {
        console.error('Los datos de los bots no se pueden usar.');
        const aviso = document.createElement('p');
        aviso.id = 'sin-bots'; aviso.className = 'aviso alerta'; aviso.setAttribute('role', 'alert');
        aviso.textContent = `${que}: los datos de los bots están dañados o son de otra versión. Avisa a la mesa de control.`;
        document.querySelector('main').replaceChildren(aviso);
    };
    let motor;
    try { motor = window.DominoMotor.preparar(ev.detail.estrategia); } catch (e) { avisarDañados('El juego no se puede abrir'); return; }
    // Si fallan a mitad de una mano, se para el juego y se dice lo mismo
    let roto = false;
    const protegido = (nombre) => (...args) => {
        if (!roto) {
            try { return motor[nombre](...args); } catch (e) {
                roto = true;
                clearTimers();
                state.gameActive = false;
                document.querySelectorAll('.modal').forEach((m) => m.classList.add('hidden'));
                avisarDañados('El juego se ha parado');
            }
        }
        return null;
    };
    const bots = { decidir: protegido('decidir'), tiempoDe: protegido('tiempoDe'), anotar: protegido('anotar') };
    document.querySelectorAll('.tras-clave').forEach((e) => e.classList.remove('tras-clave', 'hidden'));

    let TARGET_SCORE = 300;
    const TURN_TIME_LIMIT = 20;
    const STORAGE_RANKING_KEY = 'domino_fed_ranking_v2';
    const STORAGE_MUTE_KEY = 'domino_fed_muted_v1';
    const STORAGE_MATCH_KEY = 'domino_fed_active_match_v1';

        function saveMatchState() {
        try {
            // En los segundos en que se ven las fichas, antes del resumen, la mano ya está acabada: se guarda como si el resumen estuviera a la vista
            const summaryVisible = !!state.resumenPendiente || (dom.handSummaryModal && !dom.handSummaryModal.classList.contains('hidden'));
            if (!state.gameActive && !summaryVisible) return;
            const snapshot = {
                targetScore: TARGET_SCORE,
                userName: state.userName,
                userClub: state.userClub,
                botSeats: state.botSeats,
                playerNames: PLAYER_NAMES,
                scores: state.scores,
                scoreHistory: state.scoreHistory,
                hands: state.hands,
                board: state.board,
                leftEnd: state.leftEnd,
                rightEnd: state.rightEnd,
                currentTurn: state.currentTurn,
                startingPlayer: state.startingPlayer,
                isFirstHand: state.isFirstHand,
                consecutivePasses: state.consecutivePasses,
                gameActive: state.gameActive,
                revealHands: !!state.revealHands,
                memory: state.memory,
                summaryVisible,
                summaryTitle: dom.summaryTitle ? dom.summaryTitle.textContent : '',
                summaryDetailHtml: dom.summaryDetail ? dom.summaryDetail.innerHTML : '',
                summaryScoresText: dom.summaryScores ? dom.summaryScores.textContent : '',
                nextBtnText: dom.btnNextHand ? dom.btnNextHand.textContent : '▶ Jugar Siguiente Mano',
                logHtml: dom.gameLog ? dom.gameLog.innerHTML : ''
            };
            localStorage.setItem(STORAGE_MATCH_KEY, JSON.stringify(snapshot));
        } catch (e) {}
    }

    function clearMatchState() {
        try {
            localStorage.removeItem(STORAGE_MATCH_KEY);
        } catch (e) {}
    }

    const PIP_MAP = {
        0: new Array(),
        1: Array.of(4),
        2: Array.of(2, 6),
        3: Array.of(2, 4, 6),
        4: Array.of(0, 2, 6, 8),
        5: Array.of(0, 2, 4, 6, 8),
        6: Array.of(0, 2, 3, 5, 6, 8)
    };

    const BOT_POOL = Array.of('Jesús', 'Eduardo', 'Gaby');
    let PLAYER_NAMES = Array.of('Tú', 'Jesús (Der)', 'Eduardo (Compañero)', 'Gaby (Izq)');

    let state = {
        userName: 'Tú',
        userClub: '',
        botSeats: Array.of(null, 'Jesús', 'Eduardo', 'Gaby'),
        scores: { us: 0, them: 0 },
        scoreHistory: new Array(),
        hands: Array.of(new Array(), new Array(), new Array(), new Array()),
        board: new Array(),
        leftEnd: null,
        rightEnd: null,
        currentTurn: 0,
        startingPlayer: null,
        isFirstHand: true,
        consecutivePasses: 0,
        gameActive: false,
        pendingTileIndex: null,
        timerInterval: null,
        timeLeft: TURN_TIME_LIMIT,
        turnStartTime: 0,
        botTimeout: null,
        memory: null,
        isMuted: false
    };
    try { state.isMuted = localStorage.getItem(STORAGE_MUTE_KEY) === 'true'; } catch (e) {}

    const dom = {
        loginModal: document.getElementById('login-modal'),
        playerAlias: document.getElementById('player-alias'),
        playerClub: document.getElementById('player-club'),
        targetSelector: document.getElementById('target-selector'),
        lblTargetScore: document.getElementById('lbl-target-score'),
        btnStartGame: document.getElementById('btn-start-game'),

        rankingModal: document.getElementById('ranking-modal'),
        rankingBody: document.getElementById('ranking-body'),
        btnShowRanking: document.getElementById('btn-show-ranking'),
        btnCloseRanking: document.getElementById('btn-close-ranking'),
        handSummaryModal: document.getElementById('hand-summary-modal'),
        summaryTitle: document.getElementById('summary-title'),
        summaryDetail: document.getElementById('summary-detail'),
        summaryScores: document.getElementById('summary-scores'),
        btnNextHand: document.getElementById('btn-next-hand'),
        btnExitToMenu: document.getElementById('btn-exit-to-menu'),

        lblUserName: document.getElementById('lbl-user-name'),
        lblPartnerName: document.getElementById('lbl-partner-name'),
        lblRivalsNames: document.getElementById('lbl-rivals-names'),
        badgeUserName: document.getElementById('badge-user-name'),
        scoreUs: document.getElementById('score-us'),
        scoreThem: document.getElementById('score-them'),
        timerBox: document.getElementById('timer-box'),
        timerVal: document.getElementById('timer-val'),
        btnToggleSound: document.getElementById('btn-toggle-sound'),
        btnNewMatch: document.getElementById('btn-new-match'),
        confirmRestartModal: document.getElementById('confirm-restart-modal'),
        btnCancelRestart: document.getElementById('btn-cancel-restart'),
        btnConfirmRestart: document.getElementById('btn-confirm-restart'),
        gameLog: document.getElementById('game-log'),
        boardArea: document.getElementById('board-area'),
        carroContainer: document.getElementById('carro-container'),
        sideSelector: document.getElementById('side-selector'),
        btnPlayLeft: document.getElementById('btn-play-left'),
        btnPlayRight: document.getElementById('btn-play-right'),
        valLeft: document.getElementById('val-left'),
        valRight: document.getElementById('val-right'),
        btnPass: document.getElementById('btn-pass'),
        aviso: document.getElementById('aviso-mesa'),
        mesaTexto: document.getElementById('mesa-texto'),

        nameLabels: Array.of(
            null,
            document.getElementById('name-p1'),
            document.getElementById('name-p2'),
            document.getElementById('name-p3')
        ),
        handContainers: Array.of(
            document.getElementById('hand-p0'),
            document.getElementById('hand-p1'),
            document.getElementById('hand-p2'),
            document.getElementById('hand-p3')
        ),
        countLabels: Array.of(
            null,
            document.getElementById('count-p1'),
            document.getElementById('count-p2'),
            document.getElementById('count-p3')
        ),
        thoughtBubbles: Array.of(
            document.getElementById('thought-p0'),
            document.getElementById('thought-p1'),
            document.getElementById('thought-p2'),
            document.getElementById('thought-p3')
        )
    };

// === SISTEMA DE AUDIO Y VOZ EN ESPAÑOL ===

    let audioCtx = null;

    function getAudioCtx() {
        if (!audioCtx) {
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            if (AudioContextClass) {
                audioCtx = new AudioContextClass();
            }
        }
        if (audioCtx && audioCtx.state === 'suspended') {
            audioCtx.resume().catch(() => {});
        }
        return audioCtx;
    }

     function formatSpeechText(rawText) {
        return String(rawText)
            .replace(/\(Izq\.?\)/gi, 'de la izquierda')
            .replace(/\(Der\.?\)/gi, 'de la derecha')
            .replace(/\(Compañero\)/gi, ', tu compañero')
            .replace(/\bIzq\.?\b/g, 'izquierda')
            .replace(/\bDer\.?\b/g, 'derecha');
    }

    function speakSpanish(text) {
        if (state.isMuted || !('speechSynthesis' in window)) return;
        try {
            if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
                window.speechSynthesis.cancel();
            }
            const cleanText = formatSpeechText(text);
            const utter = new SpeechSynthesisUtterance(cleanText);
            utter.lang = 'es-ES';
            utter.rate = 1.0;
            utter.pitch = 1.0;

            const voices = window.speechSynthesis.getVoices();
            const esVoice =
                voices.find(v => v.lang && v.lang.toLowerCase() === 'es-es') ||
                voices.find(v => v.lang && v.lang.toLowerCase().startsWith('es'));
            if (esVoice) {
                utter.voice = esVoice;
                utter.lang = esVoice.lang;
            }
            window.speechSynthesis.speak(utter);
        } catch (e) {}
    }

    const sound = {
    
        announce(text, delayMs = 0) {
            if (state.isMuted || !text) return;
            if (delayMs > 0) {
                setTimeout(() => speakSpanish(text), delayMs);
            } else {
                speakSpanish(text);
            }
        },
              shuffle(durationMs = 1500) {
            if (state.isMuted) return;
            const ctx = getAudioCtx();
            if (!ctx) return;

            const totalClacks = 24;
            const stepMs = durationMs / totalClacks;

            for (let i = 0; i < totalClacks; i++) {
                const delay = i * stepMs + (Math.random() * 28);
                setTimeout(() => {
                    if (state.isMuted) return;
                    const now = ctx.currentTime;
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.type = 'triangle';
                    const freq = 620 + Math.random() * 950;
                    osc.frequency.setValueAtTime(freq, now);
                    osc.frequency.exponentialRampToValueAtTime(130, now + 0.042);

                    const vol = 0.14 + Math.random() * 0.12;
                    gain.gain.setValueAtTime(vol, now);
                    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

                    osc.connect(gain);
                    gain.connect(ctx.destination);
                    osc.start(now);
                    osc.stop(now + 0.05);
                }, delay);
            }
        },
        clack() {
            if (state.isMuted) return;
            const ctx = getAudioCtx();
            if (!ctx) return;
            const now = ctx.currentTime;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(520, now);
            osc.frequency.exponentialRampToValueAtTime(110, now + 0.055);
            gain.gain.setValueAtTime(0.45, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now);
            osc.stop(now + 0.065);
        },
        pass() {
            if (state.isMuted) return;
            const ctx = getAudioCtx();
            if (ctx) {
                const now = ctx.currentTime;
                Array.of(0, 0.14).forEach((offset, idx) => {
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.type = 'sine';
                    osc.frequency.setValueAtTime(idx === 0 ? 260 : 210, now + offset);
                    gain.gain.setValueAtTime(0.28, now + offset);
                    gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.11);
                    osc.connect(gain);
                    gain.connect(ctx.destination);
                    osc.start(now + offset);
                    osc.stop(now + offset + 0.12);
                });
            }
            setTimeout(() => speakSpanish('Paso'), 180);
        },
        yourTurn() {
            if (state.isMuted) return;
            const ctx = getAudioCtx();
            if (ctx) {
                const now = ctx.currentTime;
                Array.of(0, 0.11).forEach((offset, idx) => {
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.type = 'sine';
                    osc.frequency.setValueAtTime(idx === 0 ? 587.33 : 880, now + offset);
                    gain.gain.setValueAtTime(0.18, now + offset);
                    gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.14);
                    osc.connect(gain);
                    gain.connect(ctx.destination);
                    osc.start(now + offset);
                    osc.stop(now + offset + 0.16);
                });
            }
            setTimeout(() => speakSpanish('Tu turno'), 160);
        },
        tick() {
            if (state.isMuted) return;
            const ctx = getAudioCtx();
            if (!ctx) return;
            const now = ctx.currentTime;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(880, now);
            gain.gain.setValueAtTime(0.16, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now);
            osc.stop(now + 0.04);
        },
        handEnd() {
            if (state.isMuted) return;
            const ctx = getAudioCtx();
            if (!ctx) return;
            const now = ctx.currentTime;
            const notes = Array.of(523.25, 659.25);
            notes.forEach((freq, i) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(freq, now + i * 0.12);
                gain.gain.setValueAtTime(0.22, now + i * 0.12);
                gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.12 + 0.32);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(now + i * 0.12);
                osc.stop(now + i * 0.12 + 0.35);
            });
        },
        win() {
            if (state.isMuted) return;
            const ctx = getAudioCtx();
            if (ctx) {
                const now = ctx.currentTime;
                const notes = Array.of(523.25, 659.25, 783.99, 1046.5, 1318.5);
                notes.forEach((freq, i) => {
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.type = 'triangle';
                    const start = now + i * 0.12;
                    const dur = i === notes.length - 1 ? 0.65 : 0.28;
                    osc.frequency.setValueAtTime(freq, start);
                    gain.gain.setValueAtTime(0.28, start);
                    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
                    osc.connect(gain);
                    gain.connect(ctx.destination);
                    osc.start(start);
                    osc.stop(start + dur + 0.04);
                });
            }
            setTimeout(() => speakSpanish('¡Enhorabuena! Fin de la partida, victoria de nuestra pareja'), 720);
        },
        lose() {
            if (state.isMuted) return;
            const ctx = getAudioCtx();
            if (ctx) {
                const now = ctx.currentTime;
                const notes = Array.of(440, 392, 349.23, 293.66);
                notes.forEach((freq, i) => {
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.type = 'sine';
                    const start = now + i * 0.15;
                    osc.frequency.setValueAtTime(freq, start);
                    gain.gain.setValueAtTime(0.22, start);
                    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
                    osc.connect(gain);
                    gain.connect(ctx.destination);
                    osc.start(start);
                    osc.stop(start + 0.38);
                });
            }
            setTimeout(() => speakSpanish('Fin de la partida, ganan los rivales'), 680);
        }
    };

    function updateSoundButtonUI() {
        if (!dom.btnToggleSound) return;
        dom.btnToggleSound.textContent = state.isMuted ? '🔇' : '🔊';
        dom.btnToggleSound.title = state.isMuted ? 'Sonido silenciado (clic para activar)' : 'Sonido activado (clic para silenciar)';
        dom.btnToggleSound.setAttribute('aria-label', state.isMuted ? 'Activar el sonido' : 'Silenciar el sonido');
    }

    if (dom.btnToggleSound) {
        updateSoundButtonUI();
        dom.btnToggleSound.addEventListener('click', () => {
            state.isMuted = !state.isMuted;
            try { localStorage.setItem(STORAGE_MUTE_KEY, String(state.isMuted)); } catch (e) {}
            updateSoundButtonUI();
            if (!state.isMuted) {
                getAudioCtx();
                sound.clack();
            } else if ('speechSynthesis' in window) {
                window.speechSynthesis.cancel();
            }
        });
    }
 
    // === ROTACIÓN ALEATORIA DE ASIENTOS DE BOTS ===
    function assignRandomBots() {
        const shuffled = shuffleDeck(BOT_POOL);
        const p1 = shuffled.at(0);
        const p2 = shuffled.at(1);
        const p3 = shuffled.at(2);

        state.botSeats = Array.of(null, p1, p2, p3);
        PLAYER_NAMES = Array.of(
            state.userName || 'Tú',
            `${p1} (Der)`,
            `${p2} (Compañero)`,
            `${p3} (Izq)`
        );

        if (dom.lblPartnerName) dom.lblPartnerName.textContent = p2;
        if (dom.lblRivalsNames) dom.lblRivalsNames.textContent = `${p1} & ${p3}`;
        if (dom.nameLabels.at(1)) dom.nameLabels.at(1).textContent = `${p1} (Der)`;
        if (dom.nameLabels.at(2)) dom.nameLabels.at(2).textContent = `${p2} (Compañero)`;
        if (dom.nameLabels.at(3)) dom.nameLabels.at(3).textContent = `${p3} (Izq)`;
    }

    function createDeck() {
        const deck = new Array();
        for (let i = 0; i <= 6; i++) {
            for (let j = i; j <= 6; j++) {
                deck.push({ a: i, b: j });
            }
        }
        return deck;
    }

    function shuffleDeck(deck) {
        const arr = deck.slice();
        for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            const temp = arr.at(i);
            arr.splice(i, 1, arr.at(j));
            arr.splice(j, 1, temp);
        }
        return arr;
    }
// === FIN BLOQUE 1 DE 4 ===
// === INICIO BLOQUE 2 DE 4 ===
    function isDouble(tile) {
        return tile.a === tile.b;
    }

    function tileWeight(tile) {
        return tile.a + tile.b;
    }

    function handPoints(hand) {
        return hand.reduce((acc, t) => acc + tileWeight(t), 0);
    }

    function canPlayTile(tile) {
        if (state.board.length === 0) {
            return true;
        }
        return (
            tile.a === state.leftEnd ||
            tile.b === state.leftEnd ||
            tile.a === state.rightEnd ||
            tile.b === state.rightEnd
        );
    }
        function getValidSides(tile, playerIdx = state.currentTurn) {
        if (state.board.length === 0) return Array.of('center');

        // Regla FED: Cuando ambos extremos del carro son del mismo palo
        if (state.leftEnd === state.rightEnd) {
            if (tile.a === state.rightEnd || tile.b === state.rightEnd) {
                // EXCEPCIÓN: con solo la salida puesta, los de los lados juegan por el extremo de su lado (izquierda 3, derecha 1).
                // El lado no depende del tamaño ni de la forma de la pantalla.
                if (state.board.length === 1) {
                    if (playerIdx === 3) return Array.of('left');
                    if (playerIdx === 1) return Array.of('right');
                }

                // REGLA GENERAL: Siempre por la derecha del jugador
                const forcedSide = (playerIdx === 0 || playerIdx === 3) ? 'right' : 'left';
                return Array.of(forcedSide);
            }
            return new Array();
        }

        const sides = new Array();
        if (tile.a === state.leftEnd || tile.b === state.leftEnd) {
            sides.push('left');
        }
        if (tile.a === state.rightEnd || tile.b === state.rightEnd) {
            sides.push('right');
        }
        return sides;
    }
    function createHalfElement(value, isHorizontal = false) {
        const half = document.createElement('div');
        half.className = 'half';
        let activeIndices = PIP_MAP[value] || new Array();
        // En horizontal, el 6 tiene 2 filas de 3 puntos (índices 0,1,2 y 6,7,8)
        if (value === 6 && isHorizontal) {
            activeIndices = Array.of(0, 1, 2, 6, 7, 8);
        }
        for (let i = 0; i < 9; i++) {
            const cell = document.createElement('div');
            if (activeIndices.includes(i)) {
                cell.className = 'pip';
            }
            half.appendChild(cell);
        }
        return half;
    }

    // Cómo lee una ficha un lector de pantalla
    function nombreFicha(a, b) {
        return a === b ? `Doble ${a}` : `Ficha ${a} y ${b}`;
    }

    // Aviso hablado de lo que pasa en la mesa: lo mismo que el historial, con las fichas dichas por sus números
    function avisar(msg) {
        const linea = document.createElement('div');
        linea.textContent = formatSpeechText(msg).replace(/(\d)\|(\d)/g, (_, a, b) => (a === b ? `doble ${a}` : `${a} y ${b}`));
        dom.aviso.appendChild(linea);
        while (dom.aviso.children.length > 8) dom.aviso.firstElementChild.remove();
    }

    // Texto de un botón que empieza por un dibujo (▶, 🔄): el lector solo dice las palabras
    function rotular(boton, texto) {
        boton.textContent = texto;
        boton.setAttribute('aria-label', texto.replace(/^[^\p{L}]+/u, ''));
    }

    // ¿El foco está en tu zona (mano, «PASO») o eligiendo lado? Entonces hay que conservarlo al redibujar
    function focoEnMiZona() {
        const a = document.activeElement;
        return !!a && (!!a.closest('.bottom-zone') || dom.sideSelector.contains(a));
    }

    // Lleva el foco a la mano: a la misma posición, y en tu turno a una ficha que case
    function enfocarMano(posicion = -1) {
        const mano = dom.handContainers.at(0);
        const fichas = Array.from(mano.children);
        const libres = fichas.filter((f) => f.getAttribute('aria-disabled') !== 'true');
        let destino = posicion >= 0 ? fichas.at(Math.min(posicion, fichas.length - 1)) : null;
        if (libres.length && !libres.includes(destino)) destino = libres.at(0);
        (destino || mano).focus();
    }

    function createTileElement(val1, val2, isHorizontal, etiqueta = 'div') {
        const tileEl = document.createElement(etiqueta);
        tileEl.className = 'domino-tile' + (isHorizontal ? ' horizontal' : '');

        const half1 = createHalfElement(val1, isHorizontal);
        const divider = document.createElement('div');
        divider.className = 'divider';
        const half2 = createHalfElement(val2, isHorizontal);

        tileEl.appendChild(half1);
        tileEl.appendChild(divider);
        tileEl.appendChild(half2);

        return tileEl;
    }
    // === DIBUJO DEL TABLERO ===
    // Cada ficha conserva su elemento de una jugada a otra: lo que se mueve, se desliza (mesa-domino.css), y lo demás no se toca
    let mesa = { puesta: null, piezas: new Map() };

    function renderBoard() {
        dom.mesaTexto.textContent = state.board.length
            ? `En la mesa: ${state.board.map((t) => nombreFicha(t.left, t.right)).join(', ')}. Extremos: ${state.leftEnd} y ${state.rightEnd}.`
            : '';
        // Mano nueva, o el barajado ha vaciado el hueco
        if (!state.board.some((t) => mesa.piezas.has(t) && mesa.piezas.get(t).isConnected)) {
            dom.carroContainer.replaceChildren();
            mesa = { puesta: null, piezas: new Map() };
        }
        if (state.board.length === 0) return;

        const isMobile = window.innerWidth <= 900;
        // Solo en móvil: vertical cuando sale el Jugador (0) o su compañero (2); en Laptop siempre horizontal
        const isVerticalStart = isMobile && (state.startingPlayer === 0 || state.startingPlayer === 2);
        const centerIdx = Math.max(0, state.board.findIndex(t => t.isCenter));

        if (!mesa.puesta) {
            const stage = document.createElement('div');
            stage.className = 'carro-stage';
            dom.carroContainer.appendChild(stage);
        }
        // Que las fichas se lean: 18 px de lado corto. En pantallas de menos de 360 px no cabe tanto: 12
        const piso = window.innerWidth < 360 ? 12 : 18;
        mesa.puesta = ColocarMesa.colocar(state.board, dom.carroContainer.clientWidth, dom.carroContainer.clientHeight, isVerticalStart, mesa.puesta, piso);

        mesa.puesta.fichas.forEach((c, i) => {
            const item = state.board.at(i);
            // Hacia la izquierda o hacia arriba, la mitad por la que sigue el carro va primero
            const sale = i < centerIdx ? item.left : item.right, entra = i < centerIdx ? item.right : item.left;
            const caras = c.dir === 'L' || c.dir === 'U' ? [sale, entra] : [entra, sale];
            const nueva = createTileElement(caras.at(0), caras.at(1), c.w > c.h);
            let el = mesa.piezas.get(item);
            if (!el) {
                el = nueva;
                mesa.piezas.set(item, el);
            } else if (el.className.includes('horizontal') !== (c.w > c.h) || el.dataset.caras !== caras.join()) {
                el.className = nueva.className;
                el.replaceChildren(...nueva.childNodes);
            }
            el.dataset.caras = caras.join();
            el.classList.toggle('extremo', c.extremo);
            el.style.setProperty('--lado', Math.min(c.w, c.h) + 'px');
            el.style.width = c.w + 'px';
            el.style.height = c.h + 'px';
            el.style.left = c.x + 'px';
            el.style.top = c.y + 'px';
            if (!el.isConnected) dom.carroContainer.firstElementChild.appendChild(el);
        });
    }

    function renderHands() {
        // Al destaparse las fichas crece la franja de los bots: la mesa se queda del tamaño que tenía (la página se alarga) y no se recoloca nada
        dom.boardArea.style.minHeight = state.revealHands ? dom.boardArea.style.minHeight || dom.boardArea.clientHeight + 'px' : '';
        const userContainer = dom.handContainers.at(0);
        const conFoco = focoEnMiZona();
        const posicion = Array.prototype.indexOf.call(userContainer.children, document.activeElement);
        userContainer.innerHTML = '';
        const isUserTurn = state.gameActive && state.currentTurn === 0;
        const userHand = state.hands.at(0);

        userHand.forEach((tile, idx) => {
            const tileEl = createTileElement(tile.a, tile.b, false, 'button');
            const playable = isUserTurn && canPlayTile(tile);
            tileEl.type = 'button';
            tileEl.setAttribute('aria-label', nombreFicha(tile.a, tile.b) + (isUserTurn ? (playable ? ', se puede jugar' : ', no casa') : ''));
            if (!playable) tileEl.setAttribute('aria-disabled', 'true');

            if (playable) {
                tileEl.classList.add('playable');
                tileEl.addEventListener('click', () => handleUserTileClick(idx));
            } else if (isUserTurn) {
                tileEl.classList.add('disabled');
            }

            userContainer.appendChild(tileEl);
        });
        if (conFoco) enfocarMano(posicion);
        for (let p = 1; p <= 3; p++) {
            const botContainer = dom.handContainers.at(p);
            botContainer.innerHTML = '';
            const botHand = state.hands.at(p);
            const count = botHand.length;
            dom.countLabels.at(p).textContent = count;

            // Las manos tapadas no se leen; destapadas al acabar la mano, sí
            if (state.revealHands) {
                botContainer.removeAttribute('aria-hidden');
                botContainer.setAttribute('role', 'group');
                botContainer.setAttribute('aria-label', `Fichas de ${PLAYER_NAMES.at(p)}`);
            } else {
                botContainer.setAttribute('aria-hidden', 'true');
                botContainer.removeAttribute('role');
                botContainer.removeAttribute('aria-label');
            }

            if (state.revealHands) {
                const isSideBot = (p === 1 || p === 3) && !window.matchMedia('(max-width: 600px) and (min-height: 501px)').matches;   // en el móvil de pie van arriba, de pie
                botHand.forEach(tile => {
                    const revealedTile = createTileElement(tile.a, tile.b, isSideBot);
                    revealedTile.classList.add('revealed-tile');
                    revealedTile.setAttribute('role', 'img');
                    revealedTile.setAttribute('aria-label', nombreFicha(tile.a, tile.b));
                    botContainer.appendChild(revealedTile);
                });
            } else {
                for (let i = 0; i < count; i++) {
                    const back = document.createElement('div');
                    back.className = 'tile-back';
                    botContainer.appendChild(back);
                }
            }
        }
    }
// === FIN BLOQUE 2 DE 4 ===

    function updateScoreboard() {
        dom.scoreUs.textContent = state.scores.us;
        dom.scoreThem.textContent = state.scores.them;
    }

    function setLog(msg, reset = false) {
        if (!dom.gameLog) return;
        if (reset) dom.gameLog.innerHTML = '';
        const line = document.createElement('div');
        line.textContent = msg;
        dom.gameLog.appendChild(line);
        dom.gameLog.scrollTop = dom.gameLog.scrollHeight;
        avisar(msg);
    }

    function showThought(playerIdx, text, durationMs = 0) {
        const bubble = dom.thoughtBubbles.at(playerIdx);
        if (!bubble) return;
        bubble.textContent = text;
        if (durationMs > 0) {
            setTimeout(() => {
                if (bubble.textContent === text) bubble.textContent = '';
            }, durationMs);
        }
    }

    function clearAllThoughts() {
        dom.thoughtBubbles.forEach(b => {
            if (b) b.textContent = '';
        });
    }

    function highlightActivePlayer(playerIdx) {
        for (let i = 0; i < 4; i++) {
            const badge = document.getElementById(`badge-p${i}`);
            if (badge) {
                if (i === playerIdx) {
                    badge.classList.add('active-turn');
                } else {
                    badge.classList.remove('active-turn');
                }
            }
        }
    }
// === INICIO BLOQUE 3A ===
      function drawStartingPlayerFED() {
        const drawDeck = shuffleDeck(createDeck());
        const drawn = Array.of(
            drawDeck.at(0),
            drawDeck.at(1),
            drawDeck.at(2),
            drawDeck.at(3)
        );

        let winner = 0;
        for (let p = 1; p < 4; p++) {
            const best = drawn.at(winner);
            const curr = drawn.at(p);
            const bestSum = best.a + best.b;
            const currSum = curr.a + curr.b;
            const bestMax = Math.max(best.a, best.b);
            const currMax = Math.max(curr.a, curr.b);

            if (currSum > bestSum || (currSum === bestSum && currMax > bestMax)) {
                winner = p;
            }
        }
        return {
            winner,
            logMsg: `Sorteo FED, sale ${getPlayerLabel(winner)} y tiene salida libre.`
        };
    }

    function startNewMatch() {
        clearTimers();
        assignRandomBots();
        state.scores = { us: 0, them: 0 };
        state.scoreHistory = new Array();
        state.isFirstHand = true;
        state.startingPlayer = null;
        updateScoreboard();
        startNewHand();
    }
    function animateTableShuffle(durationMs, onComplete) {
        if (!dom.carroContainer) {
            if (onComplete) onComplete();
            return;
        }

        dom.carroContainer.innerHTML = '';

        requestAnimationFrame(() => {
            if (!state.gameActive || !dom.carroContainer) return;

            const stage = document.createElement('div');
            stage.className = 'shuffle-stage';
            // Con «reducir movimiento» las fichas no vuelan; la espera del barajado es la misma
            const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

            const isMobile = window.innerWidth <= 900;
            const rect = dom.carroContainer.getBoundingClientRect();
            // Las fichas se revuelven dentro del hueco del tablero, también en pantallas estrechas o tumbadas
            const radio = isMobile ? 24 : 36;   // media diagonal de una ficha del barajado
            const spreadX = Math.min(isMobile ? 82 : 155, Math.max(0, (rect.width / 2 - radio) / 1.2));
            const spreadY = Math.min(isMobile ? 60 : 95, Math.max(0, (rect.height / 2 - radio) / 1.2));
            // Al repartirse hacia cada asiento se apagan en el borde del hueco, sin salirse
            const reachX = Math.max(0, rect.width / 2 - radio);
            const reachY = Math.max(0, rect.height / 2 - radio);

            const seatTargets = [
                { x: 0, y: reachY, rot: 0 },     // 0: Tú (Abajo)
                { x: reachX, y: 0, rot: 90 },    // 1: Rival Der (Derecha)
                { x: 0, y: -reachY, rot: 180 },  // 2: Compañero (Arriba)
                { x: -reachX, y: 0, rot: -90 }   // 3: Rival Izq (Izquierda)
            ];

            const seatPool = new Array();
            for (let s = 0; s < 4; s++) {
                for (let k = 0; k < 7; k++) {
                    seatPool.push(s);
                }
            }
            const shuffledSeats = shuffleDeck(seatPool);

            const tiles = new Array();
            for (let i = 0; i < 28; i++) {
                const t = document.createElement('div');
                t.className = 'shuffle-tile';
                stage.appendChild(t);
                tiles.push(t);
            }

            dom.carroContainer.appendChild(stage);
            sound.shuffle(Math.round(durationMs * 0.86));

            tiles.forEach((t, idx) => {
                const targetSeat = shuffledSeats.at(idx);
                const dest = seatTargets.at(targetSeat);
                const slotOffset = ((idx % 7) - 3) * (isMobile ? 8 : 14);
                const destX = dest.x + (dest.y !== 0 ? slotOffset : 0);
                const destY = dest.y + (dest.x !== 0 ? slotOffset : 0);

                const ang1 = (idx / 28) * Math.PI * 2 + (Math.random() * 0.4);
                const r1 = 0.45 + Math.random() * 0.55;
                const x1 = Math.cos(ang1) * spreadX * r1;
                const y1 = Math.sin(ang1) * spreadY * r1;
                const rot1 = (Math.random() - 0.5) * 280;

                const x2 = -x1 * (0.7 + Math.random() * 0.5);
                const y2 = -y1 * (0.7 + Math.random() * 0.5);
                const rot2 = rot1 + (Math.random() > 0.5 ? 160 : -160);

                const x3 = (Math.random() - 0.5) * spreadX * 1.45;
                const y3 = (Math.random() - 0.5) * spreadY * 1.45;
                const rot3 = rot2 + (Math.random() > 0.5 ? 150 : -150);

                const x4 = (Math.random() - 0.5) * spreadX * 1.25;
                const y4 = (Math.random() - 0.5) * spreadY * 1.25;
                const rot4 = (Math.random() - 0.5) * 240;

                const launchOffset = 0.84 + (idx % 7) * 0.005;

                if (!quieto && typeof t.animate === 'function') {
                    t.animate([
                        { transform: 'translate(0px, 0px) rotate(0deg)', opacity: 0.95 },
                        { transform: `translate(${x1.toFixed(1)}px, ${y1.toFixed(1)}px) rotate(${rot1.toFixed(0)}deg)`, opacity: 1, offset: 0.22 },
                        { transform: `translate(${x2.toFixed(1)}px, ${y2.toFixed(1)}px) rotate(${rot2.toFixed(0)}deg)`, opacity: 1, offset: 0.45 },
                        { transform: `translate(${x3.toFixed(1)}px, ${y3.toFixed(1)}px) rotate(${rot3.toFixed(0)}deg)`, opacity: 1, offset: 0.68 },
                        { transform: `translate(${x4.toFixed(1)}px, ${y4.toFixed(1)}px) rotate(${rot4.toFixed(0)}deg)`, opacity: 1, offset: launchOffset },
                        { transform: `translate(${destX.toFixed(1)}px, ${destY.toFixed(1)}px) rotate(${dest.rot}deg) scale(0.95)`, opacity: 0 }
                    ], {
                        duration: durationMs,
                        easing: 'ease-in-out',
                        fill: 'forwards'
                    });
                }
            });

            state.botTimeout = setTimeout(() => {
                dom.carroContainer.innerHTML = '';
                if (onComplete) onComplete();
            }, durationMs);
        });
    }

    function startNewHand() {
        clearTimers();
        clearAllThoughts();
        hideSideSelector();
        dom.btnPass.classList.add('hidden');
        if (dom.handSummaryModal) {
            dom.handSummaryModal.classList.add('hidden');
        }

        const deck = shuffleDeck(createDeck());
        state.hands = Array.of(
            deck.slice(0, 7),
            deck.slice(7, 14),
            deck.slice(14, 21),
            deck.slice(21, 28)
        );

        state.hands.at(0).sort((x, y) => (x.a - y.a) || (x.b - y.b));

        state.board = new Array();
        state.leftEnd = null;
        state.rightEnd = null;
        state.consecutivePasses = 0;
        state.pendingTileIndex = null;
        state.gameActive = true;
        state.revealHands = false;
        state.memory = window.DominoMotor.memoria();

        dom.mesaTexto.textContent = '';
        if (focoEnMiZona()) dom.handContainers.at(0).focus();
        for (let p = 0; p < 4; p++) {
            if (dom.handContainers.at(p)) dom.handContainers.at(p).innerHTML = '';
            if (p > 0 && dom.countLabels.at(p)) dom.countLabels.at(p).textContent = '0';
        }
        highlightActivePlayer(-1);
        setLog('Barajando fichas...', true);

        // Quién sale se decide y se guarda antes de barajar: recargar a mitad de la animación no cambia quién sale ni se salta el sorteo
        const drawResult = state.isFirstHand ? drawStartingPlayerFED() : null;
        state.startingPlayer = drawResult ? drawResult.winner : (state.startingPlayer + 1) % 4;
        state.currentTurn = state.startingPlayer;
        saveMatchState();

        const shuffleDurationMs = 2500;
        animateTableShuffle(shuffleDurationMs, () => {
            if (!state.gameActive) return;

            let startDelayMs = 0;
            if (drawResult) {
                setLog(drawResult.logMsg, true);
                const starterLabel = state.currentTurn === 0 ? `sales tú, ${state.userName}` : `sale ${getPlayerLabel(state.currentTurn)}`;
                sound.announce(`Bienvenido a la mesa de Juguemos Dominó, ${state.userName}. Tras el sorteo, ${starterLabel}.`, 50);
                startDelayMs = 350;
            } else {
                setLog(`Nueva mano: sale ${getPlayerLabel(state.currentTurn)}.`, true);
                const starterLabel = state.currentTurn === 0 ? `sales tú, ${state.userName}` : `sale ${getPlayerLabel(state.currentTurn)}`;
                sound.announce(`Nueva mano, ${starterLabel}.`, 50);
                startDelayMs = 250;
            }

            renderBoard();
            renderHands();
            highlightActivePlayer(state.currentTurn);

            state.botTimeout = setTimeout(() => {
                if (state.gameActive) {
                    beginTurn();
                }
            }, startDelayMs);
        });
    }

    function getPlayerLabel(idx) {
        return idx === 0 ? state.userName : PLAYER_NAMES.at(idx);
    }

    function isClosingPlay(tile, side) {
        if (state.board.length === 0 || side === 'center') return false;

        let newLeft = state.leftEnd;
        let newRight = state.rightEnd;

        if (side === 'left') {
            newLeft = (tile.b === state.leftEnd) ? tile.a : tile.b;
        } else if (side === 'right') {
            newRight = (tile.a === state.rightEnd) ? tile.b : tile.a;
        }

        if (newLeft !== newRight) return false;

        const targetSuit = newLeft;
        let playedOfSuit = 0;
        state.board.forEach(b => {
            if (b.left === targetSuit || b.right === targetSuit) {
                playedOfSuit++;
            }
        });
        if (tile.a === targetSuit || tile.b === targetSuit) {
            playedOfSuit++;
        }

        return playedOfSuit >= 7;
    }

    function hasClosingMove(playerIdx) {
        if (state.board.length < 6) return false;
        const hand = state.hands.at(playerIdx);
        if (hand.length <= 1) return false;
        for (let i = 0; i < hand.length; i++) {
            const tile = hand.at(i);
            if (!canPlayTile(tile)) continue;
            const sides = getValidSides(tile);
            for (let s = 0; s < sides.length; s++) {
                if (isClosingPlay(tile, sides.at(s))) {
                    return true;
                }
            }
        }
        return false;
    }

    function beginTurn() {
        if (!state.gameActive) return;
        hideSideSelector();
        renderHands();

        const p = state.currentTurn;
        state.turnStartTime = Date.now();
        highlightActivePlayer(p);
        const playableIndices = new Array();
        state.hands.at(p).forEach((t, idx) => {
            if (canPlayTile(t)) playableIndices.push(idx);
        });

        // Solo la persona tiene su minuto para contar un cierre, sin avisarle; con el turno en otro asiento, el reloj no cambia
        const possibleClose = p === 0 && hasClosingMove(p);
        startTurnTimer(possibleClose ? 60 : TURN_TIME_LIMIT);
        const unica = playableIndices.length === 1 ? state.hands.at(p).at(playableIndices.at(0)) : null;
        const lados = unica ? getValidSides(unica) : [];
        const cierraSiempre = possibleClose && !!unica && lados.every((lado) => isClosingPlay(unica, lado));

        if (p === 0) {
            if (playableIndices.length === 0) {
                const conFoco = focoEnMiZona();
                dom.btnPass.classList.remove('hidden');
                if (conFoco) dom.btnPass.focus();
                showThought(0, 'Pasando...', 0);
                setLog('No llevas fichas que casen...');
                state.botTimeout = setTimeout(() => {
                    if (state.gameActive && state.currentTurn === 0) {
                        passTurn(0, false);
                    }
                }, 2800);
            } else if (unica && (!possibleClose || cierraSiempre)) {
                const onlyIdx = playableIndices.at(0);
                const onlyTile = unica;
                const validSides = lados;

                if (validSides.length === 1 || cierraSiempre) {
                    dom.btnPass.classList.add('hidden');
                    showThought(0, '', 0);
                    setLog(`Única jugada posible (${onlyTile.a}|${onlyTile.b})...`);
                    state.botTimeout = setTimeout(() => {
                        if (state.gameActive && state.currentTurn === 0) {
                            playTile(0, onlyIdx, validSides.at(0), bots.tiempoDe(0));
                        }
                    }, 2900);
                } else {
                    dom.btnPass.classList.add('hidden');
                    showThought(0, 'Elige extremo', 0);
                    setLog('Tu ficha entra por ambos lados: elige extremo.');
                    sound.yourTurn();
                }
            } else {
                dom.btnPass.classList.add('hidden');
                showThought(0, 'Tu turno', 0);
                setLog('Tu turno: selecciona una ficha iluminada.');
                sound.yourTurn();
            }
        } else {
            dom.btnPass.classList.add('hidden');
            planAndExecuteBotTurn(p);
        }
    }
    
    function startTurnTimer(customLimit) {
        clearInterval(state.timerInterval);
        state.timeLeft = (typeof customLimit === 'number') ? customLimit : TURN_TIME_LIMIT;
        let inExtraTime = false;
        dom.timerVal.textContent = state.timeLeft;
        dom.timerBox.classList.remove('warning');

        state.timerInterval = setInterval(() => {
            if (!state.gameActive) {
                clearInterval(state.timerInterval);
                return;
            }
            if (state.paradaDesde) return;   // con el Top 10 o «reiniciar» abiertos, el reloj no corre
            state.timeLeft--;

            if (!inExtraTime && state.timeLeft <= 0) {
                inExtraTime = true;
                state.timeLeft = 5;
                dom.timerBox.classList.add('warning');
                dom.timerVal.textContent = '+' + state.timeLeft;
                sound.tick();
                return;
            }

            if (inExtraTime) {
                dom.timerVal.textContent = '+' + Math.max(0, state.timeLeft);
                if (state.timeLeft > 0) {
                    sound.tick();
                } else {
                    clearInterval(state.timerInterval);
                    handleTimeoutAutoPlay();
                }
            } else {
                dom.timerVal.textContent = Math.max(0, state.timeLeft);
                if (state.timeLeft <= 5) {
                    dom.timerBox.classList.add('warning');
                }
            }
        }, 1000);
    }

    function clearTimers() {
        clearInterval(state.timerInterval);
        clearTimeout(state.botTimeout);
        clearTimeout(state.summaryTimeout);
        state.resumenPendiente = false;
        dom.timerBox.classList.remove('warning');
    }
// === FIN BLOQUE 3A ===
// === INICIO BLOQUE 3B ===
    function handleTimeoutAutoPlay() {
        if (!state.gameActive) return;
        const p = state.currentTurn;
        const validMoves = jugadasDe(p);
        if (validMoves.length === 0) {
            passTurn(p, true);
        } else {   // juega la ficha que elegiría un bot, no la primera que casa
            const d = bots.decidir(state, p, validMoves);
            if (d) playTile(p, d.jugada.idx, d.jugada.side);
        }
    }

    function jugadasDe(p) {
        return state.hands.at(p).flatMap((tile, idx) => (canPlayTile(tile) ? getValidSides(tile, p).map((side) => ({ idx, tile, side })) : []));
    }

          // === INICIO SELECTOR DE EXTREMO (IZQ / DER EN VERTICAL Y HORIZONTAL) ===
    function handleUserTileClick(tileIndex) {
        if (!state.gameActive || state.currentTurn !== 0) return;
        const tile = state.hands.at(0).at(tileIndex);
        if (!canPlayTile(tile)) return;

        const sides = getValidSides(tile);
        if (sides.length > 1) {
            state.pendingTileIndex = tileIndex;
            const isMobile = window.innerWidth <= 900;
            const isVerticalStart = isMobile && (state.startingPlayer === 0 || state.startingPlayer === 2);
            dom.btnPlayLeft.innerHTML = isVerticalStart
                ? `⬆ Izq (<span id="val-left">${state.leftEnd}</span>)`
                : `⬅ Izq (<span id="val-left">${state.leftEnd}</span>)`;
            dom.btnPlayRight.innerHTML = isVerticalStart
                ? `⬇ Der (<span id="val-right">${state.rightEnd}</span>)`
                : `Der (<span id="val-right">${state.rightEnd}</span>) ➡`;
            dom.btnPlayLeft.setAttribute('aria-label', `Izq, extremo ${state.leftEnd}${isVerticalStart ? ', arriba' : ''}`);
            dom.btnPlayRight.setAttribute('aria-label', `Der, extremo ${state.rightEnd}${isVerticalStart ? ', abajo' : ''}`);
            dom.sideSelector.classList.remove('hidden');
            dom.btnPlayLeft.focus();
        } else {
            playTile(0, tileIndex, sides.at(0));
        }
    }
    // === FIN SELECTOR DE EXTREMO ===
 
    function hideSideSelector() {
        // Si el foco estaba eligiendo lado, vuelve a la ficha
        if (dom.sideSelector.contains(document.activeElement)) enfocarMano(state.pendingTileIndex ?? -1);
        dom.sideSelector.classList.add('hidden');
        state.pendingTileIndex = null;
    }

       function planAndExecuteBotTurn(botIdx) {
        if (!state.gameActive || state.currentTurn !== botIdx) return;

        const validMoves = jugadasDe(botIdx);

        // 1. Sin fichas que casen: pasa a 2,6s (2600 ms)
        if (validMoves.length === 0) {
            showThought(botIdx, '', 0);
            state.botTimeout = setTimeout(() => {
                passTurn(botIdx, false);
            }, 2600);
            return;
        }

        const d = bots.decidir(state, botIdx, validMoves);
        if (!d) return;
        const { jugada, ms, burbuja } = d;

        showThought(botIdx, burbuja ? 'Pensando...' : '', 0);
        state.botTimeout = setTimeout(() => {
            playTile(botIdx, jugada.idx, jugada.side);   // la pausa se apunta por lo que ha tardado de verdad, como la de una persona
        }, ms);
    }

// === FIN BLOQUE 3B ===
// === INICIO BLOQUE 4A ===
            // === INICIO PLAYTILE (CON MEMORIA Y CIERRE INMEDIATO) ===
    function playTile(playerIdx, tileIndex, side, explicitThought = null) {
        clearTimers();
        hideSideSelector();
        dom.btnPass.classList.add('hidden');

        const thoughtType = explicitThought || bots.tiempoDe((Date.now() - (state.turnStartTime || Date.now())) / 1000);

        const prevLeft = state.leftEnd;
        const prevRight = state.rightEnd;

        const removed = state.hands.at(playerIdx).splice(tileIndex, 1);
        const tile = removed.at(0);
        const dbl = isDouble(tile);

        let cutSuit = null;
        let openedSuit = null;

        if (state.board.length === 0 || side === 'center') {
            const minV = Math.min(tile.a, tile.b);
            const maxV = Math.max(tile.a, tile.b);
            const minorOnLeft = (playerIdx === 2 || playerIdx === 3);
            const cLeft = minorOnLeft ? minV : maxV;
            const cRight = minorOnLeft ? maxV : minV;
            state.board.push({ left: cLeft, right: cRight, isDouble: dbl, isCenter: true });
            state.leftEnd = cLeft;
            state.rightEnd = cRight;
            openedSuit = dbl ? tile.a : maxV;
        } else if (side === 'left') {
            cutSuit = prevLeft;
            if (tile.b === state.leftEnd) {
                state.board.unshift({ left: tile.a, right: tile.b, isDouble: dbl });
                state.leftEnd = tile.a;
            } else {
                state.board.unshift({ left: tile.b, right: tile.a, isDouble: dbl });
                state.leftEnd = tile.b;
            }
            openedSuit = state.leftEnd;
        } else if (side === 'right') {
            cutSuit = prevRight;
            if (tile.a === state.rightEnd) {
                state.board.push({ left: tile.a, right: tile.b, isDouble: dbl });
                state.rightEnd = tile.b;
            } else {
                state.board.push({ left: tile.b, right: tile.a, isDouble: dbl });
                state.rightEnd = tile.a;
            }
            openedSuit = state.rightEnd;
        }

        bots.anotar(state, { jugador: playerIdx, ficha: tile, lado: side, corta: cutSuit, abre: openedSuit, tiempo: thoughtType });
        if (roto) return;

        sound.clack();
        state.consecutivePasses = 0;
        state.isFirstHand = false;

        showThought(playerIdx, `Juega ${tile.a}|${tile.b}`, 1800);
        setLog(`${getPlayerLabel(playerIdx)} jugó ${tile.a}|${tile.b}.`);

        renderBoard();
        renderHands();

        if (state.hands.at(playerIdx).length === 0) {
            handleHandWinByDomino(playerIdx);
            return;
        }

        // Cierre inmediato: si ambos extremos tienen el mismo palo y ya están las 7 fichas en la mesa
        if (state.leftEnd === state.rightEnd) {
            const targetSuit = state.leftEnd;
            let playedOfSuit = 0;
            state.board.forEach(b => {
                if (b.left === targetSuit || b.right === targetSuit) {
                    playedOfSuit++;
                }
            });
            if (playedOfSuit >= 7) {
                handleHandClosed();
                return;
            }
        }

        state.currentTurn = (state.currentTurn + 1) % 4;
        beginTurn();
    }
   
     // === FIN PLAYTILE (CON MEMORIA Y CIERRE INMEDIATO) ===

    function passTurn(playerIdx, byTimeout) {
        clearTimers();
        hideSideSelector();
        dom.btnPass.classList.add('hidden');

        window.DominoMotor.anotarPaso(state, playerIdx);

        sound.pass();
        state.consecutivePasses++;
        const reason = byTimeout ? '¡Tiempo agotado! Paso' : '¡Paso!';
        showThought(playerIdx, reason, 2000);
        setLog(`${getPlayerLabel(playerIdx)} pasa.`);

        if (state.consecutivePasses >= 4) {
            handleHandClosed();
            return;
        }

        state.currentTurn = (state.currentTurn + 1) % 4;
        beginTurn();
    }

           // === HOJA DE ANOTACIÓN CLÁSICA DE DOMINÓ ===
    function buildSummaryHtml(footerMessage) {
        const rowsHtml = state.scoreHistory.map((entry, idx) => {
            const isLast = idx === state.scoreHistory.length - 1;
            const rowClass = isLast ? 'scoresheet-row latest' : 'scoresheet-row';
            const usCell = entry.usGained > 0 ? `${entry.usGained} - ${entry.usTotal}` : '';
            const themCell = entry.themGained > 0 ? `${entry.themGained} - ${entry.themTotal}` : '';
            const tieCell = (entry.usGained === 0 && entry.themGained === 0) ? '0 (Empate)' : '';
            return `
                <div class="${rowClass}">
                    <div class="scoresheet-col left">${tieCell || usCell}</div>
                    <div class="scoresheet-col right">${tieCell ? '' : themCell}</div>
                </div>`;
        }).join('');

        return `
            <div class="scoresheet-paper">
                <div class="scoresheet-header">
                    <div class="scoresheet-col left">Nosotros</div>
                    <div class="scoresheet-col right">Ellos</div>
                </div>
                <div class="scoresheet-body" tabindex="0" role="region" aria-label="Manos anotadas">
                    ${rowsHtml}
                </div>
                <div class="scoresheet-footer-note">${footerMessage}</div>
            </div>`;
    }
      
    function handleHandWinByDomino(winnerIdx) {
        state.gameActive = false;
        highlightActivePlayer(-1);
        const usWon = winnerIdx === 0 || winnerIdx === 2;

        const pointsUsRemaining = handPoints(state.hands.at(0)) + handPoints(state.hands.at(2));
        const pointsThemRemaining = handPoints(state.hands.at(1)) + handPoints(state.hands.at(3));
        const totalGained = pointsUsRemaining + pointsThemRemaining;

        let title = '';
        let footerMsg = '';

        if (usWon) {
            state.scores.us += totalGained;
            state.scoreHistory.push({
                usGained: totalGained,
                usTotal: state.scores.us,
                themGained: 0,
                themTotal: state.scores.them
            });
            if (state.scores.us < TARGET_SCORE) sound.handEnd();
            title = `🎉 ¡DOMINÓ de ${getPlayerLabel(winnerIdx)}!`;
            footerMsg = `¡¡¡Dominada!!! ¡¡¡Ganamos +${totalGained}!!! (${state.scores.us} a ${state.scores.them})`;
            setLog(`¡DOMINÓ de ${getPlayerLabel(winnerIdx)}! Nosotros sumamos +${totalGained} puntos.`);
        } else {
            state.scores.them += totalGained;
            state.scoreHistory.push({
                usGained: 0,
                usTotal: state.scores.us,
                themGained: totalGained,
                themTotal: state.scores.them
            });
            if (state.scores.them < TARGET_SCORE) sound.handEnd();
            title = `😔 ¡DOMINÓ de ${getPlayerLabel(winnerIdx)}!`;
            footerMsg = `Dominada rival (+${totalGained}) · (${state.scores.us} a ${state.scores.them})`;
            setLog(`¡DOMINÓ de ${getPlayerLabel(winnerIdx)}! Rivales suman +${totalGained} puntos.`);
        }

        updateScoreboard();
        showHandSummaryModal(title, buildSummaryHtml(footerMsg));
    }

    function handleHandClosed() {
        state.gameActive = false;
        highlightActivePlayer(-1);
        const ptsUs = handPoints(state.hands.at(0)) + handPoints(state.hands.at(2));
        const ptsThem = handPoints(state.hands.at(1)) + handPoints(state.hands.at(3));
        const totalPoints = ptsUs + ptsThem;

        let title = '🔒 ¡MANO CERRADA (TRANCA)!';
        let footerMsg = '';

        if (ptsUs < ptsThem) {
            state.scores.us += totalPoints;
            state.scoreHistory.push({
                usGained: totalPoints,
                usTotal: state.scores.us,
                themGained: 0,
                themTotal: state.scores.them
            });
            if (state.scores.us < TARGET_SCORE) sound.handEnd();
            footerMsg = `¡¡¡Trancada (${ptsUs} vs ${ptsThem}) y ganamos +${totalPoints}!!! (${state.scores.us} a ${state.scores.them})`;
            setLog(`¡CIERRE! Nosotros (${ptsUs} pts) ganamos a Rivales (${ptsThem} pts). +${totalPoints} puntos.`);
        } else if (ptsThem < ptsUs) {
            state.scores.them += totalPoints;
            state.scoreHistory.push({
                usGained: 0,
                usTotal: state.scores.us,
                themGained: totalPoints,
                themTotal: state.scores.them
            });
            if (state.scores.them < TARGET_SCORE) sound.handEnd();
            footerMsg = `Trancada rival (${ptsThem} vs ${ptsUs}) · Suman +${totalPoints} (${state.scores.us} a ${state.scores.them})`;
            setLog(`¡CIERRE! Rivales (${ptsThem} pts) ganan a Nosotros (${ptsUs} pts). +${totalPoints} puntos.`);
        } else {
            state.scoreHistory.push({
                usGained: 0,
                usTotal: state.scores.us,
                themGained: 0,
                themTotal: state.scores.them
            });
            sound.handEnd();
            footerMsg = `Trancada empatada a ${ptsUs} pts · Corre mano (${state.scores.us} a ${state.scores.them})`;
            setLog(`¡CIERRE EMPATADO a ${ptsUs} puntos! Nadie suma y corre mano.`);
        }

        updateScoreboard();
        showHandSummaryModal(title, buildSummaryHtml(footerMsg));
    }
    function showHandSummaryModal(title, summaryHtml) {
        const matchFinished = state.scores.us >= TARGET_SCORE || state.scores.them >= TARGET_SCORE;

        if (matchFinished) {
            const weWonMatch = state.scores.us >= TARGET_SCORE && state.scores.us > state.scores.them;
            if (weWonMatch) {
                sound.win();
            } else {
                sound.lose();
            }
            saveMatchResultToRanking(weWonMatch, state.scores.us, state.scores.them);
            dom.summaryTitle.textContent = weWonMatch
                ? '🏆 ¡VICTORIA EN LA PARTIDA!'
                : 'Fin de la Partida';
            rotular(dom.btnNextHand, '🔄 Jugar Nueva Partida');
            if (dom.btnExitToMenu) dom.btnExitToMenu.classList.remove('hidden');
        } else {
            dom.summaryTitle.textContent = title;
            rotular(dom.btnNextHand, '▶ Jugar Siguiente Mano');
            if (dom.btnExitToMenu) dom.btnExitToMenu.classList.add('hidden');
        }

        dom.summaryDetail.innerHTML = summaryHtml;
        dom.summaryScores.textContent = `Marcador: Nosotros ${state.scores.us} — Rivales ${state.scores.them} (Meta: ${TARGET_SCORE})`;
        if (matchFinished) avisar(dom.summaryTitle.textContent);
        avisar(dom.summaryScores.textContent);

        clearAllThoughts();
        state.revealHands = true;
        renderHands();

        state.resumenPendiente = true;
        saveMatchState();
        state.summaryTimeout = setTimeout(() => {
            state.resumenPendiente = false;
            dom.handSummaryModal.classList.remove('hidden');
            bajarHoja();
        }, 8500);
    }

    // La hoja de anotación se abre por el final, donde está la última mano
    function bajarHoja() {
        const hoja = dom.summaryDetail.querySelector('.scoresheet-body');
        if (hoja) hoja.scrollTop = hoja.scrollHeight;
    }
// === FIN BLOQUE 4A ===

// === INICIO BLOQUE 4B ===
    function getRanking() {
        try {
            const raw = localStorage.getItem(STORAGE_RANKING_KEY);
            const lista = raw ? JSON.parse(raw) : null;
            if (Array.isArray(lista)) {
                return lista.filter((r) => r && typeof r.name === 'string' && Number.isFinite(r.wins) && Number.isFinite(r.points));
            }
        } catch (e) {
            console.error('Error leyendo ranking:', e);
        }
        return new Array();
    }

    function upsertRankingPlayer(ranking, playerName, won, matchPoints) {
        if (!playerName) return;
        let entry = ranking.find(r => r.name.toLowerCase() === playerName.toLowerCase());
        if (!entry) {
            entry = { name: playerName, wins: 0, points: 0 };
            ranking.push(entry);
        }
        if (won) entry.wins += 1;
        entry.points += matchPoints;
    }

    function saveMatchResultToRanking(weWonMatch, pointsUs, pointsThem) {
        const ranking = getRanking();
        const userDisplayName = state.userClub
            ? `${state.userName} (${state.userClub})`
            : state.userName;

        const partnerBot = state.botSeats.at(2);
        const rivalRightBot = state.botSeats.at(1);
        const rivalLeftBot = state.botSeats.at(3);
        const rivalsWonMatch = !weWonMatch && pointsThem >= TARGET_SCORE;

        upsertRankingPlayer(ranking, userDisplayName, weWonMatch, pointsUs);
        upsertRankingPlayer(ranking, partnerBot, weWonMatch, pointsUs);
        upsertRankingPlayer(ranking, rivalRightBot, rivalsWonMatch, pointsThem);
        upsertRankingPlayer(ranking, rivalLeftBot, rivalsWonMatch, pointsThem);

        ranking.sort((a, b) => (b.wins - a.wins) || (b.points - a.points));
        const top10 = ranking.slice(0, 10);

        try {
            localStorage.setItem(STORAGE_RANKING_KEY, JSON.stringify(top10));
        } catch (e) {
            console.error('Error guardando ranking:', e);
        }
    }

    function renderRankingTable() {
        const ranking = getRanking();
        dom.rankingBody.innerHTML = '';

        if (ranking.length === 0) {
            const tr = document.createElement('tr');
            const td = document.createElement('td'); // sin estilos en línea: la CSP no los admite
            td.colSpan = 4; td.style.textAlign = 'center'; td.style.opacity = '0.8';
            td.textContent = 'Aún no hay partidas terminadas. ¡Sé el primero en puntuar!';
            tr.appendChild(td);
            dom.rankingBody.appendChild(tr);
            return;
        }

        ranking.forEach((item, index) => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${index + 1}</td>
                <td>${escapeHtml(item.name)}</td>
                <td>${item.wins}</td>
                <td>${item.points}</td>
            `;
            dom.rankingBody.appendChild(tr);
        });
    }

    function escapeHtml(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }
      function setSelectedTargetScore(val) {
        const parsed = (Number(val) === 200) ? 200 : 300;
        TARGET_SCORE = parsed;
        if (dom.lblTargetScore) {
            dom.lblTargetScore.textContent = `Meta: ${TARGET_SCORE}`;
        }
        if (dom.targetSelector) {
            dom.targetSelector.querySelectorAll('.target-opt').forEach(btn => {
                btn.classList.toggle('active', Number(btn.dataset.target) === TARGET_SCORE);
                btn.setAttribute('aria-pressed', String(Number(btn.dataset.target) === TARGET_SCORE));
            });
        }
    }

    try {
        const savedAlias = localStorage.getItem('domino_player_alias');
        const savedClub = localStorage.getItem('domino_player_club');
        const savedTarget = localStorage.getItem('domino_target_score');
        if (savedAlias) dom.playerAlias.value = savedAlias.slice(0, dom.playerAlias.maxLength);
        if (savedClub) dom.playerClub.value = savedClub.slice(0, dom.playerClub.maxLength);
        if (savedTarget) setSelectedTargetScore(savedTarget);
    } catch (e) {}

    if (dom.targetSelector) {
        dom.targetSelector.querySelectorAll('.target-opt').forEach(btn => {
            btn.addEventListener('click', () => {
                setSelectedTargetScore(btn.dataset.target);
            });
        });
    }

    dom.playerAlias.addEventListener('input', () => {
        dom.playerAlias.setCustomValidity('');
    });

    dom.btnStartGame.addEventListener('click', () => {
        const alias = dom.playerAlias.value.trim();
        const club = dom.playerClub.value.trim();

        if (alias.length < 2) {
            dom.playerAlias.focus();
            dom.playerAlias.setCustomValidity('Introduce un nombre o alias de al menos 2 caracteres.');
            dom.playerAlias.reportValidity();
            return;
        }
        dom.playerAlias.setCustomValidity('');

        try {
            localStorage.setItem('domino_player_alias', alias);
            localStorage.setItem('domino_player_club', club);
            localStorage.setItem('domino_target_score', String(TARGET_SCORE));
        } catch (e) {}

        state.userName = alias;
        state.userClub = club;

        dom.lblUserName.textContent = state.userName;
        dom.badgeUserName.textContent = state.userClub
            ? `${state.userName} · ${state.userClub}`
            : `${state.userName} (Tú)`;

        if (!state.isMuted) {
            getAudioCtx();
        }

        dom.loginModal.classList.add('hidden');
        startNewMatch();
    });

    dom.playerAlias.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            dom.btnStartGame.click();
        }
    });

    dom.btnPlayLeft.addEventListener('click', () => {
        if (state.pendingTileIndex !== null) {
            playTile(0, state.pendingTileIndex, 'left');
        }
    });

    dom.btnPlayRight.addEventListener('click', () => {
        if (state.pendingTileIndex !== null) {
            playTile(0, state.pendingTileIndex, 'right');
        }
    });

    dom.btnPass.addEventListener('click', () => {
        if (state.gameActive && state.currentTurn === 0) {
            passTurn(0, false);
        }
    });

       dom.btnNewMatch.addEventListener('click', () => {
        if (state.gameActive && dom.confirmRestartModal) {
            dom.confirmRestartModal.classList.remove('hidden');
            return;
        }
        startNewMatch();
    });

    if (dom.btnCancelRestart) {
        dom.btnCancelRestart.addEventListener('click', () => {
            dom.confirmRestartModal.classList.add('hidden');
        });
    }

    if (dom.btnConfirmRestart) {
        dom.btnConfirmRestart.addEventListener('click', () => {
            dom.confirmRestartModal.classList.add('hidden');
            const rivalsAwardedPoints = Math.max(state.scores.them, TARGET_SCORE);
            saveMatchResultToRanking(false, state.scores.us, rivalsAwardedPoints);
            sound.lose();
            startNewMatch();
        });
    }

    dom.btnNextHand.addEventListener('click', () => {
        dom.handSummaryModal.classList.add('hidden');
        state.revealHands = false;
        if (state.scores.us >= TARGET_SCORE || state.scores.them >= TARGET_SCORE) {
            startNewMatch();
        } else {
            startNewHand();
        }
    });
    if (dom.btnExitToMenu) {
        dom.btnExitToMenu.addEventListener('click', () => {
            clearTimers();
            clearMatchState();
            state.gameActive = false;
            state.revealHands = false;
            dom.handSummaryModal.classList.add('hidden');
            dom.btnExitToMenu.classList.add('hidden');
            dom.loginModal.classList.remove('hidden');
        });
    }

    dom.btnShowRanking.addEventListener('click', () => {
        renderRankingTable();
        dom.rankingModal.classList.remove('hidden');
    });

    dom.btnCloseRanking.addEventListener('click', () => {
        dom.rankingModal.classList.add('hidden');
    });
    // El tablero se vuelve a colocar si cambia su hueco: al girar el móvil, al salir «PASO» o al crecer la mano
    new ResizeObserver(() => {
        if (state.board.length > 0) renderBoard();
    }).observe(dom.carroContainer);

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') saveMatchState();
    });
    window.addEventListener('pagehide', saveMatchState);

    // === VENTANAS: cogen el foco, dejan inerte lo de detrás, se cierran con Escape y devuelven el foco ===
    const VENTANAS = Array.from(document.querySelectorAll('.modal'));
    const FONDO = [document.querySelector('.top-bar'), document.querySelector('.table-container')];
    const quienAbrio = new Map();
    let ventanaArriba = dom.loginModal;

    function atenderVentanas() {
        const abiertas = VENTANAS.filter((v) => !v.classList.contains('hidden'));
        const arriba = abiertas.at(-1) || null;
        const activo = document.activeElement;
        abiertas.forEach((v) => { if (!quienAbrio.has(v)) quienAbrio.set(v, activo); });
        FONDO.forEach((e) => { e.inert = !!arriba; });
        VENTANAS.forEach((v) => { v.inert = v !== arriba; });
        const anterior = ventanaArriba;
        ventanaArriba = arriba;
        // Con el Top 10 o «reiniciar» abiertos el reloj de la persona se para, y ese rato no cuenta como pausa suya
        const parada = arriba === dom.rankingModal || arriba === dom.confirmRestartModal;
        if (parada && !state.paradaDesde) state.paradaDesde = Date.now();
        else if (!parada && state.paradaDesde) {
            if (state.currentTurn === 0) state.turnStartTime += Date.now() - Math.max(state.paradaDesde, state.turnStartTime);
            state.paradaDesde = 0;
        }
        const vuelta = anterior && anterior !== arriba && anterior.classList.contains('hidden') ? quienAbrio.get(anterior) : undefined;
        VENTANAS.forEach((v) => { if (v.classList.contains('hidden')) quienAbrio.delete(v); });
        if (arriba === anterior) return;
        if (arriba) {
            // La tarjeta de entrada y las ventanas largas cogen el foco enteras, para no abrir el teclado del móvil ni saltarse el título
            const caja = arriba.querySelector('.modal-content');
            const boton = arriba !== dom.loginModal && caja.querySelector('button');
            arriba.scrollTop = 0;
            if (boton && boton.getBoundingClientRect().bottom <= window.innerHeight) boton.focus();
            else caja.focus();
        } else if (anterior.contains(activo)) {
            if (vuelta && vuelta !== document.body && vuelta.isConnected && vuelta.getClientRects().length && !vuelta.closest('.modal')) vuelta.focus();
            else enfocarMano();
        }
    }

    const vigia = new MutationObserver(atenderVentanas);
    VENTANAS.forEach((v) => vigia.observe(v, { attributes: true, attributeFilter: ['class'] }));
    FONDO.forEach((e) => { e.inert = true; });   // la tarjeta de entrada está abierta al cargar

    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        // El resumen y la entrada no tienen «cerrar»: se sale de ellos con sus botones
        if (ventanaArriba === dom.rankingModal) dom.btnCloseRanking.click();
        else if (ventanaArriba === dom.confirmRestartModal) dom.btnCancelRestart.click();
        else if (!ventanaArriba && !dom.sideSelector.classList.contains('hidden')) hideSideSelector();
    });

    // Lo guardado puede venir estropeado (otra versión, disco, a mano): solo se recupera si tiene la forma que el juego espera
    function guardadoValido(s) {
        const palo = (v) => Number.isInteger(v) && v >= 0 && v <= 6;
        const asiento = (v) => Number.isInteger(v) && v >= 0 && v <= 3;
        const lista = (l, vale) => Array.isArray(l) && l.every(vale);
        return !!s && lista(s.hands, (h) => lista(h, (t) => !!t && palo(t.a) && palo(t.b))) && s.hands.length === 4 &&
            lista(s.board, (t) => !!t && palo(t.left) && palo(t.right)) && s.board.length <= 28 && (!s.board.length || (palo(s.leftEnd) && palo(s.rightEnd))) &&
            !!s.scores && Number.isFinite(s.scores.us) && Number.isFinite(s.scores.them) &&
            asiento(s.currentTurn) && (s.startingPlayer === null || asiento(s.startingPlayer)) &&
            lista(s.scoreHistory, (e) => !!e && [e.usGained, e.usTotal, e.themGained, e.themTotal].every(Number.isFinite)) &&
            lista(s.botSeats, (n) => n === null || typeof n === 'string') && s.botSeats.length === 4 &&
            lista(s.playerNames, (n) => typeof n === 'string') && s.playerNames.length === 4;
    }

    // La memoria de los bots guardada vale si tiene su forma entera y cuadra con las fichas de la mesa; si no, se rehace desde la mesa
    function memoriaValida(m, mesa) {
        const de = (l, n, vale) => Array.isArray(l) && l.length === n && l.every(vale);
        const si = (v) => typeof v === 'boolean', asiento = (v) => v === null || (Number.isInteger(v) && v >= 0 && v <= 3);
        return !!m && de(m.voids, 4, (v) => de(v, 7, si)) && de(m.playedCount, 7, Number.isInteger) && de(m.doublesPlayed, 7, si) && asiento(m.leftOwner) && asiento(m.rightOwner) &&
            Array.isArray(m.moves) && m.moves.every((j) => !!j && asiento(j.player) && !!j.tile) &&
            m.playedCount.join() === window.DominoMotor.memoria(mesa).playedCount.join();
    }

    (function restoreSavedMatch() {
        try {
            const raw = localStorage.getItem(STORAGE_MATCH_KEY);
            if (!raw) return;
            const s = JSON.parse(raw);
            if (!guardadoValido(s)) {
                clearMatchState();
                return;
            }

            setSelectedTargetScore(s.targetScore);
            state.userName = s.userName || 'Tú';
            state.userClub = s.userClub || '';
            if (Array.isArray(s.botSeats) && s.botSeats.length === 4) {
                state.botSeats = s.botSeats;
            }
            if (Array.isArray(s.playerNames) && s.playerNames.length === 4) {
                PLAYER_NAMES = s.playerNames;
            }

            dom.lblUserName.textContent = state.userName;
            dom.badgeUserName.textContent = state.userClub
                ? `${state.userName} · ${state.userClub}`
                : `${state.userName} (Tú)`;
            if (dom.lblPartnerName) dom.lblPartnerName.textContent = state.botSeats.at(2);
            if (dom.lblRivalsNames) dom.lblRivalsNames.textContent = `${state.botSeats.at(1)} & ${state.botSeats.at(3)}`;
            for (let p = 1; p <= 3; p++) {
                if (dom.nameLabels.at(p)) dom.nameLabels.at(p).textContent = PLAYER_NAMES.at(p);
            }

            state.scores = s.scores || { us: 0, them: 0 };
            state.scoreHistory = Array.isArray(s.scoreHistory) ? s.scoreHistory : new Array();
            state.hands = s.hands;
            state.board = s.board || [];
            state.memory = memoriaValida(s.memory, state.board) ? s.memory : window.DominoMotor.memoria(state.board);
            state.leftEnd = s.leftEnd;
            state.rightEnd = s.rightEnd;
            state.currentTurn = s.currentTurn || 0;
            state.startingPlayer = s.startingPlayer;
            state.isFirstHand = !!s.isFirstHand;
            state.consecutivePasses = s.consecutivePasses || 0;
            state.gameActive = !!s.gameActive;
            state.revealHands = !!s.revealHands;

            updateScoreboard();
            if (dom.gameLog && s.logHtml) {
                dom.gameLog.innerHTML = s.logHtml;
                dom.gameLog.scrollTop = dom.gameLog.scrollHeight;
            }

            dom.loginModal.classList.add('hidden');
            renderBoard();
            renderHands();

            if (s.summaryVisible || !state.gameActive) {
                highlightActivePlayer(-1);
                if (dom.summaryTitle) dom.summaryTitle.textContent = s.summaryTitle || 'Resultado de la Mano';
                if (dom.summaryDetail) dom.summaryDetail.innerHTML = s.summaryDetailHtml || '';
                if (dom.summaryScores) dom.summaryScores.textContent = s.summaryScoresText || '';
                if (dom.btnNextHand) rotular(dom.btnNextHand, String(s.nextBtnText || '▶ Jugar Siguiente Mano'));
                if (dom.handSummaryModal) dom.handSummaryModal.classList.remove('hidden');
                if (state.scores.us >= TARGET_SCORE || state.scores.them >= TARGET_SCORE) dom.btnExitToMenu.classList.remove('hidden');
                bajarHoja();
            } else {
                setLog('Partida recuperada.');
                beginTurn();
            }
        } catch (e) {
            clearMatchState();
        }
    })();
});
// === FIN BLOQUE 4B ===
