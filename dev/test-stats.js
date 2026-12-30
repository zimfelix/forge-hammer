/**
 * Tab Stats: friends worth their slot (Worth) and the outcome before / now (ThenData), real module with made-up data: node dev/test-stats.js
 */
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');

const DAY = 864e5, now = +new Date(2026, 11, 30, 12), start = +new Date(2026, 11, 18, 22);
class FakeDate extends Date {
	constructor(...a) { a.length ? super(...a) : super(now); }
	static now() { return now; }
}
let players = {}, store = {};
const ctx = { console, Date: FakeDate, document: {}, setTimeout: () => 0, $: () => ({ on() { return this; } }), addEventListener: () => {}, Investment: {},
	ProfitTracker: { BoostAt: (d, t) => d.boosts.filter(b => b.t <= t).pop()?.c }, FriendsCompass: { PeekPlayers: () => players }, moment: require('../vendor/moment/moment-with-locales.min.js'),
	FH: { t: x => x, Storage: { getItem: k => store[k] ?? null, setItem: (k, v) => store[k] = v } } };
ctx.window = ctx;
vm.createContext(ctx);
for (let [folder, name] of [['investstats', 'InvestStats'], ['investchart', 'InvestChart']])
	vm.runInContext(fs.readFileSync(path.join(__dirname, `../js/web/${folder}/js/${folder}.js`), 'utf8') + `;window.${name} = ${name};`, ctx);
const { InvestChart } = ctx, near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b)), `${a} instead of ${b}`);

// n finished GBs of a friend, one a day, each worth 100 FP without boost and 6 blueprints of a place with 50 % boost
const book = (p, n, o = {}) => Array.from({ length: n }, (_, i) => ({ p: p, date: now - (i + 0.5) * DAY, fp: 5, b: 100, a: 50, rw: 150, bp: 6, bb: 4, g: false, est: false, safe: false, c: 1, ...o })),
	old = { p: 999, date: now - 14 * DAY, fp: 1, b: 0, a: 0, rw: 0, bp: 0 },
	worth = (list, open = {}, days = 0) => { InvestChart.FriendsMemo = null; return InvestChart.Worth([old, ...list], { open: open }, { days: days }); },
	kinds = data => Object.fromEntries(data.list.map(f => [f.id, f.kind])), rules = x => store.InvestFriends = JSON.stringify(x);
players = Object.fromEntries([1, 2, 3, 4, 5].map(i => [i, { firstSeen: now - 14 * DAY, cat: 'snipe', name: 'P' + i }]));

