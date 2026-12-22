/* Build pages/ventilation_data.json, the Ventilation Worksheet problems,
 * or with "coal", pages/ventilation_coal_data.json (problems in coal_maps.js).
 *
 *     node vent_pipeline/build_worksheet.js [coal] [show]
 *
 * Without Node, open any page that loads ventilation/engine.js (and, for
 * coal, coal_maps.js), run this file in the console, and save the text it
 * returns (window.VENT_WORKSHEET) as pages/ventilation_data.json.
 *
 * Every map problem is checked with the same engine the page uses: the stored
 * solution must pass, the untouched map must not, and no answer with fewer
 * controls may pass (so `min` is the true minimum).
 *
 * Mines are grids: columns A, B, C... run west to east and rows 1, 2, 3...
 * count crosscuts from the shafts toward the face, so row 1 is outby, by the
 * shafts, and the highest row is the face. Node "B3" is column B, row 3. A
 * drift is named by its two nodes, west or outby end first: "B3-C3", "B2-B3".
 *
 * A fire sits at one spot in a drift (fireIn), splitting it into two named
 * halves, "A3-F" and "F-B3". Where airways cross, an overcast or undercast
 * (cross) gives the airway that crosses its own node, "C3o", at the same spot.
 */
var NODE = typeof module !== 'undefined' && typeof require === 'function';
var V = NODE ? require('../pages/static/pages/ventilation/engine.js') : window.VentEngine;
var mode = NODE ? process.argv.slice(2).join(' ') : window.VENT_MODE || '';
var COAL = /coal/.test(mode);
var log = [];
function say() { var t = [].join.call(arguments, " "); log.push(t); if (NODE) console.log(t); }

var COLS = 'ABCDEFGH';
function col(n) { return COLS.indexOf(n[0]); }
function row(n) { return +n.slice(1); }

// A panel of `cols` entries and `rows` rows, every drift open.
// Intake shaft "IN" under the first entry, exhaust shaft "EX" (main fan) under the last.
function panel(cols, rows, opts) {
    opts = opts || {};
    var nodes = {}, edges = [];
    // Row 1 is drawn at the bottom, by the shafts; the face row is at the top.
    for (var c = 0; c < cols; c++) for (var r = 1; r <= rows; r++) nodes[COLS[c] + r] = [c * 2, (rows - r) * 2];
    for (c = 0; c < cols; c++) for (r = 1; r <= rows; r++) {
        if (c < cols - 1) edges.push(COLS[c] + r + '-' + COLS[c + 1] + r);
        if (r < rows) edges.push(COLS[c] + r + '-' + COLS[c] + (r + 1));
    }
    var inAt = opts.intakeAt || 'A1', exAt = opts.exhaustAt || COLS[cols - 1] + '1';
    nodes.IN = [nodes[inAt][0], nodes[inAt][1] + 1.6];
    nodes.EX = [nodes[exAt][0], nodes[exAt][1] + 1.6];
    edges.push(inAt + '-IN', exAt + '-EX');
    return { nodes: nodes, edges: edges, intake: 'IN', exhaust: 'EX' };
}
function drop(p, list) { p.edges = p.edges.filter(function (e) { return list.indexOf(e) < 0; }); return p; }
function addNode(p, name, xy, to) { p.nodes[name] = xy; p.edges.push(to + '-' + name); return p; }
function bulkheads(list) { var o = {}; list.forEach(function (e) { o[e] = 'permanent'; }); return o; }
// A fire at one spot in drift "X-Y", a share t of the way from X; its halves are X-name and name-Y.
function fireIn(p, edge, name, t) {
    var n = edge.split('-'), a = p.nodes[n[0]], b = p.nodes[n[1]];
    t = t == null ? 0.5 : t;
    p.nodes[name] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    p.edges = p.edges.filter(function (e) { return e !== edge; }).concat([n[0] + '-' + name, name + '-' + n[1]]);
    p.fire = (p.fire || []).concat([name]);
    p.labels = p.labels || {};
    p.labels[name] = 'the fire';
    return p;
}
// An overcast or undercast at node `at`: the airway running `way` ('h' east-west
// or 'v' north-south) crosses on its own node, at + 'o'.
function cross(p, at, way, kind) {
    var o = at + 'o', q = p.nodes[at];
    p.nodes[o] = q.slice();
    p.edges = p.edges.map(function (e) {
        var n = e.split('-'), i = n.indexOf(at);
        if (i < 0) return e;
        var other = p.nodes[n[1 - i]], flat = Math.abs(other[1] - q[1]) < 0.01;
        if ((way === 'h') !== flat) return e;
        n[i] = o;
        return n.join('-');
    });
    p.crossings = (p.crossings || []).concat([{ at: at, over: o, kind: kind || 'overcast' }]);
    p.labels = p.labels || {};
    p.labels[o] = at + ' (' + (kind || 'overcast') + ')';
    p.labels[at] = p.labels[at] || at;
    return p;
}
function merge() { var o = {}; [].forEach.call(arguments, function (a) { for (var k in a) o[k] = a[k]; }); return o; }

