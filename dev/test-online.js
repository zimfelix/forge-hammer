/**
 * Time played (js/web/online): what counts and what does not, averages and tiles, real module with a fake clock: node dev/test-online.js
 */
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');

const HOUR = 36e5, MIN = 6e4, start = +new Date(2026, 11, 30, 12, 50);
// clock = performance.now, stands still while the Mac sleeps; state = answer of the extension, null = none
let now = start, clock = 0, state = 'active', table = {}, fail = false, tabs = [], queue = [];
class FakeDate extends Date {
	constructor(...a) { a.length ? super(...a) : super(now); }
	static now() { return now; }
}
const moment = require('../vendor/moment/moment-with-locales.min.js');
moment.now = () => now;
moment.locale('en');
const settle = () => new Promise(r => setImmediate(r)), code = fs.readFileSync(path.join(__dirname, '../js/web/online/js/online.js'), 'utf8') + ';window.OnlineTime = OnlineTime;';
// like the database: one transaction after the other
let last = Promise.resolve();
const online = { get: async k => table[k] && { ...table[k] }, put: async r => { if (fail) throw new Error('full'); table[r.slot] = { ...r }; }, toArray: async () => Object.values(table) },
	db = { online, transaction: (m, t, f) => { let run = last.then(f); last = run.catch(() => {}); return run; } },
	// the real lock: the first one gets it, the others wait until its tab is closed
	next = () => { if (queue.length) queue[0].got ||= (queue[0].f(), true); };

function open() {
	let tab = { listeners: {} }, on = (n, f) => (tab.listeners[n] ||= []).push(f), entry,
		ctx = { console: { warn() {} }, Date: FakeDate, moment, performance: { now: () => clock }, addEventListener: on, document: { visibilityState: 'visible', addEventListener: on },
			setInterval: (f, ms) => { tab.tick = f; tab.every = ms; }, setTimeout: () => 0, navigator: { locks: { request: (n, f) => { queue.push(entry = { f }); next(); } } },
			chrome: { runtime: { connect: () => ({ onMessage: { addListener: f => state && f({ state }) }, onDisconnect: { addListener: f => state || f() } }) } },
			$: () => ({ length: 0 }), Tracking: { db }, FH: { BaseData: { extID: 'x' }, t: x => x, helper: { str: { Replacer: x => x } }, Storage: { getItem: () => null } } };
	ctx.window = ctx;
	vm.createContext(ctx);
	vm.runInContext(code, ctx);
	tab.O = ctx.OnlineTime;
	tab.O.Rows = {};
	tab.show = s => { ctx.document.visibilityState = s; tab.listeners.visibilitychange.forEach(f => f()); };
	tab.input = () => tab.listeners.pointerdown.forEach(f => f());
	tab.close = async () => { tab.listeners.pagehide.forEach(f => f()); await flush(); tabs = tabs.filter(t => t !== tab); queue = queue.filter(q => q !== entry); next(); };
	tabs.push(tab);
	return tab;
}

let O, tab;
const flush = async () => { for (let i = 0; i < 5; i++) { await settle(); await last; } },
	ticks = async () => { for (let t of tabs) t.tick?.(); await flush(); },
	// awake: both clocks run
	run = async ms => { for (; ms > 0; ms -= MIN) { now += Math.min(ms, MIN); clock += Math.min(ms, MIN); await ticks(); } },
	sleep = ms => { now += ms; },
	stored = () => Object.values(table).reduce((n, r) => n + (r.ms || 0), 0),
	reset = async () => { await flush(); now = start; clock = 0; state = 'active'; table = {}; fail = false; tabs = []; queue = []; tab = open(); O = tab.O; };

