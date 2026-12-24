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
 * Mines are grids like a chessboard: every opening and every pillar has its own
 * letter and number. Letters run west to east and numbers from the shafts (row 1)
 * to the face. Entries are columns A, C, E... and crosscuts are rows 1, 3, 5...,
 * so where they cross is A1, C5 and so on, the piece of drift between C5 and E5
 * is D5, the piece between C3 and C5 is C4, and the pillars are B2, D4... In the
 * code a drift is named by its two ends, west or outby end first: "C5-E5",
 * "C3-C5". Wording for trainees uses the name shown on the map (V.grid): D5 or C4,
 * and one number or letter for a whole dead end, so letters move up a place when
 * a dead end runs west of the first entry.
 *
 * A fire sits at one spot in a drift (fireIn), splitting it into two named
 * halves, "A5-F" and "F-C5". Where airways cross, an overcast or undercast
 * (cross) gives the airway that crosses its own node, "E5o", at the same spot.
 */
var NODE = typeof module !== 'undefined' && typeof require === 'function';
var V = NODE ? require('../pages/static/pages/ventilation/engine.js') : window.VentEngine;
var mode = NODE ? process.argv.slice(2).join(' ') : window.VENT_MODE || '';
var COAL = /coal/.test(mode);
var log = [];
function say() { var t = [].join.call(arguments, " "); log.push(t); if (NODE) console.log(t); }

var COLS = 'ABCDEFGHIJKL';

