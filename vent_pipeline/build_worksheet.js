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
 * Mines are grids: columns A, B, C... run west to east and rows 1, 2, 3... run
 * north to south (row 1 is the face). Node "B3" is column B, row 3. A drift is
 * named by its two nodes, west or north end first: "B3-C3", "B2-B3".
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
    for (var c = 0; c < cols; c++) for (var r = 1; r <= rows; r++) nodes[COLS[c] + r] = [c * 2, (r - 1) * 2];
    for (c = 0; c < cols; c++) for (r = 1; r <= rows; r++) {
        if (c < cols - 1) edges.push(COLS[c] + r + '-' + COLS[c + 1] + r);
        if (r < rows) edges.push(COLS[c] + r + '-' + COLS[c] + (r + 1));
    }
    var inAt = opts.intakeAt || 'A' + rows, exAt = opts.exhaustAt || COLS[cols - 1] + rows;
    nodes.IN = [nodes[inAt][0], nodes[inAt][1] + 1.6];
    nodes.EX = [nodes[exAt][0], nodes[exAt][1] + 1.6];
    edges.push(inAt + '-IN', exAt + '-EX');
    return { nodes: nodes, edges: edges, intake: 'IN', exhaust: 'EX' };
}
function drop(p, list) { p.edges = p.edges.filter(function (e) { return list.indexOf(e) < 0; }); return p; }
function addNode(p, name, xy, to) { p.nodes[name] = xy; p.edges.push(to + '-' + name); return p; }
function bulkheads(list) { var o = {}; list.forEach(function (e) { o[e] = 'permanent'; }); return o; }
function merge() { var o = {}; [].forEach.call(arguments, function (a) { for (var k in a) o[k] = a[k]; }); return o; }

var maps = [], SEARCH = 'search';
function problem(p) { p.kind = 'map'; maps.push(p); return p; }

