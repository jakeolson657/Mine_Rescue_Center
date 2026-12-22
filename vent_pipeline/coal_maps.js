/* Coal map problems for the Coal Ventilation Worksheet, from IG 7 Module 3.
 * Loaded by build_worksheet.js with "coal"; see that file for the grid, the
 * helpers and the checks. Coal words: entries run north to the face (the
 * highest row; row 1 is outby, by the shafts),
 * crosscuts join them, and stoppings (not bulkheads) separate intake from
 * return.
 */
// It takes all of the airflow from at least one opening to ventilate a barricade or
// remove gas or smoke (2026 coal rules, Miscellaneous 4, p. 9). Behind a line curtain
// the engine shares the air between the way in and the way back, so all of it is half.
var ALL = 0.99, ALL_CURTAIN = 0.495;

function coalMaps(h) {
    var panel = h.panel, fireIn = h.fireIn, cross = h.cross, splitPanel = h.splitPanel, SEARCH = h.SEARCH, drop = h.drop, addNode = h.addNode, merge = h.merge, stoppings = h.stoppings, problem = h.problem;
    var FACE = { type: 'reach', edges: ['B5-C5'], label: 'Fresh air across the face crosscut (B5 to C5)' };

    // ------------------------------------------------------------ Easy

    problem(merge(panel(4, 5), {
        level: 'Easy', title: 'Check curtain pulled down',
        text: 'Restore air to the face.',
        fixed: stoppings(['B4-C4', 'B3-C3', 'B1-C1']), doors: { 'B2-C2': 'checkDown' },
        fab: 'A1', tools: {},
        goals: [FACE],
        solution: { 'B2-C2': 'check' },
        note: 'Rehung between B2 and C2, the curtain stops the short circuit, and the intake air goes on up the A and B entries to the face. A check curtain is fastened at the top only, so it closes behind you. If you find one down while exploring, leave it, report it, and wait for orders.'
    }));

    problem(merge(panel(4, 5), {
        level: 'Easy', title: 'Blown-out stopping',
        text: 'Restore air to the face.',
        fixed: merge(stoppings(['B4-C4', 'B2-C2', 'B1-C1']), { 'B3-C3': 'blown' }),
        fab: 'A1', tools: { temp: 2 },
        goals: [FACE],
        solution: { 'B3-C3': 'temp' },
        note: 'A temporary stopping between B3 and C3, where the permanent one was blown out, keeps the intake air separate from the return again, so it travels on up the A and B entries to the face and across from B5 to C5.'
    }));

    var over = splitPanel(5);
    problem(merge(over, {
        level: 'Easy', title: 'Return over the intake',
        text: 'Restore air to the face.',
        fixed: merge(over.fixed, { 'A3-B3': 'blown' }),
        fab: 'B2', tools: { temp: 2 },
        goals: [{ type: 'reach', edges: ['A5-B5'], share: 0.3, label: 'Fresh air across the face to the A return (B5 to A5)' }],
        solution: { 'A3-B3': 'temp' },
        note: 'A temporary stopping between A3 and B3 closes the short circuit, so the intake air goes on up the B entry to B5 and across the face to A5. An overcast is a sealed bridge: the return air coming down the A entry passes over the intake at B1 and C1 without mixing with it.'
    }));

    var dead = addNode(panel(4, 5), 'B6', [2, -2], 'B5');
    problem(merge(dead, {
        level: 'Easy', title: 'Methane at the face',
        text: 'Sweep out the methane.',
        fixed: stoppings(['B4-C4', 'B3-C3', 'B2-C2', 'B1-C1']),
        bad: { 'B5-B6': 'gas' }, fab: 'A1', tools: { brattice: 1 },
        goals: [{ type: 'flush', edges: ['B5-B6'], share: ALL_CURTAIN, label: 'All of the air through the methane at the face (B5 to B6)' }],
        solution: { 'B5-B6': 'brattice' },
        note: 'Line curtain is hung from the last open crosscut at B5 up toward the face at B6. Intake air crossing from A5 goes up one side of it, sweeps the face, and comes back down the other side and on to C5 and the return.'
    }));

    // An air lock: two doors close together in the crosscut between B2 and C2.
    var lock = drop(panel(4, 5), ['B2-C2']);
    addNode(lock, 'L', [3, 6], 'B2');
    lock.edges.push('L-C2');
    problem(merge(lock, {
        level: 'Easy', title: 'Both air lock doors open',
        text: 'Restore air to the face.',
        fixed: stoppings(['B4-C4', 'B3-C3', 'B1-C1']), doors: { 'B2-L': 'doorOpen', 'L-C2': 'doorOpen' },
        labels: { L: 'the middle of the air lock' },
        fab: 'A1', tools: {},
        goals: [FACE],
        solution: { 'B2-L': 'door' },
        note: 'One closed door, at B2 or at C2, is enough to stop the short circuit, and the air goes on to the face. That is why mine doors are hung in pairs: open and close them one at a time and the air lock always holds.'
    }));

    // ------------------------------------------------------------ Medium

    var leak = splitPanel(5);
    leak.edges.push('C1-C1o');
    leak.crossings[1].kind = 'damaged';
    leak.labels.C1o = 'C1 (damaged overcast)';
    problem(merge(leak, {
        level: 'Medium', title: 'Damaged overcast',
        text: 'Restore air to the face.',
        fixed: merge(leak.fixed, { 'C1-C1o': 'leak' }),
        fab: 'B2', tools: { temp: 2 },
        goals: [
            { type: 'reach', edges: ['A5-B5'], share: 0.3, label: 'Fresh air across the face to the A return (B5 to A5)' },
            { type: 'reach', edges: ['C5-D5'], share: 0.3, label: 'Fresh air across the face to the D return (C5 to D5)' }
        ],
        solution: { 'C1-C2': 'temp' },
        note: 'The leak can only be fed from the C entry below the overcast. A temporary stopping across the C entry between C1 and C2 leaves nothing moving at C1, so no intake air reaches the leak, and the B and C entries still carry the air to the face through the crosscut at row 2. Building in the return over the overcast would cut off the A return.'
    }));

    var xcFire = fireIn(panel(4, 5), 'A4-B4', 'F');
    problem(merge(xcFire, {
        level: 'Medium', title: 'Fire in a crosscut',
        text: 'Cut the air off the fire and keep fresh air on the face.',
        fixed: stoppings(['B4-C4', 'B3-C3', 'B2-C2', 'B1-C1']),
        fab: 'A1', tools: { temp: 2 },
        goals: [
            { type: 'starve', fires: ['F'], label: 'No air moving over the fire' },
            FACE
        ],
        solution: { 'A4-F': 'temp' },
        note: 'The air crosses from A4 to B4, so the A4 side is the fire\'s intake side. Build there: the fire is left in a dead end, starved, and the smoke that was going up the B entry to the face clears. Built on the B4 side, the stopping leaves the fire open to the intake air in the A entry, and its smoke rolls back into it.'
    }));

    problem(merge(panel(5, 5), {
        level: 'Medium', title: 'Leave the unexplored area alone',
        text: 'Restore air to the face without changing the air into the unexplored area.',
        fixed: merge(stoppings(['C4-D4', 'C2-D2', 'C1-D1']), { 'C3-D3': 'blown' }),
        unexplored: ['D5-E5', 'E4-E5', 'D4-E4', 'E3-E4', 'D3-E3', 'E2-E3', 'D2-E2', 'E1-E2', 'D1-E1'],
        fab: 'A1', tools: { temp: 2 },
        goals: [{ type: 'reach', edges: ['C5-D5'], label: 'Most of the air across the face to the D entry (C5 to D5)' }],
        solution: { 'C3-D3': 'temp' },
        note: 'A temporary stopping between C3 and D3, where the blown one was, sends the air on to the face and across from C5 to D5. The rule of thumb: do not change the ventilation into an unexplored area. Building in the D entry or in any crosscut from D into the E entry would.'
    }));

    var faces = addNode(addNode(panel(4, 5), 'B6', [2, -2], 'B5'), 'C6', [4, -2], 'C5');
    problem(merge(faces, {
        level: 'Medium', title: 'Methane at two faces',
        text: 'Sweep out both faces.',
        fixed: stoppings(['B4-C4', 'B3-C3', 'B2-C2', 'B1-C1']),
        bad: { 'B5-B6': 'gas', 'C5-C6': 'gas' }, fab: 'A1', tools: { brattice: 2 },
        goals: [
            { type: 'flush', edges: ['B5-B6'], share: ALL_CURTAIN, label: 'All of the air through the methane at the B face (B5 to B6)' },
            { type: 'flush', edges: ['C5-C6'], share: ALL_CURTAIN, label: 'All of the air through the methane at the C face (C5 to C6)' }
        ],
        solution: { 'B5-B6': 'brattice', 'C5-C6': 'brattice' },
        note: 'Every working face beyond the last open crosscut needs its own line curtain: one from B5 to B6 and one from C5 to C6. The C face is on the return side, but air moving across the face crosscut past C5 still sweeps it, and the methane goes straight out the C and D returns.'
    }));

    problem(merge(panel(4, 5), {
        level: 'Medium', title: 'Smoke behind a check curtain',
        text: 'Move the smoke into the return.',
        fixed: stoppings(['B4-C4', 'B2-C2', 'B1-C1']), doors: { 'B3-C3': 'check' },
        bad: { 'B3-C3': 'smoke' }, fab: 'A1', tools: { temp: 2 },
        goals: [{ type: 'flush', edges: ['B3-C3'], share: ALL, label: 'All of the air through the smoke (B3 to C3)' }],
        solution: { 'B3-C3': 'checkDown', 'B5-C5': 'temp' },
        note: 'Take the curtain down between B3 and C3 to open the crosscut into the return. That alone clears nothing in a contest: it takes all of the airflow from at least one opening to remove smoke (Miscellaneous 4, page 9), and most of the air would still go around by the face. Close the face crosscut between B5 and C5 so the crosscut at row 3 is the only way across, and everything goes through the smoke and out the return. Change a curtain only on orders from the command center.'
    }));

    var scoop = addNode(panel(4, 5), 'B6', [2, -2], 'B5');
    problem(merge(scoop, {
        level: 'Medium', title: 'Battery scoop in the return',
        text: 'Sweep out the methane without carrying it to the scoop.',
        fixed: stoppings(['B4-C4', 'B3-C3', 'B2-C2', 'B1-C1']),
        bad: { 'B5-B6': 'gas' }, equipment: ['D5'], fab: 'A1', tools: { brattice: 1, temp: 2 },
        goals: [{ type: 'flush', edges: ['B5-B6'], share: ALL_CURTAIN, label: 'All of the air through the methane at the B face (B5 to B6)' }],
        solution: { 'B5-B6': 'brattice', 'C5-D5': 'temp' },
        note: 'The curtain from B5 to B6 alone sends the methane across the face crosscut to C5 and on past the scoop at D5. A temporary stopping between C5 and D5 leaves no air moving past the scoop, so the methane goes down the C entry instead. One between D4 and D5 works too.'
    }));

    // ------------------------------------------------------------ Hard

    // A belt entry (B) between the intake (A) and the return (C), isolated by
    // stoppings, with a box check at its outby end and a belt regulator inby.
    var belt = panel(3, 5);
    problem(merge(belt, {
        level: 'Hard', title: 'Belt air',
        text: 'Ventilate the belt and the face.',
        fixed: merge(stoppings(['A4-B4', 'A3-B3', 'A2-B2', 'B3-C3', 'B2-C2', 'B1-C1', 'B4-B5']), { 'A1-B1': 'boxcheck', 'B4-C4': 'blown' }),
        belt: ['B3-B4', 'B2-B3', 'B1-B2'],
        fab: 'A2', tools: { regulator: 1, temp: 1 },
        goals: [
            { type: 'reach', edges: ['B2-B3'], share: 0, label: 'Some fresh air along the belt (B entry)' },
            { type: 'reach', edges: ['A5-B5'], share: 0.7, label: 'Most of the air across the face (A5 to B5)' }
        ],
        solution: { 'B4-C4': 'regulator' },
        note: 'Put the regulator between B4 and C4, where the old one was knocked out. A belt regulator is an opening in a stopping that lets a set amount of belt air into the C return. A full stopping there would leave the belt with no air at all.'
    }));

    var faceFire = fireIn(panel(4, 5), 'C4-D4', 'F');
    problem(merge(faceFire, {
        level: 'Hard', title: 'Methane at face, fire in return',
        text: 'Sweep the methane from the face without carrying it over the fire.',
        fixed: merge(stoppings(['B4-C4', 'B2-C2', 'B1-C1']), { 'B3-C3': 'blown' }),
        bad: { 'B5-C5': 'gas' }, fab: 'A1', tools: { temp: 2 },
        goals: [
            { type: 'flush', edges: ['B5-C5'], share: ALL, label: 'All of the air through the methane at the face (B5 to C5)' },
            { type: 'starve', fires: ['F'], label: 'No air moving over the fire (C4 to D4)' }
        ],
        solution: { 'B3-C3': 'temp', 'C4-F': 'temp' },
        note: 'Rebuilding the stopping between B3 and C3 alone sweeps the methane from the face down the C entry and across the fire at row 4, which could set off an explosion (Rule 31, 30 points). The air crosses from C4 to D4, so close the C4 side of the fire too: that keeps air and methane off it. A stopping on the D4 side would leave the fire open to the C entry, and its smoke would roll back into it.'
    }));

    var beltFire = fireIn(panel(3, 5), 'B2-B3', 'F');
    problem(merge(beltFire, {
        level: 'Hard', title: 'Fire on the belt',
        text: 'Cut the air off the fire and keep fresh air on the face.',
        fixed: merge(stoppings(['A4-B4', 'A3-B3', 'A2-B2', 'B3-C3', 'B2-C2', 'B1-C1', 'B4-B5']), { 'A1-B1': 'boxcheck', 'B4-C4': 'regulator' }),
        belt: ['B3-B4', 'F-B3', 'B2-F', 'B1-B2'],
        hot: ['B2-F', 'F-B3'], fab: 'A2', tools: { temp: 2 },
        goals: [
            { type: 'starve', fires: ['F'], label: 'No air moving over the fire' },
            { type: 'reach', edges: ['A5-B5'], label: 'Fresh air across the face (A5 to B5)' }
        ],
        solution: { 'B1-B2': 'temp' },
        note: 'Belt air comes in through the box check at B1 and runs inby, so B2 is the fire\'s intake side. A temporary stopping across the belt entry outby the fire turns it into a dead end, and the fire is starved. A stopping inby the fire, between B3 and B4, also stops the air, but leaves the fire open to the belt air coming in at the box check, and its smoke rolls back toward it.'
    }));

    var under = fireIn(splitPanel(5, 'undercast'), 'B1o-C1o', 'F');
    problem(merge(under, {
        level: 'Hard', title: 'Fire between the undercasts',
        text: 'Cut the air off the fire and keep fresh air on the face.',
        hot: ['B1o-F', 'F-C1o'], fab: 'B2', tools: { temp: 2 },
        goals: [
            { type: 'starve', fires: ['F'], label: 'No air moving over the fire' },
            { type: 'reach', edges: ['C5-D5'], share: 0.3, label: 'Fresh air across the face to the D return (C5 to D5)' }
        ],
        solution: { 'A1-B1o': 'temp' },
        note: 'The return air comes down the A entry and under B1 toward C1, so the fire\'s intake side is toward A1. A temporary stopping between A1 and the undercast at B1 (or anywhere across the A return) leaves the fire in a dead end, starved. A stopping between C1 and D1 is on the fire\'s return side: the fire stays open to the A return and its smoke rolls back up it. The intake entries pass over the fire without mixing with it.'
    }));

    var bar = addNode(addNode(addNode(panel(4, 5), 'A6', [0, -2], 'A5'), 'A7', [0, -4], 'A6'), 'D6', [6, -2], 'D5');
    problem(merge(bar, {
        level: 'Hard', title: 'Fresh air to the barricade',
        text: 'Get fresh air to the barricade and sweep out the methane.',
        fixed: merge(stoppings(['B4-C4', 'B2-C2', 'B1-C1']), { 'B3-C3': 'blown' }),
        labels: { A6: 'the A entry one cut past the face', A7: 'the barricade' },
        bad: { 'D5-D6': 'gas' }, patients: ['A7'], barricade: true, fab: 'A1', tools: { temp: 3, brattice: 2 },
        goals: [
            { type: 'reach', edges: ['A6-A7'], share: ALL_CURTAIN, label: 'All of the air going past the barricade (A7), with no methane in it' },
            { type: 'flush', edges: ['D5-D6'], share: ALL_CURTAIN, label: 'All of the air through the methane north of D5' }
        ],
        solution: { 'B3-C3': 'temp', 'B4-B5': 'temp', 'C4-C5': 'temp', 'A5-A6': 'brattice', 'D5-D6': 'brattice' },
        note: 'It takes all of the airflow from at least one opening to ventilate a barricade or remove methane (Miscellaneous 4, page 9), so send everything past both dead ends. Build a temporary stopping between B3 and C3, where the old one was blown out. Close the B entry between B4 and B5, so all of the air goes up the A entry to A5. Close the C entry between C4 and C5, so all of it crosses the face to D5. Then hang a curtain into each dead end: from A5 to the barricade at A7, and from D5 to D6. The barricade gets the air first, before it picks up any methane.'
    }));

    // ------------------------------------------------------------ Challenge

    // The unexplored A entry carries fresh intake air, so no right answer sends smoke through it.
    problem(merge(panel(5, 6, { intakeAt: 'B1' }), {
        level: 'Challenge', title: 'Smoke, barricade, unexplored',
        text: 'Clear the smoke without it reaching the barricade or changing the air into the unexplored area.',
        fixed: stoppings(['A2-B2', 'A3-B3', 'A4-B4', 'A5-B5', 'C4-D4', 'C3-D3', 'C2-D2', 'C1-D1']),
        unexplored: ['A1-A2', 'A2-A3', 'A3-A4', 'A4-A5', 'A5-A6', 'A1-B1', 'A6-B6'],
        bad: { 'B5-C5': 'smoke' }, barricade: true, fab: 'B1', patients: ['C3'], tools: { temp: 3 },
        goals: [
            { type: 'flush', edges: ['B5-C5'], share: ALL, label: 'All of the air through the smoke (B5 to C5)' },
            { type: 'clean', nodes: ['C3'], label: 'No smoke at the barricade (C3)' }
        ],
        solution: { 'C4-C5': 'temp', 'B6-C6': 'temp' },
        note: 'Closing the C entry between C4 and C5 turns its air back to the B entry and keeps the smoke away from the barricade at C3. Closing the face crosscut between B6 and C6 turns the air coming out of the unexplored area down to B5. All of the air then crosses the smoke from B5 to C5 and carries it out the D and E entries to the return. The A entry keeps the same fresh air it had, so nothing changes in the unexplored area and no smoke goes through it.'
    }));

    var sealFire = fireIn(panel(4, 5), 'A3-A4', 'F');
    problem(merge(sealFire, {
        level: 'Challenge', title: 'Seal the fire',
        text: 'Seal the fire and keep fresh air on the face.',
        fixed: stoppings(['B4-C4', 'B3-C3', 'B2-C2', 'B1-C1']),
        hot: ['A3-F', 'F-A4'], fab: 'A1', tools: { temp: 4 },
        goals: [
            { type: 'seal', fires: ['F'], label: 'The fire area sealed (no open way into it)' },
            FACE
        ],
        solution: { 'A2-A3': 'temp', 'A3-B3': 'temp', 'A4-B4': 'temp', 'A4-A5': 'temp' },
        note: 'The hot area means you cannot build right beside the fire, so seal it from the corners around it: every open way into A3 and A4. IG 7 says to keep air moving over the fire while you work, so close the last intake opening and the last return opening at the same time (page 5-31). Once sealed, the fire goes out for want of oxygen, and the intake air reaches the face up the B entry.'
    }));

    problem(merge(panel(4, 5), {
        level: 'Challenge', title: 'Two crews and a blown stopping',
        text: 'Ventilate both crews and the face.',
        fixed: merge(stoppings(['B1-C1']), { 'B2-C2': 'blown' }),
        crews: ['B3-C3', 'B4-C4'], fab: 'A1', tools: { regulator: 2, temp: 2 },
        goals: [
            { type: 'reach', edges: ['B4-C4'], share: 0, label: 'Some fresh air for the crew in the crosscut B4 to C4' },
            { type: 'reach', edges: ['B3-C3'], share: 0, label: 'Some fresh air for the crew in the crosscut B3 to C3' },
            { type: 'reach', edges: ['B5-C5'], share: 0.5, label: 'At least half the air across the face crosscut (B5 to C5)' }
        ],
        solution: { 'B2-C2': 'temp', 'B3-C3': 'regulator', 'B4-C4': 'regulator' },
        note: 'Build a temporary stopping between B2 and C2 first, where the blown one was, so the air goes on up the B entry. Then put a regulator in each crew\'s crosscut, between B3 and C3 and between B4 and C4. Each passes a little air for its crew and sends the rest on to the face crosscut between B5 and C5.'
    }));

    var contest = fireIn(addNode(panel(4, 6), 'B7', [2, -2], 'B6'), 'C4-D4', 'F');
    problem(merge(contest, {
        level: 'Challenge', title: 'Methane, a scoop, a fire and a blown stopping',
        text: 'Sweep out the methane without carrying it to the scoop or over the fire.',
        fixed: merge(stoppings(['B5-C5', 'B4-C4', 'B2-C2', 'B1-C1']), { 'B3-C3': 'blown' }),
        bad: { 'B6-B7': 'gas' }, equipment: ['D6'], fab: 'A1', tools: { temp: 4, brattice: 1 },
        goals: [
            { type: 'flush', edges: ['B6-B7'], share: ALL_CURTAIN, label: 'All of the air through the methane at the B face (B6 to B7)' },
            { type: 'starve', fires: ['F'], label: 'No air moving over the fire' }
        ],
        solution: { 'B3-C3': 'temp', 'B6-B7': 'brattice', 'C6-D6': 'temp', 'C4-F': 'temp' },
        note: 'Work it one hazard at a time. Build a temporary stopping between B3 and C3, where the blown one was, so the curtain from B6 to B7 has air moving past its mouth. Close the face crosscut between C6 and D6 so no air carries methane past the scoop at D6. Then close the fire crosscut on its intake side, between C4 and the fire, because the methane now goes down the C entry right past it.'
    }));
}
if (typeof module !== 'undefined' && module.exports) module.exports = coalMaps; else window.VENT_COAL_MAPS = coalMaps;
