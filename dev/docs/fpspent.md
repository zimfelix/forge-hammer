# fpspent

## Alle ausgegebenen FP („Ausgegeben“ / „Spent“)

Fork: letzte Kennzahl im Tab „Auswertung“ (`js/web/fpspent/`, gezeichnet von `investchart`): alle je ausgegebenen FP **brutto**, Rückfluss wird nie abgezogen, auch Forschung und eigene LGs zählen (Wunsch des Nutzers, 19.12.2026). Aufteilung im Tooltip. Unabhängig von den Filtern nach Zeitraum und Einsatzgröße.

| Teil | Quelle | Vollständig? |
|---|---|---|
| Fremde LGs (`out`) | Profit-Tracker: verbucht + wartend + laufend | ab Trackerstart (18.12.2026 02:28) |
| davon vorher fertig (`before`) | rekonstruierte Buchungen (`est`) und nicht erklärte Rückgänge von `openFp` in `wealth` vor dem Trackerstart: Laufendes wird nur kleiner, wenn ein LG fertig wird | Untergrenze, 2.342 FP |
| Meine LGs (`own`) | `own` aller Stufen in `GBLevels.Rows` | soweit die Stufen erfasst sind |
| Forschung (`research`) | Kosten aller freigeschalteten Technologien + angefangene, wird gemerkt | rückwirkend, sobald der Forschungsbaum einmal geöffnet war |
| Sonstiges (`other`) | FP-Leiste sinkt mit der Antwort auf eine Anfrage, die weder LG noch Forschung ist (`by` = je Anfrage) | erst ab Einbau |

**Ausgeschrieben** (N, 21.12.2026: „soll schön wachsen“), gekürzt erst ab 10 Mio. (`InvestChart.SpentFull`).

**Balken:** höchstens 45 (`MaxSteps`), dann werden alle mit der nächsten Zeiteinheit (`Steps`) neu eingeteilt; das ergibt je nach Sprung 21–34 Balken, die wieder bis 45 wachsen. Im Kopf des Felds steht der Stand, z. B. „34/45 bars · 4h“ (N, 21.12.), im Tooltip der Kennzahl auch die nächste Einheit (`InvestChart.Bars`).

Immer mit „≥“ zeigen, weil Fehlendes nicht belegbar ist. Gemessen wird nur die FP-Leiste, nicht der Vorrat: Pakete füllen die Leiste und sind keine Ausgabe. Speicher `FPSpent`; `techs`/`unpriced` dienen der Kontrolle der Forschung.

Verlauf: `wealth` speichert je halbe Stunde `spOut`, `spOwn`, `spResearch`, `spOther` (ohne Index, keine neue Dexie-Version); `spOut` ohne `before`, das kommt beim Zeichnen dazu. Ältere Zeilen werden aus `openFp` und `bookings` abgeleitet (`Fill`), Forschung bekommt dort den ersten bekannten Wert, damit die Kurve beim ersten Öffnen des Forschungsbaums nicht springt. Die Kurve fällt nie.

- **Live und ohne Sprung** (20.12.2026): `Own()` nimmt vor dem Laden von GBLevels den zuletzt gemerkten Wert (`own` im Speicher `FPSpent`). Vorher fehlten bis dahin alle eigenen FP (37.242 statt 48.034). Nach jeder FP-Einzahlung (`contributeForgePoints`) und nach dem ersten Laden von GBLevels zeichnet „Auswertung“ neu.
- **Forschung geprüft (20.12.2026):** 3.610 FP für 120 Technologien (1 ohne Preis) bis einschließlich Kolonialzeit. Laut Wiki kostet der ganze Baum bis dahin ≈ 3.693 FP (BZ 127, EZ 256, FMA 505, HMA 733, SMA 1.072, KZ 1.000), Rest = optionale bzw. eine Technologie ohne Preis. Der Wert ist plausibel.
