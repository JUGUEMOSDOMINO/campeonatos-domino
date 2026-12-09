// === MOTOR ESTRATÉGICO DE CAMPEONATO FED (NIVEL MAESTRO) ===
// Incluye: Inferencia exacta de manos, Simulación a 2 turnos, Protección contra cierre rival,
// Detección de Dominó Forzado con Doble de Puerta, Sistema Combinado FED, Martínez y Zaibert.
window.DominoAI = (function () {
    'use strict';

    function isDouble(tile) {
        return tile.a === tile.b;
    }

    function tileWeight(tile) {
        return tile.a + tile.b;
    }

    function handPoints(hand) {
        return hand.reduce((acc, t) => acc + tileWeight(t), 0);
    }

    function createEmptyMemory() {
        return {
            voids: [
                new Array(7).fill(false),
                new Array(7).fill(false),
                new Array(7).fill(false),
                new Array(7).fill(false)
            ],
            playedCount: new Array(7).fill(0),
            doublesPlayed: new Array(7).fill(false),
            leftOwner: null,
            rightOwner: null,
            leftThought: 'fast',
            rightThought: 'fast',
            startingSuit: null,
            moves: []
        };
    }

    function rebuildMemoryFromBoard(board) {
        const mem = createEmptyMemory();
        if (!Array.isArray(board)) return mem;
        board.forEach(b => {
            mem.playedCount[b.left]++;
            if (b.left !== b.right) {
                mem.playedCount[b.right]++;
            } else {
                mem.doublesPlayed[b.left] = true;
            }
        });
        return mem;
    }

    function recordMove(state, info) {
        if (!state.memory) {
            state.memory = rebuildMemoryFromBoard(state.board);
        }
        const mem = state.memory;
        const { playerIdx, tile, side, cutSuit, openedSuit, thoughtType } = info;

        if (side === 'center') {
            mem.startingSuit = openedSuit;
            mem.leftOwner = playerIdx;
            mem.rightOwner = playerIdx;
            mem.leftThought = thoughtType;
            mem.rightThought = thoughtType;
        } else if (side === 'left') {
            mem.leftOwner = playerIdx;
            mem.leftThought = thoughtType;
        } else if (side === 'right') {
            mem.rightOwner = playerIdx;
            mem.rightThought = thoughtType;
        }

        mem.playedCount[tile.a]++;
        if (tile.a !== tile.b) {
            mem.playedCount[tile.b]++;
        } else {
            mem.doublesPlayed[tile.a] = true;
        }

        if (cutSuit !== null && thoughtType === 'fast' && !isDouble(tile)) {
            mem.voids[playerIdx][cutSuit] = true;
        }

        mem.moves.push({
            player: playerIdx,
            tile: { a: tile.a, b: tile.b },
            side,
            cutSuit,
            openedSuit,
            thought: thoughtType
        });
    }

    function recordPass(state, playerIdx) {
        if (!state.memory) {
            state.memory = rebuildMemoryFromBoard(state.board);
        }
        if (state.leftEnd !== null) {
            state.memory.voids[playerIdx][state.leftEnd] = true;
        }
        if (state.rightEnd !== null) {
            state.memory.voids[playerIdx][state.rightEnd] = true;
        }
    }

    function getUnknownTiles(state, botIdx, extraPlayedTile = null) {
        const hand = state.hands.at(botIdx);
        const playedSet = new Set();
        state.board.forEach(b => {
            playedSet.add(`${Math.min(b.left, b.right)}:${Math.max(b.left, b.right)}`);
        });
        if (extraPlayedTile) {
            playedSet.add(`${Math.min(extraPlayedTile.a, extraPlayedTile.b)}:${Math.max(extraPlayedTile.a, extraPlayedTile.b)}`);
        }

        const mySet = new Set();
        hand.forEach(t => {
            mySet.add(`${Math.min(t.a, t.b)}:${Math.max(t.a, t.b)}`);
        });

        const unknown = [];
        for (let i = 0; i <= 6; i++) {
            for (let j = i; j <= 6; j++) {
                const key = `${i}:${j}`;
                if (!playedSet.has(key) && !mySet.has(key)) {
                    unknown.push({ a: i, b: j, pts: i + j });
                }
            }
        }
        return unknown;
    }
    // Cálculo matemático exacto de cierre (Juguemos Dominó, págs. 39-40)
    function evaluateExactClose(state, botIdx, tile) {
        const hand = state.hands.at(botIdx);
        const partnerIdx = (botIdx + 2) % 4;
        const partnerCount = state.hands.at(partnerIdx).length;
        if (partnerCount === 0) return { shouldClose: true, margin: 99 };

        let boardPoints = 0;
        state.board.forEach(b => {
            boardPoints += (b.left + b.right);
        });

        const totalTablePoints = boardPoints + tileWeight(tile);
        const unplayedTotal = 168 - totalTablePoints;
        const tieLimit = unplayedTotal / 2;
        const myRemainingPoints = handPoints(hand) - tileWeight(tile);

        const mem = state.memory || createEmptyMemory();
        const partnerVoids = mem.voids.at(partnerIdx);
        const unknown = getUnknownTiles(state, botIdx, tile);

        const candidateTilesForPartner = unknown.filter(
            t => !partnerVoids.at(t.a) && !partnerVoids.at(t.b)
        );
        candidateTilesForPartner.sort((x, y) => y.pts - x.pts);

        let estimatedPartnerPoints = 0;
        const takeCount = Math.min(partnerCount, candidateTilesForPartner.length);
        for (let k = 0; k < takeCount; k++) {
            estimatedPartnerPoints += candidateTilesForPartner.at(k).pts;
        }
        if (takeCount < partnerCount) {
            estimatedPartnerPoints += (partnerCount - takeCount) * 6;
        }

        const ourEstimatedTotal = myRemainingPoints + estimatedPartnerPoints;
        const margin = tieLimit - ourEstimatedTotal;
        const shouldClose = margin > 0 || (margin === 0 && myRemainingPoints >= 18);

        return { shouldClose, margin };
    }

    function simulateAfterMove(state, move) {
        const { tile, side } = move;
        let newLeft = state.leftEnd;
        let newRight = state.rightEnd;

        if (state.board.length === 0 || side === 'center') {
            newLeft = Math.min(tile.a, tile.b);
            newRight = Math.max(tile.a, tile.b);
        } else if (side === 'left') {
            newLeft = (tile.b === state.leftEnd) ? tile.a : tile.b;
        } else if (side === 'right') {
            newRight = (tile.a === state.rightEnd) ? tile.b : tile.a;
        }

        const suitCountsAfter = new Array(7).fill(0);
        state.board.forEach(b => {
            suitCountsAfter[b.left]++;
            if (b.left !== b.right) suitCountsAfter[b.right]++;
        });
        suitCountsAfter[tile.a]++;
        if (tile.a !== tile.b) suitCountsAfter[tile.b]++;

        return { newLeft, newRight, suitCountsAfter };
    }

    // Evalúa el peligro real de que un rival cierre la mano tras esta jugada
    function evaluateRivalCloseDanger(state, botIdx, move) {
        if (state.board.length < 5) return 0;
        const sim = simulateAfterMove(state, move);
        const { newLeft, newRight, suitCountsAfter } = sim;

        const leftRivalIdx = (botIdx + 1) % 4;
        const rightRivalIdx = (botIdx + 3) % 4;
        const mem = state.memory || createEmptyMemory();
        const unknown = getUnknownTiles(state, botIdx, move.tile);

        let maxDanger = 0;

        unknown.forEach(ut => {
            const canCloseToRight = ((ut.a === newLeft && ut.b === newRight) || (ut.b === newLeft && ut.a === newRight)) &&
                suitCountsAfter[newRight] >= 6;
            const canCloseToLeft = ((ut.a === newRight && ut.b === newLeft) || (ut.b === newRight && ut.a === newLeft)) &&
                suitCountsAfter[newLeft] >= 6;

            if (canCloseToRight || canCloseToLeft) {
                const pieCanHaveIt = !mem.voids.at(leftRivalIdx).at(ut.a) && !mem.voids.at(leftRivalIdx).at(ut.b);
                const otherRivalCanHaveIt = !mem.voids.at(rightRivalIdx).at(ut.a) && !mem.voids.at(rightRivalIdx).at(ut.b);

                if (pieCanHaveIt) {
                    maxDanger = Math.max(maxDanger, 380);
                } else if (otherRivalCanHaveIt) {
                    maxDanger = Math.max(maxDanger, 180);
                }
            }
        });

        return maxDanger;
    }

    // Detecta si con 2 fichas (Doble de puerta + Mixta), jugar la mixta primero fuerza Dominó en la siguiente vuelta
    function isForcedTwoStepDomino(state, botIdx, move) {
        const hand = state.hands.at(botIdx);
        if (hand.length !== 2) return false;

        const chosen = move.tile;
        const otherTile = hand.at(move.idx === 0 ? 1 : 0);

        if (isDouble(chosen) || !isDouble(otherTile)) return false;

        const doorSuit = otherTile.a;
        const sim = simulateAfterMove(state, move);

        if (sim.newLeft !== doorSuit || sim.newRight !== doorSuit) return false;

        const totalAccounted = sim.suitCountsAfter[doorSuit] + 1;
        if (totalAccounted >= 7) {
            return true;
        }

        const mem = state.memory || createEmptyMemory();
        const allOthersVoid = [0, 1, 2, 3]
            .filter(p => p !== botIdx)
            .every(p => mem.voids.at(p).at(doorSuit));

        return totalAccounted >= 6 && allOthersVoid;
    }
    function decideBotMove(state, botIdx, validMoves, possibleClose, isClosingPlayFn) {
        const hand = state.hands.at(botIdx);
        const mem = state.memory || createEmptyMemory();
        const partnerIdx = (botIdx + 2) % 4;
        const leftRivalIdx = (botIdx + 1) % 4;  // El "pie"
        const rightRivalIdx = (botIdx + 3) % 4; // Rival anterior

        const suitCounts = new Array(7).fill(0);
        hand.forEach(t => {
            suitCounts[t.a]++;
            if (t.a !== t.b) {
                suitCounts[t.b]++;
            }
        });

        const totalHandPts = handPoints(hand);
        const isHighHand = totalHandPts > 44; // >44 pts: Juego Alto -> priorizar descarte
        const isLowHand = totalHandPts < 40;  // <40 pts: Juego Bajo -> control ofensivo
        const turnNumber = state.board.length;

        let bestMove = validMoves.at(0);
        let bestScore = -9999;

        validMoves.forEach(move => {
            let score = 0;
            const { tile, side } = move;
            const dbl = isDouble(tile);
            const pts = tileWeight(tile);

            // CASO A: LA SALIDA (E. Martínez & FED)
            if (turnNumber === 0) {
                const suit = tile.a;
                const countA = suitCounts.at(tile.a);
                const countB = suitCounts.at(tile.b);

                if (dbl) {
                    if (countA >= 2) {
                        score += 50 + (suit * 5) + (countA * 12);
                        const adjSuit = suit > 0 ? suit - 1 : suit + 1;
                        const hasAdjDouble = hand.some(t => isDouble(t) && t.a === adjSuit);
                        if (hasAdjDouble) {
                            const companionTiles = hand.filter(t => !isDouble(t) && (t.a === suit || t.b === suit));
                            const companionSupport = companionTiles.reduce((acc, ct) => {
                                const otherPalo = ct.a === suit ? ct.b : ct.a;
                                return acc + suitCounts.at(otherPalo);
                            }, 0);
                            score += companionSupport * 4;
                        }
                    } else {
                        if ((suit === 0 || suit === 1) && totalHandPts > 42) {
                            score -= 60;
                        } else {
                            score -= 10;
                        }
                    }
                } else {
                    const maxSuitCount = Math.max(countA, countB);
                    score += (maxSuitCount >= 3) ? (35 + maxSuitCount * 10) : 10;
                    score += isHighHand ? (pts * 2.2) : (pts * 0.8);
                }

                if (score > bestScore) {
                    bestScore = score;
                    bestMove = move;
                }
                return;
            }

            // CASO B: DESARROLLO DE LA MANO (Nivel Campeonato FED)
            const cutSuit = (side === 'left') ? state.leftEnd : state.rightEnd;
            const openedSuit = (tile.a === cutSuit) ? tile.b : tile.a;
            const currentEndOwner = (side === 'left') ? mem.leftOwner : mem.rightOwner;
            const currentEndThought = (side === 'left') ? mem.leftThought : mem.rightThought;
            const otherEndSuit = (side === 'left') ? state.rightEnd : state.leftEnd;
            const otherEndOwner = (side === 'left') ? mem.rightOwner : mem.leftOwner;

            const remainingCutInMyHand = suitCounts.at(cutSuit) - 1;
            const remainingOpenedInMyHand = suitCounts.at(openedSuit) - (dbl ? 0 : 1);
            const totalUnplayedOfOpened = 7 - mem.playedCount.at(openedSuit) - suitCounts.at(openedSuit);

            // 1. Dominó inmediato (última ficha)
            if (hand.length === 1) {
                score += 5000;
            }

            // 2. Dominó forzado en 2 tiempos con Doble de Puerta (cuadrar primero, acostar doble después)
            if (hand.length === 2 && isForcedTwoStepDomino(state, botIdx, move)) {
                score += 2500;
            }

            // 3. Evaluación exacta de Cierre propio (Tranca)
            if (hand.length > 1 && isClosingPlayFn(tile, side)) {
                const closeEval = evaluateExactClose(state, botIdx, tile);
                if (closeEval.shouldClose) {
                    score += 400 + (closeEval.margin * 10);
                } else {
                    score -= 550;
                }
            }

            // 4. Protección contra cierre rival inmediato ("Simulación a 2 turnos")
            const rivalCloseDanger = evaluateRivalCloseDanger(state, botIdx, move);
            if (rivalCloseDanger > 0) {
                score -= rivalCloseDanger;
            }

            // 5. Gestión inteligente de Dobles (no acostarse a ciegas si hay peligro o conviene esperar)
            if (dbl) {
                if (hand.length === 2 && totalUnplayedOfOpened === 0) {
                    score -= 180;
                } else {
                    score += 22 + (tile.a * 3.5);
                    if (remainingCutInMyHand >= 1) {
                        score += 10;
                    }
                    if (tile.a >= 4 && suitCounts.at(tile.a) >= 4) {
                        score += 24;
                    }
                }
            }
            // 5B. Gestión de Puertas / Cabezas Firmes (descargar la mayor cuando ambas son puerta o comparten número)
            const unplayedLeftEnd = 7 - mem.playedCount.at(state.leftEnd) - suitCounts.at(state.leftEnd);
            const unplayedRightEnd = 7 - mem.playedCount.at(state.rightEnd) - suitCounts.at(state.rightEnd);
            const leftLockedByMe = (unplayedLeftEnd === 0 && suitCounts.at(state.leftEnd) >= 1);
            const rightLockedByMe = (unplayedRightEnd === 0 && suitCounts.at(state.rightEnd) >= 1);
            const cutEndLockedByMe = (side === 'left') ? leftLockedByMe : rightLockedByMe;
            const otherEndLockedByMe = (side === 'left') ? rightLockedByMe : leftLockedByMe;

            const siblingMovesSameSuit = validMoves.filter(m =>
                m.idx !== move.idx &&
                (m.tile.a === tile.a || m.tile.a === tile.b || m.tile.b === tile.a || m.tile.b === tile.b)
            );

            if (leftLockedByMe && rightLockedByMe) {
                score += pts * 15;
                if (dbl) score += 25;
            } else if (cutEndLockedByMe) {
                if (suitCounts.at(cutSuit) >= 2) {
                    score += pts * 15;
                } else if (!otherEndLockedByMe && hand.length > 2) {
                    score -= 22;
                }
            } else if (siblingMovesSameSuit.length > 0 && state.leftEnd === state.rightEnd) {
                const maxSiblingPts = Math.max(...siblingMovesSameSuit.map(m => tileWeight(m.tile)));
                if (pts > maxSiblingPts && totalUnplayedOfOpened === 0) {
                    score += (pts - maxSiblingPts) * 10;
                }
            }

            // 6. Apoyo al compañero vs. Corte al rival
            if (currentEndOwner === partnerIdx) {
                if (currentEndThought === 'long') {
                    if (remainingOpenedInMyHand >= 2) {
                        score += 24;
                    }
                } else {
                    if (!dbl && remainingCutInMyHand <= 1 && remainingOpenedInMyHand < 3) {
                        score -= 26;
                    } else if (dbl && rivalCloseDanger === 0) {
                        score += 20;
                    }
                }
            } else if (currentEndOwner === leftRivalIdx || currentEndOwner === rightRivalIdx) {
                score += 20;
                if (mem.startingSuit !== null && cutSuit === mem.startingSuit && openedSuit > mem.startingSuit) {
                    score += 14;
                }
            }

            // 7. Repetir palos iniciados por el compañero o dar palos por debajo de su salida
            if (!dbl) {
                const partnerLikedOpened = mem.moves.some(m =>
                    m.player === partnerIdx && m.openedSuit === openedSuit && m.thought !== 'long'
                );
                if (partnerLikedOpened && remainingOpenedInMyHand >= 1) {
                    score += 28;
                }

                if (state.startingPlayer === partnerIdx && mem.startingSuit !== null &&
                    openedSuit < mem.startingSuit && remainingOpenedInMyHand >= 1) {
                    score += 12;
                }

                if ((state.startingPlayer === leftRivalIdx || state.startingPlayer === rightRivalIdx) &&
                    mem.startingSuit !== null && openedSuit > mem.startingSuit && remainingOpenedInMyHand >= 2) {
                    score += 14;
                }
            }

            // 8. Fuerza en el palo que queda abierto y control de "Puerta"
            score += remainingOpenedInMyHand * 9;
            if (totalUnplayedOfOpened === 0 && remainingOpenedInMyHand >= 1 && hand.length > 2) {
                score += 26;
            }

            // 9. Ahorcar (ahogar) dobles altos en manos rivales
            if (!dbl && openedSuit >= 4 && !mem.doublesPlayed.at(openedSuit)) {
                if (totalUnplayedOfOpened === 1 && mem.voids.at(partnerIdx).at(openedSuit)) {
                    score += 36;
                }
            }

            // 10. Bloqueo al "pie" y creación de facilidades al compañero
            if (mem.voids.at(leftRivalIdx).at(openedSuit)) {
                score += 22;
            }
            if (mem.voids.at(partnerIdx).at(openedSuit)) {
                score -= 24;
            }
            if (otherEndOwner !== partnerIdx && mem.voids.at(partnerIdx).at(otherEndSuit) && !mem.voids.at(partnerIdx).at(openedSuit)) {
                score += 20;
            }

            // 11. Estrategia de Cuadres (Golpes)
            if (openedSuit === otherEndSuit && !isClosingPlayFn(tile, side)) {
                const lastMove = mem.moves.length > 0 ? mem.moves[mem.moves.length - 1] : null;
                const partnerOpenedOther = (otherEndOwner === partnerIdx && (!lastMove || lastMove.thought !== 'long'));
                const leftRivalOpenedOther = (otherEndOwner === leftRivalIdx);

                if (isHighHand && totalHandPts >= 46) {
                    score -= 28;
                } else if (leftRivalOpenedOther && remainingOpenedInMyHand < 2) {
                    score -= 26;
                } else if (partnerOpenedOther || remainingOpenedInMyHand >= 3) {
                    score += 26;
                }
            }

            // 12. Protección de fichas viudas y gestión de puntos
            if (turnNumber <= 8 && !dbl && suitCounts.at(tile.a) === 1 && suitCounts.at(tile.b) === 1) {
                score -= 10;
            }

            if (isHighHand) {
                score += pts * 1.6;
            } else if (isLowHand) {
                score += pts * 0.5;
            } else {
                score += pts * 0.9;
            }

            if (score > bestScore) {
                bestScore = score;
                bestMove = move;
            }
        });

        // Cálculo del Sistema Combinado FED de la Pensada
        if ((validMoves.length === 1 || hand.length === 1) && !possibleClose) {
            return {
                move: bestMove,
                thoughtType: 'fast',
                delayMs: (hand.length === 1) ? 1800 : 2500,
                showBubble: false
            };
        }

        const cutSuit = (bestMove.side === 'center')
            ? bestMove.tile.a
            : (bestMove.side === 'left' ? state.leftEnd : state.rightEnd);
        const openedSuit = (bestMove.side === 'center')
            ? bestMove.tile.a
            : (bestMove.tile.a === cutSuit ? bestMove.tile.b : bestMove.tile.a);

        const remainingCutSuit = (bestMove.side === 'center')
            ? (suitCounts.at(openedSuit) - 1)
            : (suitCounts.at(cutSuit) - 1);
        const remainingOpenedSuit = suitCounts.at(openedSuit) - 1;

        let thoughtType = 'fast';
        let delayMs = 2400;

        if (possibleClose) {
            thoughtType = 'long';
            delayMs = 9500;
        } else if (bestMove.side === 'center') {
            const isStrongStart = remainingOpenedSuit >= 2 || (isDouble(bestMove.tile) && remainingOpenedSuit >= 1);
            thoughtType = isStrongStart ? 'normal' : 'long';
            delayMs = isStrongStart ? 5200 : 8800;
        } else if (remainingCutSuit <= 0 && !isDouble(bestMove.tile)) {
            thoughtType = 'fast';
            delayMs = 2300;
        } else {
            const isStrongOpened = remainingOpenedSuit >= 2 || (isDouble(bestMove.tile) && remainingOpenedSuit >= 1);
            thoughtType = isStrongOpened ? 'normal' : 'long';
            delayMs = isStrongOpened ? 5400 : 8800;
        }

        return {
            move: bestMove,
            thoughtType,
            delayMs,
            showBubble: thoughtType !== 'fast'
        };
    }

    return {
        createEmptyMemory,
        rebuildMemoryFromBoard,
        recordMove,
        recordPass,
        decideBotMove
    };
})();