const tests = {
	'value per week with the fixed boost, whatever the Arc was': () => {
		let f = worth(book(1, 4)).list[0];
		near(f.v.fp, 4 * (180 - 5) / 2);
		near(f.v.bp, 4 * 6 / 1.5 * 1.8 / 2);
		near(f.v.gb, 2);
		near(worth(book(1, 4, { a: 80, rw: 180 })).list[0].v.fp, f.v.fp);
	},
	'one criterion is enough: few FP but many blueprints stay': () => {
		let l = [...book(1, 4), ...book(2, 4, { b: 0, rw: 1 }), ...book(3, 4, { b: 0, rw: 0, bp: 0 }), ...book(4, 2, { b: 0, rw: 0, bp: 0 })];
		assert.deepStrictEqual({ ...kinds(worth(l)) }, { 1: 'keep', 2: 'keep', 3: 'swap', 4: 'test', 5: 'test' });
		rules({ bp: { on: false, min: 10 } });
		assert.strictEqual(kinds(worth(l))[2], 'swap');
		rules({ fp: { on: true, min: 500 }, bp: { on: false }, gb: { on: true, min: 2 } });
		assert.strictEqual(kinds(worth(l))[3], 'keep');
		rules({ pins: { 3: 1 } });
		assert.strictEqual(kinds(worth(l))[3], 'keep');
		store = {};
	},
	'less than a week on the list is never swapped': () => {
		players[6] = { firstSeen: now - 5 * DAY, cat: 'snipe' };
		assert.strictEqual(kinds(worth(book(6, 4, { b: 0, rw: 0, bp: 0 })))[6], 'test');
		delete players[6];
	},
	'who brings nothing any more is swapped although he was good once': () => {
		players[7] = { firstSeen: now - 80 * DAY, cat: 'snipe' };
		assert.strictEqual(kinds(worth(book(7, 5).map(o => ({ ...o, date: o.date - 60 * DAY }))))[7], 'swap');
		delete players[7];
	},
	'only snipe friends of that time, no reconstructed bookings; safe running ones count now': () => {
		players[8] = { firstSeen: now - 14 * DAY, cat: 'friend' };
		players[9] = { firstSeen: now - 14 * DAY, cat: 'snipe', removed: now - 3 * DAY };
		let d = worth([...book(1, 9, { est: true }), ...book(8, 9)], { x: { p: 2, safe: true, fp: 100, b: 500, rw: 900 }, y: { p: 2, safe: false, fp: 1, b: 9e9, rw: 9e9 } });
		delete players[8];
		delete players[9];
		assert.deepStrictEqual({ ...kinds(d) }, { 1: 'test', 2: 'keep', 3: 'test', 4: 'test', 5: 'test' });
		near(d.list[1].v.fp, 400);
		assert.strictEqual(d.list[1].running, 2);
		assert.strictEqual(d.days.at(-1).all, 5);
		assert.strictEqual(d.days.at(-2).all, 5);
		assert.strictEqual(d.days.at(-5).all, 6);
		assert.strictEqual(d.days.at(-2).keep, 0);
	},
	'bars: never too many, follow the period, broken settings fall back': () => {
		assert.ok(worth([{ ...old, date: now - 400 * DAY }]).days.length <= 14);
		assert.ok(worth([], {}, 1).days.length === 2);
		rules({ fp: { on: false, min: 7 }, bp: { on: false } });
		let set = InvestChart.WorthSettings();
		store = {};
		assert.strictEqual(set.rules.fp.on, true);
		assert.strictEqual(set.rules.fp.min, 200);
	},
	'nothing booked: one bar, no error': () => { let d = InvestChart.Worth([], { open: {} }, { days: 0 }); assert.strictEqual(d.days.length, 1); assert.strictEqual(d.list.length, 5); },
	'before / now: the extra is exactly what the higher boost added': () => {
		let d = { open: {}, boosts: [{ t: 0, c: 20 }, { t: now - 5 * DAY, c: 80 }] }, item = (date, a, safe) => ({ date: date, fp: 50, b: 100, a: a, rw: 100 + a, safe: safe, g: false }),
			l = [item(start + DAY, 20, false), item(start + DAY, 20, true), item(now - DAY, 80, false), item(now - DAY, 80, true)],
			state = time => ({ time: time, openSafeN: 0, openSafeFp: 0, openSafeProfit: 0, openSafeArc: 0 }),
			x = InvestChart.ThenData(l, [start, start + 2 * DAY, now - 2 * DAY].map(state), { days: 0, size: -1 }, d);
		near(x.early.profit, 70);
		near(x.late.profit, 130);
		near(x.late.unsafe.extra + x.late.safe.extra, 60);
		assert.strictEqual(x.late.est, false);
	},
	'before / now: running safe ones count with what they gained, the unrecorded part of the Arc is marked': () => {
		let d = { open: { a: { safe: true, fp: 100, b: 200, rw: 360, g: false } }, boosts: [{ t: 0, c: 20 }, { t: now - DAY, c: 80 }] },
			state = time => ({ time: time, openSafeN: 1, openSafeFp: 100, openSafeProfit: 140 }),
			x = InvestChart.ThenData([{ date: start + DAY, fp: 50, b: 100, a: 20, rw: 120, safe: true }], [start, start + 2 * DAY, now - 2 * DAY].map(state), { days: 0, size: -1 }, d);
		near(x.late.safe.profit, 60);
		near(x.late.safe.extra, 60);
		assert.strictEqual(x.late.est, true);
	},
	'before / now: too short': () => assert.strictEqual(InvestChart.ThenData([], [], { days: 0, size: -1 }, { open: {}, boosts: [] }), null)
};

let failed = 0;
for (let [name, run] of Object.entries(tests)) {
	try { run(); console.log('ok    ' + name); }
	catch (e) { failed++; console.log('FAIL  ' + name + '\n      ' + String(e.message).split('\n')[0]); }
}
process.exitCode = failed ? 1 : 0;
