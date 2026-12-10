/* Draws timbering problems, and runs the drag-and-drop board on top of them. */
(function () {
    var NS = 'http://www.w3.org/2000/svg', uid = 0, LIFT = 44, GRAB = 24;   // pixels

    function el(name, attrs, parent, text) {
        var n = document.createElementNS(NS, name);
        for (var k in attrs) n.setAttribute(k, attrs[k]);
        if (text != null) n.textContent = text;
        if (parent) parent.appendChild(n);
        return n;
    }
    function pts(p) { return p.map(function (q) { return q.join(','); }).join(' '); }
    function feet(n) { return Timber.ft(n) + ' ft'; }

    function arrow(parent, a, b, cls) {
        var len = Timber.dist(a, b), ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len, h = 1.1, w = 0.85;
        el('path', {
            d: 'M' + a.join(' ') + 'L' + b.join(' ') +
               'M' + (b[0] - ux * h - uy * w) + ' ' + (b[1] - uy * h + ux * w) + 'L' + b.join(' ') +
               'L' + (b[0] - ux * h + uy * w) + ' ' + (b[1] - uy * h - ux * w),
            class: cls
        }, parent);
    }

    // Middle of all the unsafe roof, to tell which way a goal lies.
    function centre(polys) {
        var xs = [], ys = [];
        polys.forEach(function (u) { u.forEach(function (q) { xs.push(q[0]); ys.push(q[1]); }); });
        return [(Math.min.apply(null, xs) + Math.max.apply(null, xs)) / 2, (Math.min.apply(null, ys) + Math.max.apply(null, ys)) / 2];
    }

    // Which side of a vertical dimension line its text sits on: away from the middle.
    function textSide(p, d) {
        var xs = p.outline.map(function (q) { return q[0]; });
        return d[0] < (Math.min.apply(null, xs) + Math.max.apply(null, xs)) / 2 ? -1 : 1;
    }

    function bounds(p) {
        var xs = [], ys = [];
        p.outline.forEach(function (q) { xs.push(q[0]); ys.push(q[1]); });
        (p.dims || []).forEach(function (d) {
            xs.push(d[0], d[2]);
            ys.push(d[1], d[3]);
            if (d[0] === d[2]) xs.push(d[0] + textSide(p, d) * 4.4);   // room for the text
        });
        var bd = bottomDim(p);
        if (bd) ys.push(bd[1] + 1.6);   // its text sits under the line
        var x = Math.min.apply(null, xs), y = Math.min.apply(null, ys);
        return { x: x - 0.6, y: y - 1.8, w: Math.max.apply(null, xs) - x + 1.2, h: Math.max.apply(null, ys) - y + 2.4 };
    }

    // A width drawn across the bottom of the drift, inside it: its text goes
    // under the line, so the start arrow can stand just above it. (A width
    // drawn below the drift's end, as in the tutorial, is left alone.)
    function bottomDim(p) {
        var low = Math.max.apply(null, p.outline.map(function (q) { return q[1]; }));
        return (p.dims || []).filter(function (d) { return d[1] === d[3] && d[1] >= low - 2 && d[1] < low; })[0];
    }

    function dim(g, p, d) {
        var a = [d[0], d[1]], b = [d[2], d[3]], len = Timber.dist(a, b);
        el('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: 'tb-dim' }, g);
        [[a, b], [b, a]].forEach(function (e) {
            var ux = (e[1][0] - e[0][0]) / len, uy = (e[1][1] - e[0][1]) / len, s = e[0];
            el('polygon', {
                points: pts([s, [s[0] + ux * 0.8 - uy * 0.35, s[1] + uy * 0.8 + ux * 0.35], [s[0] + ux * 0.8 + uy * 0.35, s[1] + uy * 0.8 - ux * 0.35]]),
                class: 'tb-dimhead'
            }, g);
        });
        var mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
        if (d[1] === d[3]) {
            el('text', { x: mx, y: d === bottomDim(p) ? my + 1.45 : my - 0.4, class: 'tb-dimtext', 'text-anchor': 'middle' }, g, feet(len));
        } else {
            var side = textSide(p, d);
            el('text', { x: mx + side * 0.5, y: my + 0.45, class: 'tb-dimtext', 'text-anchor': side < 0 ? 'end' : 'start' }, g, feet(len));
        }
    }

    /* Build the svg. opts: pxPerFt (screen) or inches (print, 1 inch = 10 ft). */
    function draw(problem, opts) {
        opts = opts || {};
        var b = bounds(problem), id = 'tb' + (++uid), G = Timber.prepare(problem);
        var svg = el('svg', { viewBox: [b.x, b.y, b.w, b.h].join(' '), class: 'tb-svg', role: 'img', 'aria-label': problem.title || 'Timbering diagram' });
        svg.style.width = opts.inches ? (b.w * 0.1) + 'in' : (b.w * (opts.pxPerFt || 14)) + 'px';
        var defs = el('defs', {}, svg);
        var h = el('pattern', { id: id + 'h', width: 0.5, height: 0.5, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(-45)' }, defs);
        el('line', { x1: 0, y1: 0, x2: 0, y2: 0.5, stroke: '#e0241b', 'stroke-width': 0.3 }, h);
        var gr = el('pattern', { id: id + 'g', width: 1, height: 1, patternUnits: 'userSpaceOnUse' }, defs);
        el('path', { d: 'M1 0H0V1', fill: 'none', stroke: '#c9ced6', 'stroke-width': 0.06 }, gr);

        el('polygon', { points: pts(problem.outline), fill: '#fff' }, svg);
        problem.unsafe.forEach(function (u) { el('polygon', { points: pts(u), fill: '#fdeceb' }, svg); });
        el('polygon', { points: pts(problem.outline), fill: 'url(#' + id + 'g)' }, svg);
        var layer = { cells: el('g', {}, svg) };
        problem.unsafe.forEach(function (u) { el('polygon', { points: pts(u), class: 'tb-unsafe' }, svg); });
        G.hatch.forEach(function (q) { el('polygon', { points: pts(q), fill: 'url(#' + id + 'h)', class: 'tb-hatch' }, svg); });
        G.walls.forEach(function (w) { el('line', { x1: w[0][0], y1: w[0][1], x2: w[1][0], y2: w[1][1], class: 'tb-wall' }, svg); });

        (problem.patients || []).forEach(function (p) {
            var g = el('g', { class: 'tb-person', transform: 'translate(' + p.x + ' ' + p.y + ') rotate(' + (p.dir - 90) + ')' }, svg);
            el('circle', { cx: 0, cy: 0, r: 0.8, fill: '#fff' }, g);
            el('path', { d: 'M0 .8V3.2M-1 1.7H1M0 3.2L-1 5.4M0 3.2L1 5.4' }, g);
            if (p.label) el('text', { x: p.x, y: p.y + 0.4, class: 'tb-plabel', 'text-anchor': 'middle' }, svg, p.label.replace(/^patient /i, ''));
        });

        // Direction of travel: where the team starts, and where it has to get to.
        // Both arrows are the same length and keep clear of the measurements
        // and the unsafe roof.
        var ARROW = 3.4, CLEAR = 1.1, s = problem.start, bd = bottomDim(problem);
        var foot = bd ? [(bd[0] + bd[2]) / 2, bd[1] - 0.6] : s;   // centred across the drift
        var roof = Math.max.apply(null, [].concat.apply([], problem.unsafe).map(function (q) { return q[1]; }));
        arrow(svg, foot, [foot[0], foot[1] - Math.max(2, Math.min(ARROW, foot[1] - roof - CLEAR))], 'tb-travel');
        var mid = centre(problem.unsafe);
        (problem.through || []).forEach(function (t) {
            var dx = t.at[0] - mid[0], dy = t.at[1] - mid[1], u = Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)];
            var tip = t.at.slice(), k = u[0] ? 0 : 1;
            // Stop short of a measurement line that crosses its path.
            (problem.dims || []).forEach(function (d) {
                var across = u[0] ? d[0] === d[2] : d[1] === d[3];
                if (!across) return;
                var c = d[k], lo = Math.min(d[1 - k], d[3 - k]), hi = Math.max(d[1 - k], d[3 - k]), ahead = (c - tip[k]) * u[k];
                if (t.at[1 - k] >= lo && t.at[1 - k] <= hi && ahead > -ARROW && ahead < 1.4) tip[k] = c - u[k] * 1.4;
            });
            arrow(svg, [tip[0] - u[0] * ARROW, tip[1] - u[1] * ARROW], tip, 'tb-goal');
        });
        (problem.dims || []).forEach(function (d) { dim(svg, problem, d); });
        layer.links = el('g', {}, svg);
        layer.posts = el('g', {}, svg);
        return { svg: svg, layer: layer, g: G };
    }

    function post(parent, p, i, cls) {
        var g = el('g', { class: 'tb-post ' + (cls || ''), transform: 'translate(' + p[0] + ' ' + p[1] + ')', 'data-i': i }, parent);
        el('circle', { r: 1.5, fill: 'transparent', stroke: 'none' }, g);
        el('circle', { r: 0.72, class: 'tb-dot' }, g);
        el('text', { y: 0.33, 'text-anchor': 'middle' }, g, i + 1);
        return g;
    }

    function cells(layer, list) {
        layer.textContent = '';
        list.forEach(function (c) { el('polygon', { points: pts(c), class: 'tb-cell' }, layer); });
    }

    /* A fixed picture. opts.cells shades the supported area. */
    function still(host, problem, posts, opts) {
        opts = opts || {};
        var d = draw(problem, opts);
        posts.forEach(function (p, i) { post(d.layer.posts, p, i, opts.green && opts.green.indexOf(i) >= 0 ? 'is-extra' : ''); });
        if (opts.cells) cells(d.layer.cells, Timber.grade(problem, posts).cells);
        host.appendChild(d.svg);
    }

    /* Lines from one timber to everything near it, with the distance written on. */
    function links(layer, g, posts, i) {
        layer.textContent = '';
        if (i == null || !posts[i]) return;
        var p = posts[i];
        el('circle', { cx: p[0], cy: p[1], r: 5, class: 'tb-reach' }, layer);
        function line(q, d) {
            var ok = d <= 5.01 ? 'ok' : 'far';
            el('line', { x1: p[0], y1: p[1], x2: q[0], y2: q[1], class: 'tb-link ' + ok }, layer);
            el('text', { x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2 + 0.35, class: 'tb-linktext ' + ok, 'text-anchor': 'middle' }, layer, feet(d));
        }
        // Only measure to a neighbour: skip anything with another timber
        // closer to both ends of the line (it would be measured through it).
        function screened(q, d) {
            return posts.some(function (o, k) {
                return k !== i && Timber.dist(o, q) > 0.05 && Timber.dist(p, o) < d - 0.05 && Timber.dist(o, q) < d - 0.05;
            });
        }
        posts.forEach(function (q, k) {
            var d = Timber.dist(p, q);
            if (k !== i && d <= 7 && !screened(q, d)) line(q, d);
        });
        Timber.feet(g, p).filter(function (f, k, all) {
            return all.findIndex(function (o) { return Timber.dist(o.at, f.at) < 0.05; }) === k && !screened(f.at, f.d);
        }).forEach(function (f) { line(f.at, f.d); });
    }

    /* The playable board. opts.onChange(board) runs after every change. */
    function Board(host, problem, opts) {
        var d = draw(problem, opts), svg = d.svg, posts = [], sel = null, drag = null, shown = null, self = {};
        host.textContent = '';
        host.appendChild(svg);
        svg.classList.add('is-live');
        svg.setAttribute('role', 'group');

        // With a finger, the timber is held above the fingertip so it can be seen.
        function lift(e) { return e.pointerType === 'touch' ? LIFT : 0; }
        function raw(x, y) {
            var q = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM().inverse());
            return [q.x, q.y];
        }
        function at(e) {
            return raw(e.clientX, e.clientY - lift(e)).map(function (v) { return Math.round(v * 2) / 2; });
        }
        function onMap(e) {
            var q = raw(e.clientX, e.clientY - lift(e)), b = svg.viewBox.baseVal;
            return q[0] > b.x && q[0] < b.x + b.width && q[1] > b.y && q[1] < b.y + b.height;
        }
        function nearest(x, y, touch) {
            var q = raw(x, y), best = -1, r = touch ? Math.max(1.5, GRAB / svg.getScreenCTM().a) : 1.5;
            posts.forEach(function (p, i) {
                var dd = Timber.dist(p, q);
                if (dd <= r) { r = dd; best = i; }
            });
            return best;
        }
        function paint() {
            d.layer.posts.textContent = '';
            posts.forEach(function (p, i) {
                var n = post(d.layer.posts, p, i, (i === sel ? 'is-sel ' : '') + (shown && shown.bad[i] ? 'is-bad' : ''));
                n.setAttribute('tabindex', '0');
                n.setAttribute('role', 'button');
                n.setAttribute('aria-label', 'Timber ' + (i + 1) + ' at ' + p[0] + ', ' + p[1] + ' feet. Arrow keys move it. Delete removes it.');
            });
            cells(d.layer.cells, shown ? shown.cells : []);
            links(d.layer.links, d.g, posts, sel);
            if (opts.onPaint) opts.onPaint(self);
        }
        function changed() { shown = null; paint(); if (opts.onChange) opts.onChange(self); }
        function focusSel() {
            var n = d.layer.posts.querySelector('[data-i="' + sel + '"]');
            if (n) n.focus({ preventScroll: true });
        }
        function move(i, p) { if (posts[i][0] !== p[0] || posts[i][1] !== p[1]) { posts[i] = p; changed(); } }

        self.posts = posts;
        self.picked = function () { return sel != null; };
        self.nudge = function (dx, dy) {
            if (sel != null) move(sel, [posts[sel][0] + dx, posts[sel][1] + dy]);
        };
        self.left = function () { return problem.budget - posts.length; };
        self.set = function (list) {
            posts.length = 0;
            list.forEach(function (p) { posts.push(p.slice()); });
            sel = null;
            changed();
        };
        self.check = function () { shown = Timber.grade(problem, posts); sel = null; paint(); return shown; };
        self.remove = function () {
            if (sel == null) sel = posts.length - 1;
            if (sel < 0) { sel = null; return; }
            posts.splice(sel, 1);
            sel = null;
            changed();
        };
        self.addAtStart = function () {
            if (self.left() <= 0) return;
            var p = [Math.round(problem.start[0] * 2) / 2, Math.round((problem.start[1] - 3) * 2) / 2];
            while (posts.some(function (q) { return Timber.dist(p, q) < 1; })) p[0] += 1;
            posts.push(p);
            sel = posts.length - 1;
            changed();
            focusSel();
        };
        // Drag a fresh timber out of the tray; called on the tray's pointerdown.
        self.fromTray = function (e) {
            if (self.left() <= 0 || e.button > 0) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);   // the timber under a finger is about to be redrawn
            var ghost = document.createElement('div'), idx = null, moved = false;
            ghost.className = 'tb-ghost';
            ghost.style.display = 'none';
            document.body.appendChild(ghost);
            function track(ev) {
                if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 6) return;
                moved = true;
                ghost.style.display = '';
                ghost.style.left = ev.clientX + 'px';
                ghost.style.top = (ev.clientY - lift(ev)) + 'px';
                if (onMap(ev)) {
                    ghost.style.display = 'none';
                    if (idx == null) { posts.push(at(ev)); idx = sel = posts.length - 1; changed(); } else move(idx, at(ev));
                } else if (idx != null) {
                    posts.splice(idx, 1);
                    idx = sel = null;
                    ghost.style.display = '';
                    changed();
                }
            }
            function end(ev) {
                if (!moved && ev.type === 'pointerup') self.addAtStart();   // a tap
                ghost.remove();
                window.removeEventListener('pointermove', track);
                window.removeEventListener('pointerup', end);
                window.removeEventListener('pointercancel', end);
            }
            window.addEventListener('pointermove', track);
            window.addEventListener('pointerup', end);
            window.addEventListener('pointercancel', end);
        };
        svg.addEventListener('pointerdown', function (e) {
            if (e.button > 0) return;
            if (opts.onTouch) opts.onTouch();
            var i = nearest(e.clientX, e.clientY, e.pointerType === 'touch');
            if (i < 0) { if (sel != null) { sel = null; paint(); } return; }
            e.preventDefault();
            sel = i;
            drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
            svg.setPointerCapture(e.pointerId);
            // No repaint yet: removing the element under a finger ends the touch.
        });
        svg.addEventListener('pointermove', function (e) {
            if (!drag || e.pointerId !== drag.id) return;
            if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
            drag.moved = true;
            move(sel, at(e));
        });
        svg.addEventListener('pointerup', function (e) {
            if (!drag || e.pointerId !== drag.id) return;
            var off = drag.moved && !onMap(e);
            drag = null;
            if (off) self.remove(); else { paint(); focusSel(); }
        });
        // Keep the page still while a finger is on a timber.
        svg.addEventListener('touchstart', function (e) {
            var t = e.changedTouches[0];
            if (e.cancelable && nearest(t.clientX, t.clientY, true) >= 0) e.preventDefault();
        }, { passive: false });
        svg.addEventListener('pointercancel', function () { drag = null; });
        svg.addEventListener('keydown', function (e) {
            var n = e.target.closest('.tb-post');
            if (!n) return;
            sel = +n.getAttribute('data-i');
            var k = { ArrowLeft: [-0.5, 0], ArrowRight: [0.5, 0], ArrowUp: [0, -0.5], ArrowDown: [0, 0.5] }[e.key];
            if (k) {
                e.preventDefault();
                move(sel, [posts[sel][0] + k[0], posts[sel][1] + k[1]]);
                focusSel();
            } else if (e.key === 'Delete' || e.key === 'Backspace') {
                e.preventDefault();
                self.remove();
            }
        });
        changed();
        return self;
    }

    window.TimberBoard = { still: still, Board: Board, bounds: bounds };
})();
