/* Benching trainer: inspect, assemble and test a breathing apparatus.
 *
 * Everything runs in the browser from the unit's JSON (pages/bench_trainer_<slug>.json,
 * passed in as #trainer-data). Modes follow the NIOSH BG 4 Benching Trainer:
 * Tutorial, Intro (no bugs), Quick Bench (random bugs) and instructor Scenarios.
 * As at a contest bench there are two apparatus: a disassembled one to examine
 * and assemble (the visual apparatus) and an assembled one to test (the test
 * apparatus), which may only be opened once it fails a test. Scoring follows the
 * contest discount sheet, so the lower the total the better. Testing is on a
 * simulated Dräger RZ 7000 and Sentinel, in the order the Instructions for Use
 * and the contest rules give.
 */
(function () {
    'use strict';

    var DATA = JSON.parse(document.getElementById('trainer-data').textContent);
    var APP = document.getElementById('bt-app');
    var PARTS = DATA.parts;
    var PART = {};
    PARTS.forEach(function (p) { PART[p.id] = p; });
    var TESTS = DATA.tests;
    var TEST = {};
    TESTS.forEach(function (t) { TEST[t.id] = t; });
    var REQUIRED = TESTS.filter(function (t) { return !t.optional; });
    var CONNS = DATA.connections || [];
    var TIME_LIMIT = 30 * 60;   // seconds allowed for the problem
    var STORE = 'bt-' + DATA.slug + '-';

    // ------------------------------------------------------------ helpers

    function h(tag, attrs) {
        var el = document.createElement(tag);
        if (attrs) {
            Object.keys(attrs).forEach(function (k) {
                var v = attrs[k];
                if (v == null || v === false) return;
                if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
                else if (k === 'class') el.className = v;
                else if (k === 'text') el.textContent = v;
                else if (k === 'html') el.innerHTML = v;
                else if (k === 'style') el.style.cssText = v;
                else if (v === true) el.setAttribute(k, '');
                else el.setAttribute(k, v);
            });
        }
        for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
        return el;
    }
    function add(el, c) {
        if (c == null || c === false) return;
        if (Array.isArray(c)) { c.forEach(function (x) { add(el, x); }); return; }
        el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    }
    function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
    function pick(list) { return list[Math.floor(Math.random() * list.length)]; }
    function shuffle(list) {
        list = list.slice();
        for (var i = list.length - 1; i > 0; i--) {
            var j = Math.floor(Math.random() * (i + 1));
            var t = list[i]; list[i] = list[j]; list[j] = t;
        }
        return list;
    }
    function shortName(b) { return b.name.replace(/ \([^)]*\)$/, ""); }   // "Damaged ... disk (no visible sign)" in a log line
    function lc(text) { return text.charAt(0).toLowerCase() + text.slice(1); }   // keeps O-ring and O₂
    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function mmss(sec) {
        sec = Math.max(0, Math.round(sec));
        return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
    }
    function fixed(v, d) { return (Math.round(v * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d); }
    function load(key, dflt) {
        try { var v = localStorage.getItem(STORE + key); return v == null ? dflt : JSON.parse(v); }
        catch (e) { return dflt; }
    }
    function save(key, v) { try { localStorage.setItem(STORE + key, JSON.stringify(v)); } catch (e) { /* private mode */ } }
    function bugOf(partId, bugId) {
        var p = PART[partId];
        for (var i = 0; i < p.bugs.length; i++) if (p.bugs[i].id === bugId) return p.bugs[i];
        return null;
    }
    function modelUrl(part, bug) {
        if (!DATA.model_base || !part.model) return null;
        return DATA.model_base + part.model + (bug && bug.view ? '-' + bug.id : '') + '.glb';
    }
    function imageUrl(view, bug) {
        var name = view.id + (bug && bug.view === view.id ? '-' + bug.id : '');
        return DATA.image_base + name + '.webp';
    }

    // ------------------------------------------------------------ sound

    var audio = { ctx: null, on: load('sound', true), hiss: null };
    function ctx() {
        if (!audio.on) return null;
        if (!audio.ctx) {
            var AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return null;
            audio.ctx = new AC();
        }
        return audio.ctx;
    }
    function beep(n, freq) {
        var c = ctx();
        if (!c) return;
        for (var i = 0; i < (n || 1); i++) {
            var o = c.createOscillator(), g = c.createGain();
            o.frequency.value = freq || 2600;
            o.type = 'square';
            var t = c.currentTime + i * 0.22;
            g.gain.setValueAtTime(0.0001, t);
            g.gain.exponentialRampToValueAtTime(0.05, t + 0.01);
            g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
            o.connect(g); g.connect(c.destination);
            o.start(t); o.stop(t + 0.16);
        }
    }
    function setHiss(level) {
        var c = audio.on ? audio.ctx : null;
        if (!c) {
            if (audio.hiss) audio.hiss.gain.gain.value = 0;
            return;
        }
        if (!audio.hiss) {
            var buf = c.createBuffer(1, c.sampleRate, c.sampleRate), d = buf.getChannelData(0);
            for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
            var src = c.createBufferSource(); src.buffer = buf; src.loop = true;
            var f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 2500;
            var g = c.createGain(); g.gain.value = 0;
            src.connect(f); f.connect(g); g.connect(c.destination); src.start();
            audio.hiss = { gain: g };
        }
        audio.hiss.gain.gain.value = level ? 0.025 : 0;
    }

    // ------------------------------------------------------------ session

    var S = null;          // the benching session
    var SIM = null;        // tester and apparatus state while testing
    var timerId = null;
    var simId = null;

    function newSession(opts) {
        var bugs = {}, testBugs = {};
        var vis = (opts.bugs && opts.bugs.visual) || {}, tst = (opts.bugs && opts.bugs.test) || {};
        PARTS.forEach(function (p) { bugs[p.id] = vis[p.id] || null; testBugs[p.id] = tst[p.id] || null; });
        S = {
            mode: opts.mode,
            title: opts.title,
            player: playerName() || randomName(),
            timed: opts.timed !== false,
            limit: !!opts.limit,        // the contest's 30 minutes
            warned: false,
            hideChecklist: !!opts.hideChecklist,
            hideSteps: !!opts.hideChecklist,
            bugs: bugs,                 // the visual (disassembled) apparatus
            testBugs: testBugs,         // the test (assembled) apparatus
            initialBugs: JSON.parse(JSON.stringify(bugs)),
            initialTestBugs: JSON.parse(JSON.stringify(testBugs)),
            installed: {},
            inspected: {},
            checks: {},
            calls: {},                  // connections called "connected or good"
            charged: {},                // one-time discounts already given
            swaps: [],
            needless: 0,                // good parts swapped: a warning, then discounts
            log: [],
            rzLog: [],
            tests: {},
            seqDiscount: 0,
            continuing: [],
            opened: false,              // the test apparatus may be opened once a test fails
            everConnected: false,
            ready: { mask: false, cover: false },
            phase: 'bench',
            t0: Date.now(),
            tEnd: null,
        };
        PARTS.forEach(function (p) { S.installed[p.id] = false; });
        SIM = null;
        startClock();
        renderBench();
        if (opts.mode === 'tutorial') coach.start();
    }

    function randomName() { return 'Benchman ' + (1000 + Math.floor(Math.random() * 9000)); }

    // The benchman's name: on the member's account when signed in, else in this browser.
    var ACCOUNT = DATA.account || null;
    function playerName() { return ACCOUNT ? ACCOUNT.name : load('player', ''); }
    function savePlayer(name) {
        name = (name || '').trim().slice(0, 40);
        if (!ACCOUNT) { save('player', name); return; }
        if (name === ACCOUNT.name) return;
        ACCOUNT.name = name;
        var tok = document.querySelector('[name=csrfmiddlewaretoken]');
        var body = new FormData();
        body.append('name', name);
        fetch(ACCOUNT.save_url, { method: 'POST', body: body, credentials: 'same-origin',
            headers: { 'X-CSRFToken': tok ? tok.value : '' } }).catch(function () { /* offline: kept for this visit */ });
    }
    function elapsed() { return ((S.tEnd || Date.now()) - S.t0) / 1000; }
    function startClock() {
        clearInterval(timerId);
        timerId = setInterval(function () {
            if (!S || S.tEnd) return;
            var el = document.getElementById('bt-clock'), sec = elapsed();
            if (el) { el.textContent = mmss(sec); el.classList.toggle('late', S.limit && sec >= TIME_LIMIT - 300); }
            if (!S.limit) return;
            if (!S.warned && sec >= TIME_LIMIT - 300) { S.warned = true; beep(2, 1500); notice('Five minutes remaining to work the problem.'); }
            if (sec >= TIME_LIMIT) finish('Time is up: 30 minutes is the most allowed for the problem. Work after the clock stops is not counted.');
        }, 500);
    }
    var toast = null;
    function notice(text) {
        if (toast) { toast.remove(); toast = null; }
        if (!text) return;
        var el = toast = h('div', { class: 'bt-toast', role: 'status', text: text });
        document.body.appendChild(el);
        setTimeout(function () { el.remove(); if (toast === el) toast = null; }, 7000);
    }
    function logInstall(text, pts) { S.log.push({ t: elapsed(), text: text, pts: pts }); }
    function logRz(text, pts) { S.rzLog.push({ t: elapsed(), text: text, pts: pts }); }
    function partsToInstall() { return PARTS.filter(function (p) { return !S.installed[p.id]; }); }
    function notPassed(t) { return !S.tests[t.id] || S.tests[t.id].status !== 'pass'; }
    function testBugsLeft() { return PARTS.some(function (p) { return S.testBugs[p.id]; }); }
    function seen(b) { return !b.test_only; }     // a bug the eye can find
    function felt(b) { return !!b.effect; }       // a bug a test can find

    // A connection the benchman calls "connected or good" as it is made.
    function callButton(c) {
        var tag = h('em', { text: S.calls[c.id] ? 'called' : 'call: connected or good' });
        var b = h('button', { type: 'button', class: 'bt-call' + (S.calls[c.id] ? ' on' : ''), 'data-act': 'call', 'data-call': c.id,
            onclick: function () {
                if (S.calls[c.id]) return;
                S.calls[c.id] = true;
                b.classList.add('on'); tag.textContent = 'called';
                (c.part === 'tester' ? logRz : logInstall)(c.name + ': connected or good', null);
                coach.emit('call'); coach.emit('call:' + c.id);
            } }, h('span', { text: c.name }), tag);
        return b;
    }
    function chargeCall(c) {   // a connection made without calling it
        if (S.calls[c.id] || S.charged['call:' + c.id]) return;
        S.charged['call:' + c.id] = true;
        (c.part === 'tester' ? logRz : logInstall)('Did not call ' + lc(c.name) + ' connected or good', -1);
    }

    // ------------------------------------------------------------ menu

    var SCENARIOS_READY = false;   // the editor below is built; switch on when it is ready to ship
    var MODES = [
        { id: 'tutorial', name: 'Tutorial', text: 'Step-by-step introduction to the trainer: inspect and install one part, then run a tester test.' },
        { id: 'intro', name: 'Intro to the ' + DATA.short, text: 'No bugs and no clock. Examine and assemble one apparatus, test the other on the ' + DATA.tester + ', and learn every part, checklist and test.' },
        { id: 'quick', name: 'Quick Bench', text: 'Random bugs in both apparatus, 30 minutes on the clock and contest discounts. Find the bugs, swap them, and finish with both ready for use.' },
        { id: 'scenario', name: 'Scenarios', soon: !SCENARIOS_READY, text: SCENARIOS_READY
            ? 'Run a scenario an instructor built, or (instructors) build one: pick the bugs in each apparatus, the clock and checklist options.'
            : 'Run bench problems from previous competitions.' },
    ];

    function renderMenu(note) {
        stopSim();
        coach.stop();
        disposeScene();
        clearInterval(timerId);
        S = null;
        var shared = SCENARIOS_READY ? sharedScenario() : null;
        var name = h('input', { type: 'text', value: playerName(), placeholder: 'Your name', maxlength: 40 });
        name.addEventListener('change', function () { savePlayer(name.value); });

        var modes = h('div', { class: 'bt-modes' }, MODES.map(function (m) {
            if (m.soon) return h('div', { class: 'bt-mode soon', 'aria-disabled': 'true' },
                h('b', null, m.name, h('span', { class: 'bt-soon', text: 'Coming soon' })), h('span', { text: m.text }));
            return h('button', {
                class: 'bt-mode', type: 'button',
                onclick: function () {
                    savePlayer(name.value);
                    if (m.id === 'scenario') renderScenarios();
                    else startMode(m.id);
                },
            }, h('b', { text: m.name }), h('span', { text: m.text }));
        }));

        var sound = h('label', { class: 'bt-check' },
            h('input', { type: 'checkbox', checked: audio.on, onchange: function (e) { audio.on = e.target.checked; save('sound', audio.on); } }),
            'Sound (alarms and flow noise)');

        clear(APP).appendChild(h('div', { class: 'bt-menu' },
            h('div', null,
                shared ? h('div', { class: 'bt-card' },
                    h('h2', { text: 'Scenario: ' + (shared.n || 'Untitled') }),
                    h('p', { text: 'Your instructor shared this scenario. The bugs are hidden until the score sheet.' }),
                    h('button', { class: 'bt-btn primary', type: 'button', onclick: function () { savePlayer(name.value); startScenario(shared); } }, 'Start scenario')) : null,
                h('div', { class: 'bt-card' },
                    h('h2', { text: 'Main menu' }),
                    note ? h('p', { class: 'bt-note', text: note }) : null,
                    modes)),
            h('div', { class: 'bt-card' },
                h('h3', { text: 'Options' }),
                h('div', { class: 'bt-field' }, ACCOUNT ? 'Benchman name (saved to your account)' : 'Benchman name (shown on the score sheet)',
                    h('div', { class: 'bt-row' }, name,
                        h('button', { class: 'bt-btn small', type: 'button', title: 'Random name', onclick: function () { name.value = randomName(); savePlayer(name.value); } }, 'Random')),
                    ACCOUNT ? null : h('span', { class: 'bt-muted' }, h('a', { href: DATA.signin_url, text: 'Sign in' }), ' to keep your name on every device.')),
                sound,
                h('p', { class: 'bt-muted', style: 'margin-top:12px', text: 'Works best on a laptop or tablet. Hold the RZ 7000 pump dome to pump; tap it for a short stroke.' }))));
    }

    function startMode(mode) {
        if (mode === 'tutorial') newSession({ mode: 'tutorial', title: 'Tutorial', timed: false });
        else if (mode === 'intro') newSession({ mode: 'intro', title: 'Intro to the ' + DATA.short });
        else newSession({ mode: 'quick', title: 'Quick Bench', bugs: randomBugs(), limit: true });
    }

    // Two or three bugs to see in the visual apparatus, one or two to find by testing the other.
    function randomBugs() {
        var out = { visual: {}, test: {} };
        shuffle(PARTS.filter(function (p) { return p.bugs.some(seen); })).slice(0, 2 + Math.floor(Math.random() * 2))
            .forEach(function (p) { out.visual[p.id] = pick(p.bugs.filter(seen)).id; });
        shuffle(PARTS.filter(function (p) { return p.bugs.some(felt); })).slice(0, 1 + Math.floor(Math.random() * 2))
            .forEach(function (p) { out.test[p.id] = pick(p.bugs.filter(felt)).id; });
        return out;
    }

    // ------------------------------------------------------------ scenarios

    var KEY = 'mine-rescue-bench';
    function encode(obj) {
        var s = unescape(encodeURIComponent(JSON.stringify(obj))), out = '';
        for (var i = 0; i < s.length; i++) out += String.fromCharCode(s.charCodeAt(i) ^ KEY.charCodeAt(i % KEY.length));
        return btoa(out).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    function decode(code) {
        try {
            var s = atob(code.replace(/-/g, '+').replace(/_/g, '/')), out = '';
            for (var i = 0; i < s.length; i++) out += String.fromCharCode(s.charCodeAt(i) ^ KEY.charCodeAt(i % KEY.length));
            var obj = JSON.parse(decodeURIComponent(escape(out)));
            return obj && typeof obj === 'object' ? obj : null;
        } catch (e) { return null; }
    }
    function sharedScenario() {
        var m = /[?&]s=([A-Za-z0-9_-]+)/.exec(location.search);
        return m ? decode(m[1]) : null;
    }
    function scenarioLink(sc) {
        return location.origin + location.pathname + '?s=' + encode(sc);
    }
    function startScenario(sc) {
        function only(map, ok) {
            var out = {};
            Object.keys(map || {}).forEach(function (pid) { var b = PART[pid] && bugOf(pid, map[pid]); if (b && ok(b)) out[pid] = b.id; });
            return out;
        }
        newSession({ mode: 'scenario', title: 'Scenario: ' + (sc.n || 'Untitled'), bugs: { visual: only(sc.f, seen), test: only(sc.x, felt) },
            timed: sc.t !== false, limit: sc.t !== false, hideChecklist: !!sc.h });
    }

    function renderScenarios() {
        var list = load('scenarios', []);
        var items = list.length ? h('ul', { class: 'bt-scen-list' }, list.map(function (sc, i) {
            return h('li', null, h('span', { text: sc.n || 'Untitled' }),
                h('button', { class: 'bt-btn small primary', type: 'button', onclick: function () { startScenario(sc); } }, 'Start'),
                h('button', { class: 'bt-btn small', type: 'button', onclick: function () { renderEditor(sc, i); } }, 'Edit'),
                h('button', { class: 'bt-btn small', type: 'button', onclick: function () {
                    if (!confirm('Delete scenario "' + (sc.n || 'Untitled') + '"?')) return;
                    list.splice(i, 1); save('scenarios', list); renderScenarios();
                } }, 'Delete'));
        })) : h('p', { class: 'bt-muted', text: 'No scenarios saved on this device yet.' });

        var code = h('input', { type: 'text', placeholder: 'Paste a scenario link' });
        clear(APP).appendChild(h('div', { class: 'bt-menu' },
            h('div', { class: 'bt-card' },
                h('h2', { text: 'Scenarios' }),
                h('p', { class: 'bt-note', text: 'Trainees: start a scenario from the link your instructor sent, or below. Instructors: build one with New scenario. Opening a scenario in the editor shows its bugs, so keep trainees out of the editor.' }),
                items,
                h('div', { class: 'bt-row' },
                    h('button', { class: 'bt-btn primary', type: 'button', onclick: function () { renderEditor(null, -1); } }, 'New scenario'),
                    h('button', { class: 'bt-btn', type: 'button', onclick: function () { renderMenu(); } }, 'Back to menu'))),
            h('div', { class: 'bt-card' },
                h('h3', { text: 'Open a shared link' }),
                h('div', { class: 'bt-field' }, code),
                h('button', { class: 'bt-btn', type: 'button', onclick: function () {
                    var m = /s=([A-Za-z0-9_-]+)/.exec(code.value) || /^([A-Za-z0-9_-]{8,})$/.exec(code.value.trim());
                    var sc = m && decode(m[1]);
                    if (!sc) { alert('That is not a scenario link.'); return; }
                    startScenario(sc);
                } }, 'Start from link'))));
    }

    function renderEditor(sc, index) {
        sc = sc ? JSON.parse(JSON.stringify(sc)) : { n: '', f: {}, x: {}, t: true, h: false };
        sc.x = sc.x || {};
        var selects = { f: {}, x: {} };
        function select(p, key, ok, note) {
            var sel = h('select', { 'aria-label': p.name + (key === 'f' ? ', visual apparatus' : ', test apparatus') },
                h('option', { value: '', text: 'No bug' }), p.bugs.filter(ok).map(function (b) {
                    return h('option', { value: b.id, text: b.name + (note && b.test_only ? ' [found by testing]' : '') });
                }));
            sel.value = sc[key][p.id] || '';
            selects[key][p.id] = sel;
            return sel;
        }
        var rows = [h('tr', null, h('th', { text: 'Part' }), h('th', { text: 'Visual apparatus' }), h('th', { text: 'Test apparatus' }))]
            .concat(PARTS.map(function (p) {
                return h('tr', null, h('td', { text: p.name }), h('td', null, select(p, 'f', seen)),
                    h('td', null, p.bugs.some(felt) ? select(p, 'x', felt, true) : h('span', { class: 'bt-muted', text: 'Not found by testing' })));
            }));
        var nameIn = h('input', { type: 'text', value: sc.n, placeholder: 'e.g. Team 2, March practice' });
        var timed = h('input', { type: 'checkbox', checked: sc.t !== false });
        var hide = h('input', { type: 'checkbox', checked: !!sc.h });
        var linkBox = h('textarea', { class: 'bt-link-box', readonly: true, rows: 3 });

        function collect() {
            var out = { n: nameIn.value.trim() || 'Untitled', f: {}, x: {}, t: timed.checked, h: hide.checked };
            ['f', 'x'].forEach(function (key) {
                Object.keys(selects[key]).forEach(function (pid) { if (selects[key][pid].value) out[key][pid] = selects[key][pid].value; });
            });
            return out;
        }
        function eachSelect(fn) { ['f', 'x'].forEach(function (key) { Object.keys(selects[key]).forEach(function (pid) { fn(key, pid, selects[key][pid]); }); }); }
        function refreshLink() { linkBox.value = scenarioLink(collect()); }
        [nameIn, timed, hide].forEach(function (el) { el.addEventListener('input', refreshLink); el.addEventListener('change', refreshLink); });
        eachSelect(function (key, pid, sel) { sel.addEventListener('change', refreshLink); });

        clear(APP).appendChild(h('div', { class: 'bt-editor' },
            h('div', { class: 'bt-card' },
                h('h2', { text: index >= 0 ? 'Edit scenario' : 'New scenario' }),
                h('div', { class: 'bt-field' }, 'Scenario name', nameIn),
                h('table', { class: 'bt-bug-table' }, h('tbody', null, rows)),
                h('div', { class: 'bt-row', style: 'margin-top:12px' },
                    h('button', { class: 'bt-btn', type: 'button', onclick: function () {
                        var r = randomBugs();
                        eachSelect(function (key, pid, sel) { sel.value = (key === 'f' ? r.visual : r.test)[pid] || ''; });
                        refreshLink();
                    } }, 'Random bugs'),
                    h('button', { class: 'bt-btn', type: 'button', onclick: function () {
                        eachSelect(function (key, pid, sel) { sel.value = ''; });
                        refreshLink();
                    } }, 'Clear all'))),
            h('div', null,
                h('div', { class: 'bt-card' },
                    h('h3', { text: 'Options' }),
                    h('label', { class: 'bt-check' }, timed, 'Timed: 30 minutes, as at a contest'),
                    h('label', { class: 'bt-check' }, hide, 'Hide checklists'),
                    h('div', { class: 'bt-row', style: 'margin-top:12px' },
                        h('button', { class: 'bt-btn primary', type: 'button', onclick: function () {
                            var list = load('scenarios', []), item = collect();
                            if (index >= 0) list[index] = item; else list.push(item);
                            save('scenarios', list);
                            renderScenarios();
                        } }, 'Save'),
                        h('button', { class: 'bt-btn', type: 'button', onclick: function () { startScenario(collect()); } }, 'Start now'),
                        h('button', { class: 'bt-btn', type: 'button', onclick: renderScenarios }, 'Cancel'))),
                h('div', { class: 'bt-card' },
                    h('h3', { text: 'Share with trainees' }),
                    h('p', { class: 'bt-muted', text: 'Send this link. It opens straight to a Start button and keeps the bugs out of sight (it is scrambled, not locked).' }),
                    linkBox,
                    h('button', { class: 'bt-btn small', type: 'button', style: 'margin-top:8px', onclick: function () {
                        linkBox.select();
                        (navigator.clipboard ? navigator.clipboard.writeText(linkBox.value) : Promise.reject()).catch(function () { document.execCommand('copy'); });
                    } }, 'Copy link')))));
        refreshLink();
    }

    // ------------------------------------------------------------ bench

    function statusBar(phaseText) {
        return h('div', { class: 'bt-bar bt-noprint' },
            h('span', { class: 'bt-phase', text: phaseText }),
            h('span', { class: 'bt-stat' }, S.title),
            h('span', { class: 'bt-stat' }, 'Benchman', h('b', { text: S.player })),
            S.timed ? h('span', { class: 'bt-stat' }, 'Time', h('b', { id: 'bt-clock', text: mmss(elapsed()) })) : null,
            h('span', { class: 'bt-spacer' }),
            h('button', { class: 'bt-btn small', type: 'button', onclick: function () {
                if (confirm('Quit to the main menu? This session will be lost.')) renderMenu();
            } }, 'Menu'),
            h('button', { class: 'bt-btn small dark', type: 'button', onclick: confirmFinish }, 'Finish'));
    }

    function confirmFinish() {
        var missing = partsToInstall().length;
        var untested = REQUIRED.filter(notPassed).length;
        var notReady = (SIM && SIM.connected) || !S.ready.mask || !S.ready.cover;
        var gaps = [];
        if (missing) gaps.push('Visual apparatus: ' + missing + ' part(s) not installed.');
        if (untested) gaps.push('Test apparatus: ' + untested + ' test(s) not passed.');
        if (notReady) gaps.push('Test apparatus not ready for use (hoses to the face piece, back cover on).');
        var msg = 'Stop the clock and see your score sheet?';
        if (gaps.length) msg += '\n\n' + gaps.join('\n');
        if (confirm(msg)) finish();
    }

    // The bench: the case back lies open on the table with every part in it. A part that is
    // not installed sits loose, lifted out of its seat; installing drops it into place.
    var BENCH = { host: null, viewer: null, ready: false, failed: false, hover: null, glow: null, caption: null };
    var LIFT = 0.055;   // metres a loose part sits above its seat

    function ensureScene() {
        if (BENCH.host || BENCH.failed) return;
        if (!DATA.model_base || !window.BenchViewer3D || !BenchViewer3D.supported()) { BENCH.failed = true; return; }
        BENCH.host = h('div', { class: 'bt-scene' }, h('div', { class: 'bt-3d-note', text: 'Laying out the bench…' }));
        BENCH.caption = h('div', { class: 'bt-scene-caption' });
        BENCH.host.appendChild(BENCH.caption);
    }
    function startScene() {   // once the host is on the page, so the viewer can match its background
        if (BENCH.viewer || BENCH.failed || !BENCH.host) return;
        var v = BenchViewer3D.createScene(BENCH.host, { focus: ['case', 'hoses'],
            home: { yaw: 0, pitch: 0.92, distScale: 2.0 } });
        if (!v) { BENCH.failed = true; BENCH.host = null; renderBench(); return; }
        BENCH.viewer = v;
        v.load(DATA.model_base + 'scene.glb').then(function (names) {
            BENCH.ready = true;
            BENCH.host.querySelector('.bt-3d-note').hidden = true;
            ['table', 'case'].forEach(function (n) { v.setPickable(n, false); });
            if (PARTS.some(function (p) { return names.indexOf(p.id) < 0; })) throw new Error('scene is missing a part');
            poseParts(false);
        }).catch(function () {
            v.dispose(); BENCH.viewer = null; BENCH.host = null; BENCH.failed = true;
            if (S && S.phase === 'bench') renderBench();
        });
        v.onPick(function (name) { if (name && PART[name] && S && S.phase === 'bench') inspect(name); });
        v.onHover(function (name) { BENCH.hover = PART[name] ? name : null; tintParts(); });
        v.onInteract(function () { coach.emit('turn-bench'); });
    }
    function disposeScene() {
        if (BENCH.viewer) BENCH.viewer.dispose();
        BENCH = { host: null, viewer: null, ready: false, failed: BENCH.failed, hover: null, glow: null, caption: null };
    }
    function loosePose(id) {
        // lifted straight up out of its seat and turned a little about its own centre
        var b = BENCH.viewer.bounds(id), c = [(b.lo[0] + b.hi[0]) / 2, 0, (b.lo[2] + b.hi[2]) / 2];
        var i = PARTS.indexOf(PART[id]), a = (i % 2 ? 1 : -1) * (0.08 + 0.03 * (i % 3));
        var cs = Math.cos(a), sn = Math.sin(a);
        var lift = b.lo[1] < 0.005 ? 0 : LIFT;   // parts laid on the table itself stay on it
        return [cs, 0, -sn, 0, 0, 1, 0, 0, sn, 0, cs, 0,
            c[0] - cs * c[0] - sn * c[2], lift, c[2] + sn * c[0] - cs * c[2], 1];
    }
    function poseParts(animate) {
        if (!BENCH.ready || !S) return;
        PARTS.forEach(function (p) {
            BENCH.viewer.setPose(p.id, S.installed[p.id] ? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] : loosePose(p.id), animate ? 450 : 0);
        });
        tintParts();
    }
    function tintParts() {
        if (!BENCH.ready || !S) return;
        PARTS.forEach(function (p) {
            var t = p.id === BENCH.hover ? [1, 1, 1, 0.28] : p.id === BENCH.glow ? [0.85, 0.16, 0.12, 0.38] : null;
            BENCH.viewer.setTint(p.id, t);
        });
        if (BENCH.caption) {
            var p = PART[BENCH.hover];
            BENCH.caption.textContent = p ? p.name + (S.installed[p.id] ? ' · installed' : ' · not installed') + ' · click to inspect'
                : 'Click a part to inspect it. Drag to walk around the bench; scroll to zoom.';
        }
        if (BENCH.host) BENCH.host.classList.toggle('over', !!BENCH.hover);
    }

    function renderBench() {
        stopSim();
        S.phase = 'bench';
        ensureScene();
        var onTable = PARTS.filter(function (p) { return !S.installed[p.id]; });
        var allIn = !onTable.length;

        var table;
        if (BENCH.host) {
            table = BENCH.host;
        } else {   // no 3D in this browser: the parts as pictures
            table = h('div', { class: 'bt-table' },
                onTable.length ? h('div', { class: 'bt-table-grid' }, onTable.map(function (p) {
                    return h('button', { class: 'bt-tile' + (S.inspected[p.id] ? ' seen' : ''), type: 'button', 'data-part': p.id,
                        onclick: function () { inspect(p.id); } },
                    h('img', { src: imageUrl(p.views[0], null), alt: '' }),
                    h('b', { text: p.name }),
                    h('span', { class: 'bt-tag', text: S.inspected[p.id] ? 'Inspected' : 'Not inspected' }));
                })) : h('div', { class: 'bt-table-empty', text: 'Every part is on the apparatus. Run the tests next.' }));
        }

        var frameChecks = DATA.frame_checklist.map(function (item, i) {
            var key = 'frame';
            S.checks[key] = S.checks[key] || {};
            return h('li', null, h('label', null, h('input', { type: 'checkbox', checked: !!S.checks[key][i],
                onchange: function (e) { S.checks[key][i] = e.target.checked; coach.emit('check'); } }), item));
        });

        var frameCalls = CONNS.filter(function (c) { return c.part === 'frame'; }).map(callButton);

        var slots = h('ol', { class: 'bt-slots' }, PARTS.map(function (p) {
            var on = S.installed[p.id];
            return h('li', { class: on ? 'in' : '' },
                h('button', { type: 'button', class: 'bt-slot', 'data-part': p.id, onclick: function () { inspect(p.id); },
                    onmouseenter: function () { BENCH.hover = p.id; tintParts(); },
                    onmouseleave: function () { BENCH.hover = null; tintParts(); } },
                    h('i', { class: 'bt-dot' }),
                    h('span', { text: p.name + (p.set_aside ? ' (set aside)' : '') }),
                    h('span', { class: 'bt-tag', text: on ? (p.set_aside ? 'Ready' : 'Installed') : S.inspected[p.id] ? 'Inspected' : '' })));
        }));

        clear(APP).appendChild(h('div', null,
            statusBar('Visual apparatus: examine and assemble'),
            h('div', { class: 'bt-bench' },
                h('div', null,
                    h('div', { class: 'bt-card', style: 'padding:12px' },
                        h('h3', { text: 'Bench' }),
                        table),
                    h('div', { class: 'bt-card' },
                        h('h3', { text: 'Frame and harness' }),
                        S.hideChecklist ? null : h('p', { class: 'bt-muted', text: 'Examine the frame and harness on the apparatus:' }),
                        S.hideChecklist ? null : h('ul', { class: 'bt-checklist' }, frameChecks),
                        frameCalls.length ? h('div', { class: 'bt-calls' }, frameCalls) : null)),
                h('div', { class: 'bt-card bt-unit' },
                    h('h3', { text: 'Visual apparatus' }),
                    h('p', { class: 'bt-muted', text: allIn ? 'Assembled and ready for use.' : 'Click a part in the case back, or here, to inspect it, then install it. Call each connection as you make it.' }),
                    slots,
                    allIn ? null : h('p', { class: 'bt-muted', style: 'margin:0 0 10px', text: onTable.length + ' part(s) not installed yet.' }),
                    h('button', { class: 'bt-btn primary', type: 'button', id: 'bt-go-test', style: 'width:100%',
                        onclick: function () { renderTesting(); coach.emit('phase:test'); } }, 'Go to the test apparatus'),
                    h('p', { class: 'bt-muted', style: 'margin-top:8px', text: 'The second ' + DATA.short + ' is assembled, beside the ' + DATA.tester + '. Work the two apparatus in any order.' })))));
        startScene();
        poseParts(true);
    }

    // ------------------------------------------------------------ inspector

    function inspect(partId, fromTester) {
        var p = PART[partId];
        var bug = bugOf(partId, (fromTester ? S.testBugs : S.bugs)[partId]);
        var ck = fromTester ? 'test:' + partId : partId;
        if (!fromTester) S.inspected[partId] = true;
        S.checks[ck] = S.checks[ck] || {};
        coach.emit('inspect:' + partId);
        // The part is shown only as NIOSH's 3D model, to turn all the way around.
        // A browser without WebGL gets one still picture instead.
        var model = window.BenchViewer3D && BenchViewer3D.supported() ? modelUrl(p, bug) : null;
        var host3d = h('div', { class: 'bt-3d' });
        var note3d = h('div', { class: 'bt-3d-note', text: model ? 'Loading the 3D model\u2026' : '' });
        host3d.appendChild(note3d);
        var viewer = null;
        function still() {
            note3d.hidden = true;
            var fallbackView = bug && bug.view ? p.views.filter(function (v) { return v.id === bug.view; })[0] : p.views[0];
            host3d.appendChild(h('img', { class: 'bt-still', src: imageUrl(fallbackView || p.views[0], bug), alt: p.name }));
        }
        var zoomBar = null;
        function start3d() {   // once the dialog is on the page, so the viewer can match its background
            if (!model) { still(); return; }
            viewer = BenchViewer3D.create(host3d);
            if (!viewer) { still(); zoomBar.hidden = true; return; }
            viewer.onInteract(function () { coach.emit('zoom'); });
            viewer.load(model).then(function () { note3d.hidden = true; })
                .catch(function () { if (viewer) { viewer.dispose(); viewer = null; } still(); zoomBar.hidden = true; });
        }

        var checklist = S.hideChecklist
            ? h('p', { class: 'bt-muted', text: 'Checklists are hidden in this scenario.' })
            : h('ul', { class: 'bt-checklist' }, p.checklist.map(function (item, i) {
                return h('li', null, h('label', null, h('input', { type: 'checkbox', checked: !!S.checks[ck][i],
                    onchange: function (e) { S.checks[ck][i] = e.target.checked; coach.emit('check'); } }), item));
            }));
        var conns = fromTester ? [] : CONNS.filter(function (c) { return c.part === partId; });
        var calls = conns.length ? [h('h3', { text: 'Connections' }),
            h('p', { class: 'bt-muted', style: 'margin:0 0 6px', text: 'Call each one connected or good as you make it.' }),
            h('div', { class: 'bt-calls' }, conns.map(callButton))] : null;

        var actions = h('div', { class: 'bt-actions' });
        var installed = fromTester ? true : S.installed[partId];
        function close() { if (viewer) viewer.dispose(); modal.remove(); document.removeEventListener('keydown', esc); }
        function esc(e) { if (e.key === 'Escape') { close(); after(); } }
        function after() { if (S.phase === 'bench') renderBench(); else refreshTesting(); }

        function swapConfirm() {
            clear(actions).appendChild(h('div', { class: 'bt-note' },
                h('p', { style: 'margin:0 0 8px', text: 'Point out the bug and swap this ' + lc(p.name) + ' for a new one from spares? Swapping a good part is verbal elimination: a warning the first time, then a discount.' }),
                h('div', { class: 'bt-row' },
                    h('button', { class: 'bt-btn primary small', type: 'button', onclick: function () { swap(partId, fromTester); close(); after(); } }, 'Yes, swap it'),
                    h('button', { class: 'bt-btn small', type: 'button', onclick: fillActions }, 'Cancel'))));
        }
        function fillActions() {
            clear(actions);
            if (fromTester) {
                add(actions, [
                    h('button', { class: 'bt-btn primary', type: 'button', onclick: swapConfirm }, 'Swap for a new part'),
                    h('button', { class: 'bt-btn', type: 'button', onclick: function () { close(); after(); } }, 'Close')]);
            } else if (!installed) {
                add(actions, [
                    h('button', { class: 'bt-btn primary', type: 'button', 'data-act': 'install', onclick: function () {
                        S.installed[partId] = true;
                        logInstall((p.set_aside ? 'Set aside, ready: ' : 'Installed ') + p.name, null);
                        conns.forEach(chargeCall);
                        coach.emit('install:' + partId);
                        close(); after();
                    } }, p.set_aside ? 'Ready: set aside' : 'Install'),
                    h('button', { class: 'bt-btn', type: 'button', onclick: swapConfirm }, 'Swap for a new part'),
                    h('button', { class: 'bt-btn', type: 'button', onclick: function () { close(); after(); } }, 'Back to the bench')]);
            } else {
                add(actions, [
                    h('button', { class: 'bt-btn primary', type: 'button', onclick: function () { close(); after(); } }, 'Keep installed'),
                    h('button', { class: 'bt-btn', type: 'button', onclick: function () {
                        S.installed[partId] = false;
                        logInstall('Removed ' + p.name, null);
                        close(); after();
                    } }, 'Take it back out'),
                    h('button', { class: 'bt-btn', type: 'button', onclick: swapConfirm }, 'Swap for a new part')]);
            }
        }
        fillActions();

        var modal = h('div', { class: 'bt-modal', role: 'dialog', 'aria-label': p.name },
            h('div', { class: 'bt-dialog' },
                h('div', { class: 'bt-viewer' }, h('div', { class: 'bt-pic' }, host3d,
                    zoomBar = h('div', { class: 'bt-zoom', hidden: !model },
                        h('button', { type: 'button', title: 'Zoom in', onclick: function () { if (viewer) { viewer.zoomBy(1.3); coach.emit('zoom'); } } }, '+'),
                        h('button', { type: 'button', title: 'Zoom out', onclick: function () { if (viewer) viewer.zoomBy(1 / 1.3); } }, '−'),
                        h('button', { type: 'button', title: 'Reset view', onclick: function () { if (viewer) viewer.reset(); } }, '↺')))),
                h('div', { class: 'bt-side' },
                    h('h2', { text: p.name }),
                    h('p', { class: 'bt-muted', style: 'margin:0', text: fromTester ? 'On the test apparatus. Spare parts are available for any part.' : installed ? 'On the visual apparatus.' : 'Loose in the case back.' }),
                    h('h3', { text: 'Checklist' }),
                    checklist,
                    calls,
                    model ? h('p', { class: 'bt-muted', text: 'Drag the part to turn it all the way around and check every side; zoom with the mouse wheel, a pinch or the + button.' }) : null,
                    actions)));
        modal.addEventListener('click', function (e) { if (e.target === modal) { close(); after(); } });
        document.addEventListener('keydown', esc);
        document.body.appendChild(modal);
        start3d();
    }

    function swap(partId, onTest) {
        var p = PART[partId], map = onTest ? S.testBugs : S.bugs, log = onTest ? logRz : logInstall;
        var bug = bugOf(partId, map[partId]);
        if (bug) {
            S.swaps.push({ part: partId, bug: bug.id, test: !!onTest });
            log('Found and swapped the ' + lc(p.name) + ' (' + lc(shortName(bug)) + ')', null);
            map[partId] = null;
        } else {
            S.needless++;
            S.swaps.push({ part: partId, good: true, test: !!onTest });
            log('Swapped a good ' + lc(p.name) + (S.needless === 1 ? ' (warning: verbal elimination)' : ' (verbal elimination)'),
                S.needless === 1 ? null : -2);
        }
        coach.emit('swap:' + partId);
    }

    // ------------------------------------------------------------ simulation

    var VBAG = 3.0;        // L in the breathing bag before it is tight
    var KSOFT = 0.3;       // mbar across the bag's soft range
    var KSTIFF = 6.0;      // mbar per L once the bag is full
    var KNEG = 8.0;        // mbar per L below empty
    var PUMP = 0.5;        // L/s while pumping
    var ISO_RATE = 6.0;    // mbar/s in a closed-off hose
    var VENT_RATE = 2.0;   // mbar/s through the venting switch
    var VENT_SLOW = 0.6;   // mbar/s with the selector on vent

    function pressure(V) { return V < 0 ? V * KNEG : V <= VBAG ? KSOFT * V / VBAG : KSOFT + (V - VBAG) * KSTIFF; }
    function volume(P) { return P < 0 ? P / KNEG : P <= KSOFT ? P / KSOFT * VBAG : VBAG + (P - KSOFT) / KSTIFF; }

    function params() {
        var p = { leak: 0.3, drain_open: SIM.base.drain, relief_open: SIM.base.relief, min_open: SIM.base.min,
            lpw_at: SIM.base.lpw, metering: SIM.base.metering, residual_at: SIM.base.residual,
            cylinder_psi: SIM.base.cyl, inhalation_bad: false, exhalation_bad: false, min_valve_stuck: false };
        PARTS.forEach(function (part) {
            var f = bugOf(part.id, S.testBugs[part.id]);
            if (!f || !f.effect) return;
            Object.keys(f.effect).forEach(function (k) {
                if (k === 'leak') p.leak += f.effect.leak;
                else p[k] = f.effect[k];
            });
        });
        return p;
    }

    function initSim() {
        SIM = {
            base: {   // a little unit-to-unit variation, all within limits
                drain: 15 + Math.random() * 5, relief: 3.1 + Math.random() * 0.9, min: 0.8 + Math.random() * 0.9,
                lpw: 0.85 + Math.random() * 0.3, metering: 1.62 + Math.random() * 0.16, residual: 680 + Math.random() * 40,
                cyl: 2950 + Math.round(Math.random() * 8) * 10,
            },
            t: 0, speed: 1,
            zeroed: false, zeroOff: 0.3 + Math.random() * 0.3,   // the display reads a little off until zeroed
            V: 1.2, Pt: 0, iso: false,
            connected: false, mode: 'pos', pumping: false, pumpUntil: 0, venting: false,
            pinchInh: false, pinchExh: false, cap: false, cylOpen: false, bypassUntil: -1,
            line: 0,
            sen: { on: false, lpw: false, hp: null, hpT: 0, resid: false, battUntil: -1, msg: '', alarmT: 0 },
            leak: { running: false, t: 0, p0: 0, done: null },
            flowT: 0, flow: 0,
            hiss: {},
            obs: null,
        };
        resetObs();
    }

    function resetObs() {
        SIM.obs = { maxDisp: -99, lpwAt: null, inhMax: null, inhT: 0, exhMin: null, exhT: 0, drainAt: null, capMax: -99,
            reliefAt: null, leak: null, hp: null, bypass: false, bypassLeak: false, altReliefAt: null, maxP: -99, minAt: null, minDrawn: 99, residualAt: null, battery: false };
    }

    function display() {
        var off = SIM.zeroed ? 0 : SIM.zeroOff;
        if (SIM.mode === 'flow') return SIM.connected ? SIM.flow : 0;
        if (!SIM.connected) return off;
        return (SIM.iso ? SIM.Pt : pressure(SIM.V)) + off;
    }

    function tick(dt) {
        var p = params(), o = SIM.obs;
        SIM.t += dt;
        var cylPsi = p.cylinder_psi;
        var pumping = SIM.pumping || SIM.t < SIM.pumpUntil;
        var dir = 0;
        if (SIM.connected) {
            if (SIM.mode === 'pos' && pumping) dir = 1;
            else if (SIM.mode === 'neg' && pumping) dir = -1;
        }
        var dV = 0;
        var P = pressure(SIM.V);

        // Tester side: a pinched hose closes the tester off from the circuit
        // whenever the valve in the other hose holds against the flow.
        if (!SIM.connected) {
            SIM.iso = false; SIM.Pt = 0;
        } else if (SIM.pinchInh || SIM.pinchExh) {
            var holds = (SIM.pinchInh && SIM.pinchExh) ||
                (SIM.pinchExh && dir > 0 && !p.inhalation_bad) ||
                (SIM.pinchInh && dir < 0 && !p.exhalation_bad);
            if (holds || (SIM.iso && dir === 0)) {
                SIM.iso = true;
                SIM.Pt = clamp(SIM.Pt + dir * ISO_RATE * dt, -40, 40);
                var ventR = (SIM.venting ? VENT_RATE * 2 : 0) + (SIM.mode === 'vent' ? VENT_SLOW * 2 : 0);
                if (ventR) SIM.Pt = SIM.Pt > 0 ? Math.max(0, SIM.Pt - ventR * dt) : Math.min(0, SIM.Pt + ventR * dt);
            } else {
                SIM.iso = false; SIM.Pt = P;
                dV += dir * PUMP * dt;
            }
        } else {
            SIM.iso = false;
            dV += dir * PUMP * dt;
        }
        var vent = SIM.connected && !SIM.iso ? (SIM.venting ? VENT_RATE : 0) + (SIM.mode === 'vent' ? VENT_SLOW : 0) : 0;
        if (vent) {
            // The venting switch, or the selector on vent, slowly lets pressure out toward zero.
            if (SIM.V > VBAG) dV -= Math.min(SIM.V - VBAG, vent / KSTIFF * dt);
            else if (SIM.V < 0) dV += Math.min(-SIM.V, vent / KNEG * dt);
        }

        // Oxygen in: constant metering and the bypass while there is pressure in the line.
        if (SIM.cylOpen) SIM.line = cylPsi;
        var gas = SIM.line > 150;
        if (gas) dV += p.metering / 60 * dt;
        if (gas && SIM.t < SIM.bypassUntil) {
            dV += 0.6 * dt; o.bypass = true;
            if (SIM.connected && SIM.mode === 'leak') o.bypassLeak = true;
        }
        SIM.hiss.bypass = gas && SIM.t < SIM.bypassUntil;

        // Leaks, scaled to pressure (p.leak is mbar/min at 7.5 mbar).
        if (P > KSOFT) dV -= (p.leak / 60) * (P / 7.5) / KSTIFF * dt;
        else if (P < 0) dV += (p.leak / 60) * (-P / 7.5) / KNEG * dt;
        else if (SIM.V > 0) dV -= p.leak * 0.0008 * dt;
        SIM.V += dV;
        if (!SIM.connected) SIM.V = clamp(SIM.V, 0, VBAG);
        P = clamp(pressure(SIM.V), -40, 40);
        SIM.V = volume(P);

        // Valves.
        SIM.hiss.relief = SIM.hiss.drain = SIM.hiss.min = false;
        if (!SIM.cap && P >= p.relief_open) {
            if (o.reliefAt == null && SIM.connected && SIM.mode === 'pos' && dir > 0) o.reliefAt = display();
            // the alternate test: the constant dosage alone opens it, tester on leak test
            if (o.altReliefAt == null && SIM.connected && SIM.mode === 'leak' && gas && SIM.t >= SIM.bypassUntil) o.altReliefAt = display();
            P = p.relief_open; SIM.hiss.relief = true;
        }
        if (P >= p.drain_open) {
            if (o.drainAt == null && SIM.connected && SIM.cap && SIM.mode === 'pos') o.drainAt = display();
            P = p.drain_open; SIM.hiss.drain = true;
        }
        if (P <= -p.min_open && !p.min_valve_stuck && gas) {
            if (o.minAt == null && SIM.connected && !SIM.cap) o.minAt = Math.abs(display());
            P = -p.min_open; SIM.hiss.min = true;
        }
        SIM.V = volume(P);
        if (!SIM.iso) SIM.Pt = P;

        // Sentinel.
        var sen = SIM.sen;
        // Cylinder closed: the constant metering bleeds the line down, except
        // while the Sentinel's high pressure leak test holds it.
        if (!SIM.cylOpen && sen.hp !== 'testing') SIM.line = Math.max(0, SIM.line - 75 * dt);
        if (!SIM.cylOpen && P >= p.lpw_at && !sen.lpw && SIM.t > sen.battUntil && sen.hp !== 'testing') {
            sen.on = true; sen.lpw = true;
            if (o.lpwAt == null && SIM.connected && SIM.mode === 'pos') o.lpwAt = display();
        }
        if (sen.lpw && (SIM.cylOpen || P < 0.3)) sen.lpw = false;
        if (sen.on && !SIM.cylOpen && SIM.line > 0 && SIM.line <= p.residual_at && !sen.resid && sen.hp !== 'testing' && SIM.lineWasHigh) {
            sen.resid = true;
            o.residualAt = Math.round(SIM.line / 10) * 10;
        }
        if (SIM.line > p.residual_at + 100) SIM.lineWasHigh = true;
        if (SIM.cylOpen) { sen.resid = false; }
        if (sen.hp === 'testing') {
            sen.hpT -= dt;
            if (sen.hpT <= 0) { sen.hp = 'ok'; o.hp = 'ok'; beep(2); }
        }
        if (sen.battUntil > 0 && SIM.t >= sen.battUntil) {
            sen.on = false; sen.battUntil = -1; sen.lpw = false; sen.resid = false; sen.hp = null;
        }
        if (sen.on && (sen.lpw || sen.resid) && SIM.t - sen.alarmT > 0.9) { sen.alarmT = SIM.t; beep(1, 2900); }

        // Tester readouts.
        if (SIM.mode === 'flow' && SIM.connected && gas) {
            SIM.flowT += dt;
            SIM.flow += (p.metering - SIM.flow) * Math.min(1, dt * 1.2);
        } else { SIM.flowT = 0; SIM.flow += (0 - SIM.flow) * Math.min(1, dt * 2); }
        var lk = SIM.leak;
        if (lk.running) {
            lk.t -= dt;
            if (SIM.mode !== 'leak' || !SIM.connected) lk.running = false;
            else if (lk.t <= 0) {
                lk.running = false;
                lk.done = lk.p0 - display();
                o.leak = { start: lk.p0, diff: lk.done };
                beep(1, 1800);
            }
        }

        // Observations for the test being recorded.
        var d = display();
        if (SIM.connected) {
            o.maxDisp = Math.max(o.maxDisp, d);
            if (SIM.mode !== 'flow') o.maxP = Math.max(o.maxP, d);
            if (SIM.pinchExh && !SIM.pinchInh && SIM.mode === 'pos') {
                o.inhMax = o.inhMax == null ? d : Math.max(o.inhMax, d);
                if (dir > 0) o.inhT += dt;
            }
            if (SIM.pinchInh && !SIM.pinchExh && SIM.mode === 'neg') {
                o.exhMin = o.exhMin == null ? d : Math.min(o.exhMin, d);
                if (dir < 0) o.exhT += dt;
            }
            if (SIM.cap && SIM.mode === 'pos') o.capMax = Math.max(o.capMax, d);
            if (!SIM.cap) o.minDrawn = Math.min(o.minDrawn, d);
        }
    }

    function startSim() {
        stopSim();
        var last = performance.now();
        simId = setInterval(function () {
            var now = performance.now();
            var real = Math.min(0.2, (now - last) / 1000);
            last = now;
            var steps = SIM.speed;
            for (var i = 0; i < steps; i++) tick(real);
            refreshDynamic();
        }, 50);
    }
    function stopSim() { clearInterval(simId); simId = null; setHiss(false); }

    // ------------------------------------------------------------ testing screen

    var T = {};   // element refs on the testing screen

    // Selector positions as printed on the RZ 7000 case: L/min, −, leak test, +, venting.
    var ICON_LEAK = '<svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="10" cy="10" r="7.5"/><path d="M6 10h8"/></svg>';
    var ICON_VENT = '<svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M14.5 5.2A7 7 0 1 0 14.5 14.8"/><path d="M8 10h10M15 7l3 3-3 3"/></svg>';
    var KNOB = [
        { id: 'flow', label: 'L/min', rot: -90 },
        { id: 'neg', label: '−', rot: -45 },
        { id: 'leak', html: ICON_LEAK, rot: 0 },
        { id: 'pos', label: '+', rot: 45 },
        { id: 'vent', html: ICON_VENT, rot: 90 },
    ];
    var MODE_NAME = { flow: 'flow L/min', neg: 'negative pressure', leak: 'leak test', pos: 'positive pressure', vent: 'venting' };

    function holdButton(el, onDown, onUp) {
        el.addEventListener('pointerdown', function (e) { e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch (err) { /* no active pointer */ } el.classList.add('down'); ctx(); onDown(); });
        function up() { if (!el.classList.contains('down')) return; el.classList.remove('down'); onUp(); }
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
        el.addEventListener('lostpointercapture', up);
        el.addEventListener('keydown', function (e) { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); el.classList.add('down'); onDown(); } });
        el.addEventListener('keyup', function (e) { if (e.key === ' ' || e.key === 'Enter') up(); });
    }

    function renderTesting() {
        if (!SIM) initSim();
        S.phase = 'test';
        T = {};

        // --- RZ 7000, laid out like the case: storage pocket and connecting piece on the left,
        // the handheld display unit with the venting switch below it, the selector and pump on the right.
        T.lcdMode = h('div', { class: 'rz-mode' });
        T.lcdVal = h('div', { class: 'rz-val' });
        T.lcdMsg = h('div', { class: 'rz-msg' });
        T.lcd = h('div', { class: 'rz-lcd' }, T.lcdMode, T.lcdVal, T.lcdMsg);
        T.dial = h('div', { class: 'rz-dial' }, h('span', { class: 'rz-fin' }));
        T.knobBtns = KNOB.map(function (k) {
            var a = k.rot * Math.PI / 180, r = 58;
            return h('button', { type: 'button', class: 'rz-pos', title: MODE_NAME[k.id], 'aria-label': 'Selector: ' + MODE_NAME[k.id], 'data-mode': k.id,
                style: 'left:calc(50% + ' + Math.round(Math.sin(a) * r) + 'px);top:calc(50% - ' + Math.round(Math.cos(a) * r) + 'px)',
                html: k.html || null,
                onclick: function () { SIM.mode = k.id; ctx(); coach.emit('mode:' + k.id); refreshTesting(); } }, k.html ? null : k.label);
        });
        T.dial.addEventListener('click', function () {   // turning the knob itself steps to the next position
            var ix = KNOB.map(function (k) { return k.id; }).indexOf(SIM.mode);
            T.knobBtns[(ix + 1) % KNOB.length].click();
        });
        T.pump = h('button', { class: 'rz-pump', type: 'button', id: 'bt-pump', title: 'Pump (hold)', 'aria-label': 'Pump' });
        holdButton(T.pump, function () { SIM.pumping = true; SIM.pumpUntil = SIM.t + 0.35; coach.emit('pump'); }, function () { SIM.pumping = false; });
        T.vent = h('button', { class: 'rz-vent', type: 'button', id: 'bt-vent', title: 'Venting switch (hold)', 'aria-label': 'Venting switch' });
        holdButton(T.vent, function () { SIM.venting = true; }, function () { SIM.venting = false; });
        T.ok = h('button', { class: 'rz-ok', type: 'button', id: 'bt-ok', title: 'OK: zero the tester (nothing connected) or start the leak-test timer', onclick: function () {
            ctx();
            if (!SIM.connected) {
                if (SIM.zeroed) { flash('The tester is already zeroed. Leave the zero alone for the rest of the tests.'); return; }
                SIM.zeroed = true;
                beep(1, 1800);
                logRz('Zeroed the tester', null);
                flash('Zero point set, with nothing connected.', 'good');
                coach.emit('zero');
                refreshDynamic();
                return;
            }
            if (SIM.mode !== 'leak') { flash('With the hoses connected, OK starts the leak-test timer: set the selector to leak test first. Zero the tester only with nothing connected, before the hoses go on.'); return; }
            SIM.leak = { running: true, t: 60, p0: display(), done: null };
            beep(1, 1800);
        } }, 'OK');
        function arrow(dir) {
            return h('button', { class: 'rz-arrow', type: 'button', title: 'Menu ' + dir + ' (not used in this trainer)', 'aria-label': 'Menu ' + dir,
                onclick: function () { flash('The arrow keys move through the RZ 7000 menus. This trainer goes straight to the measuring screen, so they are not needed.'); } },
                dir === 'up' ? '\u25B2' : '\u25BC');
        }
        T.portLabel = h('span', { class: 'rz-port-label' });
        T.port = h('button', { type: 'button', id: 'bt-connect', class: 'rz-port', title: 'Connecting piece: fit it to the apparatus', onclick: function () {
            if (!SIM.connected) {
                S.ready.mask = false;
                S.everConnected = true;
                if (!SIM.zeroed && !S.charged.zero) { S.charged.zero = true; logRz('Connected the hoses without zeroing the tester first', -10); }
            }
            SIM.connected = !SIM.connected;
            if (!SIM.connected) { SIM.iso = false; SIM.leak.running = false; }
            ctx();
            coach.emit(SIM.connected ? 'connect' : 'disconnect');
            refreshTesting();
        } }, h('span', { class: 'rz-ring' }), T.portLabel);
        var rz = h('div', { class: 'bt-panel' },
            h('h3', { text: DATA.tester }),
            h('div', { class: 'rz' },
                h('div', { class: 'rz-left' },
                    h('div', { class: 'rz-pocket', 'aria-hidden': 'true' }, h('span', { class: 'rz-bag' })),
                    T.port),
                h('div', { class: 'rz-mid' },
                    h('div', { class: 'rz-unit' }, T.lcd,
                        h('div', { class: 'rz-keys' }, h('div', { class: 'rz-arrows' }, arrow('up'), arrow('down')), T.ok),
                        h('div', { class: 'rz-brand', text: 'RZ 7000' })),
                    h('div', { class: 'rz-vent-wrap' }, T.vent, h('span', { class: 'rz-icon', html: ICON_VENT, title: 'Venting switch' }))),
                h('div', { class: 'rz-right' },
                    h('div', { class: 'rz-knob' }, h('span', { class: 'rz-arc' }), T.dial, T.knobBtns),
                    h('div', { class: 'rz-pump-well' }, T.pump))),
            h('p', { class: 'rz-legend' }, 'Hold the silver dome to pump; hold the small black button to vent. Click a symbol (or the knob) to turn the selector. With nothing connected, OK zeroes the tester.'),
            T.adapter = (function () {
                var c = CONNS.filter(function (x) { return x.part === 'tester'; })[0];
                return c ? h('div', { class: 'bt-calls rz-adapter' }, callButton(c)) : h('span');
            })(),
            h('div', { class: 'bt-row', style: 'margin-top:10px' },
                T.speed = h('button', { class: 'bt-btn small', type: 'button', onclick: function () { SIM.speed = SIM.speed === 1 ? 5 : 1; refreshTesting(); } }),
                h('span', { class: 'bt-muted', text: 'Speeds up waits (leak test, Sentinel).' })));

        // --- apparatus
        function toggle(label, key, evt) {
            return h('button', { class: 'bt-btn', type: 'button', 'data-key': key, onclick: function () {
                SIM[key] = !SIM[key]; ctx();
                if (key === 'cylOpen') cylinderChanged();
                if (key === 'pinchInh' || key === 'pinchExh') { SIM.iso = false; SIM.Pt = pressure(SIM.V); }
                coach.emit(evt + ':' + SIM[key]);
                refreshTesting();
            } }, label);
        }
        T.toggles = {
            pinchInh: toggle('Pinch inhalation hose', 'pinchInh', 'pinchInh'),
            pinchExh: toggle('Pinch exhalation hose', 'pinchExh', 'pinchExh'),
            cap: toggle('Sealing cap on relief valve', 'cap', 'cap'),
            cylOpen: toggle('Cylinder valve', 'cylOpen', 'cyl'),
        };
        T.bypass = h('button', { class: 'bt-btn bypass', type: 'button' }, 'Bypass (red button)');
        holdButton(T.bypass, function () { SIM.bypassUntil = SIM.t + 1.2; }, function () { });
        T.senPsi = h('div', { class: 's-psi' });
        T.senIcons = h('div', { class: 's-icons' });
        T.senBar = h('i');
        T.senLcd = h('div', { class: 's-lcd' }, T.senPsi, h('div', { style: 'flex:1' }, T.senIcons, h('div', { class: 's-bar' }, T.senBar)));
        T.ledR = h('span', { class: 's-led' });
        T.ledG = h('span', { class: 's-led' });
        T.sentinel = h('div', { class: 'sentinel' },
            h('div', { style: 'font-size:11px;letter-spacing:.06em;text-transform:uppercase;opacity:.7;margin-bottom:6px', text: 'Sentinel' }),
            T.senLcd,
            h('div', { class: 's-row' }, T.ledR, T.ledG, h('span', { class: 'bt-spacer' }),
                h('button', { type: 'button', onclick: function () {
                    if (SIM.sen.battUntil > 0) return;
                    if (!SIM.sen.on) { SIM.sen.on = true; beep(1); }
                } }, 'Left button'),
                h('button', { type: 'button', id: 'bt-sen-off', onclick: function () {
                    if (!SIM.sen.on || SIM.sen.battUntil > 0) return;
                    SIM.sen.battUntil = SIM.t + 3; SIM.obs.battery = true; beep(1, 3200);
                    coach.emit('battery');
                } }, 'Hold both: switch off')));
        T.hear = h('div', { class: 'bt-hear' });
        T.spares = h('button', { class: 'bt-btn', type: 'button', id: 'bt-spares', onclick: function () {
            if (!S.opened) { flash('The test apparatus stays closed until it is connected to the tester and fails a test.'); return; }
            openSpares();
        } }, 'Open it: spare parts…');
        T.readyMask = h('button', { class: 'bt-btn', type: 'button', id: 'bt-ready-mask', onclick: function () {
            if (SIM.connected) { flash('Take the connecting piece off the tester first.'); return; }
            S.ready.mask = !S.ready.mask; coach.emit('ready'); refreshTesting();
        } });
        T.readyCover = h('button', { class: 'bt-btn', type: 'button', id: 'bt-ready-cover', onclick: function () {
            S.ready.cover = !S.ready.cover; coach.emit('ready'); refreshTesting();
        } });
        var app = h('div', { class: 'bt-panel' },
            h('h3', { text: 'Test apparatus' }),
            h('div', { class: 'app-ctrls' }, T.toggles.pinchInh, T.toggles.pinchExh, T.toggles.cap, T.toggles.cylOpen, T.bypass, T.spares),
            T.sentinel,
            T.hear,
            h('h3', { style: 'margin-top:14px', text: 'Ready for use' }),
            h('p', { class: 'bt-muted', style: 'margin:0 0 6px', text: 'When testing is done: hoses off the tester and onto the face piece, back cover on.' }),
            h('div', { class: 'app-ctrls' }, T.readyMask, T.readyCover));

        // --- test record
        T.testList = h('ol', { class: 'bt-tests' });
        T.current = h('div', { class: 'bt-current' });
        T.msg = h('div', { class: 'bt-msg' });
        var record = h('div', { class: 'bt-panel bt-record' },
            h('h3', { text: 'Test record' }),
            h('p', { class: 'bt-muted', style: 'margin:0 0 8px', text: 'Zero the tester before connecting. Begin each test (that is saying it out loud), run it, then record pass or fail. Run them in order.' }),
            T.testList, T.current, T.msg,
            h('button', { class: 'bt-btn', type: 'button', style: 'margin-top:12px;width:100%', onclick: function () { renderBench(); } }, 'Back to the visual apparatus'));

        clear(APP).appendChild(h('div', null,
            statusBar('Test apparatus: ' + DATA.tester + ' testing'),
            h('div', { class: 'bt-testing' }, app, rz, record)));
        refreshTesting();
        startSim();
    }

    function cylinderChanged() {
        var sen = SIM.sen, p = params();
        if (SIM.cylOpen) {
            SIM.line = p.cylinder_psi;
            if (!sen.on && SIM.sen.battUntil < 0) { sen.on = true; beep(1); }
            if (sen.hp == null || (sen.hp === 'low' && p.cylinder_psi >= 2600)) {
                if (p.cylinder_psi >= 2600) { sen.hp = 'await'; beep(2); }
                else { sen.hp = 'low'; SIM.obs.hp = 'low'; }
            }
        } else if (sen.hp === 'await') {
            sen.hp = 'testing'; sen.hpT = 15; beep(1);
        }
        if (!SIM.cylOpen) SIM.lineWasHigh = SIM.line > params().residual_at + 100;
    }

    function flash(text, kind) {
        if (!T.msg) return;
        clear(T.msg).appendChild(h('div', { class: 'bt-note' + (kind ? ' ' + kind : ''), text: text }));
    }

    function refreshTesting() {
        if (S.phase !== 'test' || !T.testList) return;
        T.knobBtns.forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-mode') === SIM.mode); });
        var k = KNOB.filter(function (x) { return x.id === SIM.mode; })[0];
        T.dial.style.transform = 'rotate(' + k.rot + 'deg)';
        T.portLabel.textContent = SIM.connected ? 'Connected – remove' : 'Connect hoses';
        T.port.classList.toggle('on', SIM.connected);
        T.speed.textContent = SIM.speed === 1 ? 'Speed 1×' : 'Speed 5×';
        T.adapter.style.display = SIM.connected ? '' : 'none';
        T.spares.classList.toggle('locked', !S.opened);
        T.spares.title = S.opened ? 'Point out the bug and swap the part' : 'Closed until the apparatus fails a test on the tester';
        T.readyMask.textContent = 'Breathing hoses: ' + (S.ready.mask ? 'on the face piece' : SIM.connected ? 'on the tester' : 'loose');
        T.readyMask.classList.toggle('on', S.ready.mask);
        T.readyCover.textContent = 'Back cover: ' + (S.ready.cover ? 'on' : 'off');
        T.readyCover.classList.toggle('on', S.ready.cover);
        Object.keys(T.toggles).forEach(function (key) {
            var b = T.toggles[key], on = SIM[key];
            b.classList.toggle('on', on);
            var base = { pinchInh: 'Inhalation hose', pinchExh: 'Exhalation hose', cap: 'Sealing cap', cylOpen: 'Cylinder valve' }[key];
            var state = { pinchInh: on ? 'pinched' : 'open', pinchExh: on ? 'pinched' : 'open', cap: on ? 'on' : 'off', cylOpen: on ? 'open' : 'closed' }[key];
            b.textContent = base + ': ' + state;
        });

        clear(T.testList);
        TESTS.forEach(function (t) {
            var st = S.tests[t.id];
            var cur = S.currentTest === t.id;
            var passed = st && st.status === 'pass';
            var failed = st && st.status === 'fail';
            T.testList.appendChild(h('li', { class: cur ? 'cur' : '' },
                h('span', null, t.name, t.optional ? h('span', { class: 'opt', text: 'optional' }) : null, h('span', { class: 'lim', text: t.limit }),
                    failed ? h('span', { class: 'st fail', text: 'FAIL ' + st.reading }) : null),
                passed ? h('span', { class: 'st pass', text: 'PASS ' + st.reading })
                    : (cur ? h('span', { class: 'st', text: 'in progress' })
                        : h('button', { class: 'bt-btn small', type: 'button', 'data-test': t.id, onclick: function () { beginTest(t.id); } }, failed ? 'Retry' : 'Begin'))));
        });

        clear(T.current);
        if (S.currentTest) {
            var t = TEST[S.currentTest];
            add(T.current, [
                h('p', null, h('b', { text: testLabel(t) })),
                S.hideSteps ? h('p', { class: 'bt-muted', text: 'Limit: ' + t.limit }) : h('p', { text: t.how + ' Limit: ' + t.limit + '.' }),
                h('div', { class: 'bt-row' },
                    h('button', { class: 'bt-btn primary small', type: 'button', 'data-rec': 'pass', onclick: function () { recordTest('pass'); } }, 'Record: Pass'),
                    h('button', { class: 'bt-btn small', type: 'button', 'data-rec': 'fail', onclick: function () { recordTest('fail'); } }, 'Record: Fail'),
                    h('button', { class: 'bt-btn small', type: 'button', onclick: function () { S.currentTest = null; refreshTesting(); } }, 'Cancel'))]);
        }
        refreshDynamic();
    }

    function refreshDynamic() {
        if (!SIM || S.phase !== 'test' || !T.lcd) return;
        var d = display();
        T.lcd.classList.toggle('off', false);
        T.lcdMode.textContent = MODE_NAME[SIM.mode] + (SIM.connected ? '' : ' · not connected');
        if (SIM.mode === 'flow') T.lcdVal.innerHTML = fixed(d, 2) + '<small>L/min</small>';
        else T.lcdVal.innerHTML = (d >= 0 ? '+' : '') + fixed(d, 1) + '<small>mbar</small>';
        var lk = SIM.leak;
        T.lcdMsg.textContent = lk.running ? 'Leak timer ' + mmss(lk.t) + ' (start ' + fixed(lk.p0, 1) + ')' :
            (lk.done != null && SIM.mode === 'leak' ? 'Δp after 60 s: ' + fixed(lk.done, 1) + ' mbar' : '');

        var sen = SIM.sen, p = params();
        var batt = sen.battUntil > 0;
        var lit = sen.on && (sen.lpw || sen.resid || batt);
        T.sentinel.classList.toggle('lit', lit);
        T.senLcd.classList.toggle('off', !sen.on);
        T.senPsi.innerHTML = sen.on && !batt ? Math.round(SIM.line / 10) * 10 + '<small>psi</small>' : (batt ? 'BATT' : '');
        var icons = [];
        if (sen.on) {
            if (batt) icons.push('Battery full');
            else {
                if (sen.hp === 'await') icons.push('Close cylinder valve');
                else if (sen.hp === 'testing') icons.push('Testing…');
                else if (sen.lpw || (sen.hp === 'ok' && !SIM.cylOpen)) icons.push('Open cylinder valve');
                if (sen.resid) icons.push('Residual pressure warning');
            }
        }
        T.senIcons.textContent = '';
        icons.forEach(function (txt) { T.senIcons.appendChild(h('span', { text: txt })); });
        T.senBar.style.width = sen.hp === 'testing' ? (100 - sen.hpT / 15 * 100) + '%' : '0';
        T.senBar.parentNode.style.visibility = sen.on && sen.hp === 'testing' ? 'visible' : 'hidden';
        var blink = Math.floor(SIM.t * 2) % 2 === 0;
        T.ledR.classList.toggle('red', sen.on && (sen.lpw || sen.resid) && blink);
        T.ledG.classList.toggle('green', sen.on && !sen.lpw && !sen.resid && !batt && blink);

        var heard = [];
        if (SIM.hiss.relief) heard.push('flow noise at the relief valve');
        if (SIM.hiss.drain) heard.push('flow noise at the drain valve');
        if (SIM.hiss.min) heard.push('the minimum valve opening (hissing in the bag)');
        if (SIM.hiss.bypass) heard.push('oxygen flowing in from the bypass');
        if (sen.on && (sen.lpw || sen.resid)) heard.push('the Sentinel alarm');
        T.hear.innerHTML = '';
        T.hear.appendChild(h('b', { text: 'You hear: ' }));
        T.hear.appendChild(document.createTextNode(heard.length ? heard.join('; ') + '.' : 'nothing unusual.'));
        var bag = pressure(SIM.V) > KSOFT ? 'full and tight' : SIM.V <= 0.05 ? 'empty' : 'part full';
        T.hear.appendChild(h('div', { style: 'margin-top:4px', text: 'Breathing bag: ' + bag + '.' }));
        setHiss(SIM.hiss.relief || SIM.hiss.drain || SIM.hiss.min || SIM.hiss.bypass);
        if (SIM.obs.lpwAt != null) coach.emit('lpw');
    }

    // ------------------------------------------------------------ recording tests

    function beginTest(id) {
        var t = TEST[id];
        if (SIM.connected) CONNS.filter(function (c) { return c.part === 'tester'; }).forEach(chargeCall);
        // Going on past a failed test while its bug is still in the apparatus.
        if (!t.optional) {
            var stuck = REQUIRED.slice(0, REQUIRED.indexOf(t)).filter(function (x) { return S.tests[x.id] && S.tests[x.id].status === 'fail'; })[0];
            if (stuck && testBugsLeft() && !S.continuing.some(function (c) { return c.test === stuck.id && c.t >= S.tests[stuck.id].failAt; })) {
                S.continuing.push({ test: stuck.id, t: elapsed() });
                logRz('Continued to the ' + lc(testLabel(t)) + ' without correcting the problem the ' + lc(testLabel(stuck)) + ' found', -40);
            }
        }
        S.currentTest = id;
        resetObs();
        if (SIM.leak.done != null) SIM.leak.done = null;
        clear(T.msg);
        coach.emit('begin:' + id);
        refreshTesting();
    }

    function testLabel(t) { return /\btest\b/i.test(t.name) ? t.name : t.name + ' test'; }
    function between(v, a, b) { return v >= a - 1e-9 && v <= b + 1e-9; }
    function mb(v) { return (v >= 0 ? '+' : '') + fixed(v, 1) + ' mbar'; }

    function measure(id) {
        var o = SIM.obs;
        switch (id) {
        case 'lpw':
            if (o.lpwAt != null) return { ok: true, value: mb(o.lpwAt), pass: o.lpwAt <= 1.4 };
            if (o.maxP >= 2) return { ok: true, value: 'no warning by ' + mb(o.maxP), pass: false };
            return { ok: false, why: 'Connect the hoses, set the selector to + and pump slowly until the Sentinel warns.' };
        case 'inhalation':
            if (o.inhT >= 1.5 && o.inhMax != null) return { ok: true, value: mb(o.inhMax), pass: o.inhMax >= 10 };
            return { ok: false, why: 'Pinch the exhalation hose only, set the selector to + and pump.' };
        case 'exhalation':
            if (o.exhT >= 1.5 && o.exhMin != null) return { ok: true, value: mb(o.exhMin), pass: o.exhMin <= -10 };
            return { ok: false, why: 'Pinch the inhalation hose only, set the selector to − and pump.' };
        case 'drain':
            if (o.drainAt != null) return { ok: true, value: 'opened at ' + mb(o.drainAt), pass: between(o.drainAt, 10, 25) };
            if (o.capMax >= 26) return { ok: true, value: 'not open by ' + mb(o.capMax), pass: false };
            return { ok: false, why: 'With the selector on + and the cap on the relief valve, pump until you hear the drain valve open.' };
        case 'leak':
            if (!o.leak) return { ok: false, why: 'Selector on leak test, vent to about 7.5 mbar, press OK and wait for the 60-second timer to finish.' };
            if (!between(o.leak.start, 6.5, 8.5)) return { ok: false, why: 'Start the leak test at about 7.5 mbar (you started at ' + mb(o.leak.start) + ').' };
            return { ok: true, value: 'Δ ' + fixed(o.leak.diff, 1) + ' mbar', pass: o.leak.diff <= 1.0 };
        case 'relief':
            if (o.reliefAt != null) return { ok: true, value: 'opened at ' + mb(o.reliefAt), pass: between(o.reliefAt, 2, 5) };
            return { ok: false, why: 'Take the cap off the relief valve, set the selector to + and pump until you hear it open.' };
        case 'hp':
            if (o.hp === 'ok') return { ok: true, value: 'Open cylinder valve', pass: true };
            if (o.hp === 'low') return { ok: true, value: 'cylinder ' + Math.round(params().cylinder_psi) + ' psi', pass: false };
            return { ok: false, why: 'Selector on leak test. Open the cylinder; when the Sentinel shows Close cylinder valve, close it and wait for the result.' };
        case 'metering':
            if (SIM.mode !== 'flow' || !SIM.cylOpen || !SIM.cap) return { ok: false, why: 'Cylinder open, bag inflated with the sealing cap on the relief valve, then read the flow with the selector on L/min.' };
            if (o.maxP < 1) return { ok: false, why: 'Pump until the breathing bag is inflated before switching to L/min.' };
            if (SIM.flowT < 3) return { ok: false, why: 'Let the flow reading settle for a few seconds.' };
            return { ok: true, value: fixed(SIM.flow, 2) + ' L/min', pass: between(SIM.flow, 1.5, 1.9) };
        case 'minimum':
            if (o.minAt != null) return { ok: true, value: 'opened at ' + fixed(o.minAt, 1) + ' mbar', pass: between(o.minAt, 0.1, 2.5) };
            if (o.minDrawn <= -4 && SIM.line > 150) return { ok: true, value: 'did not open by ' + mb(o.minDrawn), pass: false };
            return { ok: false, why: 'Cylinder open and cap off the relief valve. Draw the bag down (selector on − and pump, or vent) until the minimum valve opens.' };
        case 'bypass':
            if (o.bypassLeak) return { ok: true, value: 'oxygen flowed in', pass: true };
            if (!SIM.cylOpen) return { ok: false, why: 'Open the cylinder, set the selector to leak test and press the red bypass button.' };
            return { ok: false, why: 'Selector on leak test, then press the red bypass button and listen for oxygen flowing in.' };
        case 'altrelief':
            if (o.altReliefAt != null) return { ok: true, value: 'opened at ' + mb(o.altReliefAt), pass: between(o.altReliefAt, 2, 5) };
            return { ok: false, why: 'Selector on leak test, cylinder open, sealing cap off. Wait for the constant dosage to fill the circuit until the relief valve opens.' };
        case 'residual':
            if (o.residualAt != null) return { ok: true, value: o.residualAt + ' psi', pass: between(o.residualAt, 600, 800) };
            return { ok: false, why: 'Close the cylinder and watch the Sentinel until the residual pressure warning sounds.' };
        case 'battery':
            if (o.battery) return { ok: true, value: 'Battery full', pass: true };
            return { ok: false, why: 'Switch the Sentinel off (hold both buttons) and read the battery display.' };
        }
        return { ok: false, why: '' };
    }

    function recordTest(verdict) {
        var id = S.currentTest, t = TEST[id];
        var m = measure(id);
        if (!m.ok) { flash('Not conducted yet: ' + m.why, 'bad'); return; }
        var said = verdict === 'pass';
        if (said !== m.pass) {
            logRz('Improper ' + lc(testLabel(t)) + ': recorded ' + verdict + ', reading was ' + m.value, -2);
            flash('Recorded as ' + verdict + ', but the reading was ' + m.value + ' (limit: ' + t.limit + '). That is an improper test (2). Run it again.', 'bad');
            S.currentTest = null;
            coach.emit('record:' + id);
            refreshTesting();
            return;
        }
        if (m.pass) {
            // The bypass valve test must come before the alternate relief valve test.
            var before = t.optional ? REQUIRED.slice(0, REQUIRED.indexOf(TEST.bypass) + 1) : REQUIRED.slice(0, REQUIRED.indexOf(t));
            var earlier = before.filter(notPassed).filter(function (x) {   // already discounted for continuing
                return !(S.tests[x.id] && S.tests[x.id].status === 'fail' && S.continuing.some(function (c) { return c.test === x.id; }));
            });
            if (earlier.length && S.seqDiscount < 15) {
                S.seqDiscount += 5;
                logRz('Out of sequence: ' + t.name + ' before ' + earlier[0].name, -5);
            }
            logRz('Completed ' + testLabel(t) + ' (' + m.value + ')', null);
            S.tests[id] = { status: 'pass', reading: m.value, at: elapsed() };
            flash(t.name + ': pass, ' + m.value + '.', 'good');
        } else {
            logRz(testLabel(t) + ' failed (' + m.value + ')', null);
            S.tests[id] = { status: 'fail', reading: m.value, failAt: elapsed() };
            if (!S.opened) logRz('The test apparatus may now be opened', null);
            S.opened = true;
            flash(t.name + ' failed: ' + m.value + '. Now you may open the test apparatus: point out the bug (Open it: spare parts), swap the part and run the test again. Going on to later tests first costs 40.', 'bad');
        }
        S.currentTest = null;
        coach.emit('record:' + id);
        refreshTesting();
    }

    function openSpares() {
        var modal = h('div', { class: 'bt-modal' },
            h('div', { class: 'bt-dialog narrow' },
                h('h2', { style: 'font-family:var(--font-display);margin:0 0 8px', text: 'Spare parts' }),
                h('p', { class: 'bt-muted', text: 'Point out the part at fault on the test apparatus and swap it. Pick a part to look at it.' }),
                h('ul', { class: 'bt-scen-list' }, PARTS.map(function (p) {
                    return h('li', null, h('span', { text: p.name }),
                        h('button', { class: 'bt-btn small', type: 'button', onclick: function () { modal.remove(); inspect(p.id, true); } }, 'Look / swap'));
                })),
                h('button', { class: 'bt-btn', type: 'button', onclick: function () { modal.remove(); } }, 'Close')));
        modal.addEventListener('click', function (e) { if (e.target === modal) modal.remove(); });
        document.body.appendChild(modal);
    }

    // ------------------------------------------------------------ score sheet

    // Discounts follow the contest discount sheet: each is logged as a negative number.
    function finish(note) {
        if (!S || S.tEnd) return;
        stopSim();
        coach.stop();
        notice(null);
        document.querySelectorAll('.bt-modal').forEach(function (m) { m.remove(); });
        S.tEnd = Date.now();
        var vis = [], tst = [];

        // Visual apparatus: each examination conducted, and conducted fully.
        (DATA.exams || []).forEach(function (ex) {
            var done, full;
            if (ex.frame) {
                var fc = S.checks.frame || {}, n = DATA.frame_checklist.filter(function (x, i) { return fc[i]; }).length;
                done = S.hideChecklist || n > 0;
                full = S.hideChecklist || n === DATA.frame_checklist.length;
            } else {
                done = ex.parts.every(function (id) { return S.inspected[id]; });
                full = S.hideChecklist || ex.parts.every(function (id) {
                    var c = S.checks[id] || {};
                    var items = ex.items && ex.items[id] ? ex.items[id] : PART[id].checklist.map(function (x, i) { return i; });
                    return items.every(function (i) { return c[i]; });
                });
            }
            if (!done) vis.push({ text: 'Visual examination not conducted: ' + ex.name, pts: -5 });
            else if (!full) vis.push({ text: 'Visual examination not complete (checklist items not called): ' + ex.name, pts: -2 });
        });
        CONNS.forEach(function (c) {
            if (S.calls[c.id] || S.charged['call:' + c.id]) return;
            var made = c.part === 'frame' ? true : c.part === 'tester' ? S.everConnected : S.installed[c.part];
            if (made) (c.part === 'tester' ? tst : vis).push({ text: 'Did not call ' + lc(c.name) + ' connected or good', pts: -1 });
        });
        var missing = partsToInstall();
        if (missing.length) vis.push({ text: 'Visual apparatus not fully assembled (ready for use): ' + missing.map(function (p) { return lc(p.name); }).join(', ') + ' not installed', pts: -5 });

        // A bug left in: not identified (5) and so not corrected (5).
        function missed(map, list) {
            PARTS.forEach(function (p) {
                var b = bugOf(p.id, map[p.id]);
                if (b) list.push({ text: 'Bug not identified or corrected: ' + lc(p.name) + ' (' + lc(shortName(b)) + ')', pts: -10 });
            });
        }
        missed(S.bugs, vis);
        missed(S.testBugs, tst);

        // Test apparatus.
        REQUIRED.forEach(function (t) { if (!S.tests[t.id]) tst.push({ text: 'Did not conduct the ' + lc(testLabel(t)), pts: -5 }); });
        S.continuing.forEach(function (c) {
            var ft = S.tests[c.test];
            if (!ft || ft.status !== 'pass' || ft.at < c.t) return;
            var rest = REQUIRED.slice(REQUIRED.indexOf(TEST[c.test]) + 1);
            if (rest.every(function (x) { return S.tests[x.id] && S.tests[x.id].status === 'pass' && S.tests[x.id].at > ft.at; }))
                tst.push({ text: 'Went back, corrected the problem and re-ran every remaining test: the continuing discount is removed', pts: 40 });
        });
        var why = [];
        if (SIM && SIM.connected) why.push('still connected to the tester');
        else if (!S.ready.mask) why.push('hoses not on the face piece');
        if (!S.ready.cover) why.push('back cover off');
        if (why.length) tst.push({ text: 'Test apparatus not fully assembled (ready for use): ' + why.join(', '), pts: -5 });

        function sum(list) { return list.reduce(function (a, e) { return a + (e.pts || 0); }, 0); }
        var visD = -(sum(S.log) + sum(vis)), tstD = -(sum(S.rzLog) + sum(tst)), total = visD + tstD;

        function rows(list) {
            return h('table', { class: 'bt-log' }, h('tbody', null, list.map(function (e) {
                return h('tr', null, h('td', { text: e.t == null ? '' : mmss(e.t) }), h('td', { text: e.text }),
                    h('td', { class: 'pts' + (e.pts > 0 ? ' pos' : e.pts < 0 ? ' neg' : ''), text: !e.pts ? '' : e.pts < 0 ? String(-e.pts) : '−' + e.pts }));
            })));
        }
        function bugRows(initial, now, where) {
            return PARTS.filter(function (p) { return initial[p.id]; }).map(function (p) {
                var b = bugOf(p.id, initial[p.id]);
                return { t: null, text: where + ': ' + p.name + ', ' + lc(shortName(b)) + (now[p.id] ? ' (missed)' : ' (found and swapped)'), pts: null };
            });
        }
        var general = bugRows(S.initialBugs, S.bugs, 'Visual apparatus').concat(bugRows(S.initialTestBugs, S.testBugs, 'Test apparatus'));
        var now = new Date();
        clear(APP).appendChild(h('div', { class: 'bt-card bt-sheet' },
            h('h2', { text: 'Benching complete' }),
            h('p', { class: 'bt-muted', text: DATA.short + ' bench record · ' + S.title }),
            note ? h('p', { class: 'bt-note bad', text: note }) : null,
            h('p', null, 'Benchman: ', h('b', { text: S.player }), h('br'),
                'Date: ' + now.toLocaleDateString() + ' · ' + now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })),
            h('div', { class: 'bt-scores' },
                h('div', { class: 'total' }, 'Total discounts', h('b', { text: total }), total === 0 ? 'A clean bench.' : 'Lower is better; a clean bench is 0.'),
                h('div', null, 'Working time', h('b', { text: mmss(elapsed()) }), S.limit ? 'of 30:00' : ''),
                h('div', null, 'Visual apparatus', h('b', { text: visD })),
                h('div', null, DATA.tester + ' testing', h('b', { text: tstD }))),
            h('p', { class: 'bt-muted', text: 'Discounts follow the contest discount sheet. Ties go to fewer bench discounts, then the written test, then time.' }),
            h('h3', { text: 'Visual apparatus log' }),
            rows(S.log.concat(vis)),
            h('h3', { text: 'Test apparatus log' }),
            rows(S.rzLog.concat(tst)),
            h('h3', { text: 'Bugs in this session' }),
            general.length ? rows(general) : h('p', { class: 'bt-muted', text: 'Neither apparatus had any bugs.' }),
            h('div', { class: 'bt-row bt-noprint', style: 'margin-top:14px' },
                h('button', { class: 'bt-btn primary', type: 'button', onclick: function () { window.print(); } }, 'Print or save as PDF'),
                h('button', { class: 'bt-btn', type: 'button', onclick: function () { renderMenu(); } }, 'Main menu'))));
        window.scrollTo(0, 0);
    }

    // ------------------------------------------------------------ tutorial

    var coach = (function () {
        var steps = [
            { text: 'Welcome. As at a contest there are two ' + DATA.short + 's: a disassembled one lying open on the table (the visual apparatus), which you examine and assemble, and an assembled one (the test apparatus), which you test on the ' + DATA.tester + '.', next: true },
            { text: 'Click the Drain valve (glowing red in the case back, or in the parts list) to inspect it. You can drag the bench to walk around it first.', wait: 'inspect:drain', glow: '[data-part="drain"]', part: 'drain' },
            { text: 'This is the inspection view. Drag the part to turn it around, and zoom in with the mouse wheel, a pinch, or the + button.', wait: 'zoom' },
            { text: 'Work down the checklist on the right as you look the part over. Tick an item: that is calling it out loud.', wait: 'check' },
            { text: 'Every connection is called "connected or good" as you make it, or it costs 1. Click a connection under Connections.', wait: 'call', glow: '[data-act="call"]' },
            { text: 'This drain valve is good. Click Install to put it on the apparatus. (If you find a bug, Swap for a new part instead. Swapping a good part is verbal elimination.)', wait: 'install:drain', glow: '[data-act="install"]' },
            { text: 'In a full bench you inspect, install and call every part the same way. For the tutorial the rest are done for you.', next: true, done: function () {
                PARTS.forEach(function (p) { if (!S.installed[p.id]) { S.installed[p.id] = true; S.inspected[p.id] = true; } });
                CONNS.forEach(function (c) { if (c.part !== 'tester') S.calls[c.id] = true; });
                renderBench();
            } },
            { text: 'Now the test apparatus. Click Go to the test apparatus.', wait: 'phase:test', glow: '#bt-go-test' },
            { text: 'Zero the tester before anything is connected, or it costs 10: press OK on the ' + DATA.tester + '.', wait: 'zero', glow: '#bt-ok' },
            { text: 'Connect the breathing hoses to the tester: click Connect hoses.', wait: 'connect', glow: '#bt-connect' },
            { text: 'Call the hose adapter connected or good.', wait: 'call:adapter', glow: '[data-call="adapter"]' },
            { text: 'Tests are done in order. Click Begin next to Low pressure warning.', wait: 'begin:lpw', glow: '[data-test="lpw"]' },
            { text: 'Set the selector to + (positive pressure), then pump slowly: tap or hold the silver pump dome and watch the display and the Sentinel.', wait: 'lpw', glow: '#bt-pump' },
            { text: 'The Sentinel warned (Open cylinder valve) below 1.4 mbar. Click Record: Pass.', wait: 'record:lpw', glow: '[data-rec="pass"]' },
            { text: 'That is the workflow: Begin a test, run it, record it. If a test fails you may open the test apparatus and swap the faulty part. When every test passes, take the hoses off the tester, put them on the face piece, fit the back cover, and click Finish.', next: true, last: true },
        ];
        var ix = -1, box = null, glowEl = null;
        function show() {
            if (box) box.remove();
            if (glowEl) glowEl.classList.remove('bt-glow');
            glowEl = null;
            BENCH.glow = ix >= 0 && steps[ix] ? steps[ix].part || null : null;
            tintParts();
            if (ix < 0 || ix >= steps.length) return;
            var st = steps[ix];
            box = h('div', { class: 'bt-coach' },
                h('b', { text: 'Tutorial · step ' + (ix + 1) + ' of ' + steps.length }),
                h('p', { text: st.text }),
                st.next ? h('button', { class: 'bt-btn', type: 'button', onclick: function () {
                    if (st.done) st.done();
                    if (st.last) stop(); else advance();
                } }, st.last ? 'Close' : 'Next') : null);
            document.body.appendChild(box);
            if (st.glow) setTimeout(function () {
                glowEl = document.querySelector(st.glow);
                if (glowEl) glowEl.classList.add('bt-glow');
            }, 60);
        }
        function advance() { ix++; show(); }
        function stop() { ix = -1; show(); if (box) box.remove(); box = null; }
        return {
            start: function () { ix = 0; show(); },
            stop: stop,
            emit: function (evt) {
                if (ix < 0 || !steps[ix]) return;
                // The step it waits for, or a later one the trainee got to first.
                for (var j = ix; j < steps.length; j++) {
                    if (steps[j].wait === evt) { ix = j; advance(); return; }
                    if (steps[j].next) break;
                }
                if (steps[ix].glow) setTimeout(function () {   // screen re-rendered: re-find the target
                    var el = document.querySelector(steps[ix] && steps[ix].glow);
                    if (el && el !== glowEl) { if (glowEl) glowEl.classList.remove('bt-glow'); glowEl = el; el.classList.add('bt-glow'); }
                }, 60);
            },
        };
    })();

    window.addEventListener('beforeunload', function (e) {
        if (S && !S.tEnd && (S.log.length || S.rzLog.length)) { e.preventDefault(); e.returnValue = ''; }
    });

    renderMenu();
})();
