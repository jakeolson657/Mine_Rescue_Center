/* Draws a ventilation worksheet mine and lets the trainee build controls.
 *
 * VentBoard.draw(host, problem, placed, opts) draws a still picture.
 * VentBoard.Board(host, problem, opts) is the worksheet board: tap a drift to
 * build the picked control there, tap it again to take it down, tap a door to
 * open or close it. Symbols follow IG 6 Module 3, Visual 1; after
 * VentBoard.coal() they follow IG 7 Module 3 (D for a door, check curtains,
 * box checks, belt conveyors) and use coal words.
 */
(function () {
    'use strict';
    var NS = 'http://www.w3.org/2000/svg', V = window.VentEngine;
    var W = 0.62;             // drift width, in grid units (2 units between crosscuts)
    var COLS = 'ABCDEFGH';
    var COAL = false, WAY = 'Drift';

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
    function isShaft(p, e) { var n = V.ends(e); return n.indexOf(p.intake) >= 0 || n.indexOf(p.exhaust) >= 0; }

    function bounds(p) {
        var xs = [], ys = [];
        for (var n in p.nodes) { xs.push(p.nodes[n][0]); ys.push(p.nodes[n][1]); }
        var x0 = Math.min.apply(null, xs) - 1.5, y0 = Math.min.apply(null, ys) - 1.3;
        return { x: x0, y: y0, w: Math.max.apply(null, xs) + 2.2 - x0, h: Math.max.apply(null, ys) + 1.6 - y0 };
    }

    // A control drawn across a drift at its middle, in that drift's own frame:
    // x runs along the drift, y across it.
    function symbol(g, kind, mine) {
        var c = mine ? 'vb-mine' : 'vb-ink', h = W / 2 + 0.08;
        if (kind === 'temp') el('line', { x1: 0, y1: -h, x2: 0, y2: h, class: c + ' vb-thick' }, g);
        if (kind === 'permanent' || kind === 'blown') {
            var cls = kind === 'blown' ? 'vb-blown' : c + ' vb-thick';
            el('line', { x1: -0.1, y1: -h, x2: -0.1, y2: h, class: cls }, g);
            el('line', { x1: 0.1, y1: -h, x2: 0.1, y2: h, class: cls }, g);
        }
        if (kind === 'seal') [-0.16, 0, 0.16].forEach(function (x) { el('line', { x1: x, y1: -h, x2: x, y2: h, class: c + ' vb-thick' }, g); });
        if (COAL && (kind === 'door' || kind === 'doorOpen')) {
            if (kind === 'door') el('line', { x1: 0, y1: -h, x2: 0, y2: h, class: c + ' vb-thick' }, g);
            else el('line', { x1: 0, y1: -h, x2: W * 0.9, y2: -h, class: c + ' vb-thick' }, g);
            return;
        }
        if (kind === 'check') el('line', { x1: 0, y1: -h, x2: 0, y2: h, class: c + ' vb-thin' }, g);
        if (kind === 'checkDown') el('line', { x1: -W * 0.4, y1: h - 0.06, x2: W * 0.4, y2: h - 0.06, class: c + ' vb-thin vb-dash' }, g);
        if (kind === 'boxcheck') {
            [-0.1, 0.1].forEach(function (x) {
                el('line', { x1: x, y1: -h, x2: x, y2: -0.13, class: c + ' vb-thick' }, g);
                el('line', { x1: x, y1: 0.13, x2: x, y2: h, class: c + ' vb-thick' }, g);
            });
            el('circle', { cx: 0, cy: 0, r: 0.1, class: c + ' vb-thin' }, g);
        }
        if (kind === 'door') {
            el('line', { x1: 0, y1: -h, x2: 0, y2: h, class: c + ' vb-thick' }, g);
            el('path', { d: 'M0 ' + (-W / 2) + ' A' + W / 2 + ' ' + W / 2 + ' 0 0 1 0 ' + W / 2, class: c + ' vb-thin' }, g);
        }
        if (kind === 'doorOpen') {
            el('line', { x1: 0, y1: -h, x2: W * 0.9, y2: -h, class: c + ' vb-thick' }, g);
            el('path', { d: 'M0 ' + (W / 2) + ' A' + W + ' ' + W + ' 0 0 1 ' + W * 0.9 + ' ' + (-h), class: c + ' vb-thin vb-dash' }, g);
        }
        if (kind === 'regulator') {
            el('line', { x1: 0, y1: -h, x2: 0, y2: -0.08, class: c + ' vb-thick' }, g);
            el('line', { x1: 0, y1: 0.08, x2: 0, y2: h, class: c + ' vb-thick' }, g);
        }
    }

    function arrow(g, a, b, t, cls, size) {
        var m = mid(a, b, t), k = size;
        var head = el('g', { transform: 'translate(' + m[0] + ' ' + m[1] + ') rotate(' + angle(a, b) + ')', class: cls }, g);
        el('line', { x1: -0.42 * k, y1: 0, x2: 0.22 * k, y2: 0, class: 'vb-shaft' }, head);
        el('path', { d: 'M' + 0.42 * k + ' 0 L' + 0.08 * k + ' ' + (-0.2 * k) + ' L' + 0.08 * k + ' ' + 0.2 * k + 'Z', class: 'vb-head' }, head);
    }

    // Draw the mine. placed: the trainee's controls. opts: { air: true, picked, live }.
    function draw(host, p, placed, opts) {
        opts = opts || {};
        placed = placed || {};
        var s = V.solve(p, placed), b = bounds(p);
        host.textContent = '';
        var svg = el('svg', { viewBox: [b.x, b.y, b.w, b.h].join(' '), class: 'vb-svg' + (opts.live ? ' is-live' : ''), role: 'img', 'aria-label': p.title ? 'Mine map: ' + p.title : 'Mine map' }, host);
        var unexplored = {}, fire = {}, hot = {};
        (p.unexplored || []).forEach(function (e) { unexplored[e] = 1; });
        (p.hot || []).forEach(function (e) { hot[e] = 1; });
        (p.fire || []).forEach(function (e) { fire[e] = 1; });

        // Column letters and row numbers, so problems can name a spot.
        var cols = {}, rows = {};
        Object.keys(p.nodes).forEach(function (n) {
            if (!/^[A-H]\d+$/.test(n)) return;
            cols[n[0]] = p.nodes[n][0];
            rows[n.slice(1)] = p.nodes[n][1];
        });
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
            var bad = (p.bad || {})[e];
            el('line', Object.assign({ class: 'vb-floor' + (unexplored[e] ? ' is-unexplored' : '') + (hot[e] && !bad ? ' is-hot' : '') + (bad ? ' is-' + bad : ''), 'stroke-width': W }, d), fill);
        });
        // Labels for smoke, gas, fire and the unexplored area.
        Object.keys(p.bad || {}).forEach(function (e) {
            var q = ends(p, e), m = mid(q[0], q[1]), flat = Math.abs(q[0][1] - q[1][1]) < 0.01;
            var word = fire[e] ? 'FIRE' : p.bad[e] === 'gas' ? 'GAS' : 'SMOKE';
            el('text', { x: m[0] + (flat ? 0 : 0.5), y: m[1] + (flat ? -0.48 : 0.12), class: 'vb-tag is-' + (fire[e] ? 'fire' : p.bad[e]), 'text-anchor': flat ? 'middle' : 'start' }, svg, word);
        });
        if (p.unexplored && p.unexplored.length) {
            var ux = [], uy = [];
            p.unexplored.forEach(function (e) { ends(p, e).forEach(function (q) { ux.push(q[0]); uy.push(q[1]); }); });
            var lx = Math.max.apply(null, ux) + 0.72, ly = (Math.min.apply(null, uy) + Math.max.apply(null, uy)) / 2;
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
            var bq = ends(p, p.belt[0]), bm = mid(bq[0], bq[1]);
            el('text', { x: bm[0] + 0.42, y: bm[1] + 0.12, class: 'vb-tag is-belt', 'text-anchor': 'start' }, svg, 'BELT');
        }

        // Line brattice: a dashed line down each dead end it ventilates.
        var hung = {};
        Object.keys(s.brattice).forEach(function (e) { hung[e] = 'ok'; });
        Object.keys(placed).forEach(function (e) { if (placed[e] === 'brattice' && !hung[e]) hung[e] = 'bad'; });
        Object.keys(hung).forEach(function (e) {
            var q = ends(p, e), ox = 0, oy = 0;
            var tip = s.mouths[e] === V.ends(e)[0] ? 1 : 0;
            var end = mid(q[1 - tip], q[tip], 0.88);
            el('line', { x1: q[1 - tip][0] + ox, y1: q[1 - tip][1] + oy, x2: end[0] + ox, y2: end[1] + oy, class: 'vb-brattice' + (hung[e] === 'bad' ? ' is-bad' : '') }, svg);
        });

        // Controls.
        var c = s.controls;
        Object.keys(c).forEach(function (e) {
            if (!c[e] || p.edges.indexOf(e) < 0) return;
            var q = ends(p, e), m = mid(q[0], q[1]);
            var mine = placed[e] && !V.TOGGLE[placed[e]];
            var g = el('g', { transform: 'translate(' + m[0] + ' ' + m[1] + ') rotate(' + angle(q[0], q[1]) + ')', class: 'vb-control' }, svg);
            symbol(g, c[e], mine);
            var letter = c[e] === 'regulator' ? 'R' : COAL && /^door/.test(c[e]) ? 'D' : /^check/.test(c[e]) ? 'C' : '';
            if (letter) el('text', { x: 0, y: 0, class: 'vb-r' + (mine ? ' is-mine' : '') + (letter !== 'R' ? ' is-small' : ''), transform: 'rotate(' + (-angle(q[0], q[1])) + ') translate(0.36 -0.36)' }, g, letter);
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
        (p.patients || []).forEach(function (n) {
            var q = p.nodes[n];
            el('circle', { cx: q[0], cy: q[1], r: 0.26, class: 'vb-patient' + (V.nodeDirty(p, s, n) ? ' is-hit' : '') }, svg);
            el('text', { x: q[0], y: q[1] + 0.1, class: 'vb-patientt' }, svg, 'S');
        });

        // Air.
        if (opts.air !== false) {
            var airG = el('g', { class: 'vb-air' }, svg);
            p.edges.forEach(function (e) {
                if (!s.air[e]) return;
                var q = ends(p, e), cls = s.dirty[e] ? 'vb-arrow is-dirty' : 'vb-arrow';
                var size = 0.55 + Math.min(1, s.share[e]) * 0.5;
                if (s.brattice[e]) {
                    var a = angle(q[0], q[1]) * Math.PI / 180, ox = -Math.sin(a) * 0.17, oy = Math.cos(a) * 0.17;
                    var tip = s.mouths[e] === V.ends(e)[0] ? 1 : 0, from = q[1 - tip], to = q[tip];
                    arrow(airG, [from[0] + ox, from[1] + oy], [to[0] + ox, to[1] + oy], 0.5, cls, 0.6);
                    arrow(airG, [to[0] - ox, to[1] - oy], [from[0] - ox, from[1] - oy], 0.5, cls, 0.6);
                    return;
                }
                var from = s.dir[e] > 0 ? q[0] : q[1], to = s.dir[e] > 0 ? q[1] : q[0];
                // Off center where a control sits, so the arrow does not cover it.
                arrow(airG, from, to, isShaft(p, e) ? 0.62 : c[e] ? 0.25 : 0.5, cls, size);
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
        var n = V.ends(e), what = { temp: 'temporary ' + wall, permanent: 'permanent ' + wall, blown: 'blown-out ' + wall, door: 'closed mine door', doorOpen: 'open mine door', regulator: 'regulator', seal: 'seal', check: 'check curtain, hung', checkDown: 'check curtain, down', boxcheck: 'box check' }[c[e]];
        if (placed[e] === 'brattice') what = 'line brattice';
        return WAY + ' ' + name(p, n[0]) + ' to ' + name(p, n[1]) + (what ? ', ' + what : ', open');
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

    // Switch the words and symbols to coal (IG 7 Module 3).
    function coal() {
        COAL = true;
        WAY = 'Airway';
        V.names.temp = 'temporary stopping';
        V.names.permanent = 'permanent stopping';
    }

    window.VentBoard = { draw: draw, Board: Board, bounds: bounds, coal: coal };
})();
