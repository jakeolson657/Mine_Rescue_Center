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
    text: 'The team finds the mine door between the B and C entries at row 2 standing open. You have reported it, and the command center orders you to close it. Tap the door to close it.',
    fixed: bulkheads(['B4-C4', 'B3-C3', 'B1-C1']), doors: { 'B2-C2': 'doorOpen' },
    fab: 'A1', tools: {},
    goals: [{ type: 'reach', edges: ['B5-C5'], label: 'Fresh air across the face crosscut (B5 to C5)' }],
    solution: { 'B2-C2': 'door' },
    note: 'Mine doors are hung so air pressure pushes them shut, but always close a door after you pass through it.'
}));

problem(merge(panel(4, 5), {
    level: 'Easy', title: 'Blown-out bulkhead',
    text: 'The permanent bulkhead between the B and C entries at row 3 was blown out. Fresh air now short-circuits to the exhaust before it reaches the face. The command center orders you to restore air to the face crosscut.',
    fixed: merge(bulkheads(['B4-C4', 'B2-C2', 'B1-C1']), { 'B3-C3': 'blown' }),
    fab: 'A1', tools: { temp: 2 },
    goals: [{ type: 'reach', edges: ['B5-C5'], label: 'Fresh air across the face crosscut (B5 to C5)' }],
    solution: { 'B3-C3': 'temp' },
    note: 'A temporary bulkhead where the permanent one was blown out puts the air back on its old course.'
}));

var over = splitPanel(5);
problem(merge(over, {
    level: 'Easy', title: 'Exhaust over the intake',
    text: 'This mine has an exhaust entry on each side. The A entry\'s exhaust air crosses over the B and C intake entries on overcasts at B1 and C1 to reach the exhaust shaft. The bulkhead between A3 and B3 was blown out, so intake air cuts across to the A entry there and little reaches the face. Restore air to the face crosscut from B5 to A5.',
    fixed: merge(over.fixed, { 'A3-B3': 'blown' }),
    fab: 'B2', tools: { temp: 2 },
    goals: [{ type: 'reach', edges: ['A5-B5'], share: 0.3, label: 'Fresh air across the face to the A entry (B5 to A5)' }],
    solution: { 'A3-B3': 'temp' },
    note: 'An overcast is a sealed bridge: the exhaust air passes over the intake at B1 and C1 without mixing with it. The bulkheads between intake and exhaust are what carry the air to the face.'
}));

var dead = addNode(panel(4, 5), 'B6', [2, -2], 'B5');
problem(merge(dead, {
    level: 'Easy', title: 'Gas in a dead end',
    text: 'A short development drift runs north from B5. It has no air moving in it and gas has built up at the face. The command center orders you to flush it to the exhaust with line brattice.',
    fixed: bulkheads(['B4-C4', 'B3-C3', 'B2-C2', 'B1-C1']),
    bad: { 'B5-B6': 'gas' }, fab: 'A1', tools: { brattice: 1 },
    goals: [{ type: 'flush', edges: ['B5-B6'], label: 'Air moving through the gas in the dead end' }],
    solution: { 'B5-B6': 'brattice' },
    note: 'Hang line brattice from the mouth of the drift to the face. Air goes in on one side of it and comes back out on the other.'
}));

var stope = addNode(panel(4, 5), 'W3', [-2, 4], 'A3');
problem(merge(stope, {
    level: 'Easy', title: 'Survivor up a dead end',
    text: 'A survivor is at the far end of a short dead-end drift that runs west from A3. No air is moving in it. The command center orders you to get fresh air to the survivor.',
    fixed: bulkheads(['B4-C4', 'B3-C3', 'B2-C2', 'B1-C1']),
    labels: { W3: 'the end of the dead end west of A3' },
    patients: ['W3'], fab: 'A1', tools: { brattice: 1, temp: 1 },
    goals: [{ type: 'reach', nodes: ['W3'], label: 'Fresh air moving past the survivor' }],
    solution: { 'A3-W3': 'brattice' },
    note: 'Line brattice hung from the mouth carries fresh air all the way to the far end and back out. The intake air moving up the A entry past the mouth is what feeds it.'
}));

// ---------------------------------------------------------------- Medium

