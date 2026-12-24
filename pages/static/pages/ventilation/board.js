/* Draws a ventilation worksheet mine and lets the trainee build controls.
 *
 * VentBoard.draw(host, problem, placed, opts) draws a still picture.
 * VentBoard.Board(host, problem, opts) is the worksheet board: tap a drift to
 * build the picked control there, tap it again to take it down, tap a door to
 * open or close it. Symbols follow the mine map legends in the 2026 contest
 * rules (MNM pages 63-68, coal pages 51-55). Marks those do not have (main fan,
 * belt, box check, and on coal the regulator and check curtain) follow Visual 1
 * of the MNM guide and IG 7 page 3-14. VentBoard.coal() switches to coal words.
 */
(function () {
    'use strict';
    var NS = 'http://www.w3.org/2000/svg', V = window.VentEngine;
    var W = 0.62;             // drift width, in grid units (2 units between crosscuts)
    var COLS = 'ABCDEFGHIJKL';
    var COAL = false, WAY = 'Opening';

    function el(n, a, parent, text) {
        var x = document.createElementNS(NS, n);
        for (var k in a) x.setAttribute(k, a[k]);
        if (text != null) x.textContent = text;
        if (parent) parent.appendChild(x);
        return x;
    }
    function ends(p, e) { var n = V.ends(e); return [p.nodes[n[0]], p.nodes[n[1]]]; }
    function mid(a, b, t) { t = t == null ? 0.5 : t; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
    function angle(a, b) { return Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI; }
    // A regulator already standing where a drift meets the belt: the belt regulator.
    function beltReg(p, e, c, placed) {
        return c[e] === 'regulator' && !placed[e] && (p.belt || []).some(function (b) {
            return V.ends(b).some(function (n) { return V.ends(e).indexOf(n) >= 0; });
        });
    }
    function isShaft(p, e) { var n = V.ends(e); return n.indexOf(p.intake) >= 0 || n.indexOf(p.exhaust) >= 0; }

    function bounds(p) {
        var xs = [], ys = [];
        for (var n in p.nodes) { xs.push(p.nodes[n][0]); ys.push(p.nodes[n][1]); }
        var x0 = Math.min.apply(null, xs) - 1.5, y0 = Math.min.apply(null, ys) - 1.3;
        return { x: x0, y: y0, w: Math.max.apply(null, xs) + 2.2 - x0, h: Math.max.apply(null, ys) + 1.6 - y0 };
    }

    // A control drawn across a drift at its middle, in that drift's own frame:
    // x runs along the drift, y across it. The letters (D, C, R) are drawn
    // upright by draw(), on top of these lines.
    function symbol(g, kind, mine, belt) {
        var c = mine ? 'vb-mine' : 'vb-ink', h = W / 2 + 0.08;
        function across(xs, w) { xs.forEach(function (x) { el('line', { x1: x, y1: -h, x2: x, y2: h, class: c + ' ' + w }, g); }); }
        if (kind === 'temp') across([0], 'vb-thick');
        // A mine door is a D set in a permanent stopping.
        if (kind === 'permanent' || kind === 'door' || kind === 'doorOpen') across([-0.1, 0.1], 'vb-thick');
        if (kind === 'seal') across([-0.16, 0, 0.16], 'vb-thick');
        // A check curtain that is down keeps its symbol; "down" is written beside it.
        if (kind === 'check' || kind === 'checkDown') across([0], 'vb-thin');
        // Permanent stopping, not intact: a slanted pair of lines from each rib, open in the middle.
        if (kind === 'blown') [-1, 1].forEach(function (k) {
            [-0.02, 0.1].forEach(function (x) {
                el('line', { x1: x + 0.12, y1: k * W / 2, x2: x - 0.14, y2: k * 0.09, class: c + ' vb-slant' }, g);
            });
        });
        if (kind === 'regulator' && belt) el('path', { d: 'M-0.3 -0.2 L-0.3 0.2 L0 0 Z M0.3 -0.2 L0.3 0.2 L0 0 Z', class: 'vb-crossf' }, g);
        else if (kind === 'regulator') across([-0.07, 0.07], 'vb-thin');
        if (kind === 'boxcheck') {
            across([-0.13, 0.13], 'vb-thin');
            el('circle', { cx: 0, cy: 0, r: 0.13, class: c + ' vb-thin' }, g);
        }
    }

    // A live person, standing at q.
    function person(svg, q, cls) {
        var g = el('g', { transform: 'translate(' + q[0] + ' ' + q[1] + ')', class: cls }, svg);
        el('circle', { cx: 0, cy: -0.2, r: 0.085 }, g);
        el('path', { d: 'M0 -0.115 V0.1 M-0.16 -0.1 L0 0 L0.16 -0.1 M-0.14 0.29 L0 0.1 L0.14 0.29' }, g);
    }

    function arrow(g, a, b, t, cls, size) {
        var m = mid(a, b, t), k = size;
        var head = el('g', { transform: 'translate(' + m[0] + ' ' + m[1] + ') rotate(' + angle(a, b) + ')', class: cls }, g);
        el('line', { x1: -0.42 * k, y1: 0, x2: 0.22 * k, y2: 0, class: 'vb-shaft' }, head);
        el('path', { d: 'M' + 0.42 * k + ' 0 L' + 0.08 * k + ' ' + (-0.2 * k) + ' L' + 0.08 * k + ' ' + 0.2 * k + 'Z', class: 'vb-head' }, head);
    }

    function unit(a, b) { var dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l]; }
    function add(a, v, k) { return [a[0] + v[0] * k, a[1] + v[1] * k]; }

    // Line brattice that works, as paths. Each dead end's curtain is fastened to
    // a pillar corner on the outby side of its mouth, runs across to the middle
    // of the dead end and on up it to near the face. The corner is the one that
    // splits the air arriving at the mouth from the air leaving it, so all of it
    // must go up one side of the curtain and back down the other: next to the
    // side opening (left or right of the dead end) that carries the most air.
    // Returns [{ e, path, from, to, back }]: back points across the drift to the
    // side the air comes back out on.
    // A curtain hung from a dead end's mouth is drawn fastened the same way even
    // while it has no air to work with (say a stopping below is still out).
    function curtains(p, s, placed) {
        var byMouth = {}, out = [], w = W / 2;
        Object.keys(s.brattice).forEach(function (e) { (byMouth[s.brattice[e]] = byMouth[s.brattice[e]] || []).push(e); });
        Object.keys(placed || {}).forEach(function (e) {
            var m = s.mouths[e];
            if (placed[e] !== 'brattice' || s.brattice[e] || m == null || V.ends(e).indexOf(m) < 0 || byMouth[m]) return;
            byMouth[m] = Object.keys(s.mouths).filter(function (f) { return s.mouths[f] === m; });
        });
        Object.keys(byMouth).forEach(function (m) {
            var list = byMouth[m], M = p.nodes[m];
            // Walk the dead end out from the mouth.
            var near = {}, seen = {}, queue = [m];
            seen[m] = 1;
            while (queue.length) {
                var x = queue.shift();
                list.forEach(function (e) {
                    var n = V.ends(e), i = n.indexOf(x);
                    if (i < 0 || seen[n[1 - i]]) return;
                    seen[n[1 - i]] = 1; near[e] = x; queue.push(n[1 - i]);
                });
            }
            var mouthEdge = list.filter(function (e) { return near[e] === m; })[0];
            if (!mouthEdge) return;
            var k = V.ends(mouthEdge), D = unit(M, p.nodes[k[0] === m ? k[1] : k[0]]), S = [-D[1], D[0]];
            // Air into the mouth (+) or out of it (-) through the openings on each side.
            var side = { 1: 0, '-1': 0 };
            p.edges.forEach(function (g) {
                var n = V.ends(g), i = n.indexOf(m);
                if (i < 0 || s.mouths[g] != null || !s.share[g]) return;
                var u = unit(M, p.nodes[n[1 - i]]), across = u[0] * S[0] + u[1] * S[1];
                if (Math.abs(across) < 0.7) return;
                var down = s.dir[g] > 0 ? n[1] : n[0];
                side[across > 0 ? 1 : -1] += (down === m ? 1 : -1) * s.share[g];
            });
            var sig = Math.abs(side[1]) >= Math.abs(side[-1]) ? 1 : -1;
            // Air leaving through the anchored side comes back down that side of the curtain.
            var hand = side[sig] < 0 ? sig : -sig;
            list.forEach(function (e) {
                if (near[e] == null) return;
                var n = V.ends(e), a = near[e], b = n[0] === a ? n[1] : n[0], A = p.nodes[a], B = p.nodes[b];
                var d = unit(A, B), back = [-d[1] * hand, d[0] * hand], anchor = [-d[1] * sig, d[0] * sig];
                var leaf = !list.some(function (f) { return near[f] === b; });
                var from = a === m ? add(A, d, w) : A, to = leaf ? add(B, d, -0.4) : B;
                // It runs up to a barricade, not through it.
                if (p.barricade && p.barricade.edge === e) to = add(barricadeAt(p), d, -0.35);
                var path = [from, to];
                if (a === m) path.unshift(add(add(A, anchor, w), d, -w));
                out.push({ e: e, path: path, from: from, to: to, back: back });
            });
        });
        return out;
    }

    // A barricade (p.barricade) stands part way along a drift, and the people are behind
    // it: { edge, at, person, wall }, all as shares of the way from the edge's first end.
    function barricadeAt(p, t) { var q = ends(p, p.barricade.edge); return mid(q[0], q[1], t == null ? p.barricade.at : t); }

    // Fill in the letters or numbers between the ones that have nodes.
    var GRID = /^[A-L]\d+$/;
    function between(at, toIndex, toName) {
        var known = Object.keys(at).map(toIndex).sort(function (a, b) { return a - b; });
        known.slice(1).forEach(function (b, k) {
            var a = known[k], pa = at[toName(a)], pb = at[toName(b)];
            for (var i = a + 1; i < b; i++) at[toName(i)] = pa + (pb - pa) * (i - a) / (b - a);
        });
    }
    // Draw the mine. placed: the trainee's controls. opts: { air: true, picked, live }.
    function draw(host, p, placed, opts) {
        opts = opts || {};
        placed = placed || {};
        var s = V.solve(p, placed), b = bounds(p);
        host.textContent = '';
        var svg = el('svg', { viewBox: [b.x, b.y, b.w, b.h].join(' '), class: 'vb-svg' + (opts.live ? ' is-live' : ''), role: 'img', 'aria-label': p.title ? 'Mine map: ' + p.title : 'Mine map' }, host);
        var unexplored = {}, hot = {}, smoky = {};
        (p.unexplored || []).forEach(function (e) { unexplored[e] = 1; });
        (p.hot || []).forEach(function (e) { hot[e] = 1; });
        // Smoke shown in the drift: trapped around a starved or sealed fire, or
        // pouring off a fire that air is still moving over.
        Object.keys(s.pocket).forEach(function (e) { smoky[e] = s.pocket[e] === 'sealed' ? 'sealed' : 'smoke'; });
        (p.fire || []).forEach(function (f) {
            if (s.fires[f] !== 'fed') return;
            p.edges.forEach(function (e) { if (V.ends(e).indexOf(f) >= 0 && s.dirty[e]) smoky[e] = 'smoke'; });
        });

        // Column letters and row numbers, so every opening and pillar has a name.
        var cols = {}, rows = {};
        Object.keys(p.nodes).forEach(function (n) {
            if (!GRID.test(n)) return;
            cols[n[0]] = p.nodes[n][0];
            rows[n.slice(1)] = p.nodes[n][1];
        });
        // Entries and crosscuts take every other letter and number; the pillars
        // and drifts between them take the rest, so each has a name of its own.
        between(cols, function (c) { return COLS.indexOf(c); }, function (i) { return COLS[i]; });
        between(rows, Number, String);
        var top = Math.min.apply(null, Object.keys(rows).map(function (r) { return rows[r]; }));
        var left = Math.min.apply(null, Object.keys(cols).map(function (c) { return cols[c]; }));
        Object.keys(cols).forEach(function (c) { el('text', { x: cols[c], y: b.y + 0.55, class: 'vb-grid' }, svg, c); });
        // At the map's left edge, so a dead end running west of the first entry stays clear of them.
        Object.keys(rows).forEach(function (r) { el('text', { x: Math.min(left - 1.05, b.x + 0.45), y: rows[r] + 0.17, class: 'vb-grid' }, svg, r); });

        // Drifts: a black outline under a light fill, so crossings join cleanly.
        var under = el('g', {}, svg), fill = el('g', {}, svg);
        p.edges.forEach(function (e) {
            var q = ends(p, e), d = { x1: q[0][0], y1: q[0][1], x2: q[1][0], y2: q[1][1] };
            el('line', Object.assign({ class: 'vb-wall', 'stroke-width': W + 0.14 }, d), under);
            var bad = (p.bad || {})[e] || smoky[e];
            el('line', Object.assign({ class: 'vb-floor' + (unexplored[e] ? ' is-unexplored' : '') + (hot[e] && !bad ? ' is-hot' : '') + (bad ? ' is-' + bad : ''), 'stroke-width': W }, d), fill);
        });
        // Labels for smoke, gas and the unexplored area.
        Object.keys(p.bad || {}).forEach(function (e) {
            var q = ends(p, e), m = mid(q[0], q[1]), flat = Math.abs(q[0][1] - q[1][1]) < 0.01;
            var word = p.bad[e] === 'gas' ? 'GAS' : 'SMOKE';
            var gas = p.bad[e] === 'gas', at = m;
            if (gas) {
                // The gas symbol, a circle in a box, sits in the drift clear of the arrows
                // and any curtain: at the closed end of a dead end, else near one end.
                var tip = V.ends(e).map(function (n) { return p.edges.filter(function (f) { return V.ends(f).indexOf(n) >= 0; }).length === 1; });
                at = mid(q[0], q[1], tip[0] ? 0 : tip[1] ? 1 : 0.08);
            }
            // The word goes beside it, in the pillar: below the top row, clear of the column letters.
            var tx = flat ? (gas && (tip[0] || tip[1]) ? at[0] : m[0]) : m[0] + 0.5, ty = flat ? m[1] + (m[1] - 0.48 < b.y + 0.9 ? 0.7 : -0.48) : at[1] + 0.12;
            el('text', { x: tx, y: ty, class: 'vb-tag is-' + p.bad[e], 'text-anchor': flat ? 'middle' : 'start' }, svg, word);
            if (!gas) return;
            el('rect', { x: at[0] - 0.17, y: at[1] - 0.17, width: 0.34, height: 0.34, class: 'vb-gasbox' }, svg);
            el('circle', { cx: at[0], cy: at[1], r: 0.11, class: 'vb-gasbox' }, svg);
        });
        // Smoke: a row of loops along the drift, over its whole extent.
        p.edges.forEach(function (e) {
            if ((p.bad || {})[e] !== 'smoke' && smoky[e] !== 'smoke') return;
            var q = ends(p, e), len = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]), n = Math.max(1, Math.round(len / 0.5));
            var g = el('g', { transform: 'translate(' + q[0] + ') rotate(' + angle(q[0], q[1]) + ')', class: 'vb-smoke' }, svg);
            el('line', { x1: 0, y1: 0.26, x2: len, y2: 0.26 }, g);
            for (var i = 0; i < n; i++) el('ellipse', { cx: (i + 0.5) * len / n, cy: 0.19, rx: 0.06, ry: 0.075 }, g);
        });
        if (p.unexplored && p.unexplored.length) {
            var ux = [], uy = [];
            p.unexplored.forEach(function (e) { ends(p, e).forEach(function (q) { ux.push(q[0]); uy.push(q[1]); }); });
            var far = Object.keys(p.nodes).some(function (n) { return p.nodes[n][0] > Math.max.apply(null, ux) + 0.01; });
            // Outside the map, on whichever side the unexplored area is.
            var lx = far ? Math.min.apply(null, ux) - 0.72 : Math.max.apply(null, ux) + 0.72, ly = (Math.min.apply(null, uy) + Math.max.apply(null, uy)) / 2;
            el('text', { x: lx, y: ly, class: 'vb-unexplored', transform: 'rotate(90 ' + lx + ' ' + ly + ')' }, svg, 'UNEXPLORED');
        }

        // Shafts and the main fan.
        [[p.intake, 'Intake shaft'], [p.exhaust, 'Exhaust shaft']].forEach(function (pair) {
            var q = p.nodes[pair[0]];
            el('circle', { cx: q[0], cy: q[1], r: 0.5, class: 'vb-shaftc' }, svg);
            el('text', { x: q[0], y: q[1] + 0.95, class: 'vb-label' }, svg, pair[1]);
        });
        var ex = p.nodes[p.exhaust];
        var fan = el('g', { transform: 'translate(' + (ex[0] + 0.95) + ' ' + ex[1] + ')' }, svg);
        el('rect', { x: -0.3, y: -0.3, width: 0.6, height: 0.6, class: 'vb-ink vb-thin vb-fan' }, fan);
        el('path', { d: 'M-0.3 -0.3 L0.3 0.3 M0.3 -0.3 L-0.3 0.3', class: 'vb-ink vb-thin' }, fan);
        el('text', { x: 0, y: -0.45, class: 'vb-small' }, fan, 'Main fan');

        // Belt conveyor: a heavy line along one rib of the belt entry, clear of the air arrows.
        (p.belt || []).forEach(function (e) {
            var q = ends(p, e), a = angle(q[0], q[1]) * Math.PI / 180, ox = -Math.sin(a) * 0.19, oy = Math.cos(a) * 0.19;
            if (ox > 0 || oy < 0) { ox = -ox; oy = -oy; }
            el('line', { x1: q[0][0] + ox, y1: q[0][1] + oy, x2: q[1][0] + ox, y2: q[1][1] + oy, class: 'vb-belt' }, svg);
        });
        if (p.belt && p.belt.length) {
            // The belthead and tailpiece: a short bar at each end.
            var met = {};
            p.belt.forEach(function (e) { V.ends(e).forEach(function (n) { met[n] = (met[n] || 0) + 1; }); });
            p.belt.forEach(function (e) {
                V.ends(e).forEach(function (n, i) {
                    if (met[n] > 1) return;
                    var q = ends(p, e), a = angle(q[0], q[1]) * Math.PI / 180, ox = -Math.sin(a) * 0.19, oy = Math.cos(a) * 0.19;
                    if (ox > 0 || oy < 0) { ox = -ox; oy = -oy; }
                    var x = q[i][0] + ox, y = q[i][1] + oy, dx = -Math.sin(a) * 0.11, dy = Math.cos(a) * 0.11;
                    el('line', { x1: x - dx, y1: y - dy, x2: x + dx, y2: y + dy, class: 'vb-belt' }, svg);
                });
            });
            var bq = ends(p, p.belt[0]), bm = mid(bq[0], bq[1]);
            el('text', { x: bm[0] + 0.42, y: bm[1] + 0.12, class: 'vb-tag is-belt', 'text-anchor': 'start' }, svg, 'BELT');
        }

        // Overcasts and undercasts (IG 7 Module 3 symbols), drawn along the airway that crosses.
        (p.crossings || []).forEach(function (x) {
            var q = p.nodes[x.at], along = 0;
            p.edges.forEach(function (e) { var n = V.ends(e), i = n.indexOf(x.over); if (i >= 0) along = angle(q, p.nodes[n[1 - i]]); });
            var g = el('g', { transform: 'translate(' + q[0] + ' ' + q[1] + ') rotate(' + along + ')', class: 'vb-cross' }, svg);
            if (x.kind === 'undercast') {
                el('circle', { cx: 0, cy: 0, r: 0.3, class: 'vb-crossf' }, g);
                el('path', { d: 'M-0.21 -0.21 L0.21 0.21 M0.21 -0.21 L-0.21 0.21', class: 'vb-ink vb-thin' }, g);
            } else {
                el('path', { d: 'M-0.52 -0.27 L-0.52 0.27 L0 0 Z M0.52 -0.27 L0.52 0.27 L0 0 Z', class: 'vb-crossf' }, g);
            }
            // The symbol stays the same; the condition is written beside it.
            if (x.kind === 'damaged') el('text', { x: q[0] + 0.42, y: q[1] - 0.48, class: 'vb-cond', 'text-anchor': 'start' }, svg, 'damaged');
        });

        // Line brattice: fastened to the pillar at the mouth and run up the dead end.
        var hung = curtains(p, s, placed), good = {};
        hung.forEach(function (h) {
            good[h.e] = 1;
            el('polyline', { points: h.path.map(function (pt) { return pt.join(','); }).join(' '), class: 'vb-brattice' }, svg);
        });
        Object.keys(placed).forEach(function (e) {
            if (placed[e] !== 'brattice' || good[e]) return;
            var q = ends(p, e), m = mid(q[0], q[1], 0.15), end = mid(q[0], q[1], 0.85);
            el('line', { x1: m[0], y1: m[1], x2: end[0], y2: end[1], class: 'vb-brattice is-bad' }, svg);
        });

        // Controls.
        var c = s.controls;
        Object.keys(c).forEach(function (e) {
            if (!c[e] || p.edges.indexOf(e) < 0) return;
            // A stopping behind a barricade stands farther back, to leave room for the people.
            var q = ends(p, e), m = p.barricade && p.barricade.edge === e ? barricadeAt(p, p.barricade.wall) : mid(q[0], q[1]);
            var mine = placed[e] && !V.TOGGLE[placed[e]];
            var flat = Math.abs(q[0][1] - q[1][1]) < 0.01, belt = beltReg(p, e, c, placed);
            // The belt regulator's R stands beside its triangles, clear of the air arrow on the other side.
            var at = belt ? (flat ? [m[0] + 0.09, m[1]] : [m[0], m[1] - 0.09]) : m;
            var g = el('g', { transform: 'translate(' + at[0] + ' ' + at[1] + ') rotate(' + angle(q[0], q[1]) + ')', class: 'vb-control' }, svg);
            symbol(g, c[e], mine, belt);
            // The letter sits on the symbol. Open, closed or down is written in the
            // pillar beside it: below a crosscut, left of an entry. Smoke, gas and
            // fire tags go on the other side.
            var letter = c[e] === 'regulator' ? 'R' : /^door/.test(c[e]) ? 'D' : /^check/.test(c[e]) ? 'C' : '';
            var word = { door: 'closed', doorOpen: 'open', checkDown: 'down' }[c[e]];
            if (letter) el('text', { x: m[0] + (belt && flat ? 0.59 : 0), y: m[1] + 0.02 - (belt && !flat ? 0.59 : 0), class: 'vb-r' + (mine ? ' is-mine' : '') + (letter === 'D' ? ' is-door' : '') }, svg, letter);
            // Air lock doors share one pillar: the left one's word goes below, the right one's above.
            var lock = word && flat && Math.abs(q[0][0] - q[1][0]) < 1.5, right = lock && GRID.test(V.ends(e)[q[0][0] > q[1][0] ? 0 : 1]);
            if (lock) el('text', { x: m[0] + (right ? 0.12 : -0.12), y: m[1] + (right ? -0.5 : 0.63), class: 'vb-cond', 'text-anchor': right ? 'end' : 'start' }, svg, word);
            else if (word) el('text', { x: m[0] - (flat ? 0 : 0.44), y: m[1] + (flat ? 0.63 : 0.1), class: 'vb-cond', 'text-anchor': flat ? 'middle' : 'end' }, svg, word);
        });

        // Markers.
        if (p.fab) {
            var f = p.nodes[p.fab];
            el('rect', { x: f[0] - 0.33, y: f[1] - 0.22, width: 0.66, height: 0.44, rx: 0.05, class: 'vb-fab' }, svg);
            el('text', { x: f[0], y: f[1] + 0.1, class: 'vb-fabt' }, svg, 'FAB');
        }
        (p.equipment || []).forEach(function (n) {
            var q = p.nodes[n], hit = V.nodeGas(p, s, n);
            el('rect', { x: q[0] - 0.33, y: q[1] - 0.22, width: 0.66, height: 0.44, rx: 0.05, class: 'vb-equip' + (hit ? ' is-hit' : '') }, svg);
            el('text', { x: q[0], y: q[1] + 0.1, class: 'vb-equipt' + (hit ? ' is-hit' : '') }, svg, 'BAT');
        });
        // Crews at work in a drift: a CREW tag near the far end of it, clear of the
        // control and the air arrow at its middle.
        (p.crews || []).forEach(function (e) {
            var q = ends(p, e), m = mid(q[0], q[1], 0.8), hit = s.dirty[e] || !s.air[e];
            el('rect', { x: m[0] - 0.36, y: m[1] - 0.2, width: 0.72, height: 0.4, rx: 0.05, class: 'vb-crew' + (hit ? ' is-hit' : '') }, svg);
            el('text', { x: m[0], y: m[1] + 0.09, class: 'vb-crewt' + (hit ? ' is-hit' : '') }, svg, 'CREW');
        });
        // Fires: a triangle at the exact spot, so it is clear which side a control is on.
        (p.fire || []).forEach(function (n) {
            var q = p.nodes[n], state = s.fires[n], flat = p.edges.some(function (e) {
                var k = V.ends(e), i = k.indexOf(n);
                return i >= 0 && Math.abs(p.nodes[k[1 - i]][1] - q[1]) < 0.01;
            });
            el('path', { d: 'M' + q[0] + ' ' + (q[1] - 0.3) + ' L' + (q[0] + 0.29) + ' ' + (q[1] + 0.2) + ' L' + (q[0] - 0.29) + ' ' + (q[1] + 0.2) + ' Z', class: 'vb-fire' + (state === 'sealed' ? ' is-sealed' : '') }, svg);
            el('text', { x: q[0] + (flat ? 0 : 0.45), y: q[1] + (flat ? -0.5 : 0.12), class: 'vb-tag is-fire', 'text-anchor': flat ? 'middle' : 'start' }, svg, state === 'sealed' ? 'SEALED' : 'FIRE');
        });
        (p.patients || []).forEach(function (n) {
            var q = p.nodes[n];
            person(svg, q, 'vb-patient' + (V.nodeDirty(p, s, n) ? ' is-hit' : ''));
        });

        // A barricade: one line across the drift with a B on it (coal rules p. 52), the person behind it.
        if (p.barricade) {
            var be = p.barricade.edge, bq2 = ends(p, be), at2 = barricadeAt(p), front = V.ends(be)[0], level = Math.abs(bq2[0][1] - bq2[1][1]) < 0.01;
            var bg = el('g', { transform: 'translate(' + at2[0] + ' ' + at2[1] + ') rotate(' + angle(bq2[0], bq2[1]) + ')' }, svg);
            symbol(bg, 'temp');
            el('text', { x: at2[0], y: at2[1] + 0.02, class: 'vb-r is-door' }, svg, 'B');
            person(svg, barricadeAt(p, p.barricade.person), 'vb-patient' + (V.nodeDirty(p, s, front) ? ' is-hit' : ''));
            el('text', level ? { x: (bq2[0][0] + bq2[1][0]) / 2, y: at2[1] - 0.42, class: 'vb-tag is-barricade is-small', 'text-anchor': 'middle' }
                : { x: at2[0] + 0.5, y: at2[1] + 0.12, class: 'vb-tag is-barricade', 'text-anchor': 'start' }, svg, 'BARRICADE');
        }

        // Air.
        if (opts.air !== false) {
            var airG = el('g', { class: 'vb-air' }, svg);
            p.edges.forEach(function (e) {
                if (!s.air[e] && !(s.moves[e] && s.dirty[e])) return;
                var q = ends(p, e), cls = s.dirty[e] ? 'vb-arrow is-dirty' : 'vb-arrow';
                // A leak through a damaged overcast has no length to draw along.
                if (Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1]) < 0.01) return;
                var size = 0.55 + Math.min(1, s.share[e]) * 0.5;
                if (s.brattice[e]) {
                    // In on the upwind side of the curtain, back out on the downwind side.
                    hung.forEach(function (h) {
                        if (h.e !== e) return;
                        var k = 0.17;
                        arrow(airG, add(h.from, h.back, -k), add(h.to, h.back, -k), 0.5, cls, 0.6);
                        arrow(airG, add(h.to, h.back, k), add(h.from, h.back, k), 0.5, cls, 0.6);
                    });
                    return;
                }
                var from = s.dir[e] > 0 ? q[0] : q[1], to = s.dir[e] > 0 ? q[1] : q[0];
                // Off center where a control sits, so the arrow does not cover it.
                var short = c[e] && Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1]) < 1.5;
                if (short) size = Math.min(size, 0.5);
                // Between the shaft and the first crosscut, clear of both the shaft and the fresh air base.
                if (isShaft(p, e)) size = 0.72;
                arrow(airG, from, to, isShaft(p, e) ? (V.ends(e).indexOf(p.intake) >= 0 ? 0.575 : 0.425) : short ? 0.1 : c[e] ? 0.22 : 0.5, cls, size);
            });
        }

        // Tap targets.
        var hits = [];
        if (opts.live) {
            var hitG = el('g', {}, svg);
            p.edges.forEach(function (e) {
                if (isShaft(p, e)) return;
                var q = ends(p, e), m1 = mid(q[0], q[1], 0.18), m2 = mid(q[0], q[1], 0.82);
                var h = el('line', { x1: m1[0], y1: m1[1], x2: m2[0], y2: m2[1], class: 'vb-hit' + (opts.picked === e ? ' is-on' : ''), 'stroke-width': W + 0.5, 'data-e': e, tabindex: 0, role: 'button', 'aria-label': label(p, e, c, placed) }, hitG);
                hits.push(h);
            });
        }
        return { svg: svg, state: s, hits: hits };
    }

    function name(p, n) { return (p.labels || {})[n] || n; }
    function label(p, e, c, placed) {
        var wall = COAL ? 'stopping' : 'bulkhead';
        var n = V.ends(e), what = { temp: 'temporary ' + wall, permanent: 'permanent ' + wall, blown: 'blown-out ' + wall, door: 'closed mine door', doorOpen: 'open mine door', regulator: 'regulator', seal: 'seal', check: 'check curtain, hung', checkDown: 'check curtain, down', boxcheck: 'box check', leak: 'damaged overcast, leaking' }[c[e]];
        if (placed[e] === 'brattice') what = V.names.brattice;
        if (beltReg(p, e, c, placed)) what = 'belt regulator';
        if (p.barricade && p.barricade.edge === e) what = 'barricade' + (what ? ' and ' + what : '');
        return WAY + ' ' + (V.spot(e) || name(p, n[0]) + ' to ' + name(p, n[1])) + (what ? ', ' + what : ', open');
    }

    function Board(host, p, opts) {
        opts = opts || {};
        var placed = {}, tool = 'temp', air = true, out = null;
        function paint() {
            out = draw(host, p, placed, { live: true, air: air });
            out.hits.forEach(function (h) {
                h.addEventListener('click', function () { tap(h.dataset.e); });
                h.addEventListener('keydown', function (ev) {
                    if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); tap(h.dataset.e); focus(h.dataset.e); }
                });
            });
            if (opts.onChange) opts.onChange(api);
        }
        function focus(e) { var n = host.querySelector('[data-e="' + e + '"]'); if (n) n.focus({ preventScroll: true }); }
        function say(t) { if (opts.onSay) opts.onSay(t); }
        function tap(e) {
            var doors = p.doors || {};
            if (doors[e]) {
                var now = placed[e] || doors[e];
                placed[e] = V.TOGGLE[now];
                if (placed[e] === doors[e]) delete placed[e];
                return paint();
            }
            if (placed[e]) { delete placed[e]; return paint(); }
            if ((p.fixed || {})[e] && p.fixed[e] !== 'blown') return say('There is already a ' + V.names[p.fixed[e]] + ' here.');
            if (p.barricade && p.barricade.edge === e) return say('There is already a barricade here.');
            if (tool === 'remove') return;
            if (!(p.tools || {})[tool]) return say('This problem does not give you any ' + (V.names[tool] || tool) + 's.');
            placed[e] = tool;
            paint();
        }
        var api = {
            get placed() { return placed; },
            set: function (o) { placed = Object.assign({}, o || {}); paint(); },
            tool: function (t) { tool = t; },
            showAir: function (on) { air = on; paint(); },
            used: function (kind) { return Object.keys(placed).filter(function (e) { return placed[e] === kind; }).length; },
            grade: function () { return V.grade(p, placed); },
            focus: focus
        };
        paint();
        return api;
    }
    V.names.permanent = 'permanent bulkhead';
    V.names.door = 'mine door';
    V.names.doorOpen = 'mine door';
    V.names.seal = 'seal';

    V.names.check = V.names.checkDown = 'check curtain';
    V.names.boxcheck = 'box check';
    V.names.leak = 'damaged overcast';

    // Switch the words and symbols to coal (IG 7 Module 3).
    function coal() {
        COAL = true;
        V.names.temp = 'temporary stopping';
        V.names.brattice = 'line curtain';   // the coal rules' word; brattice cloth is something else there
        V.names.permanent = 'permanent stopping';
    }

    window.VentBoard = { draw: draw, Board: Board, bounds: bounds, coal: coal };
})();
