/**
 * Filter "Check" of the friends compass (FriendsCompass.Check): real module, made-up friends: node dev/test-check.js
 */
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');

const any = () => new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : any(), apply: () => any() }),
	texts = JSON.parse(fs.readFileSync(path.join(__dirname, '../js/web/_languages/json/en.json'), 'utf8').replace(/^\uFEFF/, '')),
	ctx = { console, document: any(), $: any(), addEventListener() {}, setTimeout: () => 0, setInterval: () => 0, MutationObserver: class { observe() {} }, ResizeObserver: class { observe() {} },
		FH: { t: k => texts[k] ?? k, proxy: any(), HTML: { AddCssFile() {}, escapeHtml: s => String(s).replace(/</g, '&lt;') }, helper: { str: { Replacer: (s, o) => s.replace(/__(\w+?)__/g, (m, k) => o[k] ?? m) } }, Storage: { getItem: () => null, setItem() {} } } };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/web/friendscompass/js/friendscompass.js'), 'utf8') + ';window.FriendsCompass = FriendsCompass;', ctx);
const { Check } = ctx.FriendsCompass, now = 1.8e12;

// one friend: 14 days, Arc 80, 100 FP and 2 BP per week = candidate; x changes single values
const judge = (...friends) => {
	let list = [], ages = {}, arcs = {}, profits = {}, bps = {};
	friends.forEach((x, i) => {
		let f = Object.assign({ cat: 'snipe', days: 14, arc: { level: 80, gold: false }, profit: 200, openProfit: 0, b: 4, g: 0 }, x), id = i + 1;
		list.push({ id: id, name: 'P' + id, cat: f.cat, self: f.self });
		ages[id] = { t: now - f.days * 864e5 };
		if (f.arc) arcs[id] = f.arc;
		if (!f.none) { profits[id] = { n: 1, profit: f.profit, openProfit: f.openProfit }; bps[id] = { b: f.b, g: f.g }; }
	});
	return Check.Judge(list, ages, arcs, profits, bps, now);
}, out = (...f) => judge(...f).out.map(p => p.id);

const tests = {
	'weak without a gold Arc: candidate': () => assert.deepEqual(out({}), [1]),
	'a gold Arc always protects, also with a loss': () => assert.deepEqual(out({ arc: { level: 105, gold: true }, profit: -900 }), []),
	'only snipe friends, never oneself': () => assert.deepEqual(out({ cat: 'friend' }, { cat: 'group' }, { cat: '' }, { self: true }), []),
	'exactly 500 FP per week stays, just below does not': () => assert.deepEqual(out({ profit: 1000 }, { profit: 999 }), [2]),
	'safe running profit counts': () => assert.deepEqual(out({ profit: 400, openProfit: 600 }), []),
	'exactly 20 BP per week stays, bronze and gold together': () => assert.deepEqual(out({ b: 30, g: 10 }, { b: 30, g: 9 }), [2]),
	'per week as a friend: the same sum is less after a longer time': () => assert.deepEqual(out({ profit: 1200, days: 14 }, { profit: 1200, days: 28 }), [2]),
	'below 7 days only counted, from 7 days on judged': () => {
		let r = judge({ days: 6.9 }, { days: 7 });
		assert.strictEqual(r.few, 1);
		assert.deepEqual(r.out.map(p => p.id), [2]);
	},
	'without any investment: candidate': () => assert.deepEqual(out({ none: true }), [1]),
	'unknown Arc: named, not in the list': () => {
		let r = judge({ arc: null });
		assert.deepEqual([r.out.length, r.unsure.length], [0, 1]);
		assert.match(Check.Note(r), /Arc unknown \(1\).*P1/);
	},
	'lowest profit per week first': () => assert.deepEqual(out({ profit: 300 }, { profit: -50 }, { profit: 100 }), [2, 3, 1]),
	'not loaded yet: no verdict': () => {
		assert.strictEqual(Check.Judge([], {}, {}, {}, null), null);
		assert.match(Check.Note(null), /Loading/);
	},
	'no placeholder is left in the text': () => assert.doesNotMatch(Check.Note(judge({ days: 1 }, { arc: null })), /__|Boxes\./)
};

let failed = 0;
for (let [name, run] of Object.entries(tests)) {
	try { run(); console.log('ok    ' + name); }
	catch (e) { failed++; console.log('FAIL  ' + name + '\n      ' + e.message); }
}
process.exit(failed ? 1 : 0);