// Returns on both sides: A and D are returns, B and C intakes. The intake shaft
// is under B1 and the exhaust shaft under D1, so the A return crosses over (or
// under) the B and C entries at B1 and C1 to reach it.
function splitPanel(rows, kind) {
    var p = panel(4, rows, { intakeAt: 'B1', exhaustAt: 'D1' }), side = [];
    cross(p, 'B1', 'h', kind);
    cross(p, 'C1', 'h', kind);
    for (var r = 2; r < rows; r++) side.push('A' + r + '-B' + r, 'C' + r + '-D' + r);
    p.fixed = bulkheads(side);
    return p;
}

var maps = [], SEARCH = 'search';
function problem(p) { p.kind = 'map'; maps.push(p); return p; }

function mnmMaps() {
// ---------------------------------------------------------------- Easy

problem(merge(panel(4, 5), {
    level: 'Easy', title: 'Door left open',
    text: 'Restore air to the face.',
    fixed: bulkheads(['B4-C4', 'B3-C3', 'B1-C1']), doors: { 'B2-C2': 'doorOpen' },
    fab: 'A1', tools: {},
    goals: [{ type: 'reach', edges: ['B5-C5'], label: 'Fresh air across the face crosscut (B5 to C5)' }],
    solution: { 'B2-C2': 'door' },
    note: 'Mine doors are hung so air pressure pushes them shut, but always close a door after you pass through it.'
}));

problem(merge(panel(4, 5), {
    level: 'Easy', title: 'Blown-out bulkhead',
    text: 'Restore air to the face.',
    fixed: merge(bulkheads(['B4-C4', 'B2-C2', 'B1-C1']), { 'B3-C3': 'blown' }),
    fab: 'A1', tools: { temp: 2 },
    goals: [{ type: 'reach', edges: ['B5-C5'], label: 'Fresh air across the face crosscut (B5 to C5)' }],
    solution: { 'B3-C3': 'temp' },
    note: 'A temporary bulkhead between B3 and C3, where the permanent one was blown out, puts the air back on its old course: up the A and B entries, across the face from B5 to C5, and down the C and D entries to the exhaust shaft.'
}));

var over = splitPanel(5);
problem(merge(over, {
    level: 'Easy', title: 'Exhaust over the intake',
    text: 'Restore air to the face.',
    fixed: merge(over.fixed, { 'A3-B3': 'blown' }),
    fab: 'B2', tools: { temp: 2 },
    goals: [{ type: 'reach', edges: ['A5-B5'], share: 0.3, label: 'Fresh air across the face to the A entry (B5 to A5)' }],
    solution: { 'A3-B3': 'temp' },
    note: 'A temporary bulkhead between A3 and B3 closes the short circuit, so the intake air goes on up the B entry to B5 and across the face to A5. An overcast is a sealed bridge: the exhaust air coming down the A entry passes over the intake at B1 and C1 without mixing with it.'
}));

var dead = addNode(panel(4, 5), 'B6', [2, -2], 'B5');
problem(merge(dead, {
    level: 'Easy', title: 'Gas in a dead end',
    text: 'Flush out the gas.',
    fixed: bulkheads(['B4-C4', 'B3-C3', 'B2-C2', 'B1-C1']),
    bad: { 'B5-B6': 'gas' }, fab: 'A1', tools: { brattice: 1 },
    goals: [{ type: 'flush', edges: ['B5-B6'], label: 'Air moving through the gas in the dead end (B5 to B6)' }],
    solution: { 'B5-B6': 'brattice' },
    note: 'Hang line brattice from the mouth of the drift at B5 up to near the face at B6. Air crossing the face crosscut from A5 goes up one side of it, through the gas, and comes back down the other side and on toward C5 and the exhaust.'
}));

var stope = addNode(panel(4, 5), 'W3', [-2, 4], 'A3');
problem(merge(stope, {
    level: 'Easy', title: 'Survivor up a dead end',
    text: 'Get fresh air to the survivor.',
    fixed: bulkheads(['B4-C4', 'B3-C3', 'B2-C2', 'B1-C1']),
    labels: { W3: 'the end of the dead end west of A3' },
    patients: ['W3'], fab: 'A1', tools: { brattice: 1, temp: 1 },
    goals: [{ type: 'reach', nodes: ['W3'], label: 'Fresh air moving past the survivor (west of A3)' }],
    solution: { 'A3-W3': 'brattice' },
    note: 'Line brattice hung from the mouth at A3 carries fresh air all the way to the survivor at the far end and back out. The intake air moving up the A entry past A3 is what feeds it.'
}));

// ---------------------------------------------------------------- Medium

var overFire = fireIn(splitPanel(5), 'A1-B1o', 'F');
problem(merge(overFire, {
    level: 'Medium', title: 'Fire by the overcast',
    text: 'Seal the fire and keep fresh air on the face.',
    fab: 'B2', tools: { temp: 2 },
    goals: [
        { type: 'seal', fires: ['F'], label: 'Every way to the fire closed' },
        { type: 'reach', edges: ['C5-D5'], share: 0.3, label: 'Fresh air across the face to the D entry (C5 to D5)' }
    ],
    solution: { 'A1-F': 'temp', 'F-B1o': 'temp' },
    note: 'Out of control, a fire has to have every way to it sealed or regulated (page 25). This one has two: from A1, where the air comes from, and from the overcast at B1. A temporary bulkhead on each side seals it. With only the A1 side closed, the overcast side is still open. With only the overcast side closed, the fire is still fed from A1 and its smoke rolls back into the A entry.'
}));

var xcFire = fireIn(panel(4, 5), 'A4-B4', 'F');
problem(merge(xcFire, {
    level: 'Medium', title: 'Fire in a crosscut',
    text: 'Seal the fire and keep fresh air on the face.',
    fixed: bulkheads(['B4-C4', 'B3-C3', 'B2-C2', 'B1-C1']),
    fab: 'A1', tools: { temp: 2 },
    goals: [
        { type: 'seal', fires: ['F'], label: 'Every way to the fire closed' },
        { type: 'reach', edges: ['B5-C5'], label: 'Fresh air across the face crosscut (B5 to C5)' }
    ],
    solution: { 'A4-F': 'temp', 'F-B4': 'temp' },
    note: 'Out of control, a fire has to have every way to it sealed or regulated (page 25). This one has two: from A4, where the air comes from, and from B4. A temporary bulkhead on each side seals it, and the smoke that was going up the B entry to the face clears. With only the B4 side closed, the fire is still fed from A4 and its smoke rolls back into the A entry.'
}));

var unexp = panel(5, 5);
problem(merge(unexp, {
    level: 'Medium', title: 'Leave the unexplored area alone',
    text: 'Restore air to the face without changing the air into the unexplored area.',
    fixed: merge(bulkheads(['C4-D4', 'C2-D2', 'C1-D1']), { 'C3-D3': 'blown' }),
    unexplored: ['D5-E5', 'E4-E5', 'D4-E4', 'E3-E4', 'D3-E3', 'E2-E3', 'D2-E2', 'E1-E2', 'D1-E1'],
    fab: 'A1', tools: { temp: 2 },
    goals: [{ type: 'reach', edges: ['C5-D5'], label: 'Most of the air across the face to the D entry (C5 to D5)' }],
    solution: { 'C3-D3': 'temp' },
    note: 'A temporary bulkhead between C3 and D3, where the blown one was, sends the air on up to the face and across from C5 to D5. Building in the D entry or in any crosscut from D into the E entry would change the air going into the unexplored area.'
}));

problem(merge(panel(4, 5), {
    level: 'Medium', title: 'Smoke in the return',
    text: 'Clear the smoke.',
    fixed: bulkheads(['B4-C4', 'B3-C3', 'B2-C2', 'B1-C1']),
    bad: { 'C3-D3': 'smoke' }, fab: 'A1', tools: { temp: 2 },
    goals: [{ type: 'flush', edges: ['C3-D3'], share: 0.5, label: 'At least half the air through the smoke (C3 to D3)' }],
    solution: { 'C5-D5': 'temp', 'C2-C3': 'temp' },
    note: 'Many pairs work. Here a temporary bulkhead closes the face crosscut between C5 and D5, so all the air comes down the C entry, and a second closes the C entry between C2 and C3, below the smoke. The air coming down C then has to cross from C3 to D3, through the smoke, to reach the D entry and the exhaust shaft.'
}));

// The Metal and Nonmetal rules (pp. 21, 24, 25): an airtight structure with smoke in
// front of it is not opened until the smoke is cleared, with all of the air.
var door = addNode(addNode(panel(4, 5), 'W3', [-2, 4], 'A3'), 'V3', [-4, 4], 'W3');
problem(merge(door, {
    level: 'Medium', title: 'Smoke in front of a closed door',
    text: 'Clear the smoke in front of the door.',
    fixed: bulkheads(['B4-C4', 'B3-C3', 'B2-C2', 'B1-C1']), doors: { 'W3-V3': 'door' },
    labels: { W3: 'the door west of A3', V3: 'the area behind the door' },
    bad: { 'A3-W3': 'smoke' }, fab: 'A1', tools: { brattice: 1, temp: 2 },
    goals: [{ type: 'flush', edges: ['A3-W3'], share: 0.495, label: 'All of the air going past the door (A3 to W3)' }],
    solution: { 'A3-W3': 'brattice', 'B2-B3': 'temp' },
    note: 'Leave the door shut. The rules treat an airtight structure with smoke in front of it like a barricade: clear the smoke before it is opened (pages 21 and 24). Clearing it takes all of the air (page 25), so close the B entry between B2 and B3. Everything then goes up the A entry past A3, and the line brattice from A3 carries it to the door and back. Closing B between B3 and B4 works too.'
}));

var scoop = addNode(panel(4, 5), 'W3', [-2, 4], 'A3');
problem(merge(scoop, {
    level: 'Medium', title: 'Battery scoop at the face',
    text: 'Flush out the gas without carrying it to the scoop.',
    fixed: bulkheads(['B4-C4', 'B3-C3', 'B2-C2', 'B1-C1']),
    labels: { W3: 'the end of the dead end west of A3' },
    bad: { 'A3-W3': 'gas' }, equipment: ['A5'], fab: 'A1', tools: { brattice: 1, temp: 2 },
    goals: [{ type: 'flush', edges: ['A3-W3'], label: 'Air moving through the gas in the dead end west of A3' }],
    solution: { 'A3-W3': 'brattice', 'A5-B5': 'temp' },
    note: 'Brattice at A3 alone sends the gas up the A entry and past the scoop at A5. A temporary bulkhead between A5 and B5 leaves no air moving at A5, so the gas crosses to the B entry at A4 to B4 and goes up B to the face instead. One between A4 and A5 works too.'
}));

// ---------------------------------------------------------------- Hard

var reg = panel(4, 5);
problem(merge(reg, {
    level: 'Hard', title: 'Share the air',
    text: 'Ventilate both crews.',
    fixed: bulkheads(['B4-C4', 'B2-C2', 'B1-C1']),
    crews: ['B3-C3', 'B5-C5'], fab: 'A1', tools: { regulator: 1, temp: 1 },
    goals: [
        { type: 'reach', edges: ['B3-C3'], share: 0, label: 'Some fresh air for the crew in the crosscut B3 to C3' },
        { type: 'reach', edges: ['B5-C5'], share: 0.6, label: 'Most of the air for the face crew (B5 to C5)' }
    ],
    solution: { 'B3-C3': 'regulator' },
    note: 'Put the regulator in the crosscut between B3 and C3, where the crew is. A regulator is an adjustable opening: it lets a little air through for that crew and sends the rest on up the B entry to the face crew between B5 and C5.'
}));

problem(merge(panel(5, 5), {
    level: 'Hard', title: 'Survivor below the smoke',
    text: 'Keep the smoke moving out and away from the survivor.',
    fixed: bulkheads(['B4-C4', 'B3-C3', 'B2-C2', 'B1-C1']),
    bad: { 'C5-D5': 'smoke' }, patients: ['D3'], fab: 'A1', tools: { temp: 2 },
    goals: [
        { type: 'reach', nodes: ['D3'], label: 'Air with no smoke moving past the survivor (D3)' },
        { type: 'flush', edges: ['C5-D5'], share: 0.3, label: 'Plenty of air still moving through the smoke' }
    ],
    solution: { 'D4-D5': 'temp' },
    note: 'A temporary bulkhead in the D entry between D4 and D5, right below the smoke, stops the smoky air coming down D. The smoke goes across to the E entry and out to the exhaust shaft, and the survivor at D3 gets clean air from the C entry. One between D3 and D4 looks as good, but a little smoky air then crosses back from E3 to D3 and onto the survivor.'
}));

var two = addNode(panel(4, 5), 'D6', [6, -2], 'D5');
problem(merge(two, {
    level: 'Hard', title: 'Dead end in the return',
    text: 'Flush out the gas.',
    fixed: merge(bulkheads(['B3-C3', 'B2-C2', 'B1-C1']), { 'B4-C4': 'blown' }),
    bad: { 'D5-D6': 'gas' }, fab: 'A1', tools: { temp: 1, brattice: 1 },
    goals: [{ type: 'flush', edges: ['D5-D6'], label: 'Air moving through the gas in the dead end (D5 to D6)' }],
    solution: { 'B4-C4': 'temp', 'D5-D6': 'brattice' },
    note: 'Brattice needs air moving past its mouth. First build a temporary bulkhead between B4 and C4 to fix the short circuit, so the air goes on to the face and across from C5 to D5. Then hang the brattice from D5 up to D6.'
}));

problem(merge(panel(4, 5), {
    level: 'Hard', title: 'Methane and a battery locomotive',
    text: 'Sweep the methane from the face without carrying it to the locomotive.',
    fixed: merge(bulkheads(['B4-C4', 'B2-C2', 'B1-C1']), { 'B3-C3': 'blown' }),
    bad: { 'B5-C5': 'gas' }, equipment: ['D5'], fab: 'A1', tools: { temp: 3 },
    goals: [{ type: 'flush', edges: ['B5-C5'], share: 0.5, label: 'At least half the air through the methane at the face (B5 to C5)' }],
    solution: { 'B3-C3': 'temp', 'C5-D5': 'temp' },
    note: 'Rebuilding the bulkhead between B3 and C3 sweeps the methane, but on across the face to the locomotive at D5. Closing the face crosscut from C5 to D5 leaves no air moving past the locomotive, so the methane goes down the C entry instead. Closing the D entry between D4 and D5 works too.'
}));

var gasFire = fireIn(addNode(panel(4, 5), 'D6', [6, -2], 'D5'), 'C3-D3', 'F');
problem(merge(gasFire, {
    level: 'Hard', title: 'Methane in a dead end, fire in the return',
    text: 'Flush out the methane without carrying it over the fire.',
    fixed: bulkheads(['B4-C4', 'B3-C3', 'B2-C2', 'B1-C1']),
    bad: { 'D5-D6': 'gas' }, fab: 'A1', tools: { temp: 2, brattice: 1 },
    goals: [
        { type: 'flush', edges: ['D5-D6'], label: 'Air moving through the methane in the dead end (D5 to D6)' },
        { type: 'seal', fires: ['F'], label: 'Every way to the fire closed (C3 to D3)' }
    ],
    solution: { 'D5-D6': 'brattice', 'C3-F': 'temp', 'F-D3': 'temp' },
    note: 'Hung alone, the brattice from D5 to D6 sends the methane down the D entry, and some of it crosses at row 3, over the fire. The air crosses from C3 to D3, so close the C3 side of the fire to keep the methane off it, and the D3 side too, because every way to an out-of-control fire must be sealed or regulated (page 25). Never move explosive gas over a fire.'
}));

// ---------------------------------------------------------------- Challenge

// The unexplored A entry carries fresh intake air, so no right answer sends smoke through it.
problem(merge(panel(5, 6, { intakeAt: 'B1' }), {
    level: 'Challenge', title: 'Smoke, survivors, unexplored',
    text: 'Clear the smoke without it reaching the survivor or changing the air into the unexplored area.',
    fixed: bulkheads(['A2-B2', 'A3-B3', 'A4-B4', 'A5-B5', 'C4-D4', 'C3-D3', 'C2-D2', 'C1-D1']),
    unexplored: ['A1-A2', 'A2-A3', 'A3-A4', 'A4-A5', 'A5-A6', 'A1-B1', 'A6-B6'],
    bad: { 'B5-C5': 'smoke' }, fab: 'B1', patients: ['C3'], tools: { temp: 3 },
    goals: [
        { type: 'flush', edges: ['B5-C5'], share: 0.99, label: 'All of the air through the smoke (B5 to C5)' },
        { type: 'clean', nodes: ['C3'], label: 'No smoke at the survivor (C3)' }
    ],
    solution: { 'C4-C5': 'temp', 'B6-C6': 'temp' },
    note: 'Closing the C entry between C4 and C5 turns its air back to the B entry and keeps the smoke away from the survivor at C3. Closing the face crosscut between B6 and C6 turns the air coming out of the unexplored area down to B5. All of the air then crosses the smoke from B5 to C5 and carries it out the D and E entries to the exhaust. The A entry keeps the same fresh air it had, so nothing changes in the unexplored area and no smoke goes through it.'
}));

var sealFire = fireIn(panel(4, 5), 'B3-B4', 'F');
problem(merge(sealFire, {
    level: 'Challenge', title: 'Seal the fire',
    text: 'Seal the fire and keep fresh air on the face.',
    fixed: bulkheads(['B4-C4', 'B3-C3', 'B2-C2', 'B1-C1']),
    hot: ['B3-F', 'F-B4'], fab: 'A1', tools: { temp: 4 },
    goals: [
        { type: 'seal', fires: ['F'], label: 'The fire area sealed (no open way into it)' },
        { type: 'reach', edges: ['B5-C5'], label: 'Fresh air across the face crosscut (B5 to C5)' }
    ],
    solution: { 'A3-B3': 'temp', 'B2-B3': 'temp', 'A4-B4': 'temp', 'B4-B5': 'temp' },
    note: 'The hot area means you cannot build right beside the fire, so seal it from the corners around it: every open way into B3 and B4. IG 6 says to keep air moving over the fire while you work, so close the last intake opening and the last exhaust opening at the same time (page 5-22). Once sealed, the fire goes out for want of oxygen, and the intake air reaches the face up the A entry.'
}));

problem(merge(panel(4, 5), {
    level: 'Challenge', title: 'Three crews, one blown bulkhead',
    text: 'Ventilate all three crews.',
    fixed: merge(bulkheads(['B1-C1']), { 'B2-C2': 'blown' }),
    crews: ['B3-C3', 'B4-C4', 'B5-C5'], fab: 'A1', tools: { regulator: 2, temp: 2 },
    goals: [
        { type: 'reach', edges: ['B4-C4'], share: 0, label: 'Some fresh air for the crew in the crosscut B4 to C4' },
        { type: 'reach', edges: ['B3-C3'], share: 0, label: 'Some fresh air for the crew in the crosscut B3 to C3' },
        { type: 'reach', edges: ['B5-C5'], share: 0.5, label: 'At least half the air for the face crew (B5 to C5)' }
    ],
    solution: { 'B2-C2': 'temp', 'B3-C3': 'regulator', 'B4-C4': 'regulator' },
    note: 'Build a temporary bulkhead between B2 and C2 first, where the blown one was, so the air goes on up the B entry. Then put a regulator in each crew\'s crosscut, between B3 and C3 and between B4 and C4. Each passes a little air for its crew and sends the rest on to the face crew between B5 and C5.'
}));

var contest = fireIn(addNode(panel(4, 6), 'W5', [-2, 2], 'A5'), 'C5-D5', 'F');
problem(merge(contest, {
    level: 'Challenge', title: 'Methane, a scoop, a fire and a blown bulkhead',
    text: 'Flush out the methane and restore air to the face, without carrying methane to the scoop or over the fire.',
    fixed: merge(bulkheads(['B5-C5', 'B4-C4', 'B2-C2', 'B1-C1']), { 'B3-C3': 'blown' }),
    labels: { W5: 'the end of the dead end west of A5', F: 'the fire' },
    bad: { 'A5-W5': 'gas' }, equipment: ['A6'], fab: 'A1', tools: { temp: 4, brattice: 1 },
    goals: [
        { type: 'flush', edges: ['A5-W5'], label: 'Air moving through the methane in the dead end west of A5' },
        { type: 'flush', edges: ['B6-C6'], share: 0.5, label: 'At least half the air across the face crosscut (B6 to C6)' },
        { type: 'seal', fires: ['F'], label: 'Every way to the fire closed' }
    ],
    solution: { 'B3-C3': 'temp', 'A5-W5': 'brattice', 'A6-B6': 'temp', 'C5-F': 'temp', 'F-D5': 'temp' },
    note: 'Work it one hazard at a time. Build a temporary bulkhead between B3 and C3, where the blown one was, so air reaches the face and the brattice at A5 has air moving past its mouth. Close the crosscut between A6 and B6 so no air moves past the scoop at A6, and the methane goes over to the B entry at row 5 instead. Then seal the fire crosscut on both sides, C5 and D5: the methane now goes down the return, and every way to an out-of-control fire must be sealed or regulated (page 25).'
}));

}

