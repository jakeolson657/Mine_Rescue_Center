/* Timbering rules engine, used by the online worksheet, its printable version
   and the tutorial. Everything is in feet; y runs down the page.

   Rules come from "Roof or Ground Control", pages 26-32 of the 2026 M/NM rules:
   supports at most 5 ft apart, first support at most 1 ft from the unsafe area,
   safe ribs count as support, and a short section still needs one support on each
   end and one underneath. The team may only be where supports (or a safe rib)
   stand on both sides of it, so the grader looks for "cells":
     - two posts and a safe rib,
     - three posts in a triangle, or
     - four posts in a box,
   with every side 5 ft or less. A team crosses from cell to cell through a side
   that is at least MIN_GATE wide. */
(function (root) {
    var MAX = 5, FIRST = 1, MIN_GATE = 3, EPS = 0.01, HATCH = 1.2, REACH = 1, BESIDE = 5.5;

    function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }

    /* A distance to one decimal, never rounded down onto the 5 ft limit:
       anything over 5 ft reads at least 5.1, so "5" always means allowed.
       limit: the rule it is measured against (5 ft by default). */
    function ft(d, limit) {
        var r = Math.round(d * 10) / 10;
        limit = limit == null ? MAX : limit;
        return d > limit + 0.001 ? String(Math.max(r, Math.round((limit + 0.1) * 10) / 10)) : String(r);
    }
    function lerp(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
    function same(a, b) { return dist(a, b) < 0.01; }

    function nearest(p, a, b) {
        var dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
        var t = l ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l : 0;
        return lerp(a, b, Math.max(0, Math.min(1, t)));
    }

    function inPoly(p, poly) {
        var hit = false;
        for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
            var a = poly[i], b = poly[j];
            if ((a[1] > p[1]) !== (b[1] > p[1]) &&
                p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) hit = !hit;
        }
        return hit;
    }

    function edgeDist(p, poly) {
        var best = Infinity;
        for (var i = 0; i < poly.length; i++) {
            best = Math.min(best, dist(p, nearest(p, poly[i], poly[(i + 1) % poly.length])));
        }
        return best;
    }

    function polyDist(p, poly) { return inPoly(p, poly) ? 0 : edgeDist(p, poly); }

    function cross(o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }

    function convex(q) {
        var s = 0;
        for (var i = 0; i < 4; i++) {
            var c = cross(q[i], q[(i + 1) % 4], q[(i + 2) % 4]);
            if (Math.abs(c) < 0.2 || (s && c * s < 0)) return false;
            s = c;
        }
        return true;
    }

    /* Precompute what never changes while a problem is worked. */
    function prepare(problem) {
        if (problem._g) return problem._g;
        var g = { ribs: [], hatch: [], unsafe: problem.unsafe, pillars: problem.pillars || [] };
        var open = problem.open || [], edges = [];
        problem.outline.forEach(function (p, i) {
            if (open.indexOf(i) < 0) edges.push([p, problem.outline[(i + 1) % problem.outline.length]]);
        });
        g.pillars.forEach(function (pl) {
            pl.forEach(function (p, i) { edges.push([p, pl[(i + 1) % pl.length]]); });
        });
        g.walls = edges;
        g.inside = function (p) {
            return inPoly(p, problem.outline) && !g.pillars.some(function (pl) { return inPoly(p, pl); });
        };

        edges.forEach(function (e) {
            var len = dist(e[0], e[1]), cuts = [];
            (problem.unsafeRibs || []).forEach(function (r) {
                var a = [r[0], r[1]], b = [r[2], r[3]];
                if (dist(a, nearest(a, e[0], e[1])) > 0.05 || dist(b, nearest(b, e[0], e[1])) > 0.05) return;
                var ta = dist(e[0], a) / len, tb = dist(e[0], b) / len;
                cuts.push([Math.min(ta, tb), Math.max(ta, tb)]);
                var m = lerp(a, b, 0.5), n = [-(e[1][1] - e[0][1]) / len, (e[1][0] - e[0][0]) / len];
                if (!g.inside([m[0] + n[0] * 0.3, m[1] + n[1] * 0.3])) n = [-n[0], -n[1]];
                g.hatch.push([a, b, [b[0] + n[0] * HATCH, b[1] + n[1] * HATCH], [a[0] + n[0] * HATCH, a[1] + n[1] * HATCH]]);
            });
            cuts.sort(function (x, y) { return x[0] - y[0]; });
            var at = 0;
            cuts.concat([[1, 1]]).forEach(function (c) {
                if (c[0] - at > 0.001) g.ribs.push([lerp(e[0], e[1], at), lerp(e[0], e[1], c[0])]);
                at = Math.max(at, c[1]);
            });
        });

        // Is this rib point on an unsafe stretch? (The very end of one is still safe.)
        g.bad = function (f) {
            return (problem.unsafeRibs || []).some(function (r) {
                var a = [r[0], r[1]], b = [r[2], r[3]];
                return dist(f, nearest(f, a, b)) < 0.02 && dist(f, a) > 0.02 && dist(f, b) > 0.02;
            });
        };
        g.badBetween = function (a, b) {
            for (var t = 0.1; t < 1; t += 0.1) if (g.bad(lerp(a, b, t))) return true;
            return false;
        };
        g.inUnsafe = function (p) { return g.unsafe.some(function (u) { return inPoly(p, u); }); };
        g.unsafeDist = function (p) {
            return Math.min.apply(null, g.unsafe.map(function (u) { return polyDist(p, u); }));
        };
        g.deep = function (p) {
            return g.unsafe.some(function (u) { return inPoly(p, u) && edgeDist(p, u) > 0.12; });
        };
        // Does any of the line lie under unsafe roof?
        g.crosses = function (a, b) {
            for (var i = 0, n = Math.max(6, Math.ceil(dist(a, b) * 5)); i <= n; i++) {
                if (g.deep(lerp(a, b, i / n))) return true;
            }
            return false;
        };
        g.clear = function (a, b) {
            for (var i = 1, n = 12; i < n; i++) if (!g.inside(lerp(a, b, i / n))) return false;
            return true;
        };

        // Number the separate patches of safe ground.
        var xs = problem.outline.map(function (p) { return p[0]; }), ys = problem.outline.map(function (p) { return p[1]; });
        var x0 = Math.min.apply(null, xs), y0 = Math.min.apply(null, ys), S = 0.5;
        var W = Math.ceil((Math.max.apply(null, xs) - x0) / S), H = Math.ceil((Math.max.apply(null, ys) - y0) / S);
        var label = new Int16Array(W * H);
        function pt(i) { return [x0 + (i % W + 0.5) * S, y0 + (Math.floor(i / W) + 0.5) * S]; }
        for (var i = 0; i < W * H; i++) {
            var p = pt(i);
            label[i] = g.inside(p) && !g.inUnsafe(p) ? 0 : -1;
        }
        var next = 0;
        for (i = 0; i < W * H; i++) {
            if (label[i] !== 0) continue;
            next++;
            var stack = [i];
            label[i] = next;
            while (stack.length) {
                var c = stack.pop(), x = c % W;
                [x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1, c - W, c + W].forEach(function (k) {
                    if (k >= 0 && k < W * H && label[k] === 0) { label[k] = next; stack.push(k); }
                });
            }
        }
        g.patch = function (p) {
            var cx = Math.floor((p[0] - x0) / S), cy = Math.floor((p[1] - y0) / S), best = 0, bd = 9;
            for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) {
                var X = cx + dx, Y = cy + dy;
                if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
                var l = label[Y * W + X], d = l > 0 ? dist(p, pt(Y * W + X)) : 9;
                if (d < bd) { bd = d; best = l; }
            }
            return best;
        };
        g.start = g.patch(problem.start);
        Object.defineProperty(problem, '_g', { value: g, enumerable: false });
        return g;
    }

    // Safe-rib points that can act as a support for a post.
    function feet(g, p) {
        var out = [];
        // Measured straight across to the rib, so a post beside an unsafe rib
        // cannot reach along to the safe rib past its end.
        g.walls.forEach(function (w, i) {
            var f = nearest(p, w[0], w[1]), d = dist(p, f);
            if (d <= MAX + EPS && g.clear(p, f) && !g.bad(f)) out.push({ rib: i, at: f, d: d });
        });
        return out;
    }

    function body(pt) {
        var a = pt.dir * Math.PI / 180;
        return [[pt.x, pt.y], [pt.x + Math.cos(a) * 2.75, pt.y + Math.sin(a) * 2.75], [pt.x + Math.cos(a) * 5.5, pt.y + Math.sin(a) * 5.5]];
    }

    function grade(problem, posts) {
        var g = prepare(problem), res = { errors: [], notes: [], cells: [], bad: {}, goals: [] };
        var valid = posts.map(function (p, i) {
            if (!g.inside(p)) { res.bad[i] = 1; res.errors.push('Timber ' + (i + 1) + ' is not in the opening.'); return false; }
            if (g.hatch.some(function (h) { return inPoly(p, h); })) {
                res.bad[i] = 1; res.errors.push('Timber ' + (i + 1) + ' is set in the unsafe rib.'); return false;
            }
            return true;
        });
        var P = posts, n = P.length, near = [], F = [], out = [], gap = [];
        for (var i = 0; i < n; i++) {
            F[i] = valid[i] ? feet(g, P[i]) : [];
            out[i] = g.unsafeDist(P[i]) > 0.05;   // on the line is not clear of it
            gap[i] = g.unsafeDist(P[i]);
            near[i] = [];
            for (var j = 0; j < n; j++) {
                if (i !== j && valid[i] && valid[j]) {
                    var d = dist(P[i], P[j]);
                    // Two posts on safe ground with unsafe roof between them skip the support underneath.
                    if (d <= MAX + EPS && d > 0.4 && g.clear(P[i], P[j]) && !(out[i] && g.unsafeDist(P[j]) > 0.05 && g.crosses(P[i], P[j]))) near[i].push(j);
                }
            }
        }

        var cells = [];
        function addCell(poly, sides) {
            if (g.hatch.some(function (h) {
                for (var a = 0.15; a < 1; a += 0.14) for (var b = 0.25; b < 1; b += 0.25) {
                    if (inPoly(lerp(lerp(h[0], h[1], a), lerp(h[3], h[2], a), b), poly)) return true;
                }
                return false;
            })) return;
            if (g.pillars.some(function (pl) { return pl.some(function (v) { return inPoly(v, poly) && edgeDist(v, poly) > 0.05; }); })) return;
            cells.push({ poly: poly, all: sides, sides: sides.filter(function (s) { return dist(s.a, s.b) >= MIN_GATE - EPS; }) });
        }
        function postSide(a, b) { return { key: 'p' + Math.min(a, b) + '-' + Math.max(a, b), a: P[a], b: P[b], posts: [a, b] }; }
        function ribSide(a, f) { return { key: 'r' + a + '@' + f.at[0].toFixed(2) + ',' + f.at[1].toFixed(2), a: P[a], b: f.at, posts: [a], rib: f.rib }; }

        for (i = 0; i < n; i++) near[i].forEach(function (j) {
            if (j < i) return;
            F[i].forEach(function (f) {
                F[j].forEach(function (h) {
                    var r = g.walls[f.rib], q = g.walls[h.rib], corner = null;
                    if (g.badBetween(f.at, h.at)) return;
                    if (f.rib !== h.rib) {
                        [r[0], r[1]].forEach(function (v) { if (same(v, q[0]) || same(v, q[1])) corner = v; });
                        if (!corner) return;
                    }
                    // Both posts on the same side of the rib line, lines not crossed.
                    var m1 = [P[i][0] - f.at[0], P[i][1] - f.at[1]], m2 = [P[j][0] - h.at[0], P[j][1] - h.at[1]];
                    if (m1[0] * m2[0] + m1[1] * m2[1] <= 0 && !corner) return;
                    var poly = [P[i], P[j], h.at];
                    if (corner && !same(corner, h.at) && !same(corner, f.at)) poly.push(corner);
                    if (!same(f.at, h.at)) poly.push(f.at);
                    addCell(poly, [postSide(i, j), ribSide(i, f), ribSide(j, h)]);
                });
            });
        });
        for (var a = 0; a < n; a++) near[a].forEach(function (b) {
            if (b < a) return;
            near[b].forEach(function (c) {
                if (c < a || c === a) return;
                if (c > b && near[a].indexOf(c) >= 0 && Math.abs(cross(P[a], P[b], P[c])) >= 0.2) {
                    addCell([P[a], P[b], P[c]], [postSide(a, b), postSide(b, c), postSide(c, a)]);
                }
                near[c].forEach(function (d) {
                    if (d <= b || d === c || near[a].indexOf(d) < 0) return;
                    var q = [P[a], P[b], P[c], P[d]];
                    if (convex(q)) addCell(q, [postSide(a, b), postSide(b, c), postSide(c, d), postSide(d, a)]);
                });
            });
        });

        cells.forEach(function (c) {
            c.all.forEach(function (s) {
                s.safe = s.posts.every(function (k) { return out[k]; }) && !g.crosses(s.a, s.b);
                s.first = s.safe && s.posts.every(function (k) { return gap[k] <= FIRST + EPS; });
                s.patch = s.safe ? g.patch(lerp(s.a, s.b, 0.5)) : 0;
            });
        });
        // Walk it: safe ground -> entry side -> cells -> safe ground ...
        var patches = {}, seen = cells.map(function () { return false; }), moved = true, sawEntry = false, far = false, farPosts = {};
        patches[g.start] = true;
        while (moved) {
            moved = false;
            cells.forEach(function (c, k) {
                if (!seen[k]) {
                    var enter = c.sides.some(function (s) {
                        if (s.patch && patches[s.patch]) {
                            if (s.first) return true;
                            if (g.deep(s.a) || c.poly.some(g.deep)) { far = true; s.posts.forEach(function (q) { if (gap[q] > FIRST + EPS) farPosts[q] = gap[q]; }); }
                        }
                        return cells.some(function (o, m) {
                            return seen[m] && o.sides.some(function (t) { return t.key === s.key; });
                        });
                    });
                    if (enter) { seen[k] = true; moved = true; }
                }
                if (seen[k]) c.sides.forEach(function (s) {
                    if (s.patch && !patches[s.patch]) { patches[s.patch] = true; moved = true; }
                });
            });
        }
        res.cells = cells.filter(function (c, k) { return seen[k]; }).map(function (c) { return c.poly; });
        sawEntry = res.cells.length > 0;

        function covered(p, slack) {
            if (!g.inUnsafe(p) && patches[g.patch(p)]) return 0;
            var best = Infinity;
            res.cells.forEach(function (c) { best = Math.min(best, polyDist(p, c)); });
            return best <= slack + EPS ? 0 : best;
        }
        res.miss = 0;
        var shortOf = [];
        /* Figures 4 and 5: reaching the patient is not enough, the full layout
           has to be there. Both put two timbers under the unsafe roof next to
           the patient. For first aid, Figure 5 runs one row through to a safe
           location past both ends (three under the roof), and Figure 4 sets
           four pairs. pt.ends is how many ends of the unsafe roof a row can
           come out of (2 unless the problem says so): with none, four go under
           the roof. Returns what is missing, or ''. */
        function figures(pt, name) {
            var b = body(pt), u = [b[2][0] - b[0][0], b[2][1] - b[0][1]], used = {}, under = 0, outs = 0, low = 0, high = 0;
            var roof = g.unsafe.reduce(function (x, y) { return polyDist(b[0], y) < polyDist(b[0], x) ? y : x; });
            function along(p) { return (p[0] * u[0] + p[1] * u[1]) / 5.5; }
            var span = roof.map(along), from = Math.min.apply(null, span), to = Math.max.apply(null, span);
            cells.forEach(function (c, k) { if (seen[k]) c.all.forEach(function (s) { s.posts.forEach(function (q) { used[q] = 1; }); }); });
            Object.keys(used).forEach(function (q) {
                var p = P[q];
                if (g.deep(p)) {
                    if (dist(p, nearest(p, b[0], b[2])) <= BESIDE) under++;
                } else if (out[q] && polyDist(p, roof) <= FIRST + EPS) {
                    outs++;
                    if (along(p) < from) low = 1;
                    if (along(p) > to) high = 1;
                }
            });
            if (!pt.treat) {
                return under >= 2 ? '' : 'Figures 4 and 5 put at least two timbers under the unsafe roof next to the patient. For ' + name + ' you have ' + (under || 'none') + '.';
            }
            var ends = pt.ends == null ? 2 : pt.ends, need = ends ? 3 : 4;
            if ((under >= need && low + high >= ends) || (under >= 4 && outs >= 4)) return '';
            if (ends < 2) return 'First aid takes at least ' + (need === 3 ? 'three' : 'four') + ' timbers under the unsafe roof next to the patient. For ' + name + ' you have ' + (under || 'none') + '.';
            return 'First aid takes the full layout, with the green timbers. For ' + name + ', run one row under the unsafe roof and out to a safe location past both ends (Figure 5), or set four pairs (Figure 4).';
        }
        function feetShort(d) { return d < 0.95 ? String(Math.max(0.1, Math.round(d * 10) / 10)) : 'about ' + Math.round(d); }
        (problem.through || []).forEach(function (t) {
            var ok = !!patches[g.patch(t.at)];
            res.goals.push({ label: 'Travel through to ' + t.label, ok: ok });
            if (!ok) res.miss += 1 + covered(t.at, 0);
        });
        (problem.patients || []).forEach(function (pt, k) {
            var name = pt.label || 'the patient', b = body(pt), gapTo, ok, lacks;
            if (pt.treat) {
                var parts = b.map(function (q) { return covered(q, 0.05); });
                gapTo = parts.reduce(function (s, d) { return s + d; }, 0);
                ok = gapTo === 0;
                lacks = ok ? figures(pt, name) : '';
                res.goals.push({ label: 'Support the roof over ' + name + ' for first aid', ok: ok && !lacks });
                // Say which part is left out, when the green reaches the patient at all.
                if (!ok && parts.some(function (d) { return d === 0; })) {
                    var left = ['head', 'middle', 'feet'].filter(function (w, k) { return parts[k] > 0; });
                    var short = Math.max.apply(null, parts);
                    short = feetShort(short);
                    shortOf.push('The green area does not cover ' + name + "'s " + (left.length === 1 ? left[0] : left.join(' and ')) +
                        '. It stops ' + short + ' ft short, so the roof over ' + (left.length === 1 && left[0] === 'middle' ? 'it' : 'them') + ' is not supported yet.');
                }
            } else {
                gapTo = covered(b[0], REACH);
                ok = gapTo === 0;
                lacks = ok ? figures(pt, name) : '';
                res.goals.push({ label: 'Reach ' + name, ok: ok && !lacks });
                if (!ok && res.cells.length && gapTo < 60) {
                    shortOf.push('The green area does not reach ' + name + '. It has to come within 1 ft of the center of the head, and it is ' +
                        feetShort(gapTo - REACH) + ' ft short.');
                }
            }
            if (lacks) shortOf.push(lacks);
            if (!ok || lacks) res.miss += 1 + Math.min(gapTo, 60);
        });

        var done = res.goals.every(function (x) { return x.ok; }), narrow = n && !done ? tight() : [], cut = [];
        if (!done && n) {
            // Every problem is listed, not only the first one found.
            if (narrow.length) {
                res.errors = res.errors.concat(narrow);
            }
            if (!sawEntry && far) {
                Object.keys(farPosts).forEach(function (q) {
                    res.bad[q] = 1;
                    res.errors.push('Timber ' + (+q + 1) + ' is ' + ft(farPosts[q], FIRST) + ' ft from the unsafe roof. The first support can be no more than 1 ft away.');
                });
            } else if (!sawEntry && !narrow.length) {
                res.errors.push('There is no safe way in yet. Start with a support in a safe location, within 1 ft of the unsafe roof, and with a safe rib or a second timber no more than 5 ft away.');
            }
            for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) {
                var dd = dist(P[i], P[j]), mid = lerp(P[i], P[j], 0.5);
                if (!valid[i] || !valid[j]) continue;
                var corners = near[i].filter(function (k) { return near[j].indexOf(k) >= 0; }).length;   // a box's diagonal can be longer
                if (dd > MAX + EPS && dd <= 7 && corners < 2 && g.clear(P[i], P[j]) && !P.some(function (q, k) { return k !== i && k !== j && dist(q, mid) < dd / 2; })) {
                    res.notes.push('Timbers ' + (i + 1) + ' and ' + (j + 1) + ' are ' + ft(dd) + ' ft apart (5 ft is the most allowed).');
                } else if (dd <= MAX + EPS && out[i] && out[j] && g.crosses(P[i], P[j])) {
                    if (facing(P[i], P[j])) {
                        res.notes.push('Timbers ' + (i + 1) + ' and ' + (j + 1) + ' are on opposite ends with nothing between them. A short section still needs one timber under the unsafe roof.');
                    } else {
                        res.bad[i] = res.bad[j] = 1;
                        cut.push('The line between timbers ' + (i + 1) + ' and ' + (j + 1) + ' cuts across the corner of the unsafe roof. That corner of unsafe roof is left outside your timbers with nothing under it, so the team cannot pass between them.');
                    }
                }
            }
            var lost = (problem.through || []).some(function (t) { return !patches[g.patch(t.at)]; });
            // A timber on the edge only matters where the team has to step off.
            var pinch = lost || !(narrow.length || cut.length || shortOf.length) ? onEdge() : [];
            pinch = pinch.concat(touching());
            res.errors = res.errors.concat(cut, pinch);
            if (sawEntry) {
                res.errors = res.errors.concat(shortOf);
                if (!narrow.length && !cut.length && !pinch.length && (lost || !shortOf.length)) {
                    res.errors.push('The supported path (green) stops before it gets where the team needs to go.');
                }
            }
        }
        res.pass = done && !res.errors.length && n > 0;

        /* Gaps under 3 ft that the team would have had to squeeze through.
           Walk again letting the team through any gap: the narrow ones that
           walk needs are the reason it could not get there. */
        function tight() {
            var pat = {}, sn = cells.map(function () { return false; }), used = {}, list = [], moved = true;
            function use(s) {
                if (dist(s.a, s.b) < MIN_GATE - EPS && !used[s.key]) { used[s.key] = 1; list.push(s); }
            }
            pat[g.start] = true;
            while (moved) {
                moved = false;
                cells.forEach(function (c, k) {
                    if (!sn[k]) {
                        var by = null;
                        c.all.some(function (s) {
                            if ((s.patch && pat[s.patch] && s.first) || cells.some(function (o, m) {
                                return sn[m] && o.all.some(function (t) { return t.key === s.key; });
                            })) { by = s; return true; }
                            return false;
                        });
                        if (by) { sn[k] = true; moved = true; if (!seen[k]) use(by); }
                    }
                    if (sn[k]) c.all.forEach(function (s) {
                        if (s.patch && !pat[s.patch]) { pat[s.patch] = true; moved = true; if (!patches[s.patch]) use(s); }
                    });
                });
            }
            var more = (problem.through || []).some(function (t) { return pat[g.patch(t.at)] && !patches[g.patch(t.at)]; }) ||
                sn.some(function (v, k) { return v && !seen[k]; });
            if (!more) return [];
            list.forEach(function (x) { x.posts.forEach(function (q) { res.bad[q] = 1; }); });
            return list.map(function (s) {
                var w = Math.floor(dist(s.a, s.b) * 10 + 1e-6) / 10;
                if (s.posts.length === 2) {
                    return 'Timbers ' + (s.posts[0] + 1) + ' and ' + (s.posts[1] + 1) + ' are only ' + w + ' ft apart. The team needs at least 3 ft to pass between them.';
                }
                var r = g.walls[s.rib], spot = same(s.b, r[0]) || same(s.b, r[1]) ? 'corner' : 'rib';
                return 'Timber ' + (s.posts[0] + 1) + ' is only ' + w + ' ft from the ' + spot + '. The team needs at least 3 ft to get past it.';
            });
        }
        /* A timber in the green area that stands right on the edge of the
           unsafe roof: it is not on safe ground, so the team cannot step off
           the supported area beside it. */
        function onEdge() {
            var msgs = [], told = {};
            cells.forEach(function (c, k) {
                if (!seen[k]) return;
                c.all.forEach(function (s) {
                    s.posts.forEach(function (q) {
                        if (told[q] || gap[q] > 0.05 || g.deep(P[q])) return;
                        told[q] = 1;
                        res.bad[q] = 1;
                        msgs.push('Timber ' + (q + 1) + ' is right on the edge of the unsafe roof, not in a safe location past it. Set it just past the edge so the team can step off the supported area there.');
                    });
                });
            });
            return msgs;
        }
        /* A supported area the team never reaches that meets a reached one
           only at a timber: the team would have to step past that timber
           under roof that nothing holds up. */
        function touching() {
            var msgs = [], told = {};
            function postsOf(c) { var o = {}; c.all.forEach(function (s) { s.posts.forEach(function (q) { o[q] = 1; }); }); return o; }
            cells.forEach(function (c, k) {
                if (seen[k]) return;
                // Areas that share a side too narrow to walk through are tight()'s to explain.
                var kind = narrow.length ? 'all' : 'sides', mine = postsOf(c), keys = c[kind].map(function (s) { return s.key; });
                if (cells.some(function (o, m) { return seen[m] && o[kind].some(function (t) { return keys.indexOf(t.key) >= 0; }); })) return;
                cells.forEach(function (o, m) {
                    if (!seen[m] || o[kind].some(function (t) { return keys.indexOf(t.key) >= 0; })) return;
                    Object.keys(postsOf(o)).forEach(function (q) {
                        if (!mine[q] || told[q]) return;
                        told[q] = 1;
                        res.bad[q] = 1;
                        var ribs = function (x) { return x.all.filter(function (s) { return s.rib != null; }).map(function (s) { return s.rib; }); };
                        var switched = ribs(c).length && ribs(o).length && !ribs(c).some(function (r) { return ribs(o).indexOf(r) >= 0; });
                        msgs.push('The green area stops at timber ' + (+q + 1) + '. The next supported area only touches it at that timber, so the team would have to step past it under unsupported roof. The two areas need to share a whole side' +
                            (switched ? ': to switch from one rib to the other, set two timbers with safe rib on both sides of them.' : '.'));
                    });
                });
            });
            return msgs;
        }
        // Two timbers on opposite edges of the unsafe area, not around one of its corners.
        function facing(a, b) {
            function edge(p) {
                var best = null, bd = Infinity;
                g.unsafe.forEach(function (u) {
                    u.forEach(function (v, k) {
                        var w = u[(k + 1) % u.length], d = dist(p, nearest(p, v, w));
                        if (d < bd) { bd = d; best = [w[0] - v[0], w[1] - v[1]]; }
                    });
                });
                return best;
            }
            var e = edge(a), h = edge(b);
            return Math.abs(e[0] * h[1] - e[1] * h[0]) / (Math.hypot(e[0], e[1]) * Math.hypot(h[0], h[1])) < 0.5;
        }
        res.count = n;
        return res;
    }

    root.Timber = {
        MAX: MAX, HATCH: HATCH, dist: dist, ft: ft, nearest: nearest, prepare: prepare, feet: feet, body: body, grade: grade, inPoly: inPoly
    };
})(typeof window !== 'undefined' ? window : globalThis);
