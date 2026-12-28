# profittracker

Rendite und Gewinn je Spieler (`js/web/profittracker/`) sowie Ausgang und Log fertiger LGs (`js/web/gbhistory/`). Nicht für Upstream, außer dem Log 📜 (N, 21.12.). „(N, Datum)“ = Entscheidung oder Wunsch des Nutzers. Verlauf steht in `git log`.

## Verbuchen

- Abgeleitet aus denselben Listen wie die Investitionen-Box. Fällt ein Eintrag heraus, wird er verbucht: **sofort**, wenn der Platz beim Öffnen des LGs feststand (`SeeGB`: eigene FP ≥ Rest + FP des Nächsten) oder bei mindestens der Hälfte aller FP (`IsSure`); **alle anderen erst, wenn das Ereignis** `great_building_contribution` den Endplatz nennt. **Endplatz nie schätzen** (sonst zählen 1-FP-Einsätze als Riesengewinn). Bis dahin in `wait`.
- Gewinn = Belohnung inkl. Arche-Bonus − Einsatz, mit dem Mäzen-Bonus **zum Zeitpunkt des Aufstiegs** (`boosts` = Verlauf des eigenen Bonus, Kupfer `c`, Gold `g`). **Verbuchtes ändert sich nie** (auch nicht durch ein Arche-Upgrade). Gold-Stufen: eigener Gold-Bonus `g` = 0 ist richtig (bestätigt 21.12.: Terrakotta 202→203, Platz 1 = +9.091 FP, +9 Gold-BP wie im Spiel).
- **Arche-Bonus live:** `profittracker` liest jede `CityMapService.updateEntity` (HTTP und Websocket) mit eigenen LGs und ruft `Boosts.InitLB` plus `SeeBoost`; sonst blieb `FH.Main.ArkBonus` bis zum Neuladen alt, wenn Freunde die eigene Arche levelten. Contributions rechnen mit der nächsten Liste neu (`forceFullUpdate`).
- **Speicher** `ProfitTracker` (`localStorage`): `{ since, open, wait, done, places, boosts, players }`. `done` hält nur die letzten Buchungen (`DoneLimit` = 300), alle Buchungen stehen in der Tracking-DB (`bookings`); die Summen sind vollständig. `places` = Endplätze aus Ereignissen (`Spieler|LG|Stufe` → `{ r, t }`), ebenfalls auf 300 gekappt, **außer** den Endplätzen, die eine Buchung ohne `bp` noch braucht (`NeedPlaces` aus `LoadDone`; vorher unbekannt → nichts kappen).
- **Ereignisse** (`SeeEvents`): Ereignisliste im Rathaus und Websocket `newEvent`. Fehlende Endplätze: Rathaus → Ereignisse durchblättern (rote Zahl an 📜). Nennt das Ereignis den Endplatz, bevor die nächste Rathaus-Liste kommt, steht das LG noch in `open`: `Finished` rechnet das Ergebnis dann **nur für die Anzeige** (Log 📜, Finished GBs) mit derselben Regel wie die Buchung (`Resolve`). Nicht früher verbuchen: `InvestChart.Rebuild` zieht Fertiges bis zur nächsten Liste selbst ab, es zählte sonst doppelt.
- **Schutz der Summen:** Warnung und Wiederherstellen greifen ab 5 verbuchten Investments (→ `backup.md`).

## Anzeige im Freunde-Kompass

- Spalten Σ (Einsatz = alle eingezahlten FP seit Trackerstart, auch unsichere), % und Gewinn in allen Ansichten (Details → `friendscompass.md`). Laufende (⧗) zählen nur mit „sicheren“. Gespeicherte Notizen stehen im Tooltip des Spielernamens.
- **Spalte 🏰:** nur abgeschlossene Investments; alle Buchungen der Tracking-DB je Spieler, auch rekonstruierte (`c`), plus wartende (`Done`, `LoadDone`).

## Blaupausen

