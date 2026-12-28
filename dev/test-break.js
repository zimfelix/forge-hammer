/**
 * Days without the game must stay on their real days (bug of 27.12.2026). Runs the real modules with made-up data, outside
 * the game: node dev/test-break.js [folder of another version]
 */
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');

const root = process.argv[2] || path.join(__dirname, '..'), DAY = 864e5, back = +new Date(2026, 11, 27, 17), left = back - 6 * DAY;
let now = left, store = {}, events = [];

class FakeDate extends Date {
	constructor(...a) { a.length ? super(...a) : super(now); }
	static now() { return now; }
}
const ctx = {
	console, Date: FakeDate, setTimeout: () => 0, document: {}, $: () => ({ is: () => false, on() { return this; } }), addEventListener: () => {}, Investment: {},
	FH: {
		proxy: { addHandler: () => {}, addWsHandler: () => {}, addRequestHandler: () => {} }, Player: { ID: 1 }, t: x => x,
		Storage: { getItem: k => store[k] ?? null, setItem: (k, v) => store[k] = v }, Main: { round: Math.round, CityEntities: {} }
	},
	GreatBuildings: { Levels: { X: { FPCosts: Array(200).fill(1000) } }, IsGoldTier: () => false, GetLevelRewards: () => [500, 250, 100, 50, 10] },
	EventHandler: { ParseDate: s => new FakeDate(Number(s)), db: { Events: { where: () => ({ equals: () => ({ toArray: async () => events }) }) } } }
};
ctx.window = ctx;
vm.createContext(ctx);
for (let [folder, name] of [['profittracker', 'ProfitTracker'], ['investstats', 'InvestStats'], ['investchart', 'InvestChart']])
	vm.runInContext(fs.readFileSync(path.join(root, `js/web/${folder}/js/${folder}.js`), 'utf8') + `;window.${name} = ${name};`, ctx);
const { ProfitTracker, InvestStats, InvestChart } = ctx;
ProfitTracker.Boost = () => 90;
ProfitTracker.Blueprints = () => 10;

const gb = (id, own, paid) => ({
		player: { player_id: id }, forge_points: own, entity_id: id, level: 10, rank: 1, reward: { strategy_point_amount: 500 },
		max_progress: 1000, current_progress: paid, city_entity_id: 'X', name: 'Arc'
	}),
	event = (id, time) => ({ type: 'great_building_contribution', other_player: { player_id: id }, great_building_name: 'Arc', level: 11, rank: 1, date: String(time) }),
	done = () => ProfitTracker.Load().done,
	start = list => { store = {}; now = left; ProfitTracker.Sync(list, true); now = back; },
	rest = [901, 902, 903, 904, 905].map(id => gb(id, 5, 10));

const tests = {
	'safe place booked before its event was read: the event corrects the day, not the amounts': () => {
		start([gb(2, 600, 700), ...rest]);
		ProfitTracker.Sync(rest, true);
		let before = Object.assign({}, done()[0]);
		ProfitTracker.SeeEvents([event(2, back - 4 * DAY)]);
		assert.strictEqual(done()[0].d, back - 4 * DAY);
		for (let key of ['fp', 'rw', 'bp', 'a']) assert.strictEqual(done()[0][key], before[key]);
	},
	'more events than the limit, newest read first: none of the own ones is lost': () => {
		let ids = Array.from({ length: 400 }, (_, i) => i + 10);
		start(ids.map(id => gb(id, 10, 50)).concat(rest));
		ProfitTracker.NeedPlaces = new Set();
		for (let i = 0; i < ids.length; i += 10) ProfitTracker.SeeEvents(ids.slice(i, i + 10).map(id => event(id, back - id * 60000)));
		ProfitTracker.Sync(rest, true);
		assert.strictEqual(ProfitTracker.Load().wait.length, 0);
		assert.strictEqual(done().length, 400);
	},
	'two visits without the town hall: nothing moves to the first one': () => {
		let state = (time, list) => ({ time: time, list: list, fp: 1000, openN: 9, openFp: 900 }),
			item = (date, known) => ({ fp: 100, rw: 300, date: date, event: known, seen: left, safe: true }),
			visit = left + 1 * DAY, all = [item(left + 3 * DAY, true), item(left + 0.5 * DAY, true), item(back + 3600000, false)],
			rows = InvestChart.Rebuild([state(left, left), state(visit, left), state(back, left)], { wait: [] }, all);
		assert.deepStrictEqual(all.map(o => o.date), [left + 3 * DAY, left + 0.5 * DAY, back]);
		assert.strictEqual(rows.find(r => r.time === visit).openN, 8);
		assert.strictEqual(rows.find(r => r.time === left + 3 * DAY).openN, 7);
		assert.strictEqual(rows.at(-1).openN, 6);
	},
	'goods: accepted trades at their time, never more than there really is': async () => {
		events = [{ date: left + DAY, need: { good_id: 'coke', value: 250 } }, { date: left + 2 * DAY, need: { good_id: 'coke', value: 900 } }];
		let rows = await InvestChart.TradesBetween([{ time: left, stock: { coke: 100 } }, { time: back, stock: { coke: 600 } }]);
		assert.deepStrictEqual([...rows.map(r => r.stock.coke)], [100, 100, 350, 350, 600, 600]);
		assert.strictEqual(rows[2].time, left + DAY);
	}
};

(async () => {
	let failed = 0;
	for (let [name, run] of Object.entries(tests)) {
		try { await run(); console.log('ok    ' + name); }
		catch (e) { failed++; console.log('FAIL  ' + name + '\n      ' + String(e.message).split('\n')[0]); }
	}
	process.exitCode = failed ? 1 : 0;
})();
