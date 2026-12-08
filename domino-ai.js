// === MOTOR ESTRATÉGICO EXPERTO DE DOMINÓ POR PAREJAS (NORMATIVA FED) ===
// Basado en "JUGUEMOS DOMINÓ" (Jesús Eduardo Elián Campos, 2024)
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

        // Sistema Combinado FED: cortar sin pensada previa (fast) indica fallo en cutSuit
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

    // Cálculo matemático exacto de cierre (Juguemos Dominó, págs. 39-40)
    function evaluateExactClose(state, botIdx, tile) {
        const hand = state.hands.at(botIdx);
        const partnerIdx = (botIdx + 2) % 4;
        const partnerCount = state.hands.at(partnerIdx).length;
        if (partnerCount === 0) return { shouldClose: true, margin: 99 };

        let boardPoints = 0;
        const playedSet = new Set();
        state.board.forEach(b => {
            boardPoints += (b.left + b.right);
            const lo = Math.min(b.left, b.right);
            const hi = Math.max(b.left, b.right);
            playedSet.add(`${lo}:${hi}`);
        });

        const cLo = Math.min(tile.a, tile.b);
        const cHi = Math.max(tile.a, tile.b);
        playedSet.add(`${cLo}:${cHi}`);

        const totalTablePoints = boardPoints + tileWeight(tile);
        const unplayedTotal = 168 - totalTablePoints;
        const tieLimit = unplayedTotal / 2;
        const myRemainingPoints = handPoints(hand) - tileWeight(tile);

        const mySet = new Set();
        hand.forEach(t => {
            const lo = Math.min(t.a, t.b);
            const hi = Math.max(t.a, t.b);
            mySet.add(`${lo}:${hi}`);
        });

        const mem = state.memory || createEmptyMemory();
        const partnerVoids = mem.voids.at(partnerIdx);

        const candidateTilesForPartner = [];
        for (let i = 0; i <= 6; i++) {
            for (let j = i; j <= 6; j++) {
                const key = `${i}:${j}`;
                if (playedSet.has(key) || mySet.has(key)) continue;
                if (partnerVoids.at(i) || partnerVoids.at(j)) continue;
                candidateTilesForPartner.push({ a: i, b: j, pts: i + j });
            }
        }

        // Suposición conservadora del libro: asignar al compañero las fichas más altas posibles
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
                        // Desempate E. Martínez entre dobles adyacentes según menor riesgo de fallo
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
                        // Evitar salir en falso con 0:0 o 1:1 si se llevan más de 42 puntos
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
            // CASO B: DESARROLLO DE LA MANO (10 Principios de Zaibert)
            const cutSuit = (side === 'left') ? state.leftEnd : state.rightEnd;
            const openedSuit = (tile.a === cutSuit) ? tile.b : tile.a;
            const currentEndOwner = (side === 'left') ? mem.leftOwner : mem.rightOwner;
            const currentEndThought = (side === 'left') ? mem.leftThought : mem.rightThought;
            const otherEndSuit = (side === 'left') ? state.rightEnd : state.leftEnd;
            const otherEndOwner = (side === 'left') ? mem.rightOwner : mem.leftOwner;

            const remainingCutInMyHand = suitCounts.at(cutSuit) - 1;
            const remainingOpenedInMyHand = suitCounts.at(openedSuit) - (dbl ? 0 : 1);
            const totalUnplayedOfOpened = 7 - mem.playedCount.at(openedSuit) - suitCounts.at(openedSuit);

            // 1. Dominó inmediato
            if (hand.length === 1) {
                score += 5000;
            }

            // 2. Evaluación exacta de Cierre (Tranca)
            if (hand.length > 1 && isClosingPlayFn(tile, side)) {
                const closeEval = evaluateExactClose(state, botIdx, tile);
                if (closeEval.shouldClose) {
                    score += 350 + (closeEval.margin * 8);
                } else {
                    score -= 450;
                }
            }

            // 3. Gestión de Dobles
            if (dbl) {
                score += 24 + (tile.a * 3.5);
                if (remainingCutInMyHand >= 1) {
                    score += 10;
                }
                if (tile.a >= 4 && suitCounts.at(tile.a) >= 4) {
                    score += 22;
                }
            }

            // 4. Apoyo al compañero vs. Corte al rival
            if (currentEndOwner === partnerIdx) {
                if (currentEndThought === 'long') {
                    if (remainingOpenedInMyHand >= 2) {
                        score += 22;
                    }
                } else {
                    if (!dbl && remainingCutInMyHand <= 1 && remainingOpenedInMyHand < 3) {
                        score -= 24;
                    } else if (dbl) {
                        score += 20;
                    }
                }
            } else if (currentEndOwner === leftRivalIdx || currentEndOwner === rightRivalIdx) {
                score += 18;
                if (mem.startingSuit !== null && cutSuit === mem.startingSuit && openedSuit > mem.startingSuit) {
                    score += 14;
                }
            }

            // 5. Repetir palos iniciados por el compañero o dar palos por debajo de su salida
            if (!dbl) {
                const partnerLikedOpened = mem.moves.some(m =>
                    m.player === partnerIdx && m.openedSuit === openedSuit && m.thought !== 'long'
                );
                if (partnerLikedOpened && remainingOpenedInMyHand >= 1) {
                    score += 26;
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

            // 6. Fuerza en el palo que queda abierto y control de "Puerta"
            score += remainingOpenedInMyHand * 9;
            if (totalUnplayedOfOpened === 0 && remainingOpenedInMyHand >= 1) {
                score += 28;
            }

            // 7. Ahorcar (ahogar) dobles altos en manos rivales
            if (!dbl && openedSuit >= 4 && !mem.doublesPlayed.at(openedSuit)) {
                if (totalUnplayedOfOpened === 1 && mem.voids.at(partnerIdx).at(openedSuit)) {
                    score += 34;
                }
            }

            // 8. Bloqueo al "pie" y creación de facilidades al compañero
            if (mem.voids.at(leftRivalIdx).at(openedSuit)) {
                score += 20;
            }
            if (mem.voids.at(partnerIdx).at(openedSuit)) {
                score -= 22;
            }
            if (otherEndOwner !== partnerIdx && mem.voids.at(partnerIdx).at(otherEndSuit) && !mem.voids.at(partnerIdx).at(openedSuit)) {
                score += 18;
            }

            // 9. Estrategia de Cuadres (Golpes)
            if (openedSuit === otherEndSuit && !isClosingPlayFn(tile, side)) {
                const lastMove = mem.moves.length > 0 ? mem.moves[mem.moves.length - 1] : null;
                const partnerOpenedOther = (otherEndOwner === partnerIdx && (!lastMove || lastMove.thought !== 'long'));
                const leftRivalOpenedOther = (otherEndOwner === leftRivalIdx);

                if (isHighHand && totalHandPts >= 46) {
                    score -= 26;
                } else if (leftRivalOpenedOther && remainingOpenedInMyHand < 2) {
                    score -= 24;
                } else if (partnerOpenedOther || remainingOpenedInMyHand >= 3) {
                    score += 24;
                }
            }

            // 10. Protección de fichas viudas y gestión de puntos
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
