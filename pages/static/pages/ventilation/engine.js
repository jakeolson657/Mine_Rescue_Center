/* Airflow for the ventilation worksheet.
 *
 * A problem is a small mine: nodes (grid points) joined by drifts (edges, named
 * "A-B"). Air enters at the intake node and leaves at the exhaust node, where
 * the main fan is. Each drift passes air in proportion to the pressure
 * difference across it, like a resistor; a bulkhead or closed door stops it and
 * a regulator lets a little through. Air moving through smoke or gas carries it
 * downstream. A dead end gets no air unless line brattice is hung at its mouth.
 * Doors and check curtains can be opened or closed (or rehung) by the trainee;
 * a box check lets a little air through, like a regulator. Battery-powered
 * equipment can still spark, so explosive gas must never be carried to it.
 *
 * A fire (p.fire, a list of nodes) sits at one spot in a drift, which splits
 * that drift in two. While air moves over it, it sends smoke downstream. Cut
 * off on its intake side it is starved: the smoke stays in the dead end around
 * it and the air downstream clears. Cut off only on its return side it is
 * still open to the intake, and the smoke rolls back against the air into the
 * intake. It goes out only once it is sealed: no open way from it to the mine.
 * Overcasts and undercasts need nothing here: the two airways that cross are
 * simply different nodes drawn at the same spot.
 *
 * Contest rules the grading follows (2026 coal and Metal and Nonmetal field
 * rules, p.rules = 'coal' or 'mnm'): any air movement carries smoke and gas, so
 * they are followed down every open way through, however little air goes there
 * (coal Miscellaneous 4; MNM Ventilation, p. 24). They are never carried through
 * an unexplored area (coal 30F, 31C; MNM Judge 1 items 10b3, 18k). In an MNM
 * problem a closed door with smoke in front of it stays shut (MNM pp. 21, 24).
 *
 * Works in the browser (window.VentEngine) and in Node (module.exports), so
 * the worksheet problems can be checked from the command line.
 */