var overFire = fireIn(splitPanel(5), 'A1-B1o', 'F');
problem(merge(overFire, {
    level: 'Medium', title: 'Fire by the overcast',
    text: 'A fire (the red triangle) is burning in the exhaust airway between A1 and the overcast at B1. Exhaust air from the A entry is moving over it. The command center orders you to cut the air off the fire while keeping fresh air on the face. Which side of the fire you build on matters.',
    fab: 'B2', tools: { temp: 2 },
    goals: [
        { type: 'starve', fires: ['F'], label: 'No air moving over the fire' },
        { type: 'reach', edges: ['C5-D5'], share: 0.3, label: 'Fresh air across the face to the D entry (C5 to D5)' }
    ],
    solution: { 'A1-F': 'temp' },
    note: 'The air comes down the A entry, so A1 is the fire\'s intake side. A temporary bulkhead between A1 and the fire leaves the fire at the end of a dead end, with no air moving over it, and the smoke stays around it. Closing the A entry anywhere above A1 does the same. Built on the overcast side instead, the bulkhead leaves the fire open to the air coming down A, and its smoke rolls back against the air into the A entry.'
}));

var xcFire = fireIn(panel(4, 5), 'A4-B4', 'F');
problem(merge(xcFire, {
    level: 'Medium', title: 'Fire in a crosscut',
    text: 'A fire (the red triangle) is burning in the crosscut between A4 and B4, and intake air is moving over it. The command center orders you to cut the air off the fire while keeping air on the face. Which side of the fire you build on matters.',
    fixed: bulkheads(['B4-C4', 'B3-C3', 'B2-C2', 'B1-C1']),
    fab: 'A1', tools: { temp: 2 },
    goals: [
        { type: 'starve', fires: ['F'], label: 'No air moving over the fire' },
        { type: 'reach', edges: ['B5-C5'], label: 'Fresh air across the face crosscut' }
    ],
    solution: { 'A4-F': 'temp' },
    note: 'The air crosses from A4 to B4, so the A4 side is the fire\'s intake side. Build there: the fire is left in a dead end, starved, and the smoke that was going up the B entry to the face clears. Built on the B4 side, the bulkhead leaves the fire open to the intake air in the A entry, and its smoke rolls back into it.'
}));

var unexp = panel(5, 5);
problem(merge(unexp, {
    level: 'Medium', title: 'Leave the unexplored area alone',
    text: 'The bulkhead between C3 and D3 was blown out. The E entry has not been explored yet. Restore fresh air to the face without changing the air going into the unexplored area.',
    fixed: merge(bulkheads(['C4-D4', 'C2-D2', 'C1-D1']), { 'C3-D3': 'blown' }),
    unexplored: ['D5-E5', 'E4-E5', 'D4-E4', 'E3-E4', 'D3-E3', 'E2-E3', 'D2-E2', 'E1-E2', 'D1-E1'],
    fab: 'A1', tools: { temp: 2 },
    goals: [{ type: 'reach', edges: ['C5-D5'], label: 'Most of the air across the face to the D entry (C5 to D5)' }],
    solution: { 'C3-D3': 'temp' },
    note: 'Building in the D entry or any crosscut into E would change the air going into the unexplored area.'
}));

problem(merge(panel(4, 5), {
    level: 'Medium', title: 'Smoke in the return',
    text: 'Smoke is hanging in the crosscut between C3 and D3, on the return side, where the air barely moves. The command center wants most of the mine\'s air sent through that crosscut to clear it.',
    fixed: bulkheads(['B4-C4', 'B3-C3', 'B2-C2', 'B1-C1']),
    bad: { 'C3-D3': 'smoke' }, fab: 'A1', tools: { temp: 2 },
    goals: [{ type: 'flush', edges: ['C3-D3'], share: 0.5, label: 'At least half the air through the smoke' }],
    solution: { 'C5-D5': 'temp', 'C2-C3': 'temp' },
    note: 'Many pairs work. Here the face crosscut to D and the C entry south of the smoke are closed, so the air coming down C has to cross through the smoke.'
}));

