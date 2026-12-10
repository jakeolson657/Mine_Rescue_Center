/* Air measurement problems for the Ventilation Worksheet, from IG 6 Module 3
 * (pages 3-15 to 3-20): Q = A x V, smoke tube timing and the 0.9 correction,
 * anemometer readings, and which instrument to use.
 *
 * kind "calc": a number to type; `answer` with a +/- `tolerance`.
 * kind "choice": pick one of `choices`; `answer` is its index.
 */
var VENT_CALCS = [
    {
        kind: 'calc', level: 'Air measurement', title: 'Area of an airway',
        text: 'A drift is 18 feet wide and 12 feet high. What is its cross-sectional area?',
        answer: 216, tolerance: 0.5, unit: 'sq ft',
        steps: ['Area = width x height', '18 ft x 12 ft = 216 sq ft']
    },
    {
        kind: 'calc', level: 'Air measurement', title: 'Quantity from an anemometer',
        text: 'Your anemometer traverse gives a corrected velocity of 350 feet per minute in an airway 20 feet wide and 10 feet high. How much air is moving?',
        answer: 70000, tolerance: 1, unit: 'cfm',
        steps: ['Area = 20 ft x 10 ft = 200 sq ft', 'Quantity = Area x Velocity', '200 sq ft x 350 ft/min = 70,000 cfm']
    },
    {
        kind: 'calc', level: 'Air measurement', title: 'A short anemometer reading',
        text: 'The anemometer reads 150 feet of travel after a 30-second traverse. What is the velocity in feet per minute?',
        answer: 300, tolerance: 0.5, unit: 'ft/min',
        steps: ['30 seconds is 0.5 minute', 'Velocity = 150 ft / 0.5 min = 300 ft/min', 'A reading taken for less than a minute must be converted to feet per minute.']
    },
    {
        kind: 'calc', level: 'Air measurement', title: 'Smoke tube velocity',
        text: 'You measure off 25 feet. The smoke cloud takes 20 seconds to travel it. What is the air velocity in feet per minute (before any correction)?',
        answer: 75, tolerance: 0.5, unit: 'ft/min',
        steps: ['20 seconds / 60 = 0.333 minute', 'Velocity = 25 ft / 0.333 min = 75 ft/min']
    },
    {
        kind: 'calc', level: 'Air measurement', title: 'Quarter-point correction',
        text: 'Smoke tube readings at the four quarter points average 80 feet per minute. Quarter-point readings run about 10 percent high. What is the corrected velocity?',
        answer: 72, tolerance: 0.5, unit: 'ft/min',
        steps: ['Corrected velocity = average x 0.9', '80 ft/min x 0.9 = 72 ft/min']
    },
    {
        kind: 'calc', level: 'Air measurement', title: 'The Module 3 example',
        text: 'A smoke cloud takes 23 seconds to travel 25 feet in an airway with an area of 200 square feet. Using 23 seconds = 0.38 minute, as the guide does, how much air is moving (no correction)?',
        answer: 13140, tolerance: 70, unit: 'cfm',
        steps: ['23 / 60 = 0.38 minute', 'Velocity = 25 ft / 0.38 min = 65.7 ft/min', 'Quantity = 200 sq ft x 65.7 ft/min = 13,140 cfm']
    },
    {
        kind: 'choice', level: 'Air measurement', title: 'Which instrument?',
        text: 'The air in a crosscut is barely moving, well under 120 feet per minute, and you cannot tell which way it is going. What do you use?',
        choices: ['A medium-velocity anemometer', 'A high-velocity anemometer', 'A smoke tube', 'A multi-gas detector'],
        answer: 2,
        steps: ['A smoke tube shows the direction and velocity of slow air, below 120 ft/min.', 'A medium-velocity anemometer covers 120 to 2,000 ft/min, and a high-velocity one 2,000 to 10,000 ft/min.']
    },
    {
        kind: 'choice', level: 'Air measurement', title: 'Who changes the air?',
        text: 'Your team finds a check curtain pulled down. Air is short-circuiting past the working area. What do you do?',
        choices: ['Hang it back up right away', 'Leave it, report it, and wait for orders from the command center', 'Build a temporary bulkhead beside it', 'Prop the nearest door open to balance the air'],
        answer: 1,
        steps: ['Never alter ventilation without orders from the command center.', 'The wrong change could push smoke or gas onto survivors, feed a fire, or move explosive gas over a hot spot.']
    }
];
if (typeof module !== 'undefined') module.exports = VENT_CALCS; else window.VENT_CALCS = VENT_CALCS;
