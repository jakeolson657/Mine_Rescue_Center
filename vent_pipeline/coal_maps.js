/* Coal map problems for the Coal Ventilation Worksheet, from IG 7 Module 3.
 * Loaded by build_worksheet.js with "coal"; see that file for the grid, the
 * helpers and the checks. Coal words: entries run north to the face (the
 * highest row; row 1 is outby, by the shafts),
 * crosscuts join them, and stoppings (not bulkheads) separate intake from
 * return.
 */
function coalMaps(h) {
    var panel = h.panel, fireIn = h.fireIn, cross = h.cross, splitPanel = h.splitPanel, SEARCH = h.SEARCH, drop = h.drop, addNode = h.addNode, merge = h.merge, stoppings = h.stoppings, problem = h.problem;
    var FACE = { type: 'reach', edges: ['B5-C5'], label: 'Fresh air across the face crosscut (B5 to C5)' };

    // ------------------------------------------------------------ Easy

    problem(merge(panel(4, 5), {
        level: 'Easy', title: 'Check curtain pulled down',
        text: 'A run-through check curtain hangs in the crosscut between B2 and C2 so equipment can pass. It has been pulled down, and the air short-circuits there. You reported it, and the command center orders you to hang it back up. Tap the curtain to rehang it.',
        fixed: stoppings(['B4-C4', 'B3-C3', 'B1-C1']), doors: { 'B2-C2': 'checkDown' },
        fab: 'A1', tools: {},
        goals: [FACE],
        solution: { 'B2-C2': 'check' },
        note: 'A check curtain is fastened at the top only, so it closes behind you. If you find one down while exploring, leave it, report it, and wait for orders.'
    }));

    problem(merge(panel(4, 5), {
        level: 'Easy', title: 'Blown-out stopping',
        text: 'The permanent stopping in the crosscut between the B and C entries at row 3 was blown out. Intake air now short-circuits into the return before it reaches the face. The command center orders you to restore air to the face.',
        fixed: merge(stoppings(['B4-C4', 'B2-C2', 'B1-C1']), { 'B3-C3': 'blown' }),
        fab: 'A1', tools: { temp: 2 },
        goals: [FACE],
        solution: { 'B3-C3': 'temp' },
        note: 'A temporary stopping where the permanent one was blown out keeps the intake air separate from the return again, so it travels on to the face.'
    }));

    var over = splitPanel(5);
    problem(merge(over, {
        level: 'Easy', title: 'Return over the intake',
        text: 'This section has a return on each side. The A return crosses over the B and C intake entries on overcasts at B1 and C1 to reach the return shaft. The stopping between A3 and B3 was blown out, so intake air short-circuits into the A return there and little reaches the face. Restore air to the face crosscut from B5 to A5.',
        fixed: merge(over.fixed, { 'A3-B3': 'blown' }),
        fab: 'B2', tools: { temp: 2 },
        goals: [{ type: 'reach', edges: ['A5-B5'], share: 0.3, label: 'Fresh air across the face to the A return (B5 to A5)' }],
        solution: { 'A3-B3': 'temp' },
        note: 'An overcast is a sealed bridge: the return air passes over the intake at B1 and C1 without mixing with it. The stoppings between intake and return are what carry the air to the face.'
    }));

    var dead = addNode(panel(4, 5), 'B6', [2, -2], 'B5');
    problem(merge(dead, {
        level: 'Easy', title: 'Methane at the face',
        text: 'The B entry was driven one cut past the last open crosscut, to B6. No air is moving there and methane has built up at the face. The command center orders you to sweep it out with line brattice.',
        fixed: stoppings(['B4-C4', 'B3-C3', 'B2-C2', 'B1-C1']),
        bad: { 'B5-B6': 'gas' }, fab: 'A1', tools: { brattice: 1 },
        goals: [{ type: 'flush', edges: ['B5-B6'], label: 'Air moving through the methane at the face (B5 to B6)' }],
        solution: { 'B5-B6': 'brattice' },
        note: 'Line brattice is hung from the last open crosscut toward the face. Intake air goes in on one side of it and comes back out on the other.'
    }));

    // An air lock: two doors close together in the crosscut between B2 and C2.
    var lock = drop(panel(4, 5), ['B2-C2']);
    addNode(lock, 'L', [3, 6], 'B2');
    lock.edges.push('L-C2');
    problem(merge(lock, {
        level: 'Easy', title: 'Both air lock doors open',
        text: 'A pair of mine doors forms an air lock in the crosscut between B2 and C2. Someone left both doors open, and the intake air short-circuits through them. The command center orders you to restore air to the face. Tap a door to close it.',
        fixed: stoppings(['B4-C4', 'B3-C3', 'B1-C1']), doors: { 'B2-L': 'doorOpen', 'L-C2': 'doorOpen' },
        labels: { L: 'the middle of the air lock' },
        fab: 'A1', tools: {},
        goals: [FACE],
        solution: { 'B2-L': 'door' },
        note: 'One closed door is enough. That is why mine doors are hung in pairs: open and close them one at a time and the air lock always holds.'
    }));

    // ------------------------------------------------------------ Medium

    var leak = splitPanel(5);
    leak.edges.push('C1-C1o');
    leak.crossings[1].kind = 'damaged';
    leak.labels.C1o = 'C1 (damaged overcast)';
    problem(merge(leak, {
        level: 'Medium', title: 'Damaged overcast',
        text: 'The A return crosses over the intake entries on overcasts at B1 and C1. The overcast at C1 (drawn in red) was damaged by a roof fall, and intake air from the C entry is leaking straight up into the return there, so the face is short of air. A team cannot rebuild an overcast. Restore air to the face.',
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
        text: 'A fire (the red triangle) is burning in the crosscut between A4 and B4, and intake air is moving over it. The command center orders you to cut the air off the fire while keeping air on the face. Which side of the fire you build on matters.',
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
        text: 'The stopping between C3 and D3 was blown out. The E entry has not been explored yet. Restore fresh air to the face without changing the air going into the unexplored area.',
        fixed: merge(stoppings(['C4-D4', 'C2-D2', 'C1-D1']), { 'C3-D3': 'blown' }),
        unexplored: ['D5-E5', 'E4-E5', 'D4-E4', 'E3-E4', 'D3-E3', 'E2-E3', 'D2-E2', 'E1-E2', 'D1-E1'],
        fab: 'A1', tools: { temp: 2 },
        goals: [{ type: 'reach', edges: ['C5-D5'], label: 'Most of the air across the face to the D entry (C5 to D5)' }],
        solution: { 'C3-D3': 'temp' },
        note: 'The rule of thumb: do not change the ventilation into an unexplored area. Building in the D entry or any crosscut into E would.'
    }));

    var faces = addNode(addNode(panel(4, 5), 'B6', [2, -2], 'B5'), 'C6', [4, -2], 'C5');
    problem(merge(faces, {
        level: 'Medium', title: 'Methane at two faces',
        text: 'The B and C entries were both driven one cut past the last open crosscut. No air is moving at either face, and methane has built up in both. Sweep out both faces.',
        fixed: stoppings(['B4-C4', 'B3-C3', 'B2-C2', 'B1-C1']),
        bad: { 'B5-B6': 'gas', 'C5-C6': 'gas' }, fab: 'A1', tools: { brattice: 2 },
        goals: [
            { type: 'flush', edges: ['B5-B6'], label: 'Air moving through the methane at the B face' },
            { type: 'flush', edges: ['C5-C6'], label: 'Air moving through the methane at the C face' }
        ],
        solution: { 'B5-B6': 'brattice', 'C5-C6': 'brattice' },
        note: 'Every working face beyond the last open crosscut needs its own line curtain. The C face is on the return side, but air moving past its mouth still sweeps it, and the methane goes straight out the return.'
    }));

    problem(merge(panel(4, 5), {
        level: 'Medium', title: 'Smoke behind a check curtain',
        text: 'Smoke is trapped in the crosscut between B3 and C3, behind a hung check curtain, where no air moves. Everyone is out of the face area. The command center wants that smoke moved into the return.',
        fixed: stoppings(['B4-C4', 'B2-C2', 'B1-C1']), doors: { 'B3-C3': 'check' },
        bad: { 'B3-C3': 'smoke' }, fab: 'A1', tools: { temp: 2 },
        goals: [{ type: 'flush', edges: ['B3-C3'], label: 'Air moving through the smoke' }],
        solution: { 'B3-C3': 'checkDown' },
        note: 'Nothing needs to be built. Taking the curtain down lets intake air through the crosscut, and it carries the smoke straight into the return. Change a curtain only on orders from the command center.'
    }));

    var scoop = addNode(panel(4, 5), 'B6', [2, -2], 'B5');
    problem(merge(scoop, {
        level: 'Medium', title: 'Battery scoop in the return',
        text: 'Methane has built up at the B face, one cut past the last open crosscut. A battery-powered scoop is parked at D5, in the return. De-energizing the section does not shut off a battery, so treat the scoop as an ignition source. Sweep out the methane without carrying it to the scoop.',
        fixed: stoppings(['B4-C4', 'B3-C3', 'B2-C2', 'B1-C1']),
        bad: { 'B5-B6': 'gas' }, equipment: ['D5'], fab: 'A1', tools: { brattice: 1, temp: 2 },
        goals: [{ type: 'flush', edges: ['B5-B6'], label: 'Air moving through the methane at the B face' }],
        solution: { 'B5-B6': 'brattice', 'C5-D5': 'temp' },
        note: 'The curtain alone sends the methane across the face crosscut and past D5. A temporary stopping between C5 and D5 leaves no air moving past the scoop, so the methane goes down the C entry instead. One between D4 and D5 works too.'
    }));

    // ------------------------------------------------------------ Hard

    // A belt entry (B) between the intake (A) and the return (C), isolated by
    // stoppings, with a box check at its outby end and a belt regulator inby.
    var belt = panel(3, 5);
    problem(merge(belt, {
        level: 'Hard', title: 'Belt air',
        text: 'The B entry carries the conveyor belt. It must get its own small split of air: in through the box check at the outby end, along the belt, and out through the belt regulator between B4 and C4 into the return. The belt regulator was knocked out, so the belt entry now takes far too much air and the face is short. You have a regulator and a temporary stopping.',
        fixed: merge(stoppings(['A4-B4', 'A3-B3', 'A2-B2', 'B3-C3', 'B2-C2', 'B1-C1', 'B4-B5']), { 'A1-B1': 'boxcheck', 'B4-C4': 'blown' }),
        belt: ['B3-B4', 'B2-B3', 'B1-B2'],
        fab: 'A2', tools: { regulator: 1, temp: 1 },
        goals: [
            { type: 'reach', edges: ['B2-B3'], share: 0.03, label: 'Some fresh air (3% or more) along the belt' },
            { type: 'reach', edges: ['A5-B5'], share: 0.7, label: 'Most of the air (70% or more) across the face' }
        ],
        solution: { 'B4-C4': 'regulator' },
        note: 'A belt regulator is an opening in a stopping that lets a set amount of belt air into the return. A full stopping there would leave the belt with no air at all.'
    }));

    var faceFire = fireIn(panel(4, 5), 'C4-D4', 'F');
    problem(merge(faceFire, {
        level: 'Hard', title: 'Methane at face, fire in return',
        text: 'The stopping between B3 and C3 is out, so little air reaches the face and methane has built up across the face crosscut. There is a fire (the red triangle) in the return crosscut between C4 and D4. Sweep the methane from the face without carrying it over the fire.',
        fixed: merge(stoppings(['B4-C4', 'B2-C2', 'B1-C1']), { 'B3-C3': 'blown' }),
        bad: { 'B5-C5': 'gas' }, fab: 'A1', tools: { temp: 2 },
        goals: [
            { type: 'flush', edges: ['B5-C5'], share: 0.5, label: 'At least half the air through the methane at the face' },
            { type: 'starve', fires: ['F'], label: 'No air moving over the fire' }
        ],
        solution: { 'B3-C3': 'temp', 'C4-F': 'temp' },
        note: 'Rebuilding the stopping alone sweeps the methane down the C entry and across the fire, which could set off an explosion. The air crosses from C4 to D4, so close the C4 side of the fire too: that keeps air and methane off it. A stopping on the D4 side would leave the fire open to the C entry, and its smoke would roll back into it.'
    }));

    var beltFire = fireIn(panel(3, 5), 'B2-B3', 'F');
    problem(merge(beltFire, {
        level: 'Hard', title: 'Fire on the belt',
        text: 'The conveyor belt is burning in the B entry between B2 and B3 (the red triangle). Belt air is feeding the fire and carrying its smoke into the return. The shaded area on each side of the fire is too hot to work in. Cut the air off the fire while keeping air on the face.',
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
        text: 'The A return passes under the B and C intake entries through undercasts at B1 and C1. A fire (the red triangle) is burning in the return airway between the two undercasts. The shaded area there is too hot to work in. Cut the air off the fire while keeping fresh air on the face.',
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
        text: 'Miners have barricaded themselves at the far end of the A entry, two cuts past the last open crosscut. Methane has built up in the dead end north of D5. The stopping between B3 and C3 was blown out, so little air reaches the face. Get fresh air to the barricade and sweep out the methane.',
        fixed: merge(stoppings(['B4-C4', 'B2-C2', 'B1-C1']), { 'B3-C3': 'blown' }),
        labels: { A6: 'the A entry one cut past the face', A7: 'the barricade' },
        bad: { 'D5-D6': 'gas' }, patients: ['A7'], fab: 'A1', tools: { temp: 2, brattice: 2 },
        goals: [
            { type: 'reach', nodes: ['A7'], label: 'Fresh air moving past the barricade' },
            { type: 'flush', edges: ['D5-D6'], label: 'Air moving through the methane north of D5' }
        ],
        solution: { 'B3-C3': 'temp', 'A5-A6': 'brattice', 'D5-D6': 'brattice' },
        note: 'Line curtain needs air moving past its mouth, and with the stopping out too little air reaches either dead end. Rebuild the stopping first, then hang a curtain into each one. One curtain at the mouth carries air all the way to the barricade.'
    }));

    // ------------------------------------------------------------ Challenge

    problem(merge(panel(5, 6), {
        level: 'Challenge', title: 'Smoke, barricade, unexplored',
        text: 'Smoke fills the crosscut between B5 and C5. Miners are barricaded at C3. The E entry is unexplored. Move the smoke to the return without it reaching the barricade and without changing the air into the E entry.',
        fixed: stoppings(['C4-D4', 'C3-D3', 'C2-D2', 'C1-D1']),
        unexplored: ['D6-E6', 'E5-E6', 'D5-E5', 'E4-E5', 'D4-E4', 'E3-E4', 'D3-E3', 'E2-E3', 'D2-E2', 'E1-E2', 'D1-E1'],
        bad: { 'B5-C5': 'smoke' }, fab: 'A1', patients: ['C3'], tools: { temp: 3 },
        goals: [
            { type: 'flush', edges: ['B5-C5'], share: 0.5, label: 'At least half the air through the smoke' },
            { type: 'clean', nodes: ['C3'], label: 'No smoke at the barricade (C3)' }
        ],
        solution: { 'C4-C5': 'temp' },
        note: 'Closing the C entry between C4 and C5 stops the air coming up C from the south. The air from B then crosses through the smoke and leaves by D, away from the barricade. Anything built in D would change the air going into E.'
    }));

    var sealFire = fireIn(panel(4, 5), 'A3-A4', 'F');
    problem(merge(sealFire, {
        level: 'Challenge', title: 'Seal the fire',
        text: 'A fire (the red triangle) is burning in the A entry between A3 and A4, and intake air is feeding it. The shaded area on each side of it is too hot to work in. A fire goes out only once it is sealed and starved of oxygen. The command center orders you to seal the fire area while keeping fresh air on the face.',
        fixed: stoppings(['B4-C4', 'B3-C3', 'B2-C2', 'B1-C1']),
        hot: ['A3-F', 'F-A4'], fab: 'A1', tools: { temp: 4 },
        goals: [
            { type: 'seal', fires: ['F'], label: 'The fire area sealed (no open way into it)' },
            FACE
        ],
        solution: { 'A2-A3': 'temp', 'A3-B3': 'temp', 'A4-B4': 'temp', 'A4-A5': 'temp' },
        note: 'The hot area means you cannot build right beside the fire, so seal it from the corners around it: every open way into A3 and A4. Build the intake side (A3, where the air comes from) first, so the fire is starved and its smoke is not pushed back at you, then close the A4 side. Once sealed, the fire goes out for want of oxygen, and the intake air reaches the face up the B entry.'
    }));

    problem(merge(panel(4, 5), {
        level: 'Challenge', title: 'Two crews and a blown stopping',
        text: 'Crews are building in the crosscuts between B4 and C4 and between B3 and C3, and each needs some fresh air. A full stopping in either would leave its crew with none. The stopping between B2 and C2 has been blown out, so the face is short of air.',
        fixed: merge(stoppings(['B1-C1']), { 'B2-C2': 'blown' }),
        fab: 'A1', tools: { regulator: 2, temp: 2 },
        goals: [
            { type: 'reach', edges: ['B4-C4'], share: 0.08, label: 'Some fresh air (8% or more) in the crosscut B4 to C4' },
            { type: 'reach', edges: ['B3-C3'], share: 0.08, label: 'Some fresh air (8% or more) in the crosscut B3 to C3' },
            { type: 'reach', edges: ['B5-C5'], share: 0.5, label: 'At least half the air across the face crosscut' }
        ],
        solution: { 'B2-C2': 'temp', 'B3-C3': 'regulator', 'B4-C4': 'regulator' },
        note: 'Rebuild the blown stopping first, then put a regulator in each crew\'s crosscut. Each one passes a little air for its crew and sends the rest on to the face.'
    }));

    var contest = fireIn(addNode(panel(4, 6), 'B7', [2, -2], 'B6'), 'C4-D4', 'F');
    problem(merge(contest, {
        level: 'Challenge', title: 'Methane, a scoop, a fire and a blown stopping',
        text: 'Methane has built up at the B face, one cut past the last open crosscut. A battery-powered scoop is parked at D6, in the return. A fire (the red triangle) is burning in the return crosscut between C4 and D4. The stopping between B3 and C3 was blown out, so little air reaches the face. Sweep out the methane without carrying it to the scoop or over the fire.',
        fixed: merge(stoppings(['B5-C5', 'B4-C4', 'B2-C2', 'B1-C1']), { 'B3-C3': 'blown' }),
        bad: { 'B6-B7': 'gas' }, equipment: ['D6'], fab: 'A1', tools: { temp: 4, brattice: 1 },
        goals: [
            { type: 'flush', edges: ['B6-B7'], label: 'Air moving through the methane at the B face' },
            { type: 'starve', fires: ['F'], label: 'No air moving over the fire' }
        ],
        solution: { 'B3-C3': 'temp', 'B6-B7': 'brattice', 'C6-D6': 'temp', 'C4-F': 'temp' },
        note: 'Work it one hazard at a time. Rebuild the blown stopping so the curtain has air moving past its mouth. Close the face crosscut to D6 so no air carries methane past the scoop. Then close the fire crosscut on its intake side, between C4 and the fire, because the methane now goes down the C entry right past it.'
    }));
}
if (typeof module !== 'undefined' && module.exports) module.exports = coalMaps; else window.VENT_COAL_MAPS = coalMaps;