- **Erfassung:** Jeder Eintrag merkt Platz `r` und BP dieses Platzes ohne Bonus `bb` (aus `reward.blueprintRewards`). Beim Verbuchen `bp` = `bb` mit dem Bonus des Aufstiegs, nur wenn der Platz feststeht (sicher, oder Endplatz = `r`). Endplatz hinter den belohnten Plätzen (`ProfitTracker.Paid`: 5, bei Gold-Stufen 7) → `bp = 0`, auch rückwirkend für Buchungen mit `rf`. **Gespeichert wird nur exaktes `bp`.**
- **Nachrechnen** (N, 21.12.: „aus dem Ereignislog“; `ProfitTracker.BPRebuild` in `LoadDone`): Die BP eines Platzes hängen nur von Gold, Platz und Stufe ab, nicht vom LG (1017 Lesungen ohne Widerspruch). Endplatz über `GBHistory.Place`, `bb` aus den nächsten Lesungen derselben Art und desselben Platzes unter- und oberhalb der Stufe (`BPTable`); **exakt nur, wenn beide gleich sind** (Gegenprobe: 383 richtig, 0 falsch). Mit dem Bonus der Buchung (`a`), sonst `BoostAt`. **Nur angezeigt, nie gespeichert.**
- **Sonst sichere Untergrenze** (`BPRebuild(…, floor)`): Lesung unterhalb der Stufe mit Bonus (BP fallen nie mit der Stufe); ohne Endplatz oder Lesung darunter 0. Gezählt je Spalte (`mb`, `mg`, `mpb`, `mpg`).
- **Anzeige** (N, 21.12.): Die Kompass-Zellen zeigen nur die Zahl, **ohne „≥“** (der Kompass ordnet nur Freunde, die Untergrenze reicht); „≥“, „davon n nachgerechnet“ und die Zahl ungenauer Buchungen stehen im Tooltip. Ausnahme von „sicher nur, wo es feststeht“ **nur für diese Anzeige**. Stand Sicherung 21.12., 01:19 nach Durchblättern aller Ereignisse: 0 ohne Endplatz, 155 nachgerechnet, 32 Untergrenze (Lücken der BP-Tabelle, v. a. Gold; schließen sich mit jedem angesehenen LG).
- **Nur bei Änderung rechnen** (perfprobe 21.12.): `LoadDone` rechnet nur, wenn sich ein Merkmal der Summen ändert (`DoneRaw`: Zahl der Buchungen in der Tracking-DB, Zahl und letzte Buchung in `done`, Zahl mit BP, Zahl offener und wartender, letzter Endplatz in `places`, ◆-Auswahl). Nicht der ganze Speicher, der ändert sich mit jeder Liste (`t`). Messung danach: Fork ≈ 230 ms/min.

## Im LG-Rechner und Log (`gbhistory`; Upstream nur das Log)

- **Σ** (N, 20.12.): Spalte rechts von +/-: Belohnung − (schon eingezahlt + noch fehlend bis sicher) = Ergebnis beim Absichern. Ohne eigene FP gleich +/- und blass.
- **Ausgang** (`GBHistory.Outcome`, für das Log): `safe` beim letzten Blick → sicher 🛡; unsicher ohne Belohnung → raus ❌, Endplatz ≤ `r` → gehalten ✅, schlechter → überholt ⚠, sonst unbekannt. Endplatz (`GBHistory.Place`, auch `ProfitTracker`): `rf` (seit 20.12. beim Verbuchen gemerkt), sonst Ereignis in `places`, sicherer oder rekonstruierter Platz `r`, sonst die Belohnung, die genau einem Platz gehört; **nie geschätzt**, sonst „?“.
- **Entfernt** (N, 21.12.): die drei Zeilen je Spieler im LG-Rechner unter „Verbleibende FP“ (sicher grün / unsicher gelb mit ✅ ⚠ ❌ ? / Net blau, Summe aller fertigen bei diesem Spieler; `GBHistory.Show` über umhülltes `Calculator.ShowBody`). Seit 20.12. ausgeschaltet; Code bei Bedarf aus `git log`.
- **Log 📜** (`GBHistory.ToggleLog`, Knopf in der Filterleiste der Investitionen): fertige LGs der letzten 3 Tage (`LogDays`, Buchungen und Warteliste), neueste oben, Spalten Zeit · Spieler · LG · Inv · Platz (alt → End) · Ausgang · Belohnung · Gewinn · BP. Kopf warnt „⚠ n ohne Endplatz → Rathaus → Ereignisse öffnen“; rote Zahl am Knopf (`GBHistory.Badge`). Zeichnet nach jedem `ProfitTracker.Settle` neu, solange sichtbar.

## Nach einer Pause (28.12.2026)

- **Zeit darf korrigiert werden, Beträge nie:** Sichere werden mit der ersten LG-Liste verbucht, oft bevor ihr Ereignis gelesen ist. Kommt es später, setzt `Settle` nur `d` (ab 5 min Unterschied).
- **Endplätze laufender und wartender Investments** fallen nicht mehr unter die Grenze von 300 (`SeeEvents`, `mine`). Nach einer Woche gingen sonst die neuesten Ereignisse verloren, weil sie zuerst gelesen werden (41 von 293).
- Test: `node dev/test-break.js` (echte Module, erfundene Daten).