// A panel of `cols` entries and `rows` crosscuts, every drift open.
// opts.west: how many drift lengths run west of the first entry. They take the
// first letters, so with one of them the entries start at C.
// Intake shaft "IN" under the first entry, exhaust shaft "EX" (main fan) under the last.
function panel(cols, rows, opts) {
    opts = opts || {};
    var nodes = {}, edges = [], C = [], first = 2 * (opts.west || 0);
    for (var i = 0; i < cols; i++) C.push(COLS[first + 2 * i]);
    function at(c, r) { return C[c] + (2 * r - 1); }
    // Row 1 is drawn at the bottom, by the shafts; the face row is at the top.
    for (var c = 0; c < cols; c++) for (var r = 1; r <= rows; r++) nodes[at(c, r)] = [c * 2, (rows - r) * 2];
    for (c = 0; c < cols; c++) for (r = 1; r <= rows; r++) {
        if (c < cols - 1) edges.push(at(c, r) + '-' + at(c + 1, r));
        if (r < rows) edges.push(at(c, r) + '-' + at(c, r + 1));
    }
    var inAt = opts.intakeAt || at(0, 1), exAt = opts.exhaustAt || at(cols - 1, 1);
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

// Returns on both sides: A and G are returns, C and E intakes. The intake shaft
// is under C1 and the exhaust shaft under G1, so the A return crosses over (or
// under) the C and E entries at C1 and E1 to reach it.
function splitPanel(rows, kind) {
    var p = panel(4, rows, { intakeAt: 'C1', exhaustAt: 'G1' }), side = [];
    cross(p, 'C1', 'h', kind);
    cross(p, 'E1', 'h', kind);
    for (var r = 3; r < 2 * rows - 1; r += 2) side.push('A' + r + '-C' + r, 'E' + r + '-G' + r);
    p.fixed = bulkheads(side);
    return p;
}

var maps = [], SEARCH = 'search';
// Every problem offers every tool, so the tools never give the answer away.
function problem(p) { p.kind = 'map'; p.tools = { temp: 1, brattice: 1, regulator: 1 }; maps.push(p); return p; }

function mnmMaps() {
// ---------------------------------------------------------------- Easy

problem(merge(panel(4, 5), {
    level: 'Easy', title: 'Door left open',
    learn: ['doors'],
    text: 'Send most of the air to the face.',
    fixed: bulkheads(['C7-E7', 'C5-E5', 'C1-E1']), doors: { 'C3-E3': 'doorOpen' },
    fab: 'A1',
    goals: [{ type: 'reach', edges: ['C9-E9'], label: 'Most of the air across the face crosscut (D9)' }],
    solution: { 'C3-E3': 'door' },
    note: 'Mine doors are hung so air pressure pushes them shut, but always close a door behind you.'
}));

problem(merge(panel(4, 5), {
    level: 'Easy', title: 'Blown-out bulkhead',
    learn: ['bulkheads'],
    text: 'Send most of the air to the face.',
    fixed: merge(bulkheads(['C7-E7', 'C3-E3', 'C1-E1']), { 'C5-E5': 'blown' }),
    fab: 'A1',
    goals: [{ type: 'reach', edges: ['C9-E9'], label: 'Most of the air across the face crosscut (D9)' }],
    solution: { 'C5-E5': 'temp' },
    note: 'A temporary bulkhead at D5, where the permanent one was blown out, puts the air back on its old course: up the A and C entries, across the face from C9 to E9, and down the E and G entries to the exhaust shaft.'
}));

var over = splitPanel(5);
problem(merge(over, {
    level: 'Easy', title: 'Exhaust over the intake',
    learn: ['bulkheads', 'overcasts'],
    text: 'Send more air across the A side of the face.',
    fixed: merge(over.fixed, { 'A5-C5': 'blown' }),
    fab: 'C3',
    goals: [{ type: 'reach', edges: ['A9-C9'], share: 0.3, label: 'More air across the face to the A entry (B9)' }],
    solution: { 'A5-C5': 'temp' },
    note: 'A temporary bulkhead at B5 closes the short circuit, so the intake air goes on up the C entry to C9 and across the face to A9. An overcast is a sealed bridge: the exhaust air coming down the A entry passes over the intake at C1 and E1 without mixing with it.'
}));

var dead = addNode(panel(4, 5), 'C11', [2, -2], 'C9');
problem(merge(dead, {
    level: 'Easy', title: 'Methane in a dead end',
    learn: ['brattice'],
    text: 'Flush out the methane.',
    fixed: bulkheads(['C7-E7', 'C5-E5', 'C3-E3', 'C1-E1']),
    bad: { 'C9-C11': 'gas' }, fab: 'A1',
    goals: [{ type: 'flush', edges: ['C9-C11'], label: 'Air moving through the methane in the dead end (C10)' }],
    solution: { 'C9-C11': 'brattice' },
    note: 'Hang line brattice from the mouth of the dead end at C9 up toward the face at C10. Air crossing the face crosscut from A9 goes up one side of it, through the methane, then back down the other side and on to E9 and the exhaust.'
}));

var stope = addNode(panel(4, 5, { west: 1 }), 'A5', [-2, 4], 'C5');
problem(merge(stope, {
    level: 'Easy', title: 'Survivor up a dead end',
    learn: ['brattice'],
    text: 'Get fresh air to the survivor.',
    fixed: bulkheads(['E7-G7', 'E5-G5', 'E3-G3', 'E1-G1']),
    patients: ['A5'], fab: 'C1',
    goals: [{ type: 'reach', nodes: ['A5'], label: 'Fresh air moving past the survivor (A5)' }],
    solution: { 'C5-A5': 'brattice' },
    note: 'Line brattice hung from the mouth at B5 carries fresh air all the way to the survivor at the far end and back out. The intake air moving up the B entry past B5 is what feeds it.'
}));

// ---------------------------------------------------------------- Medium

var overFire = fireIn(splitPanel(5), 'A1-C1o', 'F');
problem(merge(overFire, {
    level: 'Medium', title: 'Fire by the overcast',
    learn: ['fires', 'overcasts'],
    text: 'Seal the fire and keep fresh air on the face.',
    fab: 'C3',
    goals: [
        { type: 'seal', fires: ['F'], label: 'Every way to the fire closed' },
        { type: 'reach', edges: ['E9-G9'], share: 0.3, label: 'Fresh air across the face to the G entry (F9)' }
    ],
    solution: { 'A1-F': 'temp', 'F-C1o': 'temp' },
    note: 'When a fire is out of control, every way to it has to be sealed or regulated (page 25), and this problem asks for a seal. This one has two: from A1, where the air comes from, and from the overcast at C1. A temporary bulkhead on each side seals it. With only the A1 side closed, the overcast side is still open. With only the overcast side closed, the fire is still fed from A1 and its smoke rolls back into the A entry.'
}));

var xcFire = fireIn(panel(4, 5), 'A7-C7', 'F');
problem(merge(xcFire, {
    level: 'Medium', title: 'Fire in a crosscut',
    learn: ['fires'],
    text: 'Seal the fire and keep fresh air on the face.',
    fixed: bulkheads(['C7-E7', 'C5-E5', 'C3-E3', 'C1-E1']),
    fab: 'A1',
    goals: [
        { type: 'seal', fires: ['F'], label: 'Every way to the fire closed' },
        { type: 'reach', edges: ['C9-E9'], label: 'Fresh air across the face crosscut (D9)' }
    ],
    solution: { 'A7-F': 'temp', 'F-C7': 'temp' },
    note: 'When a fire is out of control, every way to it has to be sealed or regulated (page 25), and this problem asks for a seal. This one has two: from A7, where the air comes from, and from C7. A temporary bulkhead on each side seals it, and the smoke that was going up the C entry to the face clears. With only the C7 side closed, the fire is still fed from A7 and its smoke rolls back into the A entry.'
}));

var unexp = panel(5, 5);
problem(merge(unexp, {
    level: 'Medium', title: 'Leave the unexplored area alone',
    learn: ['unexplored', 'bulkheads'],
    text: 'Send most of the air to the face without changing the air into the unexplored area.',
    fixed: merge(bulkheads(['E7-G7', 'E3-G3', 'E1-G1']), { 'E5-G5': 'blown' }),
    unexplored: ['G9-I9', 'I7-I9', 'G7-I7', 'I5-I7', 'G5-I5', 'I3-I5', 'G3-I3', 'I1-I3', 'G1-I1'],
    fab: 'A1',
    goals: [{ type: 'reach', edges: ['E9-G9'], label: 'Most of the air across the face to the G entry (F9)' }],
    solution: { 'E5-G5': 'temp' },
    note: 'A temporary bulkhead at F5, where the permanent one was blown out, sends the air on up to the face and across from E9 to G9. Building in the G entry or in any crosscut from G into the I entry would change the air going into the unexplored area.'
}));

problem(merge(panel(4, 5), {
    level: 'Medium', title: 'Smoke on the exhaust side',
    learn: ['smoke'],
    text: 'Clear the smoke.',
    fixed: bulkheads(['C7-E7', 'C5-E5', 'C3-E3', 'C1-E1']),
    bad: { 'E5-G5': 'smoke' }, fab: 'A1',
    goals: [{ type: 'flush', edges: ['E5-G5'], share: 0.5, label: 'At least half the air through the smoke (F5)' }],
    solution: { 'E9-G9': 'temp', 'E3-E5': 'temp' },
    note: 'Many pairs work. Here a temporary bulkhead closes the face crosscut at F9, so all the air comes down the E entry, and a second closes the E entry at E4, below the smoke. The air coming down E then has to cross from E5 to G5, through the smoke, to reach the G entry and the exhaust shaft.'
}));

// The Metal and Nonmetal rules (pp. 21, 24, 25): an airtight structure with smoke in
// front of it is not opened until the smoke is cleared, with all of the air.
var door = addNode(addNode(panel(4, 5, { west: 2 }), 'C5', [-2, 4], 'E5'), 'A5', [-4, 4], 'C5');
problem(merge(door, {
    level: 'Medium', title: 'Smoke in front of a closed door',
    learn: ['smoke', 'brattice'],
    text: 'Clear the smoke in front of the door.',
    fixed: bulkheads(['G7-I7', 'G5-I5', 'G3-I3', 'G1-I1']), doors: { 'C5-A5': 'door' },
    bad: { 'E5-C5': 'smoke' }, fab: 'E1',
    goals: [{ type: 'flush', edges: ['E5-C5'], share: 0.495, label: 'All of the air going past the door (A5)' }],
    solution: { 'E5-C5': 'brattice', 'G3-G5': 'temp' },
    note: 'Leave the door shut. The rules treat an airtight structure with smoke in front of it like a barricade, so clear the smoke before the door is opened (pages 21 and 24). Clearing it takes all of the air (page 25), so close the D entry at D4. Everything then goes up the B entry past B5, and the line brattice from B5 carries it to the door and back. Closing the D entry at D6 works too.'
}));

var scoop = addNode(panel(4, 5, { west: 1 }), 'A5', [-2, 4], 'C5');
problem(merge(scoop, {
    level: 'Medium', title: 'Battery scoop at the face',
    learn: ['ignition', 'brattice'],
    text: 'Flush out the methane without carrying it to the scoop.',
    fixed: bulkheads(['E7-G7', 'E5-G5', 'E3-G3', 'E1-G1']),
    bad: { 'C5-A5': 'gas' }, equipment: ['C9'], fab: 'C1',
    goals: [{ type: 'flush', edges: ['C5-A5'], label: 'Air moving through the methane in the dead end (A5)' }],
    solution: { 'C9-E9': 'temp', 'C5-A5': 'brattice' },
    note: 'Order matters. Build the temporary bulkhead at C9 first, so no air moves past the scoop at B9. Then hang the brattice from B5, and the methane crosses to the D entry through C7 instead. Hang the brattice first and the methane goes up the B entry to the scoop before the bulkhead is up. A bulkhead at B8 works too.'
}));

// ---------------------------------------------------------------- Hard

var reg = panel(4, 5);
problem(merge(reg, {
    level: 'Hard', title: 'Share the air',
    learn: ['regulators'],
    text: 'Ventilate both crews.',
    fixed: bulkheads(['C7-E7', 'C3-E3', 'C1-E1']),
    crews: ['C5-E5', 'C9-E9'], fab: 'A1',
    goals: [
        { type: 'reach', edges: ['C5-E5'], share: 0, label: 'Some fresh air for the crew in the crosscut at D5' },
        { type: 'reach', edges: ['C9-E9'], share: 0.6, label: 'Most of the air for the face crew (D9)' }
    ],
    solution: { 'C5-E5': 'regulator' },
    note: 'Put the regulator in the crosscut at D5, where the crew is. It lets a little air through for that crew and sends the rest on up the C entry to the face crew at D9.'
}));

problem(merge(panel(5, 5), {
    level: 'Hard', title: 'Survivor below the smoke',
    learn: ['smoke'],
    text: 'Keep the smoke moving out and away from the survivor.',
    fixed: bulkheads(['C7-E7', 'C5-E5', 'C3-E3', 'C1-E1']),
    bad: { 'E9-G9': 'smoke' }, patients: ['G5'], fab: 'A1',
    goals: [
        { type: 'reach', nodes: ['G5'], label: 'Air with no smoke moving past the survivor (G5)' },
        { type: 'flush', edges: ['E9-G9'], share: 0.3, label: 'Plenty of air still moving through the smoke' }
    ],
    solution: { 'G7-G9': 'temp' },
    note: 'A temporary bulkhead in the G entry at G8, right below the smoke, stops the smoky air coming down G. The smoke goes across to the I entry and out to the exhaust shaft, and the survivor at G5 gets clean air from the E entry. One at G6 looks as good, but a little smoky air then crosses back from I5 to G5 and onto the survivor.'
}));

var two = addNode(panel(4, 5), 'G11', [6, -2], 'G9');
problem(merge(two, {
    level: 'Hard', title: 'Dead end on the exhaust side',
    learn: ['brattice', 'bulkheads'],
    text: 'Flush out the methane.',
    fixed: merge(bulkheads(['C5-E5', 'C3-E3', 'C1-E1']), { 'C7-E7': 'blown' }),
    bad: { 'G9-G11': 'gas' }, fab: 'A1',
    goals: [{ type: 'flush', edges: ['G9-G11'], label: 'Air moving through the methane in the dead end (G10)' }],
    solution: { 'C7-E7': 'temp', 'G9-G11': 'brattice' },
    note: 'Line brattice works only if air is moving past the mouth of the dead end. First build a temporary bulkhead at D7, where the permanent one was blown out, so the air goes on to the face and across from E9 to G9. Then hang the brattice from G9 up into G10.'
}));

problem(merge(panel(4, 5), {
    level: 'Hard', title: 'Methane and a battery locomotive',
    learn: ['ignition'],
    text: 'Flush the methane from the face without carrying it to the locomotive.',
    fixed: merge(bulkheads(['C7-E7', 'C3-E3', 'C1-E1']), { 'C5-E5': 'blown' }),
    bad: { 'C9-E9': 'gas' }, equipment: ['G9'], fab: 'A1',
    goals: [{ type: 'flush', edges: ['C9-E9'], share: 0.5, label: 'At least half the air through the methane at the face (D9)' }],
    solution: { 'E9-G9': 'temp', 'C5-E5': 'temp' },
    note: 'Order matters. Close the face crosscut at F9 first, so no air moves past the locomotive at G9. Then rebuild the bulkhead at D5 to flush out the methane, which goes down the E entry instead. Rebuilding D5 first pushes more methane across the face to the locomotive. Closing the G entry at G8 works too.'
}));

var gasFire = fireIn(addNode(panel(4, 5), 'G11', [6, -2], 'G9'), 'E5-G5', 'F');
problem(merge(gasFire, {
    level: 'Hard', title: 'Methane in a dead end, fire on the exhaust side',
    learn: ['ignition', 'fires', 'brattice'],
    text: 'Seal the fire and flush out the methane.',
    fixed: bulkheads(['C7-E7', 'C5-E5', 'C3-E3', 'C1-E1']),
    bad: { 'G9-G11': 'gas' }, fab: 'A1',
    goals: [
        { type: 'flush', edges: ['G9-G11'], label: 'Air moving through the methane in the dead end (G10)' },
        { type: 'seal', fires: ['F'], label: 'Every way to the fire closed (F5)' }
    ],
    solution: { 'E5-F': 'temp', 'F-G5': 'temp', 'G9-G11': 'brattice' },
    note: 'Order matters. Seal the fire first, with a temporary bulkhead on each side of it, from E5 and from G5. When a fire is out of control, every way to it has to be sealed or regulated (page 25), and this problem asks for a seal. Then hang the brattice from G9 up into G10, which sends the methane down the G entry. Hang it first and the methane goes down past the open fire at F5.'
}));

// ---------------------------------------------------------------- Challenge

// The unexplored A entry carries fresh intake air, so no right answer sends smoke through it.
problem(merge(panel(5, 6, { intakeAt: 'C1' }), {
    level: 'Challenge', title: 'Smoke, survivors, unexplored',
    learn: ['smoke', 'unexplored'],
    text: 'Clear the smoke without it reaching the survivor or changing the air into the unexplored area.',
    fixed: bulkheads(['A3-C3', 'A5-C5', 'A7-C7', 'A9-C9', 'E7-G7', 'E5-G5', 'E3-G3', 'E1-G1']),
    unexplored: ['A1-A3', 'A3-A5', 'A5-A7', 'A7-A9', 'A9-A11', 'A1-C1', 'A11-C11'],
    bad: { 'C9-E9': 'smoke' }, fab: 'C1', patients: ['E5'],
    goals: [
        { type: 'flush', edges: ['C9-E9'], share: 0.99, label: 'All of the air through the smoke (D9)' },
        { type: 'clean', nodes: ['E5'], label: 'No smoke at the survivor (E5)' }
    ],
    solution: { 'E7-E9': 'temp', 'C11-E11': 'temp' },
    note: 'Closing the E entry at E8 turns its air back to the C entry and keeps the smoke away from the survivor at E5. Closing the face crosscut at D11 turns the air coming out of the unexplored area down to C9. All of the air then crosses the smoke from C9 to E9 and carries it out the G and I entries to the exhaust. The A entry keeps the same fresh air it had, so nothing changes in the unexplored area and no smoke goes through it.'
}));

var sealFire = fireIn(panel(4, 5), 'C5-C7', 'F');
problem(merge(sealFire, {
    level: 'Challenge', title: 'Seal the fire',
    learn: ['fires'],
    text: 'Seal the fire and keep fresh air on the face.',
    fixed: bulkheads(['C7-E7', 'C5-E5', 'C3-E3', 'C1-E1']),
    hot: ['C5-F', 'F-C7'], fab: 'A1',
    goals: [
        { type: 'seal', fires: ['F'], label: 'The fire area sealed (no open way into it)' },
        { type: 'reach', edges: ['C9-E9'], label: 'Fresh air across the face crosscut (D9)' }
    ],
    solution: { 'A5-C5': 'temp', 'C3-C5': 'temp', 'A7-C7': 'temp', 'C7-C9': 'temp' },
    note: 'The hot area means you cannot build right beside the fire, so seal it from the corners around it: every open way into C5 and C7. IG 6 says to keep air moving over the fire while you build, so close the last intake opening and the last exhaust opening at the same time (page 5-22). Once it is sealed, the fire smothers, and the intake air reaches the face up the A entry.'
}));

problem(merge(panel(4, 5), {
    level: 'Challenge', title: 'Three crews, one blown-out bulkhead',
    learn: ['regulators', 'bulkheads'],
    text: 'Ventilate all three crews.',
    fixed: merge(bulkheads(['C1-E1']), { 'C3-E3': 'blown' }),
    crews: ['C5-E5', 'C7-E7', 'C9-E9'], fab: 'A1',
    goals: [
        { type: 'reach', edges: ['C7-E7'], share: 0, label: 'Some fresh air for the crew in the crosscut at D7' },
        { type: 'reach', edges: ['C5-E5'], share: 0, label: 'Some fresh air for the crew in the crosscut at D5' },
        { type: 'reach', edges: ['C9-E9'], share: 0.5, label: 'At least half the air for the face crew (D9)' }
    ],
    solution: { 'C3-E3': 'temp', 'C5-E5': 'regulator', 'C7-E7': 'regulator' },
    note: 'Build a temporary bulkhead at D3 first, where the permanent one was blown out, so the air goes on up the C entry. Then put a regulator in each crew\'s crosscut, at D5 and at D7. Each passes a little air for its crew and sends the rest on to the face crew at D9.'
}));

var contest = fireIn(addNode(panel(4, 6, { west: 1 }), 'A9', [-2, 2], 'C9'), 'G9-I9', 'F');
problem(merge(contest, {
    level: 'Challenge', title: 'Methane, a scoop, a fire and a blown-out bulkhead',
    learn: ['ignition', 'fires', 'brattice'],
    text: 'Seal the fire, flush out the methane and send most of the air to the face, without carrying methane to the scoop.',
    fixed: merge(bulkheads(['E9-G9', 'E7-G7', 'E3-G3', 'E1-G1']), { 'E5-G5': 'blown' }),
    bad: { 'C9-A9': 'gas' }, equipment: ['C11'], fab: 'C1',
    goals: [
        { type: 'flush', edges: ['C9-A9'], label: 'Air moving through the methane in the dead end (A9)' },
        { type: 'flush', edges: ['E11-G11'], share: 0.5, label: 'At least half the air across the face crosscut (E11)' },
        { type: 'seal', fires: ['F'], label: 'Every way to the fire closed' }
    ],
    solution: { 'G9-F': 'temp', 'F-I9': 'temp', 'C11-E11': 'temp', 'E5-G5': 'temp', 'C9-A9': 'brattice' },
    note: 'Work it one hazard at a time, and move the methane last. Seal the fire crosscut on both sides, from F9 and from H9, because the methane will go down the F entry right past it. When a fire is out of control, every way to it has to be sealed or regulated (page 25), and this problem asks for a seal. Close the crosscut at C11 so no air moves past the scoop at B11. Build a temporary bulkhead at E5, where the permanent one was blown out, to send the air to the face. Hang the brattice from B9 last, and the methane crosses to the D entry through C9 and goes out.'
}));

}

if (COAL) (NODE ? require('./coal_maps.js') : window.VENT_COAL_MAPS)({ panel: panel, drop: drop, addNode: addNode, merge: merge, stoppings: bulkheads, problem: problem, SEARCH: SEARCH, fireIn: fireIn, cross: cross, splitPanel: splitPanel });
else mnmMaps();

// ---------------------------------------------------------------- Checks

function combos(list, k, start, acc, out) {
    if (acc.length === k) { out.push(acc.slice()); return; }
    for (var i = start; i < list.length; i++) { acc.push(list[i]); combos(list, k, i + 1, acc, out); acc.pop(); }
}
// Could the fire goals be met with these stoppings? Only stoppings close off a fire.
function firesShut(p, base) {
    var need = [];
    (p.goals || []).forEach(function (g) { if (g.type === 'seal') need = need.concat(g.fires); });
    if (!need.length) return true;
    var c = merge(p.fixed, p.doors, base), shutBy = { temp: 1, permanent: 1, door: 1, seal: 1, check: 1 };
    return need.every(function (f) {
        var seen = {}, stack = [f];
        seen[f] = 1;
        while (stack.length) {
            var x = stack.pop();
            if (x === p.intake || x === p.exhaust) return false;
            p.edges.forEach(function (e) {
                if (shutBy[c[e]]) return;
                var n = V.ends(e), i = n.indexOf(x);
                if (i >= 0 && !seen[n[1 - i]]) { seen[n[1 - i]] = 1; stack.push(n[1 - i]); }
            });
        }
        return true;
    });
}
// Every way to use the tools with fewer than n controls; returns the first that passes,
// or with `every`, all that pass with the fewest controls. Exact, but skips builds that
// cannot pass. Stoppings go first: they alone seal fires and make dead ends. Each dead
// end with a goal in it needs its own line curtain, which is an error anywhere but at
// the mouth of a dead end. Regulators fill what is left.
function shorter(p, n, every) {
    var spots = [], shut = {};
    p.edges.forEach(function (e) {
        if (((p.fixed || {})[e] && p.fixed[e] !== 'blown') || (p.doors || {})[e] ||
            (p.barricade || {}).edge === e || (p.unexplored || []).indexOf(e) >= 0 || (p.hot || []).indexOf(e) >= 0 ||
            V.ends(e).indexOf(p.intake) >= 0 || V.ends(e).indexOf(p.exhaust) >= 0) shut[e] = 1;
        else spots.push(e);
    });
    var doorSets = [{}];
    Object.keys(p.doors || {}).forEach(function (d) {
        doorSets = doorSets.concat(doorSets.map(function (s) { var o = merge(s); o[d] = V.TOGGLE[p.doors[d]]; return o; }));
    });
    var airGoals = [];
    (p.goals || []).forEach(function (g) { if (g.type === 'reach' || g.type === 'flush') airGoals = airGoals.concat(g.edges || []); });
    var found = [];
    for (var k = 0; k < n; k++) {
        if (found.length) return found;
        for (var t = 0; t <= k; t++) {
            var walls = [];
            combos(spots, t, 0, [], walls);
            for (var i = 0; i < walls.length; i++) for (var j = 0; j < doorSets.length; j++) {
                var base = merge(doorSets[j]);
                walls[i].forEach(function (e) { base[e] = 'temp'; });
                if (!firesShut(p, base)) continue;
                var mouths = V.solve(p, base).mouths, needs = {};
                airGoals.forEach(function (e) { if (mouths[e] != null) needs[mouths[e]] = 1; });
                var at = Object.keys(mouths).filter(function (e) { return !shut[e] && !base[e] && V.ends(e).indexOf(mouths[e]) >= 0; });
                for (var hung = Object.keys(needs).length; hung <= Math.min(k - t, at.length); hung++) {
                    var regs = [];
                    combos(spots.filter(function (e) { return !base[e]; }), k - t - hung, 0, [], regs);
                    for (var r = 0; r < regs.length; r++) {
                        var mid = merge(base), sets = [[]];
                        regs[r].forEach(function (e) { mid[e] = 'regulator'; });
                        if (hung) {
                            var trial = merge(mid), free = at.filter(function (e) { return !mid[e]; });
                            free.forEach(function (e) { trial[e] = 'brattice'; });
                            var good = V.solve(p, trial).bratticeOk;
                            sets = [];
                            combos(free.filter(function (e) { return good[e]; }), hung, 0, [], sets);
                        }
                        for (var h = 0; h < sets.length; h++) {
                            var all = merge(mid);
                            sets[h].forEach(function (e) { all[e] = 'brattice'; });
                            if (V.grade(p, all, true).pass) { if (!every) return all; found.push(all); }
                        }
                    }
                }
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
    if (p.barricade && !known[p.barricade.edge]) { say('#' + p.n + ' unknown drift ' + p.barricade.edge); bad++; }
    [p.fab].concat(p.patients || [], p.equipment || [], p.fire || []).forEach(function (n) {
        if (n && !p.nodes[n]) { say('#' + p.n + ' unknown spot ' + n); bad++; }
    });
    if (!(p.learn || []).length) { say('#' + p.n + ' names no tutorial section'); bad++; }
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
