/**
 * Tab Stats: the outcome before / now (ThenData), real module with made-up data: node dev/test-stats.js
 */
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');

const DAY = 864e5, now = +new Date(2026, 11, 30, 12), start = +new Date(2026, 11, 18, 22);
class FakeDate extends Date {
	constructor(...a) { a.length ? super(...a) : super(now); }
	static now() { return now; }
}
const ctx = { console, Date: FakeDate, document: {}, setTimeout: () => 0, $: () => ({ on() { return this; } }), addEventListener: () => {}, Investment: {},
	ProfitTracker: { BoostAt: (d, t) => d.boosts.filter(b => b.t <= t).pop()?.c }, moment: require('../vendor/moment/moment-with-locales.min.js'),
	FH: { t: x => x, Storage: { getItem: () => null, setItem: () => {} } } };
ctx.window = ctx;
vm.createContext(ctx);
for (let [folder, name] of [['investstats', 'InvestStats'], ['investchart', 'InvestChart']])
	vm.runInContext(fs.readFileSync(path.join(__dirname, `../js/web/${folder}/js/${folder}.js`), 'utf8') + `;window.${name} = ${name};`, ctx);
const { InvestChart } = ctx, near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b)), `${a} instead of ${b}`);

const tests = {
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
