/**
 * Costs of unlocking levels (GBLevels.Unlock, InvestBP.Goal): real modules and table, stock as in the game: node dev/test-unlock.js
 */
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');

const any = () => new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : any(), apply: () => any() }),
	goods = Object.fromEntries(['algae', 'biogeochemical_data', 'nanoparticles', 'purified_water', 'superconductors'].map(id => [id, { id: id, name: id, era: 'FutureEra', abilities: { goodsProduceable: {} } }])),
	ctx = { console, document: any(), $: any(), addEventListener: () => {}, setTimeout: () => 0, setInterval: () => 0, clearTimeout: () => {}, clearInterval: () => {}, MutationObserver: class { observe() {} }, ResizeObserver: class { observe() {} },
		Investment: any(), ProfitTracker: any(), srcLinks: { icons: x => `<img src="${x}">` }, moment: require('../vendor/moment/moment-with-locales.min.js'), InvestStats: { Num: n => String(n) }, InvestChart: { OwnText: n => n / 1e3 + 'K' },
		FH: { t: x => x, proxy: any(), HTML: { AddCssFile() {}, escapeHtml: String, Format: String }, helper: { str: { Replacer: x => x } }, Storage: { getItem: () => null, setItem() {} }, Main: { CityMapData: {}, CityEntities: {}, round: Math.round }, Player: { ID: 1 }, Goods: { Data: goods },
			RessourceStock: { money: 25e6, supplies: 10.5e6, medals: 941819, algae: 935, biogeochemical_data: 1608, nanoparticles: 460, purified_water: 1049, superconductors: 558 } } };
ctx.window = ctx;
vm.createContext(ctx);
for (let [folder, name] of [['greatbuildings', 'GreatBuildings'], ['part-calc', 'Parts'], ['gblevels', 'GBLevels'], ['investdepth', 'InvestDepth']])
	vm.runInContext(fs.readFileSync(path.join(__dirname, `../js/web/${folder}/js/${folder}.js`), 'utf8') + `;window.${name} = ${name};` + (name === 'InvestDepth' ? 'window.InvestBP = InvestBP;' : ''), ctx);
const { GBLevels, InvestBP, GreatBuildings } = ctx, arc = 'X_FutureEra_Landmark1', get = (rows, key) => rows.find(r => r.key === key);

const tests = {
	'Arc level 101: as the game shows it (31.12.2026)': () => {
		let rows = GBLevels.Unlock(arc, 100, 101);
		assert.deepStrictEqual(Object.fromEntries(rows.map(r => [r.key, r.need])), { Coins: 2253489, Supplies: 2253489, Medals: 1126744, Goods: 92, CopperBlueprints: 27, GoldBlueprints: 18 });
		assert.strictEqual(get(rows, 'Medals').have, 941819);
		assert.strictEqual(get(rows, 'Goods').have, 460);
		assert.strictEqual(get(rows, 'Goods').list.length, 5);
	},
	'only what is missing is bright': () => {
		let html = GBLevels.UnlockHtml(GBLevels.Unlock(arc, 100, 101));
		assert.strictEqual(html.match(/class="less"/g).length, 1);
	},
	'below gold: blueprints only, nothing to unlock: empty': () => {
		assert.deepStrictEqual([...GBLevels.Unlock(arc, 90, 100)].map(r => r.key), ['CopperBlueprints']);
		assert.strictEqual(GBLevels.Unlock(arc, 100, 100).length, 0);
	},
	'several levels: the sum of the single ones, goal counts from the unlocked level': () => {
		let goal = InvestBP.Goal(arc, 96, 100, 110), sum = [...Array(10)].reduce((n, _, i) => n + get(GBLevels.Unlock(arc, 100 + i, 101 + i), 'Medals').need, 0);
		assert.strictEqual(get(goal.res, 'Medals').need, sum);
		assert.deepStrictEqual([goal.needC, goal.needG], [270, 180]);
		assert.strictEqual(InvestBP.Goal(arc, 96, 100, 100).res.length, 0);
	},
	'every GB with a gold tier has all six costs for every gold level': () => {
		let gold = Object.keys(GreatBuildings.Levels).filter(GBLevels.IsGold);
		assert.strictEqual(gold.length, 21);
		for (let gb of gold) for (let l = 100; l < 200; l++) assert.strictEqual(GBLevels.Unlock(gb, l, l + 1).filter(r => r.need > 0).length, 6, gb + ' ' + l);
	},
	'GB without an era: need without stock': () => assert.strictEqual(get(GBLevels.Unlock('X_AllAge_EasterBonus4', 100, 101), 'Goods').have, undefined)
};

let failed = 0;
for (let [name, run] of Object.entries(tests)) {
	try { run(); console.log('ok    ' + name); }
	catch (e) { failed++; console.log('FAIL  ' + name + '\n      ' + String(e.message).split('\n').slice(0, 8).join(' ')); }
}
process.exitCode = failed ? 1 : 0;
