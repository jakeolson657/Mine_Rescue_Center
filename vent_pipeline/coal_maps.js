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
    var FACE = { type: 'reach', edges: ['C9-E9'], label: 'Most of the air across the face crosscut (D9)' };
    // For maps that start with smoke on the face.
    var CLEAN_FACE = { type: 'reach', edges: ['C9-E9'], label: 'Fresh air across the face crosscut (D9)' };

    // ------------------------------------------------------------ Easy

    problem(merge(panel(4, 5), {
        level: 'Easy', title: 'Check curtain pulled down',
        learn: ['check'],
        text: 'Send most of the air to the face.',
        fixed: stoppings(['C7-E7', 'C5-E5', 'C1-E1']), doors: { 'C3-E3': 'checkDown' },
        fab: 'A1',
        goals: [FACE],
        solution: { 'C3-E3': 'check' },
        note: 'Hung again at D3, the curtain stops the short circuit, and the intake air goes on up the A and C entries to the face. A check curtain is fastened at the top only, so it closes behind you. If you find one down while exploring, leave it and report it. The command center decides what to change.'
    }));

    problem(merge(panel(4, 5), {
        level: 'Easy', title: 'Blown-out stopping',
        learn: ['stoppings'],
        text: 'Send most of the air to the face.',
        fixed: merge(stoppings(['C7-E7', 'C3-E3', 'C1-E1']), { 'C5-E5': 'blown' }),
        fab: 'A1',
        goals: [FACE],
        solution: { 'C5-E5': 'temp' },
        note: 'A temporary stopping at D5, where the permanent one was blown out, keeps the intake air separate from the return again, so it travels on up the A and C entries to the face and across from C9 to E9.'
    }));

    var over = splitPanel(5);
    problem(merge(over, {
        level: 'Easy', title: 'Return over the intake',
        learn: ['stoppings', 'overcasts'],
        text: 'Send more air across the A side of the face.',
        fixed: merge(over.fixed, { 'A5-C5': 'blown' }),
        fab: 'C3',
        goals: [{ type: 'reach', edges: ['A9-C9'], share: 0.3, label: 'More air across the face to the A return (B9)' }],
        solution: { 'A5-C5': 'temp' },
        note: 'A temporary stopping at B5 closes the short circuit, so the intake air goes on up the C entry to C9 and across the face to A9. An overcast is a sealed bridge: the return air coming down the A entry passes over the intake at C1 and E1 without mixing with it.'
    }));

    var dead = addNode(panel(4, 5), 'C11', [2, -2], 'C9');
    problem(merge(dead, {
        level: 'Easy', title: 'Methane at the face',
        learn: ['linecurtain'],
        text: 'Sweep out the methane.',
        fixed: stoppings(['C7-E7', 'C5-E5', 'C3-E3', 'C1-E1']),
        bad: { 'C9-C11': 'gas' }, fab: 'A1',
        goals: [{ type: 'flush', edges: ['C9-C11'], share: ALL_CURTAIN, label: 'All of the air through the methane at the face (C10)' }],
        solution: { 'C9-C11': 'brattice' },
        note: 'Line curtain is hung from the last open crosscut at C9 up toward the face at C10. Intake air crossing from A9 goes up one side of it, sweeps the face, and comes back down the other side and on to E9 and the return.'
    }));

    // An air lock: two doors close together in the crosscut between C3 and E3.
    var lock = drop(panel(4, 5), ['C3-E3']);
    addNode(lock, 'L', [3, 6], 'C3');
    lock.edges.push('L-E3');
    problem(merge(lock, {
        level: 'Easy', title: 'Both air lock doors open',
        learn: ['doors'],
        text: 'Send most of the air to the face.',
        fixed: stoppings(['C7-E7', 'C5-E5', 'C1-E1']), doors: { 'C3-L': 'doorOpen', 'L-E3': 'doorOpen' },
        labels: { L: 'the middle of the air lock' },
        fab: 'A1',
        goals: [FACE],
        solution: { 'C3-L': 'door' },
        note: 'One closed door, on either side of D3, is enough to stop the short circuit, and the air goes on to the face. That is why mine doors are hung in pairs: open and close them one at a time and the air lock always holds.'
    }));

    // ------------------------------------------------------------ Medium

    var leak = splitPanel(5);
    leak.edges.push('E1-E1o');
    leak.crossings[1].kind = 'damaged';
    leak.labels.E1o = 'E1 (damaged overcast)';
    problem(merge(leak, {
        level: 'Medium', title: 'Damaged overcast',
        learn: ['overcasts'],
        text: 'Send more air across both sides of the face.',
        fixed: merge(leak.fixed, { 'E1-E1o': 'leak' }),
        fab: 'C3',
        goals: [
            { type: 'reach', edges: ['A9-C9'], share: 0.3, label: 'More air across the face to the A return (B9)' },
            { type: 'reach', edges: ['E9-G9'], share: 0.3, label: 'More air across the face to the G return (F9)' }
        ],
        solution: { 'E1-E3': 'temp' },
        note: 'The leak can only be fed from the E entry below the overcast. A temporary stopping across the E entry at E2 leaves nothing moving at E1, so no intake air reaches the leak, and the C and E entries still carry the air to the face through the crosscut at row 3. Building in the return over the overcast would cut off the A return.'
    }));

    var xcFire = fireIn(panel(4, 5), 'A7-C7', 'F');
    problem(merge(xcFire, {
        level: 'Medium', title: 'Fire in a crosscut',
        learn: ['fires'],
        text: 'Seal the fire and keep fresh air on the face.',
        fixed: stoppings(['C7-E7', 'C5-E5', 'C3-E3', 'C1-E1']),
        fab: 'A1',
        goals: [
            { type: 'seal', fires: ['F'], label: 'Every way to the fire closed' },
            CLEAN_FACE
        ],
        solution: { 'A7-F': 'temp', 'F-C7': 'temp' },
        note: 'To seal a fire, close every way to it. That keeps oxygen out until it smothers. This one has two: from A7, where the air comes from, and from C7. A temporary stopping on each side seals it, and the smoke that was going up the C entry to the face clears. With only the A7 side closed, the fire is starved but still open to the C entry. With only the C7 side closed, it is still fed from A7 and its smoke rolls back into the A entry.'
    }));

    problem(merge(panel(5, 5), {
        level: 'Medium', title: 'Leave the unexplored area alone',
        learn: ['unexplored', 'stoppings'],
        text: 'Send most of the air to the face without changing the air into the unexplored area.',
        fixed: merge(stoppings(['E7-G7', 'E3-G3', 'E1-G1']), { 'E5-G5': 'blown' }),
        unexplored: ['G9-I9', 'I7-I9', 'G7-I7', 'I5-I7', 'G5-I5', 'I3-I5', 'G3-I3', 'I1-I3', 'G1-I1'],
        fab: 'A1',
        goals: [{ type: 'reach', edges: ['E9-G9'], label: 'Most of the air across the face to the G entry (F9)' }],
        solution: { 'E5-G5': 'temp' },
        note: 'A temporary stopping at F5, where the permanent one was blown out, sends the air on up to the face and across from E9 to G9. Building in the G entry or in any crosscut from G into the I entry would change the air going into the unexplored area.'
    }));

    var faces = addNode(addNode(panel(4, 5), 'C11', [2, -2], 'C9'), 'E11', [4, -2], 'E9');
    problem(merge(faces, {
        level: 'Medium', title: 'Methane at two faces',
        learn: ['linecurtain'],
        text: 'Sweep out both faces.',
        fixed: stoppings(['C7-E7', 'C5-E5', 'C3-E3', 'C1-E1']),
        bad: { 'C9-C11': 'gas', 'E9-E11': 'gas' }, fab: 'A1',
        goals: [
            { type: 'flush', edges: ['C9-C11'], share: ALL_CURTAIN, label: 'All of the air through the methane at the C face (C10)' },
            { type: 'flush', edges: ['E9-E11'], share: ALL_CURTAIN, label: 'All of the air through the methane at the E face (E10)' }
        ],
        solution: { 'C9-C11': 'brattice', 'E9-E11': 'brattice' },
        note: 'Each dead end needs its own line curtain: one from C9 up into C10 and one from E9 up into E10. The E face is on the return side, but air moving across the face crosscut past E9 still sweeps it, and the methane goes straight out the E and G returns.'
    }));

    problem(merge(panel(4, 5), {
        level: 'Medium', title: 'Smoke behind a check curtain',
        learn: ['smoke', 'check'],
        text: 'Move the smoke into the return.',
        fixed: stoppings(['C7-E7', 'C3-E3', 'C1-E1']), doors: { 'C5-E5': 'check' },
        bad: { 'C5-E5': 'smoke' }, fab: 'A1',
        goals: [{ type: 'flush', edges: ['C5-E5'], share: ALL, label: 'All of the air through the smoke (D5)' }],
        solution: { 'C5-E5': 'checkDown', 'C9-E9': 'temp' },
        note: 'Take the curtain down at D5 to open the crosscut into the return. That alone clears nothing in a contest: it takes all of the airflow from at least one opening to remove smoke (Miscellaneous 4, page 9), and most of the air would still go around by the face. Close the face crosscut at D9 so the crosscut at row 5 is the only way across, and everything goes through the smoke and out the return. Change a curtain only on orders from the command center.'
    }));

    var scoop = addNode(panel(4, 5), 'C11', [2, -2], 'C9');
    problem(merge(scoop, {
        level: 'Medium', title: 'Battery scoop in the return',
        learn: ['ignition', 'linecurtain'],
        text: 'Sweep out the methane without carrying it to the scoop.',
        fixed: stoppings(['C7-E7', 'C5-E5', 'C3-E3', 'C1-E1']),
        bad: { 'C9-C11': 'gas' }, equipment: ['G9'], fab: 'A1',
        goals: [{ type: 'flush', edges: ['C9-C11'], share: ALL_CURTAIN, label: 'All of the air through the methane at the C face (C10)' }],
        solution: { 'E9-G9': 'temp', 'C9-C11': 'brattice' },
        note: 'Order matters. Build the temporary stopping at F9 first, so no air moves past the scoop at G9. Then hang the curtain from C9 up into C10, and the methane goes down the E entry instead. Hang the curtain first and the methane crosses the face to the scoop before the stopping is up. A stopping at G8 works too.'
    }));

    // ------------------------------------------------------------ Hard

    // A belt entry (B) between the intake (A) and the return (C), isolated by
    // stoppings, with a box check at its outby end and a belt regulator inby.
    var belt = panel(3, 5);
    problem(merge(belt, {
        level: 'Hard', title: 'Belt air',
        learn: ['belts'],
        text: 'Ventilate the belt and the face.',
        fixed: merge(stoppings(['A7-C7', 'A5-C5', 'A3-C3', 'C5-E5', 'C3-E3', 'C1-E1', 'C7-C9']), { 'A1-C1': 'boxcheck', 'C7-E7': 'blown' }),
        belt: ['C5-C7', 'C3-C5', 'C1-C3'],
        fab: 'A3',
        goals: [
            { type: 'reach', edges: ['C3-C5'], share: 0, label: 'Some fresh air along the belt (C entry)' },
            { type: 'reach', edges: ['A9-C9'], share: 0.7, label: 'Most of the air across the face (B9)' }
        ],
        solution: { 'C7-E7': 'regulator' },
        note: 'Put the regulator at D7, where the stopping was blown out. A belt regulator is an opening in a stopping that lets some of the belt air out into the return. A full stopping there would leave the belt with no air at all.'
    }));

    var faceFire = fireIn(panel(4, 5), 'E7-G7', 'F');
    problem(merge(faceFire, {
        level: 'Hard', title: 'Methane at the face, fire in the return',
        learn: ['ignition', 'fires'],
        text: 'Seal the fire and sweep the methane from the face.',
        fixed: merge(stoppings(['C7-E7', 'C3-E3', 'C1-E1']), { 'C5-E5': 'blown' }),
        bad: { 'C9-E9': 'gas' }, fab: 'A1',
        goals: [
            { type: 'flush', edges: ['C9-E9'], share: ALL, label: 'All of the air through the methane at the face (D9)' },
            { type: 'seal', fires: ['F'], label: 'Every way to the fire closed (F7)' }
        ],
        solution: { 'E7-F': 'temp', 'F-G7': 'temp', 'C5-E5': 'temp' },
        note: 'Order matters. Seal the fire first, with a temporary stopping on each side of it: from E7, where the air comes from, and from G7. Then rebuild the stopping at D5 to sweep the methane from the face. Rebuilding D5 first pushes the methane down the E entry and over the fire at F7 (Rule 31, 30 points). With only the E7 side closed, the fire is still open to the G entry, where the methane also goes out.'
    }));

    var beltFire = fireIn(panel(3, 5), 'C3-C5', 'F');
    problem(merge(beltFire, {
        level: 'Hard', title: 'Fire on the belt',
        learn: ['fires', 'belts'],
        text: 'Seal the fire and keep fresh air on the face.',
        fixed: merge(stoppings(['A7-C7', 'A5-C5', 'A3-C3', 'C5-E5', 'C3-E3', 'C1-E1', 'C7-C9']), { 'A1-C1': 'boxcheck', 'C7-E7': 'regulator' }),
        belt: ['C5-C7', 'F-C5', 'C3-F', 'C1-C3'],
        hot: ['C3-F', 'F-C5'], fab: 'A3',
        goals: [
            { type: 'seal', fires: ['F'], label: 'Every way to the fire closed' },
            { type: 'reach', edges: ['A9-C9'], label: 'Fresh air across the face (B9)' }
        ],
        solution: { 'C1-C3': 'temp', 'C5-C7': 'temp' },
        note: 'The stoppings on both sides of the belt entry already hold, so the fire has two open ways: outby from C1, where belt air comes in through the box check, and inby toward C7 and the belt regulator. It is too hot to build right beside it, so close the belt entry at C2 and at C6. With only the outby side closed, the fire is starved but still open to the belt entry inby and the return.'
    }));

    var under = fireIn(splitPanel(5, 'undercast'), 'C1o-E1o', 'F');
    problem(merge(under, {
        level: 'Hard', title: 'Fire between the undercasts',
        learn: ['fires', 'overcasts'],
        text: 'Seal the fire and keep fresh air on the face.',
        hot: ['C1o-F', 'F-E1o'], fab: 'C3',
        goals: [
            { type: 'seal', fires: ['F'], label: 'Every way to the fire closed' },
            { type: 'reach', edges: ['E9-G9'], share: 0.3, label: 'Fresh air across the face to the G return (F9)' }
        ],
        solution: { 'A1-C1o': 'temp', 'E1o-G1': 'temp' },
        note: 'The return air comes down the A entry, under C1 and past the fire toward E1 and the G entry, so the fire has two open ways. Close both, outside the hot area: between A1 and the undercast at C1, and at F1. With only the A1 side closed, the fire is still open to the G return. With only F1 closed, it is open to the A return and its smoke rolls back up it. The intake entries pass over the fire without mixing with it, so the face still gets fresh air.'
    }));

    var bar = addNode(addNode(addNode(panel(4, 5), 'A11', [0, -2], 'A9'), 'A13', [0, -4], 'A11'), 'G11', [6, -2], 'G9');
    problem(merge(bar, {
        level: 'Hard', title: 'Fresh air to the barricade',
        learn: ['smoke', 'linecurtain'],
        text: 'Get fresh air to the barricade and sweep out the methane.',
        fixed: merge(stoppings(['C7-E7', 'C3-E3', 'C1-E1']), { 'C5-E5': 'blown' }),
        bad: { 'G9-G11': 'gas' }, barricade: { edge: 'A11-A13', at: 0.5, person: 1 }, fab: 'A1',
        goals: [
            { type: 'reach', edges: ['A11-A13'], share: ALL_CURTAIN, label: 'All of the air going past the barricade (A10), with no methane in it' },
            { type: 'flush', edges: ['G9-G11'], share: ALL_CURTAIN, label: 'All of the air through the methane in the dead end (G10)' }
        ],
        solution: { 'C5-E5': 'temp', 'C7-C9': 'temp', 'E7-E9': 'temp', 'A9-A11': 'brattice', 'G9-G11': 'brattice' },
        note: 'It takes all of the airflow from at least one opening to ventilate a barricade or remove methane (Miscellaneous 4, page 9), so send everything past both dead ends. Build a temporary stopping at D5, where the permanent one was blown out. Close the C entry at C8, so all of the air goes up the A entry to A9. Close the E entry at E8, so all of it crosses the face to G9. Then hang a curtain into each dead end: from A9 to the barricade in A10, and from G9 up into G10. The barricade gets the air first, before it picks up any methane.'
    }));

    // ------------------------------------------------------------ Challenge

    // The unexplored A entry carries fresh intake air, so no right answer sends smoke through it.
    problem(merge(panel(5, 6, { intakeAt: 'C1' }), {
        level: 'Challenge', title: 'Smoke, barricade, unexplored',
        learn: ['smoke', 'unexplored'],
        text: 'Clear the smoke without it reaching the barricade or changing the air into the unexplored area.',
        fixed: stoppings(['A3-C3', 'A5-C5', 'A7-C7', 'A9-C9', 'E7-G7', 'E5-G5', 'E3-G3', 'E1-G1']),
        unexplored: ['A1-A3', 'A3-A5', 'A5-A7', 'A7-A9', 'A9-A11', 'A1-C1', 'A11-C11'],
        bad: { 'C9-E9': 'smoke' }, barricade: { edge: 'E5-G5', at: 0.21, person: 0.49, wall: 0.76 }, fab: 'C1',
        goals: [
            { type: 'flush', edges: ['C9-E9'], share: ALL, label: 'All of the air through the smoke (D9)' },
            { type: 'clean', nodes: ['E5'], label: 'No smoke in front of the barricade (E5)' }
        ],
        solution: { 'E7-E9': 'temp', 'C11-E11': 'temp' },
        note: 'Closing the E entry at E8 turns its air back to the C entry and keeps the smoke away from the barricade at F5. Closing the face crosscut at D11 turns the air coming out of the unexplored area down to C9. All of the air then crosses the smoke from C9 to E9 and carries it out the G and I entries to the return. The A entry keeps the same fresh air it had, so nothing changes in the unexplored area and no smoke goes through it.'
    }));

    var sealFire = fireIn(panel(4, 5), 'A5-A7', 'F');
    problem(merge(sealFire, {
        level: 'Challenge', title: 'Seal the fire',
        learn: ['fires'],
        text: 'Seal the fire and keep fresh air on the face.',
        fixed: stoppings(['C7-E7', 'C5-E5', 'C3-E3', 'C1-E1']),
        hot: ['A5-F', 'F-A7'], fab: 'A1',
        goals: [
            { type: 'seal', fires: ['F'], label: 'The fire area sealed (no open way into it)' },
            CLEAN_FACE
        ],
        solution: { 'A3-A5': 'temp', 'A5-C5': 'temp', 'A7-C7': 'temp', 'A7-A9': 'temp' },
        note: 'The hot area means you cannot build right beside the fire, so seal it from the corners around it: every open way into A5 and A7. IG 7 says to keep air moving over the fire while you build, so close the last intake opening and the last return opening at the same time (page 5-31). Once it is sealed, the fire smothers, and the intake air reaches the face up the C entry.'
    }));

    problem(merge(panel(4, 5), {
        level: 'Challenge', title: 'Two crews and a blown-out stopping',
        learn: ['regulators', 'stoppings'],
        text: 'Ventilate both crews and the face.',
        fixed: merge(stoppings(['C1-E1']), { 'C3-E3': 'blown' }),
        crews: ['C5-E5', 'C7-E7'], fab: 'A1',
        goals: [
            { type: 'reach', edges: ['C7-E7'], share: 0, label: 'Some fresh air for the crew in the crosscut at D7' },
            { type: 'reach', edges: ['C5-E5'], share: 0, label: 'Some fresh air for the crew in the crosscut at D5' },
            { type: 'reach', edges: ['C9-E9'], share: 0.5, label: 'At least half the air across the face crosscut (D9)' }
        ],
        solution: { 'C3-E3': 'temp', 'C5-E5': 'regulator', 'C7-E7': 'regulator' },
        note: 'Build a temporary stopping at D3 first, where the permanent one was blown out, so the air goes on up the C entry. Then put a regulator in each crew\'s crosscut, at D5 and at D7. Each passes a little air for its crew and sends the rest on to the face crosscut at D9.'
    }));

    var contest = fireIn(addNode(panel(4, 6), 'C13', [2, -2], 'C11'), 'E7-G7', 'F');
    problem(merge(contest, {
        level: 'Challenge', title: 'Methane, a scoop, a fire and a blown-out stopping',
        learn: ['ignition', 'fires', 'linecurtain'],
        text: 'Seal the fire and sweep out the methane without carrying it to the scoop.',
        fixed: merge(stoppings(['C9-E9', 'C7-E7', 'C3-E3', 'C1-E1']), { 'C5-E5': 'blown' }),
        bad: { 'C11-C13': 'gas' }, equipment: ['G11'], fab: 'A1',
        goals: [
            { type: 'flush', edges: ['C11-C13'], share: ALL_CURTAIN, label: 'All of the air through the methane at the C face (C12)' },
            { type: 'seal', fires: ['F'], label: 'Every way to the fire closed' }
        ],
        solution: { 'E7-F': 'temp', 'F-G7': 'temp', 'E11-G11': 'temp', 'C5-E5': 'temp', 'C11-C13': 'brattice' },
        note: 'Work it one hazard at a time. Seal the fire first, with a temporary stopping on each side of it, from E7 and from G7, because the methane will go down the E entry right past it. Close the face crosscut at F11 so no air carries methane past the scoop at G11. Then build a temporary stopping at D5, where the permanent one was blown out, to send the air up to the face. Hang the curtain from C11 up into C12 last, once nothing the methane passes can set it off.'
    }));
}
if (typeof module !== 'undefined' && module.exports) module.exports = coalMaps; else window.VENT_COAL_MAPS = coalMaps;