problem(merge(panel(4, 5), {
    level: 'Medium', title: 'Smoke behind a closed door',
    text: 'Smoke is trapped in the crosscut between B3 and C3, behind a closed mine door, where no air moves. Everyone is out of the face area. The command center wants that smoke moved into the return.',
    fixed: bulkheads(['B4-C4', 'B2-C2', 'B1-C1']), doors: { 'B3-C3': 'door' },
    bad: { 'B3-C3': 'smoke' }, fab: 'A1', tools: { temp: 2 },
    goals: [{ type: 'flush', edges: ['B3-C3'], label: 'Air moving through the smoke' }],
    solution: { 'B3-C3': 'doorOpen' },
    note: 'Nothing needs to be built. Opening the door lets intake air through the crosscut, and it carries the smoke straight into the return. A door is a control like any other: open or close one only on orders from the command center.'
}));

var scoop = addNode(panel(4, 5), 'W3', [-2, 4], 'A3');
problem(merge(scoop, {
    level: 'Medium', title: 'Battery scoop at the face',
    text: 'Explosive gas has built up in a short dead end that runs west from A3. A battery-powered scoop is parked at A5, at the face. Cutting power at the power center does not shut off a battery, so treat the scoop as an ignition source. Sweep out the gas without carrying it to the scoop.',
    fixed: bulkheads(['B4-C4', 'B3-C3', 'B2-C2', 'B1-C1']),
    labels: { W3: 'the end of the dead end west of A3' },
    bad: { 'A3-W3': 'gas' }, equipment: ['A5'], fab: 'A1', tools: { brattice: 1, temp: 2 },
    goals: [{ type: 'flush', edges: ['A3-W3'], label: 'Air moving through the gas in the dead end' }],
    solution: { 'A3-W3': 'brattice', 'A5-B5': 'temp' },
    note: 'Brattice alone sends the gas up the A entry and past the scoop. A temporary bulkhead between A5 and B5 leaves no air moving at A5, so the gas crosses to the B entry lower down and goes to the face that way. One between A4 and A5 works too.'
}));

// ---------------------------------------------------------------- Hard

var reg = panel(4, 5);
problem(merge(reg, {
    level: 'Hard', title: 'Share the air',
    text: 'Two crews need air: one in the crosscut between B3 and C3, and one at the face. A full bulkhead in that crosscut would leave the first crew with no air. You have one regulator.',
    fixed: bulkheads(['B4-C4', 'B2-C2', 'B1-C1']),
    fab: 'A1', tools: { regulator: 1, temp: 1 },
    goals: [
        { type: 'reach', edges: ['B3-C3'], share: 0.1, label: 'Some fresh air (10% or more) in the crosscut B3 to C3' },
        { type: 'reach', edges: ['B5-C5'], share: 0.6, label: 'Most of the air (60% or more) across the face crosscut' }
    ],
    solution: { 'B3-C3': 'regulator' },
    note: 'A regulator is an adjustable opening. It lets some air through and sends the rest on to the face.'
}));

problem(merge(panel(5, 5), {
    level: 'Hard', title: 'Survivor below the smoke',
    text: 'Smoke from the face crosscut is drifting down the D entry toward a survivor at D3, who cannot be moved yet. Keep the smoke moving out through the return, but keep it away from the survivor.',
    fixed: bulkheads(['B4-C4', 'B3-C3', 'B2-C2', 'B1-C1']),
    bad: { 'C5-D5': 'smoke' }, patients: ['D3'], fab: 'A1', tools: { temp: 2 },
    goals: [
        { type: 'reach', nodes: ['D3'], label: 'Air with no smoke moving past the survivor (D3)' },
        { type: 'flush', edges: ['C5-D5'], share: 0.3, label: 'Air still moving through the smoke (30% or more)' }
    ],
    solution: { 'D3-D4': 'temp' },
    note: 'A temporary bulkhead in the D entry above the survivor stops the smoky air coming down D. The survivor then gets clean air through the crosscut from C3, and the smoke still leaves through the return. One between D4 and D5 works too.'
}));