const tests = {
	'open game counts, also over a full hour': async () => {
		await run(30 * MIN);
		assert.strictEqual(table[+new Date(2026, 11, 30, 12)].ms, 10 * MIN);
		assert.strictEqual(table[+new Date(2026, 11, 30, 13)].ms, 20 * MIN);
	},
	'background without any input counts, with one timer a minute': async () => {
		assert.ok(tab.every >= MIN, 'the browser slows faster timers down');
		tab.show('hidden');
		state = 'idle';
		await run(3 * HOUR);
		assert.strictEqual(stored(), 3 * HOUR);
	},
	'background, timer late: nothing lost': async () => {
		tab.show('hidden');
		for (let i = 0; i < 10; i++) { now += 100000; clock += 100000; await ticks(); }
		assert.strictEqual(stored(), 1000000);
	},
	'locked does not count': async () => {
		await run(5 * MIN);
		state = 'locked';
		await run(20 * MIN);
		assert.strictEqual(stored(), 5 * MIN);
	},
	'lid closed, even for a minute: does not count': async () => {
		await run(5 * MIN);
		sleep(MIN);
		await run(MIN);
		assert.strictEqual(stored(), 5 * MIN);
	},
	'lid closed for hours, back in another program: counts again from the wake-up on': async () => {
		await run(5 * MIN);
		tab.show('hidden');
		sleep(8 * HOUR);
		state = 'idle';
		await run(4 * MIN);
		assert.strictEqual(stored(), 5 * MIN);
		state = 'active';
		await run(MIN);
		// the first tick only notices the sleep
		assert.strictEqual(stored(), 5 * MIN + 4 * MIN);
	},
	'short wake-ups with a closed lid do not count, whatever the state says': async () => {
		await run(5 * MIN);
		for (state of ['locked', 'idle', 'active', null]) for (let i = 0; i < 8; i++) {
			sleep(15 * MIN);
			await run(45000);
		}
		assert.strictEqual(stored(), 5 * MIN);
		// longer ones, without input
		for (state of ['locked', 'idle', null]) for (let i = 0; i < 8; i++) {
			sleep(15 * MIN);
			await run(5 * MIN);
		}
		assert.strictEqual(stored(), 5 * MIN);
	},
	'extension does not answer: counts, after sleep only from an input in the game on': async () => {
		state = null;
		await run(5 * MIN);
		sleep(HOUR);
		await run(3 * MIN);
		assert.strictEqual(stored(), 5 * MIN);
		tab.input();
		await run(MIN);
		assert.strictEqual(stored(), 8 * MIN);
	},
	'two tabs count once, the second takes over': async () => {
		let second = open();
		await run(10 * MIN);
		assert.strictEqual(stored(), 10 * MIN);
		now += 20000; clock += 20000;
		await tab.close();
		assert.strictEqual(stored(), 10 * MIN + 20000);
		await run(10 * MIN);
		assert.strictEqual(stored(), 20 * MIN + 20000);
		assert.ok(second.O.Owner);
	},
	'not stored: kept and stored with the next try, other rows not overwritten': async () => {
		fail = true;
		await run(2 * MIN);
		assert.strictEqual(stored(), 0);
		fail = false;
		table[+new Date(2026, 11, 30, 12)] = { slot: +new Date(2026, 11, 30, 12), ms: 1000 };
		await run(MIN);
		assert.strictEqual(stored(), 3 * MIN + 1000);
	},
	'reconstruction: written once, corrected, measured time stays': async () => {
		let slot = +new Date(2026, 11, 28, 10);
		table[slot] = { slot: slot, ms: 5 };
		await O.Load([[slot, 100, 1]]);
		await O.Load([[slot, 200, 0]]);
		assert.deepStrictEqual(table[slot], { slot: slot, ms: 5, est: 200, rough: 0 });
		await O.Load(null);
		assert.strictEqual(O.Rows[slot].est, 200);
	},
	'average: only days with play, without today': () => {
		O.Rows = Object.fromEntries([[27, 6], [30, 9]].map(([d, h]) => [+new Date(2026, 11, d, 10), { slot: +new Date(2026, 11, d, 10), ms: h * HOUR }]));
		let data = O.Data();
		assert.strictEqual(data.sum, 15);
		assert.strictEqual(data.avg, 6);
	},
	'tiles: months above the week with their 1st, no data before the first day, nothing for days to come': () => {
		O.Rows = { [+new Date(2026, 11, 28, 10)]: { slot: +new Date(2026, 11, 28, 10), ms: 4 * HOUR } };
		let data = O.Data(), day = O.Tiles(data, 'day', 7), week = O.Tiles(data, 'week', 4), month = O.Tiles(data, 'month', 4);
		assert.deepStrictEqual([...day.heads], ['', '', 'Dec', '', '', '', '']);
		assert.strictEqual(day.cells[6].h, 4);
		assert.strictEqual(day.cells[13].h, 0);
		assert.strictEqual(day.cells[5].h, undefined);
		assert.strictEqual(day.cells[27], null);
		assert.strictEqual(week.cells.length, 12);
		assert.strictEqual(week.cells[11].h, 4);
		assert.strictEqual(month.cells[11].h, 4);
		assert.strictEqual(month.cells[11].avg, 4);
		assert.strictEqual(month.cells[10].h, undefined);
	},
	'new year: the days go on, the months start again': () => {
		O.Rows = { [+new Date(2026, 11, 31, 10)]: { slot: +new Date(2026, 11, 31, 10), ms: 3 * HOUR } };
		now = +new Date(2027, 0, 2, 12);
		let data = O.Data(), month = O.Tiles(data, 'month', 4);
		assert.strictEqual(O.Tiles(data, 'day', 7).heads.at(-1), 'Jan');
		assert.strictEqual(month.cells[0].h, 0);
		O.Year = 2026;
		assert.strictEqual(O.Tiles(data, 'month', 4).cells[11].h, 3);
		O.Year = null;
	},
	'hours of the day: added up over the shown weeks only': () => {
		O.Rows = Object.fromEntries([[11, 1, 22], [11, 28, 22], [11, 29, 22], [11, 29, 9]].map(([m, d, x]) => [+new Date(2026, m, d, x), { slot: +new Date(2026, m, d, x), ms: HOUR / 2, est: HOUR / 4 }]));
		let data = O.Data(), hours = O.Hours(data, O.Tiles(data, 'day', 2).from);
		assert.strictEqual(hours.length, 24);
		assert.deepStrictEqual([hours[22].h, hours[9].h, hours[0].h], [1.5, 0.75, 0]);
	},
	'levels': () => {
		assert.deepStrictEqual([undefined, 0, 0.2, 3, 6, 9, 20].map(h => O.Level(h, 'day')), [0, 0, 1, 2, 3, 4, 4]);
		assert.deepStrictEqual([20, 21, 63].map(h => O.Level(h, 'week')), [1, 2, 4]);
		assert.deepStrictEqual([83, 90, 270].map(h => O.Level(h, 'month')), [1, 2, 4]);
	}
};

(async () => {
	let failed = 0;
	for (let [name, test] of Object.entries(tests)) {
		await reset();
		try { await test(); console.log('ok    ' + name); }
		catch (e) { failed++; console.log('FAIL  ' + name + '\n      ' + String(e.message).split('\n').slice(0, 6).join(' ')); }
	}
	process.exitCode = failed ? 1 : 0;
})();
