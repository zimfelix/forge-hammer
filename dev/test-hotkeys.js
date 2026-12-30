/**
 * ⌥↩ must work although a field of the game still has the focus, but not while typing: node dev/test-hotkeys.js
 */
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');

let on = {}, runs = 0;
const ctx = {
	console, document: { body: {} }, navigator: { platform: 'MacIntel' }, MutationObserver: class { observe() {} },
	addEventListener: (type, f) => on[type] = f, Investment: { SeeEverything: () => runs++, ClearDone: () => runs++ },
	FH: { HTML: { CloseOpenBox: () => {} }, Storage: { getItem: () => null } }
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/web/hotkeys/js/hotkeys.js'), 'utf8') + ';window.Hotkeys = Hotkeys;', ctx);
ctx.Hotkeys.Actions.restoreLayouts.run = () => runs++;

const field = own => ({ tagName: 'INPUT', closest: () => own ? {} : null }), canvas = { tagName: 'CANVAS', closest: () => null },
	key = (target, key, mods = {}, code = key) => on.keydown(Object.assign({ type: 'keydown', target, key, code, preventDefault() {}, stopImmediatePropagation() {} }, mods)),
	click = target => on.pointerdown({ type: 'pointerdown', target }),
	type = (target, text) => [...text].forEach(c => key(target, c)),
	all = (target, mods = { altKey: true }) => { let before = runs; key(target, 'Alt', mods); key(target, 'Enter', mods); return runs - before; };

const tests = {
	'no field: works': () => assert.strictEqual(all(canvas), 1),
	'chat sent with Enter, focus stays: works': () => { let f = field(); type(f, 'hi'); key(f, 'Enter'); assert.strictEqual(all(f), 1); assert.strictEqual(all(f, { ctrlKey: true }), 1); },
	'FP typed, paid in with a click, focus stays: works, also several times': () => { let f = field(); click(f); type(f, '25'); click(canvas); assert.deepStrictEqual([all(f), all(f), all(f)], [1, 1, 1]); },
	'field only clicked or focused by the game: works': () => { let f = field(); click(f); assert.strictEqual(all(f), 1); },
	'still typing: the keys belong to the field': () => { let f = field(); type(f, 'hi'); assert.strictEqual(all(f), 0); click(f); assert.strictEqual(all(f), 0); },
	'typing in one field, then another one has the focus: works': () => { type(field(), 'hi'); assert.strictEqual(all(field()), 1); },
	'⌥L stays an @ in a field of the game': () => { let f = field(), before = runs; key(f, '@', { altKey: true }, 'KeyL'); assert.strictEqual(runs, before); },
	'field of an own box: works while typing, as before': () => { let f = field(true); type(f, 'abc'); assert.strictEqual(all(f), 1); }
};

let failed = 0;
for (let [name, run] of Object.entries(tests)) {
	ctx.Hotkeys.Typing = null;
	try { run(); console.log('ok    ' + name); }
	catch (e) { failed++; console.log('FAIL  ' + name + '\n      ' + String(e.message).split('\n')[0]); }
}
process.exitCode = failed ? 1 : 0;