(function (root) {
    'use strict';

    var BLOCKS = { temp: 1, permanent: 1, door: 1, seal: 1, check: 1 };
    // Controls already in the mine that the trainee can open or close.
    var TOGGLE = { door: 'doorOpen', doorOpen: 'door', check: 'checkDown', checkDown: 'check' };
    var REGULATOR = 0.12;   // a regulator passes this share of an open drift's air
    var MOVING = 0.04;      // air counts as moving above this share of the mine's air
    var MOUTH = 0.25;       // line brattice passes grading only with this share moving past its mouth
    var REACH = 0.5;        // a "reach" goal wants this share unless it says otherwise

    function key(a, b) { return a + '-' + b; }
    function ends(e) { return e.split('-'); }
    function length(p, e) {
        var n = ends(e), a = p.nodes[n[0]], b = p.nodes[n[1]];
        return Math.max(0.2, Math.hypot(a[0] - b[0], a[1] - b[1]));
    }

    // The control in each drift: the trainee's, else what was there to start.
    function controls(p, placed) {
        var out = {};
        Object.keys(p.fixed || {}).forEach(function (e) { out[e] = p.fixed[e]; });
        Object.keys(p.doors || {}).forEach(function (e) { out[e] = p.doors[e]; });
        Object.keys(placed || {}).forEach(function (e) {
            if (placed[e] !== 'brattice') out[e] = placed[e];
        });
        return out;
    }

    function conductance(p, e, c) {
        var kind = c[e];
        if (BLOCKS[kind]) return 0;
        var g = 1 / length(p, e);
        return kind === 'regulator' || kind === 'boxcheck' ? g * REGULATOR : g;
    }

    // Pressure at every node (intake 1, exhaust 0) by Gaussian elimination.
    function pressures(p, c) {
        // Nodes with no open way to either shaft (a sealed area) are left out and pinned at 0.
        var live = {}, stack = [p.intake, p.exhaust];
        live[p.intake] = live[p.exhaust] = 1;
        while (stack.length) {
            var x = stack.pop();
            p.edges.forEach(function (e) {
                var m = ends(e), j = m.indexOf(x);
                if (j < 0 || !conductance(p, e, c) || live[m[1 - j]]) return;
                live[m[1 - j]] = 1;
                stack.push(m[1 - j]);
            });
        }
        var names = Object.keys(p.nodes), idx = {}, free = [];
        names.forEach(function (n) {
            if (n !== p.intake && n !== p.exhaust && live[n]) { idx[n] = free.length; free.push(n); }
        });
        var N = free.length, A = [], b = [], P = {};
        for (var i = 0; i < N; i++) { A.push(new Array(N).fill(0)); b.push(0); }
        p.edges.forEach(function (e) {
            var g = conductance(p, e, c);
            if (!g) return;
            var n = ends(e);
            [[n[0], n[1]], [n[1], n[0]]].forEach(function (pair) {
                var me = pair[0], other = pair[1];
                if (!(me in idx)) return;
                A[idx[me]][idx[me]] += g;
                if (other in idx) A[idx[me]][idx[other]] -= g;
                else if (other === p.intake) b[idx[me]] += g;
            });
        });
        // Nodes cut off from the fan have no row; pin them at 0.
        for (i = 0; i < N; i++) if (!A[i][i]) { A[i][i] = 1; b[i] = 0; }
        for (var col = 0; col < N; col++) {
            var pivot = col;
            for (var r = col + 1; r < N; r++) if (Math.abs(A[r][col]) > Math.abs(A[pivot][col])) pivot = r;
            var t = A[col]; A[col] = A[pivot]; A[pivot] = t;
            t = b[col]; b[col] = b[pivot]; b[pivot] = t;
            for (r = col + 1; r < N; r++) {
                var f = A[r][col] / A[col][col];
                if (!f) continue;
                for (var k = col; k < N; k++) A[r][k] -= f * A[col][k];
                b[r] -= f * b[col];
            }
        }
        var x = new Array(N).fill(0);
        for (i = N - 1; i >= 0; i--) {
            var s = b[i];
            for (k = i + 1; k < N; k++) s -= A[i][k] * x[k];
            x[i] = s / A[i][i];
        }
        names.forEach(function (n) { P[n] = 0; });
        free.forEach(function (n, j) { P[n] = x[j]; });
        P[p.intake] = 1;
        P[p.exhaust] = 0;
        return P;
    }

    // Drifts that lead nowhere (no way back to the fan except the way in),
    // found by trimming dead ends over and over. Returns {edge: mouthNode}.
    function deadEnds(p, c) {
        var open = p.edges.filter(function (e) { return !BLOCKS[c[e]]; });
        var deg = {}, gone = {}, mouth = {};
        open.forEach(function (e) { ends(e).forEach(function (n) { deg[n] = (deg[n] || 0) + 1; }); });
        var changed = true, trees = {};
        while (changed) {
            changed = false;
            open.forEach(function (e) {
                if (gone[e]) return;
                var n = ends(e);
                for (var s = 0; s < 2; s++) {
                    var tip = n[s], base = n[1 - s];
                    if (deg[tip] === 1 && tip !== p.intake && tip !== p.exhaust) {
                        gone[e] = base;
                        deg[tip]--; deg[base]--;
                        changed = true;
                        trees[e] = [tip, base];
                        return;
                    }
                }
            });
        }
        // Walk each trimmed drift toward the core to find the mouth of its dead end.
        Object.keys(trees).forEach(function (e) {
            var base = trees[e][1], seen = {};
            for (;;) {
                var next = null;
                Object.keys(trees).forEach(function (f) { if (!seen[f] && trees[f][0] === base) next = f; });
                if (!next) break;
                seen[next] = 1;
                base = trees[next][1];
            }
            mouth[e] = base;
        });
        return mouth;
    }

    // Pressures with nothing built, to tell which side of a fire was its intake.
    var START = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
    function startP(p) {
        var P = START && START.get(p);
        if (!P) { P = pressures(p, controls(p, {})); if (START) START.set(p, P); }
        return P;
    }

    // Open drifts reachable from node n without passing a control that stops air.
    function component(p, c, n) {
        var seen = {}, edges = {}, stack = [n];
        seen[n] = 1;
        while (stack.length) {
            var x = stack.pop();
            p.edges.forEach(function (e) {
                if (BLOCKS[c[e]]) return;
                var m = ends(e), i = m.indexOf(x);
                if (i < 0) return;
                edges[e] = 1;
                var y = m[1 - i];
                if (!seen[y]) { seen[y] = 1; stack.push(y); }
            });
        }
        return { nodes: seen, edges: edges };
    }

    function solve(p, placed) {
        placed = placed || {};
        var c = controls(p, placed), P = pressures(p, c), flow = {}, total = 0;
        p.edges.forEach(function (e) {
            var n = ends(e);
            flow[e] = conductance(p, e, c) * (P[n[0]] - P[n[1]]);
            if (n[0] === p.intake) total += flow[e];
            if (n[1] === p.intake) total -= flow[e];
        });
        // With every way to the fan closed, only rounding noise is left: no air moves.
        if (total < 1e-9) total = 0;
        var air = {}, dir = {}, through = {};
        p.edges.forEach(function (e) {
            air[e] = total > 0 && Math.abs(flow[e]) > MOVING * total;
            dir[e] = flow[e] >= 0 ? 1 : -1;   // 1: from the first node to the second
            if (!air[e]) return;
            ends(e).forEach(function (n) { through[n] = (through[n] || 0) + Math.abs(flow[e]) / 2; });
        });
        var mouths = deadEnds(p, c), brattice = {}, bratticeOk = {};
        Object.keys(placed).forEach(function (e) {
            if (placed[e] !== 'brattice') return;
            var m = mouths[e], ok = m != null && ends(e).indexOf(m) >= 0 && through[m] > 0;
            // Any air moving past the mouth goes in and back out, but it takes enough of it to pass.
            bratticeOk[e] = ok && through[m] >= MOUTH * total;
            if (!ok) return;
            // The whole dead end beyond this mouth drift gets air.
            Object.keys(mouths).forEach(function (f) {
                if (mouths[f] === m && reachable(p, e, f, mouths, m)) brattice[f] = m;
            });
        });
        var share = {};
        p.edges.forEach(function (e) { share[e] = total > 0 ? Math.abs(flow[e]) / total : 0; });
        // Brattice carries about half the air passing its mouth in and back out.
        Object.keys(brattice).forEach(function (e) { air[e] = true; share[e] = through[brattice[e]] / total / 2; });

        // Each fire: fed (air moving over it), starved, rolling back, or sealed.
        var fires = {}, pocket = {}, smokeFrom = {}, P0 = (p.fire || []).length ? startP(p) : null;
        (p.fire || []).forEach(function (f) {
            var near = p.edges.filter(function (e) { return ends(e).indexOf(f) >= 0; });
            // Only a dead end or a seal cuts the air off a fire: with a way through,
            // some air still reaches it even when the pressures nearly balance.
            var comp = component(p, c, f);
            if (!comp.nodes[p.intake] && !comp.nodes[p.exhaust]) {
                fires[f] = 'sealed';
                Object.keys(comp.edges).forEach(function (e) { pocket[e] = 'sealed'; });
                return;
            }
            var dead = near.some(function (e) { return mouths[e] != null || BLOCKS[c[e]]; });
            if (near.some(function (e) { return air[e]; }) || !dead) { fires[f] = 'fed'; smokeFrom[f] = 1; return; }
            // Starved: smoke fills the dead end around the fire, out to its mouth.
            var m = null;
            near.forEach(function (e) { if (mouths[e] != null) m = mouths[e]; });
            Object.keys(comp.edges).forEach(function (e) { if (mouths[e] === m) pocket[e] = 'smoke'; });
            if (m != null && P0[m] > P0[f] + 1e-9) { fires[f] = 'rollback'; smokeFrom[m] = 1; }
            else fires[f] = 'starved';
        });

        // Drifts with a way through that any air at all moves along: enough to carry smoke or gas.
        var moves = {};
        p.edges.forEach(function (e) { moves[e] = air[e] || (total > 0 && mouths[e] == null && Math.abs(flow[e]) > 1e-6 * total); });
        // Follow smoke and gas downstream, from high pressure to low.
        var order = Object.keys(p.nodes).sort(function (a, b) { return P[b] - P[a]; });
        function taint(bad, from) {
            var dirty = {}, dirtyNode = {};
            Object.keys(from || {}).forEach(function (n) { dirtyNode[n] = true; });
            Object.keys(brattice).forEach(function (e) { if (bad[e]) dirtyNode[brattice[e]] = true; });
            order.forEach(function (n) {
                p.edges.forEach(function (e) {
                    if (!moves[e] || brattice[e]) return;
                    var m = ends(e), down = dir[e] > 0 ? m[1] : m[0], up = dir[e] > 0 ? m[0] : m[1];
                    if (down !== n) return;
                    if (dirtyNode[up] || bad[e]) { dirty[e] = true; dirtyNode[n] = true; }
                });
            });
            p.edges.forEach(function (e) {
                if (moves[e] && !brattice[e]) {
                    var m = ends(e), up = dir[e] > 0 ? m[0] : m[1];
                    if (dirtyNode[up] || bad[e]) dirty[e] = true;
                }
            });
            Object.keys(brattice).forEach(function (e) { if (bad[e] || dirtyNode[brattice[e]]) dirty[e] = true; });
            return { dirty: dirty, dirtyNode: dirtyNode };
        }
        var all = taint(p.bad || {}, smokeFrom), gasOnly = {};
        Object.keys(pocket).forEach(function (e) { if (pocket[e] === 'smoke') all.dirty[e] = true; });
        Object.keys(p.bad || {}).forEach(function (e) { if (p.bad[e] === 'gas') gasOnly[e] = 'gas'; });
        var gasT = taint(gasOnly);
        return { flow: flow, total: total, share: share, air: air, moves: moves, dir: dir, dirty: all.dirty, dirtyNode: all.dirtyNode, gas: gasT.dirty, gasNode: gasT.dirtyNode, brattice: brattice, bratticeOk: bratticeOk, mouths: mouths, controls: c, P: P, fires: fires, pocket: pocket };
    }

    // Is drift f in the same dead end as mouth drift e (joined without passing the mouth)?
    function reachable(p, e, f, mouths, m) {
        if (e === f) return true;
        var seen = {}, stack = ends(e).filter(function (n) { return n !== m; });
        while (stack.length) {
            var n = stack.pop();
            if (seen[n]) continue;
            seen[n] = 1;
            for (var g in mouths) {
                if (mouths[g] !== m) continue;
                var k = ends(g);
                if (k.indexOf(n) < 0) continue;
                if (g === f) return true;
                k.forEach(function (x) { if (x !== m && !seen[x]) stack.push(x); });
            }
        }
        return false;
    }

    function nodeAir(p, s, n) {
        return p.edges.some(function (e) { return s.air[e] && ends(e).indexOf(n) >= 0; });
    }
    function nodeDirty(p, s, n) {
        return !!s.dirtyNode[n] || p.edges.some(function (e) { return s.dirty[e] && ends(e).indexOf(n) >= 0 && (s.dir[e] > 0 ? ends(e)[1] : ends(e)[0]) === n; });
    }

    // Is explosive gas carried to node n?
    function nodeGas(p, s, n) {
        return !!s.gasNode[n] || p.edges.some(function (e) { return s.gas[e] && ends(e).indexOf(n) >= 0 && (s.dir[e] > 0 ? ends(e)[1] : ends(e)[0]) === n; });
    }

    // Is there smoke in drift e or in a drift that meets it?
    function smokeAt(p, e) {
        return Object.keys(p.bad || {}).some(function (b) {
            return p.bad[b] === 'smoke' && ends(b).some(function (n) { return ends(e).indexOf(n) >= 0; });
        });
    }

    // The letters and numbers on the map. A row with a crosscut (or a column with an
    // entry) gets one, and so does the space between two of them. A dead end with
    // nothing crossing it is one space, however long it is: 9, then 10 all the way up.
    // Node ids keep their own chessboard names; this turns them into the ones shown.
    // Returns { row, col }, each { name: {id index: shown}, marks: [[shown, position]] }.
    var COLS = 'ABCDEFGHIJKL', GRID = /^[A-L]\d+$/;
    function grid(p) {
        function axis(k, index, shown) {
            var at = {}, lane = {};
            Object.keys(p.nodes).forEach(function (n) { if (GRID.test(n)) at[index(n)] = p.nodes[n][k]; });
            p.edges.forEach(function (e) {
                var n = ends(e), a = p.nodes[n[0]], b = p.nodes[n[1]];
                if (Math.abs(a[k] - b[k]) > 0.01) return;
                n.forEach(function (x) { if (GRID.test(x)) lane[index(x)] = 1; });
            });
            var all = Object.keys(at).map(Number), lanes = Object.keys(lane).map(Number).sort(function (a, b) { return a - b; });
            var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), first = lanes[0], last = lanes[lanes.length - 1];
            var out = { name: {}, marks: [] }, count = 0, i;
            // One name for everything from id a to id b, written at position pos.
            function mark(a, b, pos) {
                var s = shown(count++);
                for (i = a; i <= b; i++) out.name[i] = s;
                out.marks.push([s, pos]);
            }
            // Next to the last crosscut or entry, one step along the dead end.
            if (lo < first) mark(lo, first - 1, at[first] + Math.sign(at[lo] - at[first]));
            lanes.forEach(function (l, j) {
                mark(l, l, at[l]);
                if (l !== last) mark(l + 1, lanes[j + 1] - 1, (at[l] + at[lanes[j + 1]]) / 2);
            });
            if (hi > last) mark(last + 1, hi, at[last] + Math.sign(at[hi] - at[last]));
            return out;
        }
        return {
            col: axis(0, function (n) { return COLS.indexOf(n[0]); }, function (i) { return COLS[i]; }),
            row: axis(1, function (n) { return +n.slice(1); }, function (i) { return String(i + 1); })
        };
    }
    // The name shown for a node, or the plain words for one with a label ("the fire").
    function nodeName(p, n) {
        if ((p.labels || {})[n]) return p.labels[n];
        if (!GRID.test(n)) return n;
        var g = grid(p);
        return g.col.name[COLS.indexOf(n[0])] + g.row.name[+n.slice(1)];
    }
    // The one name of a whole drift ("D3" for C3-E3), or null for part of one (beside a fire, say).
    function spot(p, e) {
        var n = ends(e).map(function (x) { return x.replace(/o$/, ''); });
        if (!GRID.test(n[0]) || !GRID.test(n[1])) return null;
        var c = [COLS.indexOf(n[0][0]), COLS.indexOf(n[1][0])], r = [+n[0].slice(1), +n[1].slice(1)];
        if (Math.abs(c[0] - c[1]) + Math.abs(r[0] - r[1]) !== 2) return null;
        var g = grid(p);
        return g.col.name[(c[0] + c[1]) / 2] + g.row.name[(r[0] + r[1]) / 2];
    }
    function place(p, e) {
        var n = ends(e).map(function (x) { return nodeName(p, x); });
        return spot(p, e) ? 'at ' + spot(p, e) : 'between ' + n[0] + ' and ' + n[1];
    }

    // What explosive gas could set off right now: battery-powered equipment it
    // reaches, or a fire that is not sealed and has it passing over or by.
    function ignition(p, s) {
        var n = (p.equipment || []).filter(function (x) { return nodeGas(p, s, x); })[0];
        if (n) return 'the battery-powered equipment at ' + nodeName(p, n);
        return (p.fire || []).some(function (f) {
            if (s.fires[f] === 'sealed') return false;
            return nodeGas(p, s, f) || p.edges.some(function (e) {
                var n = ends(e), i = n.indexOf(f);
                if (i < 0 || BLOCKS[s.controls[e]]) return false;
                return s.gasNode[n[1 - i]] || (s.mouths[e] != null && s.gasNode[s.mouths[e]]);
            });
        }) ? 'the open fire' : null;
    }
    // Replay the controls in the order they were built. The first step that carries
    // explosive gas to an ignition source, or pushes more of it to one it was already
    // reaching, sets it off. Returns { e, what } or null.
    function explosion(p, placed) {
        var gas = Object.keys(p.bad || {}).filter(function (e) { return p.bad[e] === 'gas'; }), now = {}, hit = null;
        if (!gas.length || !((p.equipment || []).length || (p.fire || []).length)) return null;
        function look() {
            var s = solve(p, now);
            return { what: ignition(p, s), sweep: gas.reduce(function (t, e) { return t + (s.air[e] ? s.share[e] : 0); }, 0) };
        }
        var was = look();
        Object.keys(placed).forEach(function (e) {
            if (hit) return;
            now[e] = placed[e];
            var is = look();
            if (is.what && (!was.what || is.sweep > was.sweep + 0.02)) hit = { e: e, what: is.what };
            was = is;
        });
        return hit;
    }

    // Check a trainee's controls against the rules and the problem's goals. The order of
    // the keys in `placed` is the order they were built. anyOrder: skip the replay, to ask
    // whether these controls could ever pass.
    function grade(p, placed, anyOrder) {
        placed = placed || {};
        var s = solve(p, placed), start = p.unexplored && p.unexplored.length ? solve(p, {}) : null, errors = [], goals = [];
        var unexplored = {}, used = {}, hot = {};
        (p.unexplored || []).forEach(function (e) { unexplored[e] = 1; });
        (p.hot || []).forEach(function (e) { hot[e] = 1; });
        Object.keys(placed).forEach(function (e) {
            var kind = placed[e];
            if (TOGGLE[kind]) return;
            used[kind] = (used[kind] || 0) + 1;
            if (hot[e]) errors.push('A control was built in the fire area. It is too hot to work there. Build farther from the fire.');
            if (unexplored[e]) errors.push('A control was built in an unexplored area. Teams build only where they have explored.');
            if (ends(e).indexOf(p.intake) >= 0 || ends(e).indexOf(p.exhaust) >= 0) errors.push('Nothing can be built in the shafts.');
            if (kind === 'brattice' && !s.bratticeOk[e] && s.brattice[e]) errors.push('Too little air is moving past the ' + NAMES.brattice + ' ' + place(p, e) + '. Send more air past the mouth of that dead end.');
            else if (kind === 'brattice' && !s.bratticeOk[e]) errors.push('L' + NAMES.brattice.slice(1) + ' must be hung from the mouth of a dead end, where air is moving past.');
        });
        Object.keys(used).forEach(function (kind) {
            // No limit on how many: the page does not show one, and does not reward using fewer.
            if (!(p.tools || {})[kind]) errors.push('This problem does not give you any ' + NAMES[kind] + 's.');
        });
        // Rule of thumb: never change the air going into an unexplored area.
        var changed = Object.keys(unexplored).filter(function (e) {
            return s.air[e] !== start.air[e] || (s.air[e] && s.dir[e] !== start.dir[e]);
        });
        if (changed.length) errors.push('The air in the unexplored area changed. Leave the air going into it as it was.');
        if (Object.keys(unexplored).some(function (e) { return s.dirty[e]; })) errors.push('Smoke or methane is carried through the unexplored area. Keep it out of places no one has explored.');
        // MNM: no airtight structure is opened with smoke in front of it until the smoke is cleared.
        if (p.rules === 'mnm' && Object.keys(placed).some(function (e) { return placed[e] === 'doorOpen' && smokeAt(p, e); })) {
            errors.push('A closed door with smoke in front of it was opened. Clear the smoke first. The rules treat the door like a barricade.');
        }
        if (p.fab && nodeDirty(p, s, p.fab)) errors.push('Smoke or methane now reaches the fresh air base.');
        if (p.fab && !nodeAir(p, s, p.fab)) errors.push('The fresh air base lost its fresh air.');
        // Explosive gas must never be carried over a fire or hot spot, at any step of the work.
        var blast = anyOrder ? null : explosion(p, placed);
        if (blast) {
            var did = { temp: 'built the ' + NAMES.temp, regulator: 'built the regulator', brattice: 'hung the ' + NAMES.brattice, door: 'closed the door', doorOpen: 'opened the door', check: 'hung the check curtain', checkDown: 'took down the check curtain' }[placed[blast.e]];
            errors.push('When you ' + did + ' ' + place(p, blast.e) + ', the air carried methane to ' + blast.what + ', an ignition source, and it exploded. Protect every ignition source before you move methane.');
        }
        if (!blast && (p.fire || []).some(function (f) { return s.fires[f] === 'fed' && nodeGas(p, s, f); })) {
            errors.push('Methane is now being carried over the fire. Moving methane over a fire can cause an explosion.');
        }
        if ((p.fire || []).some(function (f) { return s.fires[f] === 'rollback'; })) {
            errors.push('The fire is closed only on its ' + (p.rules === 'mnm' ? 'exhaust' : 'return') + ' side. It is still open to the intake air, and its smoke rolls back into the intake. Close every way to the fire.');
        }
        // Battery-powered equipment cannot be shut off at a power center, so it stays an ignition source.
        if (!blast && (p.equipment || []).some(function (n) { return nodeGas(p, s, n); })) {
            errors.push('Methane is now being carried to the battery-powered equipment. Its batteries can still spark, so it is an ignition source.');
        }

        (p.goals || []).forEach(function (g) {
            var ok = true, need = g.share != null ? g.share : g.type === 'reach' ? REACH : 0, got = null;
            (g.edges || []).forEach(function (e) {
                got = got == null ? s.share[e] : Math.min(got, s.share[e]);
                if (g.type === 'reach') ok = ok && s.air[e] && !s.dirty[e] && s.share[e] >= need;
                if (g.type === 'flush') ok = ok && s.air[e] && s.share[e] >= need;
                if (g.type === 'still') ok = ok && !s.air[e];
                if (g.type === 'clean') ok = ok && !s.dirty[e];
            });
            (g.fires || []).forEach(function (f) {
                if (g.type === 'starve') ok = ok && (s.fires[f] === 'starved' || s.fires[f] === 'sealed');
                if (g.type === 'seal') ok = ok && s.fires[f] === 'sealed';
            });
            (g.nodes || []).forEach(function (n) {
                if (g.type === 'clean') ok = ok && !nodeDirty(p, s, n);
                if (g.type === 'reach') ok = ok && nodeAir(p, s, n) && !nodeDirty(p, s, n);
            });
            goals.push({ label: g.label, ok: ok, type: g.type, need: need, got: got });
        });
        var count = Object.keys(placed).filter(function (e) { return !TOGGLE[placed[e]]; }).length;
        return {
            pass: !errors.length && goals.every(function (g) { return g.ok; }),
            errors: errors.filter(function (x, i, a) { return a.indexOf(x) === i; }),
            goals: goals, count: count, state: s, blast: blast
        };
    }

    var NAMES = { temp: 'temporary bulkhead', brattice: 'line brattice', regulator: 'regulator' };

    var api = { solve: solve, grade: grade, key: key, ends: ends, names: NAMES, nodeDirty: nodeDirty, nodeGas: nodeGas, spot: spot, grid: grid, nodeName: nodeName, TOGGLE: TOGGLE, REACH: REACH, MOUTH: MOUTH };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.VentEngine = api;
})(this);
