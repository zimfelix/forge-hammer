/**
 * "Does not want to be sniped" (NoSnipe): real module, made-up signs on the screen: node dev/test-nosnipe.js
 */
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/^\uFEFF/, ''),
	store = {}, on = {}, els = [], texts = JSON.parse(read('js/web/_languages/json/en.json'));
let signs = 0;
const el = (id, cell) => {
	let e = { dataset: { nosnipe: String(id) }, cls: new Set(), title: '', cell: cell ? { dataset: { number: 0 } } : null };
	e.classList = { toggle: (c, v) => v ? e.cls.add(c) : e.cls.delete(c) };
	e.closest = s => s === 'td.nosnipe-cell' ? e.cell : s === '[data-nosnipe]' ? e : null;
	els.push(e);
	return e;
};
const ctx = { console, OpenGBs: { Sign: () => signs++ }, ForkPeek: k => Object.freeze(JSON.parse(store[k] ?? 'null')),
	document: { addEventListener: (t, f, capture) => on[t] = { f, capture }, querySelectorAll: s => els.filter(e => s === `[data-nosnipe="${e.dataset.nosnipe}"]`) },
	FH: { t: k => texts[k] ?? k, HTML: { AddCssFile() {}, escapeHtml: s => String(s).replace(/"/g, '&quot;') }, Storage: { getItem: k => store[k] ?? null, setItem: (k, v) => store[k] = v } } };
vm.createContext(ctx);
vm.runInContext(read('js/web/nosnipe/js/nosnipe.js') + ';globalThis.NoSnipe = NoSnipe;', ctx);
const { NoSnipe } = ctx, click = target => { let r = { stopped: false }; on.click.f({ target, stopPropagation: () => r.stopped = true, preventDefault() {} }); return r.stopped; };

const tests = {
	'empty by default': () => { assert.strictEqual(NoSnipe.Has(7), false); assert.doesNotMatch(NoSnipe.Mark(7), / on"/); assert.match(NoSnipe.Cell(7), /data-number="0"/); },
	'a click marks every sign of this player, others stay': () => {
		let a = el(7, true), b = el(7), c = el(8, true);
		assert.strictEqual(click(a), true);
		assert.deepStrictEqual([a.cls.has('on'), b.cls.has('on'), c.cls.has('on')], [true, true, false]);
		assert.deepStrictEqual([a.cell.dataset.number, c.cell.dataset.number], [1, 0]);
		assert.strictEqual(signs, 1);
	},
	'kept in the storage, id as number or text': () => { assert.deepStrictEqual(Object.keys(JSON.parse(store.NoSnipe)), ['7']); assert.ok(NoSnipe.Has(7) && NoSnipe.Has('7')); assert.match(NoSnipe.Mark(7), / on"/); },
	'a second player does not remove the first': () => { NoSnipe.Toggle('8'); assert.ok(NoSnipe.Has(7) && NoSnipe.Has(8)); },
	'a second click clears only this one': () => { click(els[0]); assert.deepStrictEqual([NoSnipe.Has(7), NoSnipe.Has(8), els[1].cls.has('on')], [false, true, false]); },
	'clicks elsewhere go on, ours come before the row': () => { assert.strictEqual(click({ closest: () => null }), false); assert.strictEqual(on.click.capture, true); },
	'all texts in both languages': () => {
		for (let l of ['de', 'en']) { let t = JSON.parse(read(`js/web/_languages/json/${l}.json`)); for (let k of ['Desc', 'On', 'Off', 'Sign']) assert.ok(t['Boxes.NoSnipe.' + k], l + k); }
	},
	'loaded before the modules that use it on opening': () => { let list = JSON.parse(read('js/internal.json')); assert.ok(JSON.stringify(list).includes('"nosnipe"')); }
};

let failed = 0;
for (let [name, run] of Object.entries(tests)) {
	try { run(); console.log('ok    ' + name); }
	catch (e) { failed++; console.log('FAIL  ' + name + '\n      ' + e.message); }
}
process.exit(failed ? 1 : 0);
