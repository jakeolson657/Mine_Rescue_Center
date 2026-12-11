/* Coal map problems for the Coal Ventilation Worksheet, from IG 7 Module 3.
 * Loaded by build_worksheet.js with "coal"; see that file for the grid, the
 * helpers and the checks. Coal words: entries run north to the face (row 1),
 * crosscuts join them, and stoppings (not bulkheads) separate intake from
 * return.
 */
function coalMaps(h) {
    var panel = h.panel, drop = h.drop, addNode = h.addNode, merge = h.merge, stoppings = h.stoppings, problem = h.problem;
    var FACE = { type: 'reach', edges: ['B1-C1'], label: 'Fresh air across the face crosscut (B1 to C1)' };

    // ------------------------------------------------------------ Easy

    problem(merge(panel(4, 5), {
        level: 'Easy', title: 'Check curtain pulled down',
        text: 'A run-through check curtain hangs in the crosscut between B4 and C4 so equipment can pass. It has been pulled down, and the air short-circuits there. You reported it, and the command center orders you to hang it back up. Tap the curtain to rehang it.',
        fixed: stoppings(['B2-C2', 'B3-C3', 'B5-C5']), doors: { 'B4-C4': 'checkDown' },
        fab: 'A5', tools: {},
        goals: [FACE],
        solution: { 'B4-C4': 'check' },
        note: 'A check curtain is fastened at the top only, so it closes behind you. If you find one down while exploring, leave it, report it, and wait for orders.'
    }));

    problem(merge(panel(4, 5), {
        level: 'Easy', title: 'Blown-out stopping',
        text: 'The permanent stopping in the crosscut between the B and C entries at row 3 was blown out. Intake air now short-circuits into the return before it reaches the face. The command center orders you to restore air to the face.',
        fixed: merge(stoppings(['B2-C2', 'B4-C4', 'B5-C5']), { 'B3-C3': 'blown' }),
        fab: 'A5', tools: { temp: 2 },
        goals: [FACE],
        solution: { 'B3-C3': 'temp' },
        note: 'A temporary stopping where the permanent one was blown out keeps the intake air separate from the return again, so it travels on to the face.'
    }));

    problem(merge(panel(4, 5), {
        level: 'Easy', title: 'Stopping out by the shafts',
        text: 'The stopping in the last crosscut before the shafts, between B5 and C5, is gone. Most of the intake air now goes straight across to the return and back out the exhaust shaft. Restore air to the face.',
        fixed: stoppings(['B2-C2', 'B3-C3', 'B4-C4']),
        fab: 'A5', tools: { temp: 2 },
        goals: [FACE],
        solution: { 'B5-C5': 'temp' },
        note: 'Air takes the easiest way to the fan. The stoppings between intake and return are what carry it up to the face, and a missing one near the shafts robs the whole section.'
    }));

    var dead = addNode(panel(4, 5), 'B0', [2, -2], 'B1');
    problem(merge(dead, {
        level: 'Easy', title: 'Methane at the face',
        text: 'The B entry was driven one cut past the last open crosscut, to B0. No air is moving there and methane has built up at the face. The command center orders you to sweep it out with line brattice.',
        fixed: stoppings(['B2-C2', 'B3-C3', 'B4-C4', 'B5-C5']),
        bad: { 'B1-B0': 'gas' }, fab: 'A5', tools: { brattice: 1 },
        goals: [{ type: 'flush', edges: ['B1-B0'], label: 'Air moving through the methane at the face (B1 to B0)' }],
        solution: { 'B1-B0': 'brattice' },
        note: 'Line brattice is hung from the last open crosscut toward the face. Intake air goes in on one side of it and comes back out on the other.'
    }));

    // An air lock: two doors close together in the crosscut between B4 and C4.
    var lock = drop(panel(4, 5), ['B4-C4']);
    addNode(lock, 'L', [3, 6], 'B4');
    lock.edges.push('L-C4');
    problem(merge(lock, {
        level: 'Easy', title: 'Both air lock doors open',
        text: 'A pair of mine doors forms an air lock in the crosscut between B4 and C4. Someone left both doors open, and the intake air short-circuits through them. The command center orders you to restore air to the face. Tap a door to close it.',
        fixed: stoppings(['B2-C2', 'B3-C3', 'B5-C5']), doors: { 'B4-L': 'doorOpen', 'L-C4': 'doorOpen' },
        labels: { L: 'the middle of the air lock' },
        fab: 'A5', tools: {},
        goals: [FACE],
        solution: { 'B4-L': 'door' },
        note: 'One closed door is enough. That is why mine doors are hung in pairs: open and close them one at a time and the air lock always holds.'
    }));

    // ------------------------------------------------------------ Medium

    problem(merge(panel(4, 5), {
        level: 'Medium', title: 'Two stoppings out after a blast',
        text: 'An explosion blew out two stoppings between the B and C entries. Bring fresh air back to the face crosscut.',
        fixed: merge(stoppings(['B3-C3', 'B5-C5']), { 'B2-C2': 'blown', 'B4-C4': 'blown' }),
        fab: 'A5', tools: { temp: 3 },
        goals: [FACE],
        solution: { 'B2-C2': 'temp', 'B4-C4': 'temp' },
        note: 'Fixing only the lower stopping still lets the air cut across at row 2, short of the face.'
    }));

    problem(merge(panel(4, 5), {
        level: 'Medium', title: 'Fire in a crosscut',
        text: 'There is a fire in the crosscut between A2 and B2, and intake air is feeding it. The command center orders you to keep air off the fire while keeping air on the face.',
        fixed: stoppings(['B2-C2', 'B3-C3', 'B4-C4', 'B5-C5']),
        bad: { 'A2-B2': 'smoke' }, fire: ['A2-B2'], fab: 'A5', tools: { temp: 2 },
        goals: [
            { type: 'still', edges: ['A2-B2'], label: 'No air crossing the fire' },
            FACE
        ],
        solution: { 'A2-B2': 'temp' },
        note: 'Never feed air to a fire. Closing the crosscut keeps air off it while both intake entries still carry air to the face.'
    }));

    problem(merge(panel(5, 5), {
        level: 'Medium', title: 'Leave the unexplored area alone',
        text: 'The stopping between C3 and D3 was blown out. The E entry has not been explored yet. Restore fresh air to the face without changing the air going into the unexplored area.',
        fixed: merge(stoppings(['C2-D2', 'C4-D4', 'C5-D5']), { 'C3-D3': 'blown' }),
        unexplored: ['D1-E1', 'E1-E2', 'D2-E2', 'E2-E3', 'D3-E3', 'E3-E4', 'D4-E4', 'E4-E5', 'D5-E5'],
        fab: 'A5', tools: { temp: 2 },
        goals: [{ type: 'reach', edges: ['C1-D1'], label: 'Most of the air across the face to the D entry (C1 to D1)' }],
        solution: { 'C3-D3': 'temp' },
        note: 'The rule of thumb: do not change the ventilation into an unexplored area. Building in the D entry or any crosscut into E would.'
    }));

    var faces = addNode(addNode(panel(4, 5), 'B0', [2, -2], 'B1'), 'C0', [4, -2], 'C1');
    problem(merge(faces, {
        level: 'Medium', title: 'Methane at two faces',
        text: 'The B and C entries were both driven one cut past the last open crosscut. No air is moving at either face, and methane has built up in both. Sweep out both faces.',
        fixed: stoppings(['B2-C2', 'B3-C3', 'B4-C4', 'B5-C5']),
        bad: { 'B1-B0': 'gas', 'C1-C0': 'gas' }, fab: 'A5', tools: { brattice: 2 },
        goals: [
            { type: 'flush', edges: ['B1-B0'], label: 'Air moving through the methane at the B face' },
            { type: 'flush', edges: ['C1-C0'], label: 'Air moving through the methane at the C face' }
        ],
        solution: { 'B1-B0': 'brattice', 'C1-C0': 'brattice' },
        note: 'Every working face beyond the last open crosscut needs its own line curtain. The C face is on the return side, but air moving past its mouth still sweeps it, and the methane goes straight out the return.'
    }));

    problem(merge(panel(4, 5), {
        level: 'Medium', title: 'Smoke behind a check curtain',
        text: 'Smoke is trapped in the crosscut between B3 and C3, behind a hung check curtain, where no air moves. Everyone is out of the face area. The command center wants that smoke moved into the return.',
        fixed: stoppings(['B2-C2', 'B4-C4', 'B5-C5']), doors: { 'B3-C3': 'check' },
        bad: { 'B3-C3': 'smoke' }, fab: 'A5', tools: { temp: 2 },
        goals: [{ type: 'flush', edges: ['B3-C3'], label: 'Air moving through the smoke' }],
        solution: { 'B3-C3': 'checkDown' },
        note: 'Nothing needs to be built. Taking the curtain down lets intake air through the crosscut, and it carries the smoke straight into the return. Change a curtain only on orders from the command center.'
    }));

    var scoop = addNode(panel(4, 5), 'B0', [2, -2], 'B1');
    problem(merge(scoop, {
        level: 'Medium', title: 'Battery scoop in the return',
        text: 'Methane has built up at the B face, one cut past the last open crosscut. A battery-powered scoop is parked at D1, in the return. De-energizing the section does not shut off a battery, so treat the scoop as an ignition source. Sweep out the methane without carrying it to the scoop.',
        fixed: stoppings(['B2-C2', 'B3-C3', 'B4-C4', 'B5-C5']),
        bad: { 'B1-B0': 'gas' }, equipment: ['D1'], fab: 'A5', tools: { brattice: 1, temp: 2 },
        goals: [{ type: 'flush', edges: ['B1-B0'], label: 'Air moving through the methane at the B face' }],
        solution: { 'B1-B0': 'brattice', 'C1-D1': 'temp' },
        note: 'The curtain alone sends the methane across the face crosscut and past D1. A temporary stopping between C1 and D1 leaves no air moving past the scoop, so the methane goes down the C entry instead. One between D1 and D2 works too.'
    }));

    // ------------------------------------------------------------ Hard

    // A belt entry (B) between the intake (A) and the return (C), isolated by
    // stoppings, with a box check at its outby end and a belt regulator inby.
    var belt = panel(3, 5);
    problem(merge(belt, {
        level: 'Hard', title: 'Belt air',
        text: 'The B entry carries the conveyor belt. It must get its own small split of air: in through the box check at the outby end, along the belt, and out through the belt regulator between B2 and C2 into the return. The belt regulator was knocked out, so the belt entry now takes far too much air and the face is short. You have a regulator and a temporary stopping.',
        fixed: merge(stoppings(['A2-B2', 'A3-B3', 'A4-B4', 'B3-C3', 'B4-C4', 'B5-C5', 'B1-B2']), { 'A5-B5': 'boxcheck', 'B2-C2': 'blown' }),
        belt: ['B2-B3', 'B3-B4', 'B4-B5'],
        fab: 'A4', tools: { regulator: 1, temp: 1 },
        goals: [
            { type: 'reach', edges: ['B3-B4'], share: 0.03, label: 'Some fresh air (3% or more) along the belt' },
            { type: 'reach', edges: ['A1-B1'], share: 0.7, label: 'Most of the air (70% or more) across the face' }
        ],
        solution: { 'B2-C2': 'regulator' },
        note: 'A belt regulator is an opening in a stopping that lets a set amount of belt air into the return. A full stopping there would leave the belt with no air at all.'
    }));

    problem(merge(panel(4, 5), {
        level: 'Hard', title: 'Methane at face, fire in return',
        text: 'The stopping between B3 and C3 is out, so little air reaches the face and methane has built up across the face crosscut. There is a fire in the return crosscut between C2 and D2. Sweep the methane from the face without carrying it over the fire.',
        fixed: merge(stoppings(['B2-C2', 'B4-C4', 'B5-C5']), { 'B3-C3': 'blown' }),
        bad: { 'B1-C1': 'gas', 'C2-D2': 'smoke' }, fire: ['C2-D2'], fab: 'A5', tools: { temp: 2 },
        goals: [
            { type: 'flush', edges: ['B1-C1'], share: 0.5, label: 'At least half the air through the methane at the face' },
            { type: 'still', edges: ['C2-D2'], label: 'No air crossing the fire' }
        ],
        solution: { 'B3-C3': 'temp', 'C2-D2': 'temp' },
        note: 'Rebuilding the stopping alone sweeps the methane down the C entry and across the fire, which could set off an explosion. Closing the fire crosscut too keeps air and methane off the fire.'
    }));

    var beltFire = panel(3, 5);
    problem(merge(beltFire, {
        level: 'Hard', title: 'Fire on the belt',
        text: 'The conveyor belt is burning in the B entry between B3 and B4. Belt air is feeding the fire and carrying its smoke into the return. The shaded fire area is too hot to work in. Cut the air off the fire while keeping air on the face.',
        fixed: merge(stoppings(['A2-B2', 'A3-B3', 'A4-B4', 'B3-C3', 'B4-C4', 'B5-C5', 'B1-B2']), { 'A5-B5': 'boxcheck', 'B2-C2': 'regulator' }),
        belt: ['B2-B3', 'B3-B4', 'B4-B5'],
        bad: { 'B3-B4': 'smoke' }, fire: ['B3-B4'], hot: ['B3-B4'], fab: 'A4', tools: { temp: 2 },
        goals: [
            { type: 'still', edges: ['B3-B4'], label: 'No air moving over the fire' },
            { type: 'reach', edges: ['A1-B1'], label: 'Fresh air across the face (A1 to B1)' }
        ],
        solution: { 'B4-B5': 'temp' },
        note: 'Belt air comes in through the box check and leaves by the belt regulator. A temporary stopping across the belt entry outby the fire turns the rest of the belt entry into a dead end, so no air feeds the fire. One inby the fire, between B2 and B3, works too.'
    }));

    var two = addNode(panel(4, 5), 'D0', [6, -2], 'D1');
    problem(merge(two, {
        level: 'Hard', title: 'Dead end in the return',
        text: 'Methane has built up in the dead end north of D1. A blown stopping between B2 and C2 means little air reaches the face or D1. Sweep out the methane.',
        fixed: merge(stoppings(['B3-C3', 'B4-C4', 'B5-C5']), { 'B2-C2': 'blown' }),
        bad: { 'D1-D0': 'gas' }, fab: 'A5', tools: { temp: 1, brattice: 1 },
        goals: [{ type: 'flush', edges: ['D1-D0'], label: 'Air moving through the methane in the dead end' }],
        solution: { 'B2-C2': 'temp', 'D1-D0': 'brattice' },
        note: 'Line brattice needs air moving past its mouth. First fix the short circuit so air reaches D1, then hang the brattice.'
    }));

    var bar = addNode(addNode(addNode(panel(4, 5), 'A0', [0, -2], 'A1'), 'Ax', [0, -4], 'A0'), 'D0', [6, -2], 'D1');
    problem(merge(bar, {
        level: 'Hard', title: 'Fresh air to the barricade',
        text: 'Miners have barricaded themselves at the far end of the A entry, two cuts past the last open crosscut. Methane has built up in the dead end north of D1. The stopping between B3 and C3 was blown out, so little air reaches the face. Get fresh air to the barricade and sweep out the methane.',
        fixed: merge(stoppings(['B2-C2', 'B4-C4', 'B5-C5']), { 'B3-C3': 'blown' }),
        labels: { A0: 'the A entry one cut past the face', Ax: 'the barricade' },
        bad: { 'D1-D0': 'gas' }, patients: ['Ax'], fab: 'A5', tools: { temp: 2, brattice: 2 },
        goals: [
            { type: 'reach', nodes: ['Ax'], label: 'Fresh air moving past the barricade' },
            { type: 'flush', edges: ['D1-D0'], label: 'Air moving through the methane north of D1' }
        ],
        solution: { 'B3-C3': 'temp', 'A1-A0': 'brattice', 'D1-D0': 'brattice' },
        note: 'Line curtain needs air moving past its mouth, and with the stopping out too little air reaches either dead end. Rebuild the stopping first, then hang a curtain into each one. One curtain at the mouth carries air all the way to the barricade.'
    }));

    // ------------------------------------------------------------ Challenge

    problem(merge(panel(5, 6), {
        level: 'Challenge', title: 'Smoke, barricade, unexplored',
        text: 'Smoke fills the crosscut between B2 and C2. Miners are barricaded at C4. The E entry is unexplored. Move the smoke to the return without it reaching the barricade and without changing the air into the E entry.',
        fixed: stoppings(['C3-D3', 'C4-D4', 'C5-D5', 'C6-D6']),
        unexplored: ['D1-E1', 'E1-E2', 'D2-E2', 'E2-E3', 'D3-E3', 'E3-E4', 'D4-E4', 'E4-E5', 'D5-E5', 'E5-E6', 'D6-E6'],
        bad: { 'B2-C2': 'smoke' }, fab: 'A6', patients: ['C4'], tools: { temp: 3 },
        goals: [
            { type: 'flush', edges: ['B2-C2'], share: 0.5, label: 'At least half the air through the smoke' },
            { type: 'clean', nodes: ['C4'], label: 'No smoke at the barricade (C4)' }
        ],
        solution: { 'C2-C3': 'temp' },
        note: 'Closing the C entry between C2 and C3 stops the air coming up C from the south. The air from B then crosses through the smoke and leaves by D, away from the barricade. Anything built in D would change the air going into E.'
    }));

    problem(merge(panel(4, 5), {
        level: 'Challenge', title: 'Cut the air off a fire from outby',
        text: 'A fire is burning in the A entry between A2 and A3, and intake air is feeding it. The shaded fire area is too hot to work in, so nothing can be built there. Stop the air moving over the fire while keeping fresh air on the face.',
        fixed: stoppings(['B2-C2', 'B3-C3', 'B4-C4', 'B5-C5']),
        bad: { 'A2-A3': 'smoke' }, fire: ['A2-A3'], hot: ['A2-A3', 'A2-B2'], fab: 'A5', tools: { temp: 3 },
        goals: [
            { type: 'still', edges: ['A2-A3'], label: 'No air moving over the fire' },
            FACE
        ],
        solution: { 'A3-A4': 'temp', 'A3-B3': 'temp' },
        note: 'Air only moves through an airway that leads somewhere. Closing A3 off from A4 and from B3 turns the A entry below the fire into a dead end, so nothing moves over the fire. Both stoppings are outby the fire, where the team can work, and the intake air reaches the face up the B entry.'
    }));

    problem(merge(panel(4, 5), {
        level: 'Challenge', title: 'Two crews and a blown stopping',
        text: 'Crews are building in the crosscuts between B2 and C2 and between B3 and C3, and each needs some fresh air. A full stopping in either would leave its crew with none. The stopping between B4 and C4 has been blown out, so the face is short of air.',
        fixed: merge(stoppings(['B5-C5']), { 'B4-C4': 'blown' }),
        fab: 'A5', tools: { regulator: 2, temp: 2 },
        goals: [
            { type: 'reach', edges: ['B2-C2'], share: 0.08, label: 'Some fresh air (8% or more) in the crosscut B2 to C2' },
            { type: 'reach', edges: ['B3-C3'], share: 0.08, label: 'Some fresh air (8% or more) in the crosscut B3 to C3' },
            { type: 'reach', edges: ['B1-C1'], share: 0.5, label: 'At least half the air across the face crosscut' }
        ],
        solution: { 'B4-C4': 'temp', 'B3-C3': 'regulator', 'B2-C2': 'regulator' },
        note: 'Rebuild the blown stopping first, then put a regulator in each crew\'s crosscut. Each one passes a little air for its crew and sends the rest on to the face.'
    }));

    var contest = addNode(panel(4, 6), 'B0', [2, -2], 'B1');
    problem(merge(contest, {
        level: 'Challenge', title: 'Methane, a scoop, a fire and a blown stopping',
        text: 'Methane has built up at the B face, one cut past the last open crosscut. A battery-powered scoop is parked at D1, in the return. A fire is burning in the return crosscut between C3 and D3. The stopping between B4 and C4 was blown out, so little air reaches the face. Sweep out the methane without carrying it to the scoop or over the fire.',
        fixed: merge(stoppings(['B2-C2', 'B3-C3', 'B5-C5', 'B6-C6']), { 'B4-C4': 'blown' }),
        bad: { 'B1-B0': 'gas', 'C3-D3': 'smoke' }, fire: ['C3-D3'], equipment: ['D1'], fab: 'A6', tools: { temp: 4, brattice: 1 },
        goals: [
            { type: 'flush', edges: ['B1-B0'], label: 'Air moving through the methane at the B face' },
            { type: 'still', edges: ['C3-D3'], label: 'No air crossing the fire' }
        ],
        solution: { 'B4-C4': 'temp', 'B1-B0': 'brattice', 'C1-D1': 'temp', 'C3-D3': 'temp' },
        note: 'Work it one hazard at a time. Rebuild the blown stopping so the curtain has air moving past its mouth. Close the face crosscut to D1 so no air carries methane past the scoop. Then close the fire crosscut, because the methane now goes down the C entry right past it.'
    }));
}
if (typeof module !== 'undefined' && module.exports) module.exports = coalMaps; else window.VENT_COAL_MAPS = coalMaps;