if (COAL) (NODE ? require('./coal_maps.js') : window.VENT_COAL_MAPS)({ panel: panel, drop: drop, addNode: addNode, merge: merge, stoppings: bulkheads, problem: problem, SEARCH: SEARCH, fireIn: fireIn, cross: cross, splitPanel: splitPanel });
else mnmMaps();

// ---------------------------------------------------------------- Checks

function combos(list, k, start, acc, out) {
    if (acc.length === k) { out.push(acc.slice()); return; }
    for (var i = start; i < list.length; i++) { acc.push(list[i]); combos(list, k, i + 1, acc, out); acc.pop(); }
}
// Every way to use the tools with fewer than n controls; returns the first that passes,
// or with `every`, all that pass with the fewest controls.
function shorter(p, n, every) {
    var spots = [];
    var tools = Object.keys(p.tools || {});
    p.edges.forEach(function (e) {
        if (((p.fixed || {})[e] && p.fixed[e] !== 'blown') || (p.doors || {})[e]) return;
        if ((p.unexplored || []).indexOf(e) >= 0 || (p.hot || []).indexOf(e) >= 0) return;
        if (V.ends(e).indexOf(p.intake) >= 0 || V.ends(e).indexOf(p.exhaust) >= 0) return;
        tools.forEach(function (t) { spots.push([e, t]); });
    });
    var doorSets = [{}];
    Object.keys(p.doors || {}).forEach(function (d) {
        doorSets = doorSets.concat(doorSets.map(function (s) { var o = merge(s); o[d] = V.TOGGLE[p.doors[d]]; return o; }));
    });
    var found = [];
    for (var k = 0; k < n; k++) {
        if (found.length) return found;
        var out = [];
        combos(spots, k, 0, [], out);
        for (var i = 0; i < out.length; i++) {
            var placed = {}, seen = {}, okSet = true;
            out[i].forEach(function (s) { if (seen[s[0]]) okSet = false; seen[s[0]] = 1; placed[s[0]] = s[1]; });
            // More of a tool than there is never passes; skipping it keeps the proof quick.
            tools.forEach(function (t) { if (out[i].filter(function (s) { return s[1] === t; }).length > p.tools[t]) okSet = false; });
            if (!okSet) continue;
            for (var j = 0; j < doorSets.length; j++) {
                var all = merge(doorSets[j], placed);
                if (V.grade(p, all).pass) { if (!every) return all; found.push(all); }
            }
        }
    }
    return every ? found : null;
}