var two = addNode(panel(4, 5), 'D6', [6, -2], 'D5');
problem(merge(two, {
    level: 'Hard', title: 'Dead end in the return',
    text: 'Gas has built up in the dead end north of D5. A blown bulkhead between B4 and C4 means little air reaches the face. Flush the gas.',
    fixed: merge(bulkheads(['B3-C3', 'B2-C2', 'B1-C1']), { 'B4-C4': 'blown' }),
    bad: { 'D5-D6': 'gas' }, fab: 'A1', tools: { temp: 1, brattice: 1 },
    goals: [{ type: 'flush', edges: ['D5-D6'], label: 'Air moving through the gas in the dead end' }],
    solution: { 'B4-C4': 'temp', 'D5-D6': 'brattice' },
    note: 'Brattice needs air moving past its mouth. First fix the short circuit so air reaches D5, then hang the brattice.'
}));

problem(merge(panel(4, 5), {
    level: 'Hard', title: 'Methane and a battery locomotive',
    text: 'This mine is gassy. The bulkhead between B3 and C3 was blown out, so little air reaches the face and methane has built up across the face crosscut. A battery locomotive is parked at D5, and the little air that does cross the face is already carrying methane past it. Sweep the methane from the face without carrying it to the locomotive.',
    fixed: merge(bulkheads(['B4-C4', 'B2-C2', 'B1-C1']), { 'B3-C3': 'blown' }),
    bad: { 'B5-C5': 'gas' }, equipment: ['D5'], fab: 'A1', tools: { temp: 3 },
    goals: [{ type: 'flush', edges: ['B5-C5'], share: 0.5, label: 'At least half the air through the methane at the face' }],
    solution: { 'B3-C3': 'temp', 'C5-D5': 'temp' },
    note: 'Rebuilding the bulkhead sweeps the methane, but across the face to D5. Closing the face crosscut from C5 to D5 leaves no air moving past the locomotive, so the methane goes down the C entry instead. Closing the D entry between D4 and D5 works too.'
}));

var gasFire = fireIn(addNode(panel(4, 5), 'D6', [6, -2], 'D5'), 'C3-D3', 'F');
problem(merge(gasFire, {
    level: 'Hard', title: 'Methane in a dead end, fire in the return',
    text: 'Methane has built up in the dead end north of D5. There is also a fire (the red triangle) in the return crosscut between C3 and D3. Sweep out the methane without carrying it over the fire.',
    fixed: bulkheads(['B4-C4', 'B3-C3', 'B2-C2', 'B1-C1']),
    bad: { 'D5-D6': 'gas' }, fab: 'A1', tools: { temp: 2, brattice: 1 },
    goals: [
        { type: 'flush', edges: ['D5-D6'], label: 'Air moving through the methane in the dead end' },
        { type: 'starve', fires: ['F'], label: 'No air moving over the fire' }
    ],
    solution: { 'D5-D6': 'brattice', 'C3-F': 'temp' },
    note: 'Hung alone, the brattice sends the methane down the return, and some of it across the fire. The air crosses from C3 to D3, so close the C3 side of the fire: no air, and no methane, moves over it. Never move explosive gas over a fire.'
}));

// ---------------------------------------------------------------- Challenge

var big = panel(5, 6);
problem(merge(big, {
    level: 'Challenge', title: 'Smoke, survivors, unexplored',
    text: 'Smoke fills the crosscut between B5 and C5. A survivor is at C3. The E entry is unexplored. Move the smoke to the exhaust without it reaching the survivor and without changing the air into the E entry.',
    fixed: bulkheads(['C4-D4', 'C3-D3', 'C2-D2', 'C1-D1']),
    unexplored: ['D6-E6', 'E5-E6', 'D5-E5', 'E4-E5', 'D4-E4', 'E3-E4', 'D3-E3', 'E2-E3', 'D2-E2', 'E1-E2', 'D1-E1'],
    bad: { 'B5-C5': 'smoke' }, fab: 'A1', patients: ['C3'], tools: { temp: 3 },
    goals: [
        { type: 'flush', edges: ['B5-C5'], share: 0.5, label: 'At least half the air through the smoke' },
        { type: 'clean', nodes: ['C3'], label: 'No smoke at the survivor (C3)' }
    ],
    solution: { 'C4-C5': 'temp' },
    note: 'Closing the C entry between C4 and C5 stops the air coming up C from the south. The air from B then crosses through the smoke and leaves by D, away from the survivor. Anything built in D would change the air going into E.'
}));