function mnmMaps() {
// ---------------------------------------------------------------- Easy

problem(merge(panel(4, 5), {
    level: 'Easy', title: 'Door left open',
    text: 'The team finds the mine door between the B and C entries at row 4 standing open. You have reported it, and the command center orders you to close it. Tap the door to close it.',
    fixed: bulkheads(['B2-C2', 'B3-C3', 'B5-C5']), doors: { 'B4-C4': 'doorOpen' },
    fab: 'A5', tools: {},
    goals: [{ type: 'reach', edges: ['B1-C1'], label: 'Fresh air across the face crosscut (B1 to C1)' }],
    solution: { 'B4-C4': 'door' },
    note: 'Mine doors are hung so air pressure pushes them shut, but always close a door after you pass through it.'
}));

problem(merge(panel(4, 5), {
    level: 'Easy', title: 'Blown-out bulkhead',
    text: 'The permanent bulkhead between the B and C entries at row 3 was blown out. Fresh air now short-circuits to the exhaust before it reaches the face. The command center orders you to restore air to the face crosscut.',
    fixed: merge(bulkheads(['B2-C2', 'B4-C4', 'B5-C5']), { 'B3-C3': 'blown' }),
    fab: 'A5', tools: { temp: 2 },
    goals: [{ type: 'reach', edges: ['B1-C1'], label: 'Fresh air across the face crosscut (B1 to C1)' }],
    solution: { 'B3-C3': 'temp' },
    note: 'A temporary bulkhead where the permanent one was blown out puts the air back on its old course.'
}));

problem(merge(panel(4, 5), {
    level: 'Easy', title: 'Short circuit at the bottom',
    text: 'The bulkhead nearest the shafts, between B5 and C5, is gone. Almost all the air now goes straight from the intake shaft to the exhaust shaft. Restore air to the face.',
    fixed: merge(bulkheads(['B2-C2', 'B3-C3', 'B4-C4'])),
    fab: 'A5', tools: { temp: 2 },
    goals: [{ type: 'reach', edges: ['B1-C1'], label: 'Fresh air across the face crosscut (B1 to C1)' }],
    solution: { 'B5-C5': 'temp' },
    note: 'Air takes the easiest way to the fan. The bulkheads between intake and exhaust are what push it up to the face.'
}));

var dead = addNode(panel(4, 5), 'B0', [2, -2], 'B1');
problem(merge(dead, {
    level: 'Easy', title: 'Gas in a dead end',
    text: 'A short development drift runs north from B1. It has no air moving in it and gas has built up at the face. The command center orders you to flush it to the exhaust with line brattice.',
    fixed: bulkheads(['B2-C2', 'B3-C3', 'B4-C4', 'B5-C5']),
    bad: { 'B1-B0': 'gas' }, fab: 'A5', tools: { brattice: 1 },
    goals: [{ type: 'flush', edges: ['B1-B0'], label: 'Air moving through the gas in the dead end' }],
    solution: { 'B1-B0': 'brattice' },
    note: 'Hang line brattice from the mouth of the drift to the face. Air goes in on one side of it and comes back out on the other.'
}));

var stope = addNode(panel(4, 5), 'W3', [-2, 4], 'A3');
problem(merge(stope, {
    level: 'Easy', title: 'Survivor up a dead end',
    text: 'A survivor is at the far end of a short dead-end drift that runs west from A3. No air is moving in it. The command center orders you to get fresh air to the survivor.',
    fixed: bulkheads(['B2-C2', 'B3-C3', 'B4-C4', 'B5-C5']),
    labels: { W3: 'the end of the dead end west of A3' },
    patients: ['W3'], fab: 'A5', tools: { brattice: 1, temp: 1 },
    goals: [{ type: 'reach', nodes: ['W3'], label: 'Fresh air moving past the survivor' }],
    solution: { 'A3-W3': 'brattice' },
    note: 'Line brattice hung from the mouth carries fresh air all the way to the far end and back out. The intake air moving up the A entry past the mouth is what feeds it.'
}));

// ---------------------------------------------------------------- Medium

problem(merge(panel(4, 5), {
    level: 'Medium', title: 'Two blown bulkheads',
    text: 'An explosion blew out two bulkheads between the B and C entries. Bring fresh air back to the face crosscut.',
    fixed: merge(bulkheads(['B1-C1x', 'B3-C3', 'B5-C5']), { 'B2-C2': 'blown', 'B4-C4': 'blown' }),
    fab: 'A5', tools: { temp: 3 },
    goals: [{ type: 'reach', edges: ['B1-C1'], label: 'Fresh air across the face crosscut (B1 to C1)' }],
    solution: { 'B2-C2': 'temp', 'B4-C4': 'temp' },
    note: 'Fixing only the lower break still lets the air cut across at row 2.'
}));

problem(merge(panel(4, 5), {
    level: 'Medium', title: 'Fire in a crosscut',
    text: 'There is a fire in the crosscut between A2 and B2, and air is feeding it. The command center orders you to stop air from crossing the fire area while keeping air on the face.',
    fixed: bulkheads(['B2-C2', 'B3-C3', 'B4-C4', 'B5-C5']),
    bad: { 'A2-B2': 'smoke' }, fire: ['A2-B2'], fab: 'A5', tools: { temp: 2 },
    goals: [
        { type: 'still', edges: ['A2-B2'], label: 'No air crossing the fire' },
        { type: 'reach', edges: ['B1-C1'], label: 'Fresh air across the face crosscut' }
    ],
    solution: { 'A2-B2': 'temp' },
    note: 'Never feed air to a fire. Closing the crosscut keeps air off the fire while both intake entries still carry air to the face.'
}));

var unexp = panel(5, 5);
problem(merge(unexp, {
    level: 'Medium', title: 'Leave the unexplored area alone',
    text: 'The bulkhead between C3 and D3 was blown out. The E entry has not been explored yet. Restore fresh air to the face without changing the air going into the unexplored area.',
    fixed: merge(bulkheads(['C2-D2', 'C4-D4', 'C5-D5']), { 'C3-D3': 'blown' }),
    unexplored: ['D1-E1', 'E1-E2', 'D2-E2', 'E2-E3', 'D3-E3', 'E3-E4', 'D4-E4', 'E4-E5', 'D5-E5'],
    fab: 'A5', tools: { temp: 2 },
    goals: [{ type: 'reach', edges: ['C1-D1'], label: 'Most of the air across the face to the D entry (C1 to D1)' }],
    solution: { 'C3-D3': 'temp' },
    note: 'Building in the D entry or any crosscut into E would change the air going into the unexplored area.'
}));

problem(merge(panel(4, 5), {
    level: 'Medium', title: 'Smoke in the return',
    text: 'Smoke is hanging in the crosscut between C3 and D3, on the return side, where the air barely moves. The command center wants most of the mine\'s air sent through that crosscut to clear it.',
    fixed: bulkheads(['B2-C2', 'B3-C3', 'B4-C4', 'B5-C5']),
    bad: { 'C3-D3': 'smoke' }, fab: 'A5', tools: { temp: 2 },
    goals: [{ type: 'flush', edges: ['C3-D3'], share: 0.5, label: 'At least half the air through the smoke' }],
    solution: { 'C1-D1': 'temp', 'C3-C4': 'temp' },
    note: 'Many pairs work. Here the face crosscut to D and the C entry south of the smoke are closed, so the air coming down C has to cross through the smoke.'
}));

problem(merge(panel(4, 5), {
    level: 'Medium', title: 'Smoke behind a closed door',
    text: 'Smoke is trapped in the crosscut between B3 and C3, behind a closed mine door, where no air moves. Everyone is out of the face area. The command center wants that smoke moved into the return.',
    fixed: bulkheads(['B2-C2', 'B4-C4', 'B5-C5']), doors: { 'B3-C3': 'door' },
    bad: { 'B3-C3': 'smoke' }, fab: 'A5', tools: { temp: 2 },
    goals: [{ type: 'flush', edges: ['B3-C3'], label: 'Air moving through the smoke' }],
    solution: { 'B3-C3': 'doorOpen' },
    note: 'Nothing needs to be built. Opening the door lets intake air through the crosscut, and it carries the smoke straight into the return. A door is a control like any other: open or close one only on orders from the command center.'
}));

var scoop = addNode(panel(4, 5), 'W3', [-2, 4], 'A3');
problem(merge(scoop, {
    level: 'Medium', title: 'Battery scoop at the face',
    text: 'Explosive gas has built up in a short dead end that runs west from A3. A battery-powered scoop is parked at A1, at the face. Cutting power at the power center does not shut off a battery, so treat the scoop as an ignition source. Sweep out the gas without carrying it to the scoop.',
    fixed: bulkheads(['B2-C2', 'B3-C3', 'B4-C4', 'B5-C5']),
    labels: { W3: 'the end of the dead end west of A3' },
    bad: { 'A3-W3': 'gas' }, equipment: ['A1'], fab: 'A5', tools: { brattice: 1, temp: 2 },
    goals: [{ type: 'flush', edges: ['A3-W3'], label: 'Air moving through the gas in the dead end' }],
    solution: { 'A3-W3': 'brattice', 'A1-B1': 'temp' },
    note: 'Brattice alone sends the gas up the A entry and past the scoop. A temporary bulkhead between A1 and B1 leaves no air moving at A1, so the gas crosses to the B entry lower down and goes to the face that way. One between A1 and A2 works too.'
}));

// ---------------------------------------------------------------- Hard

var reg = panel(4, 5);
problem(merge(reg, {
    level: 'Hard', title: 'Share the air',
    text: 'Two crews need air: one in the crosscut between B3 and C3, and one at the face. A full bulkhead in that crosscut would leave the first crew with no air. You have one regulator.',
    fixed: bulkheads(['B2-C2', 'B4-C4', 'B5-C5']),
    fab: 'A5', tools: { regulator: 1, temp: 1 },
    goals: [
        { type: 'reach', edges: ['B3-C3'], share: 0.1, label: 'Some fresh air (10% or more) in the crosscut B3 to C3' },
        { type: 'reach', edges: ['B1-C1'], share: 0.6, label: 'Most of the air (60% or more) across the face crosscut' }
    ],
    solution: { 'B3-C3': 'regulator' },
    note: 'A regulator is an adjustable opening. It lets some air through and sends the rest on to the face.'
}));

problem(merge(panel(5, 5), {
    level: 'Hard', title: 'Survivor below the smoke',
    text: 'Smoke from the face crosscut is drifting down the D entry toward a survivor at D3, who cannot be moved yet. Keep the smoke moving out through the return, but keep it away from the survivor.',
    fixed: bulkheads(['B2-C2', 'B3-C3', 'B4-C4', 'B5-C5']),
    bad: { 'C1-D1': 'smoke' }, patients: ['D3'], fab: 'A5', tools: { temp: 2 },
    goals: [
        { type: 'reach', nodes: ['D3'], label: 'Air with no smoke moving past the survivor (D3)' },
        { type: 'flush', edges: ['C1-D1'], share: 0.3, label: 'Air still moving through the smoke (30% or more)' }
    ],
    solution: { 'D2-D3': 'temp' },
    note: 'A temporary bulkhead in the D entry above the survivor stops the smoky air coming down D. The survivor then gets clean air through the crosscut from C3, and the smoke still leaves through the return. One between D1 and D2 works too.'
}));

var two = addNode(panel(4, 5), 'D0', [6, -2], 'D1');
problem(merge(two, {
    level: 'Hard', title: 'Dead end in the return',
    text: 'Gas has built up in the dead end north of D1. A blown bulkhead between B2 and C2 means little air reaches the face. Flush the gas.',
    fixed: merge(bulkheads(['B3-C3', 'B4-C4', 'B5-C5']), { 'B2-C2': 'blown' }),
    bad: { 'D1-D0': 'gas' }, fab: 'A5', tools: { temp: 1, brattice: 1 },
    goals: [{ type: 'flush', edges: ['D1-D0'], label: 'Air moving through the gas in the dead end' }],
    solution: { 'B2-C2': 'temp', 'D1-D0': 'brattice' },
    note: 'Brattice needs air moving past its mouth. First fix the short circuit so air reaches D1, then hang the brattice.'
}));

problem(merge(panel(4, 5), {
    level: 'Hard', title: 'Methane and a battery locomotive',
    text: 'This mine is gassy. The bulkhead between B3 and C3 was blown out, so little air reaches the face and methane has built up across the face crosscut. A battery locomotive is parked at D1, and the little air that does cross the face is already carrying methane past it. Sweep the methane from the face without carrying it to the locomotive.',
    fixed: merge(bulkheads(['B2-C2', 'B4-C4', 'B5-C5']), { 'B3-C3': 'blown' }),
    bad: { 'B1-C1': 'gas' }, equipment: ['D1'], fab: 'A5', tools: { temp: 3 },
    goals: [{ type: 'flush', edges: ['B1-C1'], share: 0.5, label: 'At least half the air through the methane at the face' }],
    solution: { 'B3-C3': 'temp', 'C1-D1': 'temp' },
    note: 'Rebuilding the bulkhead sweeps the methane, but across the face to D1. Closing the face crosscut from C1 to D1 leaves no air moving past the locomotive, so the methane goes down the C entry instead. Closing the D entry between D1 and D2 works too.'
}));

var gasFire = addNode(panel(4, 5), 'D0', [6, -2], 'D1');
problem(merge(gasFire, {
    level: 'Hard', title: 'Methane in a dead end, fire in the return',
    text: 'Methane has built up in the dead end north of D1. There is also a fire in the return crosscut between C3 and D3. Sweep out the methane without carrying it over the fire.',
    fixed: bulkheads(['B2-C2', 'B3-C3', 'B4-C4', 'B5-C5']),
    bad: { 'D1-D0': 'gas', 'C3-D3': 'smoke' }, fire: ['C3-D3'], fab: 'A5', tools: { temp: 2, brattice: 1 },
    goals: [
        { type: 'flush', edges: ['D1-D0'], label: 'Air moving through the methane in the dead end' },
        { type: 'still', edges: ['C3-D3'], label: 'No air crossing the fire' }
    ],
    solution: { 'D1-D0': 'brattice', 'C3-D3': 'temp' },
    note: 'Hung alone, the brattice sends the methane down the return and some of it across the fire. A temporary bulkhead in the fire crosscut keeps all air, and the methane, off the fire. Never move explosive gas over a fire.'
}));

// ---------------------------------------------------------------- Challenge

var big = panel(5, 6);
problem(merge(big, {
    level: 'Challenge', title: 'Smoke, survivors, unexplored',
    text: 'Smoke fills the crosscut between B2 and C2. A survivor is at C4. The E entry is unexplored. Move the smoke to the exhaust without it reaching the survivor and without changing the air into the E entry.',
    fixed: bulkheads(['C3-D3', 'C4-D4', 'C5-D5', 'C6-D6']),
    unexplored: ['D1-E1', 'E1-E2', 'D2-E2', 'E2-E3', 'D3-E3', 'E3-E4', 'D4-E4', 'E4-E5', 'D5-E5', 'E5-E6', 'D6-E6'],
    bad: { 'B2-C2': 'smoke' }, fab: 'A6', patients: ['C4'], tools: { temp: 3 },
    goals: [
        { type: 'flush', edges: ['B2-C2'], share: 0.5, label: 'At least half the air through the smoke' },
        { type: 'clean', nodes: ['C4'], label: 'No smoke at the survivor (C4)' }
    ],
    solution: { 'C2-C3': 'temp' },
    note: 'Closing the C entry between C2 and C3 stops the air coming up C from the south. The air from B then crosses through the smoke and leaves by D, away from the survivor. Anything built in D would change the air going into E.'
}));

problem(merge(panel(4, 5), {
    level: 'Challenge', title: 'Cut the air off a fire',
    text: 'A fire is burning in the B entry between B2 and B3, and intake air is feeding it. The shaded fire area is too hot to work in, so nothing can be built there. Stop the air moving over the fire while keeping fresh air on the face.',
    fixed: bulkheads(['B2-C2', 'B3-C3', 'B4-C4', 'B5-C5']),
    bad: { 'B2-B3': 'smoke' }, fire: ['B2-B3'], hot: ['B2-B3', 'A3-B3'], fab: 'A5', tools: { temp: 3 },
    goals: [
        { type: 'still', edges: ['B2-B3'], label: 'No air moving over the fire' },
        { type: 'reach', edges: ['B1-C1'], label: 'Fresh air across the face crosscut (B1 to C1)' }
    ],
    solution: { 'A2-B2': 'temp', 'B1-B2': 'temp' },
    note: 'Air only moves through a drift that leads somewhere. Closing B2 off from A2 and from B1 turns the B entry above the fire into a dead end, so nothing moves over the fire. The intake air reaches the face up the A entry instead.'
}));

problem(merge(panel(4, 5), {
    level: 'Challenge', title: 'Three crews, one blown bulkhead',
    text: 'Crews are working in the crosscuts between B2 and C2 and between B3 and C3, and a third crew is at the face. Each crosscut crew needs some fresh air, but a full bulkhead in either would leave its crew with none. The bulkhead between B4 and C4 has been blown out.',
    fixed: merge(bulkheads(['B5-C5']), { 'B4-C4': 'blown' }),
    fab: 'A5', tools: { regulator: 2, temp: 2 },
    goals: [
        { type: 'reach', edges: ['B2-C2'], share: 0.08, label: 'Some fresh air (8% or more) in the crosscut B2 to C2' },
        { type: 'reach', edges: ['B3-C3'], share: 0.08, label: 'Some fresh air (8% or more) in the crosscut B3 to C3' },
        { type: 'reach', edges: ['B1-C1'], share: 0.5, label: 'At least half the air across the face crosscut' }
    ],
    solution: { 'B4-C4': 'temp', 'B3-C3': 'regulator', 'B2-C2': 'regulator' },
    note: 'Rebuild the blown bulkhead first, then put a regulator in each crew\'s crosscut. Each one passes a little air for its crew and sends the rest on toward the face.'
}));

var contest = addNode(panel(4, 6), 'W2', [-2, 2], 'A2');
problem(merge(contest, {
    level: 'Challenge', title: 'Methane, a scoop, a fire and a blown bulkhead',
    text: 'This mine is gassy. Methane has built up in a short dead end that runs west from A2. A battery-powered scoop is parked at A1. The bulkhead between B4 and C4 was blown out, so little air reaches the face. A fire is burning in the return crosscut between C2 and D2. Sweep out the methane and get the air back across the face, without carrying methane to the scoop or over the fire.',
    fixed: merge(bulkheads(['B2-C2', 'B3-C3', 'B5-C5', 'B6-C6']), { 'B4-C4': 'blown' }),
    labels: { W2: 'the end of the dead end west of A2' },
    bad: { 'A2-W2': 'gas', 'C2-D2': 'smoke' }, fire: ['C2-D2'], equipment: ['A1'], fab: 'A6', tools: { temp: 4, brattice: 1 },
    goals: [
        { type: 'flush', edges: ['A2-W2'], label: 'Air moving through the methane in the dead end' },
        { type: 'flush', edges: ['B1-C1'], share: 0.5, label: 'At least half the air across the face crosscut' },
        { type: 'still', edges: ['C2-D2'], label: 'No air crossing the fire' }
    ],
    solution: { 'B4-C4': 'temp', 'A2-W2': 'brattice', 'A1-B1': 'temp', 'C2-D2': 'temp' },
    note: 'Work it one hazard at a time. Rebuild the blown bulkhead so air reaches the face and the brattice has air moving past its mouth. Close off A1 so no air carries the methane past the scoop. Then close the fire crosscut, because the methane now goes down the return.'
}));

}

if (COAL) (NODE ? require('./coal_maps.js') : window.VENT_COAL_MAPS)({ panel: panel, drop: drop, addNode: addNode, merge: merge, stoppings: bulkheads, problem: problem, SEARCH: SEARCH });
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
    (p.unexplored || []).concat(p.fire || []).concat(p.hot || []).concat(p.belt || []).concat([].concat.apply([], (p.goals || []).map(function (g) { return g.edges || []; }))).forEach(function (e) {
        if (!known[e]) { say('#' + p.n + ' unknown drift ' + e); bad++; }
    });
    [p.fab].concat(p.patients || [], p.equipment || []).forEach(function (n) {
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