function show(p, placed) {
    var s = V.solve(p, placed || {});
    return p.edges.map(function (e) {
        return e + (s.air[e] ? (s.dir[e] > 0 ? '>' : '<') : '.') + (s.dirty[e] ? '*' : '') + (s.brattice[e] ? 'b' : '') + '(' + (s.flow[e] / s.total).toFixed(2) + ')';
    }).join(' ');
}

var bad = 0;
maps.forEach(function (p, i) {
    p.n = i + 1;
    p.rules = COAL ? 'coal' : 'mnm';
    // Typo guard: every named drift must exist.
    var known = {};
    p.edges.forEach(function (e) { known[e] = 1; });
    [p.fixed, p.doors, p.bad, p.solution === SEARCH ? null : p.solution].forEach(function (o) {
        Object.keys(o || {}).forEach(function (e) { if (!known[e]) { delete o[e]; if (o !== p.fixed) { say('#' + p.n + ' unknown drift ' + e); bad++; } } });
    });
    (p.unexplored || []).concat(p.hot || []).concat(p.belt || []).concat([].concat.apply([], (p.goals || []).map(function (g) { return g.edges || []; }))).forEach(function (e) {
        if (!known[e]) { say('#' + p.n + ' unknown drift ' + e); bad++; }
    });
    [p.fab].concat(p.patients || [], p.equipment || [], p.fire || []).forEach(function (n) {
        if (n && !p.nodes[n]) { say('#' + p.n + ' unknown spot ' + n); bad++; }
    });
    var start = V.grade(p, {});
    if (start.pass) { say('#' + p.n + ' ' + p.title + ': passes untouched'); bad++; }
    if (/show/.test(mode) || p.solution === SEARCH) say('#' + p.n + ' start: ' + show(p));
    if (p.solution === SEARCH) {
        say('#' + p.n + ' ' + p.title + ' answers: ' + JSON.stringify(shorter(p, 5, true)));
        bad++;
        return;
    }
    var r = V.grade(p, p.solution);
    if (!r.pass) {
        say('#' + p.n + ' ' + p.title + ': solution fails', JSON.stringify(r.errors), JSON.stringify(r.goals));
        say('   ' + show(p, p.solution));
        bad++;
        return;
    }
    p.min = Object.keys(p.solution).filter(function (e) { return !V.TOGGLE[p.solution[e]]; }).length;
    var s = shorter(p, p.min);
    if (s) { say('#' + p.n + ' ' + p.title + ': shorter answer ' + JSON.stringify(s)); bad++; }
    say('#' + p.n + ' ok (' + p.min + ')');
});

var all = maps;
all.forEach(function (p, i) { p.n = i + 1; });
var text = '[\n' + all.map(function (p) { return JSON.stringify(p); }).join(',\n') + '\n]\n';
if (bad) say(bad + ' problem(s); not written');
else if (NODE) {
    require('fs').writeFileSync(require('path').join(__dirname, '..', 'pages', COAL ? 'ventilation_coal_data.json' : 'ventilation_data.json'), text);
    say('wrote ' + all.length + ' problems');
} else window.VENT_WORKSHEET = text;
if (!NODE) log.join('\n');