var sealFire = fireIn(panel(4, 5), 'B3-B4', 'F');
problem(merge(sealFire, {
    level: 'Challenge', title: 'Seal the fire',
    text: 'A fire (the red triangle) is burning in the B entry between B3 and B4, and intake air is feeding it. The shaded area on each side of it is too hot to work in. A fire goes out only once it is sealed and starved of oxygen. The command center orders you to seal the fire area while keeping fresh air on the face.',
    fixed: bulkheads(['B4-C4', 'B3-C3', 'B2-C2', 'B1-C1']),
    hot: ['B3-F', 'F-B4'], fab: 'A1', tools: { temp: 4 },
    goals: [
        { type: 'seal', fires: ['F'], label: 'The fire area sealed (no open way into it)' },
        { type: 'reach', edges: ['B5-C5'], label: 'Fresh air across the face crosscut (B5 to C5)' }
    ],
    solution: { 'A3-B3': 'temp', 'B2-B3': 'temp', 'A4-B4': 'temp', 'B4-B5': 'temp' },
    note: 'The hot area means you cannot build right beside the fire, so seal it from the corners around it: every open way into B3 and B4. Build the intake side (B3, where the air comes from) first, so the fire is starved and its smoke is not pushed back at you, then close the B4 side. Once sealed, the fire goes out for want of oxygen, and the intake air reaches the face up the A entry.'
}));

problem(merge(panel(4, 5), {
    level: 'Challenge', title: 'Three crews, one blown bulkhead',
    text: 'Crews are working in the crosscuts between B4 and C4 and between B3 and C3, and a third crew is at the face. Each crosscut crew needs some fresh air, but a full bulkhead in either would leave its crew with none. The bulkhead between B2 and C2 has been blown out.',
    fixed: merge(bulkheads(['B1-C1']), { 'B2-C2': 'blown' }),
    fab: 'A1', tools: { regulator: 2, temp: 2 },
    goals: [
        { type: 'reach', edges: ['B4-C4'], share: 0.08, label: 'Some fresh air (8% or more) in the crosscut B4 to C4' },
        { type: 'reach', edges: ['B3-C3'], share: 0.08, label: 'Some fresh air (8% or more) in the crosscut B3 to C3' },
        { type: 'reach', edges: ['B5-C5'], share: 0.5, label: 'At least half the air across the face crosscut' }
    ],
    solution: { 'B2-C2': 'temp', 'B3-C3': 'regulator', 'B4-C4': 'regulator' },
    note: 'Rebuild the blown bulkhead first, then put a regulator in each crew\'s crosscut. Each one passes a little air for its crew and sends the rest on toward the face.'
}));

var contest = fireIn(addNode(panel(4, 6), 'W5', [-2, 2], 'A5'), 'C5-D5', 'F');
problem(merge(contest, {
    level: 'Challenge', title: 'Methane, a scoop, a fire and a blown bulkhead',
    text: 'This mine is gassy. Methane has built up in a short dead end that runs west from A5. A battery-powered scoop is parked at A6. The bulkhead between B3 and C3 was blown out, so little air reaches the face. A fire (the red triangle) is burning in the return crosscut between C5 and D5. Sweep out the methane and get the air back across the face, without carrying methane to the scoop or over the fire.',
    fixed: merge(bulkheads(['B5-C5', 'B4-C4', 'B2-C2', 'B1-C1']), { 'B3-C3': 'blown' }),
    labels: { W5: 'the end of the dead end west of A5', F: 'the fire' },
    bad: { 'A5-W5': 'gas' }, equipment: ['A6'], fab: 'A1', tools: { temp: 4, brattice: 1 },
    goals: [
        { type: 'flush', edges: ['A5-W5'], label: 'Air moving through the methane in the dead end' },
        { type: 'flush', edges: ['B6-C6'], share: 0.5, label: 'At least half the air across the face crosscut' },
        { type: 'starve', fires: ['F'], label: 'No air moving over the fire' }
    ],
    solution: { 'B3-C3': 'temp', 'A5-W5': 'brattice', 'A6-B6': 'temp', 'C5-F': 'temp' },
    note: 'Work it one hazard at a time. Rebuild the blown bulkhead so air reaches the face and the brattice has air moving past its mouth. Close off A6 so no air carries the methane past the scoop. Then close the fire crosscut on its intake side, between C5 and the fire, because the methane now goes down the return.'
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
