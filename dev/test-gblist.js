/**
 * GB List (#calcReminder): real calculator module and real send handler, made-up box: node dev/test-gblist.js
 */
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/^\uFEFF/, ''),
	texts = JSON.parse(read('js/web/_languages/json/en.json')), store = {}, handlers = {};

// just enough jQuery for the list: one box with its content and one click handler
let box = null, icon = null;
const $ = sel => {
	if (sel?.index !== undefined) return { attr: () => String(sel.index) };
	let q = { length: sel === '#calcReminder' && box ? 1 : 0, append: () => q, remove: () => { if (sel === '#calcReminder') box = null; return q; },
		on: (type, target, f) => { box.click = f; return q; }, html: h => { if (box) box.html = h; return q; },
		toggleClass: (c, v) => { if (sel === '#OwnPartBox .window-showToPay') icon = !v; return q; } };
	return q;
};
const ctx = { console, $, Settings: { GetSetting: () => ctx.autoOpen }, autoOpen: true,
	FH: { t: k => texts[k] ?? k, Player: { ID: 1 }, proxy: { addHandler: (s, m, f) => handlers[m] = f },
		Players: { Dict: { 1: { PlayerName: 'Me' }, 7: { PlayerName: 'Max' }, 8: { PlayerName: 'Max Power' }, 9: { PlayerName: 'A.B (x)' }, 10: { PlayerName: 'Zoe' }, 11: { PlayerName: 'Zoe!' } } },
		Main: { CityEntities: { arc: { name: 'The Arc' }, dom: { name: 'Cathedral of Aachen' }, gate: { name: 'Gate' } }, CurrentGB: {} },
		HTML: { Box: () => { box = { html: '' }; }, CloseOpenBox: () => box = null, escapeHtml: s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;') },
		Storage: { getItem: k => store[k] ?? null, setItem: (k, v) => store[k] = String(v) } } };
vm.createContext(ctx);
vm.runInContext(read('js/web/calculator/js/calculator.js') + ';globalThis.Calculator = Calculator;', ctx);
const main = read('js/web/_main/js/_main.js'), start = main.indexOf("FH.proxy.addHandler('ConversationService', 'sendMessage'");
vm.runInContext(main.slice(start, main.indexOf('\n\t});', start) + 5), ctx);

const C = ctx.Calculator,
	thread = (...lines) => C.ConversationContent = lines.join('\n'),
	send = (...lines) => handlers.sendMessage({ responseData: { sender: { player_id: 1 }, text: lines.join('\n') } }),
	openGB = () => C.showToPay(), // what Parts.CalcBody does
	click = index => box.click.call({ index }),
	rows = () => [...(box?.html ?? '').matchAll(/<div class="gbEntry clickable( done)?" data-index="\d+">(.*?)<\/div>/g)].map(m => (m[1] ? 'x ' : '') + m[2].replace(/<\/?b>/g, '')),
	pay = (player, gb, rankings = []) => {
		ctx.FH.Main.CurrentGB = { Entity: { id: 5, player_id: player, cityentity_id: gb } };
		handlers.contributeForgePoints({ responseData: rankings }, [{ requestClass: 'GreatBuildingsService', requestMethod: 'contributeForgePoints', requestData: [5, player, 80, 100, false] }]);
	},
	list = (...lines) => { C.ToPay = []; box = null; thread(...lines, 'rest'); send('rest'); };

const tests = {
	'opens with the changed lines, the removed part is marked': () => {
		thread('A P1 P2', 'B P3', 'C P4');
		send('A P1', 'C P4');
		assert.deepStrictEqual(rows(), ['A P1 P2', 'B P3']);
		assert.match(box.html, /A P1 <b>P2<\/b>/);
		assert.strictEqual(icon, true);
	},
	'a click strikes the line through, a second one takes it back': () => {
		click(0); assert.deepStrictEqual(rows(), ['x A P1 P2', 'B P3']);
		click(0); assert.deepStrictEqual(rows(), ['A P1 P2', 'B P3']);
	},
	'opening GBs keeps what is ticked': () => { click(1); openGB(); openGB(); assert.deepStrictEqual(rows(), ['A P1 P2', 'x B P3']); },
	'"close together" waits for the last line': () => {
		store.CalcGBReminderAutoClose = 'true';
		C.CloseToPayWithCalculator(); assert.ok(box);
		store.CalcGBReminderAutoClose = 'false';
	},
	'closes with the last line, not before': () => { assert.ok(box); click(0); assert.strictEqual(box, null); assert.strictEqual(icon, false); },
	'stays closed: GBs and the icon do not bring it back': () => { openGB(); C.showToPay(true, true); assert.strictEqual(box, null); },
	'a message without changed lines does not open it': () => { thread('A'); send('A', 'B'); assert.strictEqual(box, null); },
	'the next message with changes opens it': () => { thread('D P1', 'E'); send('E'); assert.deepStrictEqual(rows(), ['D P1']); },
	'closed by hand: no GB opens it, the icon does': () => {
		box = null; openGB(); assert.strictEqual(box, null);
		C.showToPay(true, true); assert.deepStrictEqual(rows(), ['D P1']);
	},
	'second message: open lines stay, ticked ones go, none twice': () => {
		list('A', 'B', 'C'); click(1);
		thread('F', 'A', 'B', 'x'); send('x');
		assert.deepStrictEqual(rows(), ['A', 'C', 'F', 'B']);
	},
	'closed by hand with open lines: they come back with the next message': () => { list('A', 'B'); click(0); box = null; thread('G', 'x'); send('x'); assert.deepStrictEqual(rows(), ['B', 'G']); },
	'second message without reopening the thread: ticked lines do not return': () => {
		C.ToPay = []; box = null; thread('A', 'B', 'C'); send('B', 'C'); click(0); send('C');
		assert.deepStrictEqual(rows(), ['B']);
	},
	'auto open off or below the threshold: only the icon opens it': () => {
		ctx.autoOpen = false; list('A'); assert.strictEqual(box, null); C.showToPay(true, true); assert.ok(box); ctx.autoOpen = true;
		store.CalcGBReminderThreshold = '2'; list('A'); assert.strictEqual(box, null); list('A', 'B'); assert.ok(box); delete store.CalcGBReminderThreshold;
	},
	'chat text is escaped': () => { list('<img src=x onerror=alert(1)> "P1"'); assert.doesNotMatch(box.html, /<img/); assert.match(box.html, /&lt;img/); },
	'messages of others are ignored': () => { C.ToPay = []; box = null; thread('A'); handlers.sendMessage({ responseData: { sender: { player_id: 2 }, text: 'x' } }); assert.strictEqual(box, null); },
	'paying ticks the line of this player and GB': () => { list('Max The Arc 80→81 P3(500)', 'Max Cathedral of Aachen P1'); pay(7, 'arc'); assert.deepStrictEqual(rows(), ['x Max The Arc 80→81 P3(500)', 'Max Cathedral of Aachen P1']); },
	'paying again does not take it back, the last one closes the list': () => { pay(7, 'arc'); assert.strictEqual(rows()[0][0], 'x'); pay(7, 'dom'); assert.strictEqual(box, null); },
	'other case, special characters, sign in front': () => { list('⚠ a.b (X) - the arc P2', 'Q'); pay(9, 'arc'); assert.strictEqual(rows()[0][0], 'x'); },
	'nothing if not certain': () => {
		for (let [lines, player, gb] of [
			[['Max Power The Arc P1', 'Q'], 7, 'arc'], // longer name of another player
			[['Max The Arc 80→81', 'Max The Arc 81→82'], 7, 'arc'], // two lines
			[['Max Arc P1', 'Q'], 7, 'arc'], // shortened GB
			[['Max P1', 'Q'], 7, 'arc'], // no GB
			[['Max Gateway P1', 'Q'], 7, 'gate'], // part of a word
			[['Max Cathedral of Aachen', 'Q'], 7, 'arc'], // other GB
			[['Zoe! The Arc', 'Q'], 10, 'arc'], // names that differ in one sign
			[['Me The Arc', 'Q'], 1, 'arc'], // own GB
			[['Max The Arc', 'Q'], 99, 'arc'] // unknown player
		]) { list(...lines); pay(player, gb); assert.ok(rows().length === 2 && !rows().some(r => r.startsWith('x ')), lines[0]); }
	},
	'nothing for a refused payment or another opened GB': () => {
		list('Max The Arc', 'Q'); pay(7, 'arc', { __class__: 'Error' }); assert.strictEqual(rows()[0], 'Max The Arc');
		ctx.FH.Main.CurrentGB = { Entity: { id: 6, player_id: 7, cityentity_id: 'arc' } }; C.PaidToPay(7, 5); assert.strictEqual(rows()[0], 'Max The Arc');
	},
	'texts in both languages': () => { for (let l of ['de', 'en']) { let t = JSON.parse(read(`js/web/_languages/json/${l}.json`)); for (let k of ['', 'AutoClose', 'Threshold']) assert.ok(t['Boxes.Calculator.GBList' + k], l + k); } }
};

let failed = 0;
for (let [name, run] of Object.entries(tests)) {
	try { run(); console.log('ok    ' + name); }
	catch (e) { failed++; console.log('FAIL  ' + name + '\n      ' + e.message); }
}
process.exit(failed ? 1 : 0);
