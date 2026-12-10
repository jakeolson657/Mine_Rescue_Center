/* Air measurement and rule problems for the Coal Ventilation Worksheet, from
 * IG 7 Module 3 (pages 3-23 to 3-34 and the General Review on 3-53): Q = A x V,
 * anemometer and smoke tube readings, the 0.9 quarter-point correction and
 * Visual 17's chart, the magnehelic, and building controls.
 *
 * kind "calc": a number to type; `answer` with a +/- `tolerance`.
 * kind "choice": pick one of `choices`; `answer` is its index.
 */
var VENT_COAL_CALCS = [
    {
        kind: 'calc', level: 'Air measurement', title: 'Area of an entry',
        text: 'An entry is 20 feet wide and 6.5 feet high. What is its cross-sectional area?',
        answer: 130, tolerance: 0.5, unit: 'sq ft',
        steps: ['Area = width x height', '20 ft x 6.5 ft = 130 sq ft']
    },
    {
        kind: 'calc', level: 'Air measurement', title: 'Quantity from an anemometer',
        text: 'Your anemometer traverse gives a corrected velocity of 300 feet per minute in an entry 19 feet wide and 6 feet high. Report the quantity of air.',
        answer: 34200, tolerance: 1, unit: 'cfm',
        steps: ['Area = 19 ft x 6 ft = 114 sq ft', 'Quantity = Area x Velocity', '114 sq ft x 300 ft/min = 34,200 cfm']
    },
    {
        kind: 'calc', level: 'Air measurement', title: 'A short anemometer reading',
        text: 'The anemometer reads 250 feet of travel after a 30-second traverse. What is the velocity in feet per minute?',
        answer: 500, tolerance: 0.5, unit: 'ft/min',
        steps: ['30 seconds is 0.5 minute', 'Velocity = 250 ft / 0.5 min = 500 ft/min', 'A reading taken for less than a minute must be converted to feet per minute.']
    },
    {
        kind: 'calc', level: 'Air measurement', title: 'Smoke tube conversion chart',
        text: 'Taking quarter-point readings, the smoke clouds average 10 seconds to travel 20 feet. Using the formula behind the smoke tube conversion chart (Visual 17), what is the corrected velocity?',
        answer: 108, tolerance: 0.5, unit: 'ft/min',
        steps: ['Velocity = distance / time x 60 x 0.9', '20 ft / 10 s = 2 ft per second', '2 x 60 = 120 ft/min, x 0.9 = 108 ft/min', 'The chart gives the same: 10 seconds over 20 feet reads 108.']
    },
    {
        kind: 'calc', level: 'Air measurement', title: 'Quarter-point correction',
        text: 'Smoke tube readings at the four quarter points average 70 feet per minute. Quarter-point readings run about 10 percent high. What is the corrected velocity?',
        answer: 63, tolerance: 0.5, unit: 'ft/min',
        steps: ['Corrected velocity = average x 0.9', '70 ft/min x 0.9 = 63 ft/min', 'Or take 10 percent (7) off the average: 70 - 7 = 63.']
    },
    {
        kind: 'calc', level: 'Air measurement', title: 'The Module 3 example',
        text: 'A smoke cloud takes 23 seconds to travel 25 feet in an airway with an area of 200 square feet. Using 23 seconds = 0.38 minute, as the guide does, how much air is moving (no correction)?',
        answer: 13140, tolerance: 70, unit: 'cfm',
        steps: ['23 / 60 = 0.38 minute', 'Velocity = 25 ft / 0.38 min = 65.7 ft/min', 'Quantity = 200 sq ft x 65.7 ft/min = 13,140 cfm']
    },
    {
        kind: 'choice', level: 'Air measurement', title: 'Which instrument?',
        text: 'The command center wants a reading in the main intake, where the air is moving at about 2,500 feet per minute. What do you use?',
        choices: ['A smoke tube', 'A medium-velocity (regular) anemometer', 'A high-velocity anemometer', 'A magnehelic'],
        answer: 2,
        steps: ['A smoke tube is for slow air, below 120 ft/min.', 'A medium-velocity anemometer covers 120 to 2,000 ft/min.', 'A high-velocity anemometer covers 2,000 to 10,000 ft/min.']
    },
    {
        kind: 'choice', level: 'Air measurement', title: 'Before opening a door',
        text: 'Your team is about to open a door in an air lock, and conditions on the other side are not known. Which instrument shows which way the air pressure is pushing on the door?',
        choices: ['An anemometer', 'A smoke tube', 'A magnehelic', 'A multi-gas detector'],
        answer: 2,
        steps: ['A magnehelic reads the pressure difference across a door, stopping or other structure in inches of water, and shows which way it pushes.', 'A fire or explosion can reverse or short-circuit the air, so check before you open anything.', 'Hold it level and upright when you zero it and when you read it.']
    },
    {
        kind: 'choice', level: 'Building controls', title: 'Building in methane',
        text: 'You are ordered to put up a temporary stopping where the methane reads above 1 percent. What does the guide say?',
        choices: ['Use only inflatable stoppings', 'Leave a corner open for the methane to get out', 'Use non-sparking tools, nails and spads', 'Never enter such an atmosphere'],
        answer: 2,
        steps: ['Above 1 percent methane, use non-sparking tools, nails and spads, and non-sparking shovels to fill in around the stopping, so a spark cannot cause an ignition.']
    },
    {
        kind: 'choice', level: 'Building controls', title: 'Where the stopping goes',
        text: 'Why is a temporary stopping built at least 4 to 6 feet into the crosscut?',
        choices: ['To leave room to build a permanent stopping later', 'To protect it from another explosion', 'To keep it away from a fire in the entry', 'All of the above'],
        answer: 0,
        steps: ['Setting it 4 to 6 feet in leaves room for the permanent stopping that will replace it.', 'Pick a spot with good roof and ribs and little debris, and test the roof first.']
    },
    {
        kind: 'choice', level: 'Rules', title: 'A curtain down',
        text: 'While exploring, your team finds a check curtain pulled down. Air is short-circuiting past the working place. What do you do?',
        choices: ['Hang it back up right away', 'Leave it as it is, report it, and wait for orders from the command center', 'Build a temporary stopping beside it', 'Prop the nearest door open to balance the air'],
        answer: 1,
        steps: ['Never alter ventilation without orders from the command center.', 'The wrong change could push gas or smoke onto survivors, feed a fire, move explosive gas over a hot spot, or change the air at the fresh air base.']
    },
    {
        kind: 'choice', level: 'Rules', title: 'The main fan',
        text: 'While teams are underground exploring, the main fan should be:',
        choices: ['Kept running', 'Monitored all the time', 'Both kept running and monitored', 'Shut off until the mine is explored'],
        answer: 2,
        steps: ['An authorized person should watch or guard the fan so it runs without stopping and nobody changes it without orders from the command center.', 'If the fan goes down and conditions turn hazardous, teams are withdrawn.']
    }
];
if (typeof module !== 'undefined' && module.exports) module.exports = VENT_COAL_CALCS; else window.VENT_COAL_CALCS = VENT_COAL_CALCS;
