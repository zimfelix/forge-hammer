# investstats

## Tab „Auswertung“ (`js/web/investstats/`)

Fork: Tab „Auswertung“ der Investitionen-Box, seit 19.12.2026 nur noch Grafen (Wunsch des Nutzers; Tabelle, Verlustliste, Aufteilung nach Größe/LG/Spieler und „Relativ“ sind entfernt). Leiste: Zeitraum · Einsatzgröße (1–10, > 10, alle; Standard alle) · Summe/Tag/Woche · Arche. Quelle: `bookings` der Tracking-Datenbank plus `ProfitTracker.done`. Auswahl im Speicher `InvestStats` (`size` = Index in `Sizes`, −1 = alle); `InvestChart.Defaults.design` hochzählen, wenn eine alte Auswahl nicht mehr passt. Die Grenze 10 FP nie ändern, die Stände sind danach gespeichert.

## Grafen (`js/web/investchart/`)

Fork: fünf Felder nebeneinander, jedes mit einer anderen Form (Gestaltung am 19.12.2026 vom Nutzer anhand des Bilds bestätigt; sein Wunsch: „immer der gleiche Graph“ war langweilig, sechs Felder zu viele). Chart.js aus `vendor/`, der Fächer ist eigenes SVG. Nie eine gemeinsame Achse für verschiedene Arten von Werten. Kennzahlen darüber sind Wert und Schalter zugleich, standardmäßig alle an.

| Feld | Inhalt | Einsatzgröße |
|---|---|---|
| 1 Net Bank (`net`) | gestapelt Inv + Gew ✓ + Frei, Oberkante = Σ der oberen Zeile. Inv und Gew ✓ schalten dasselbe Feld (`panel`). Tag/Woche: nur die Änderung von Σ | mit Filter nur Inv + Gew ✓ (`Layers`), Frei hat keine Größe |
| 2 `profit` | fertige LGs + Gew ✓ („Gewinn gesamt“); im Zeitraum: Änderung seit dessen Beginn | ja |
| 3 Fächer (`Fan`) | eingezahlt → Belohnung je Einsatzgröße (`Bands`: bis 10, 100, 500, darüber), ohne Zeit; schaltet mit `profit`. Steht auf derselben Grundlinie wie die Kurven daneben (`DrawFan`), was rechts höher ist, ist der Gewinn. Werte links und rechts gleichmäßig verteilt, der Strich daneben hat die Farbe des Bands; die Größe steht nur im Tooltip. „rein“ / „raus“ bleiben dort, wo die anderen Felder ihr Datum haben (Wunsch des Nutzers, 19.12.2026). Dieselben Investments wie `profit`: Bei „alle“ ist die Summe raus − rein exakt gleich `profit` (geprüft am 19.12.2026 für alle drei Größen). Bei 7/30 Tagen nicht, weil dort alle jetzt sicheren mitzählen (Tooltip-Zusatz `Desc.fanDays`, nur dann) | nur die passenden Bänder |
| 4 `percent` | Rendite: fertig in den letzten 7 Tagen (fest) + sicher, ab 2 LGs. Fällt sichtbar, wenn viele alte Investments gleichzeitig aus den 7 Tagen herausfallen, das ist richtig so | ja |
| 5 `spent` | alles je Ausgegebene → `fpspent.md`; bei „Summe“ Balken = ausgegeben je Schritt (`rate`), die Zahl darüber bleibt die Summe | nicht aufteilbar, blass |

- **Namen:** In den Kennzahlen ausgeschrieben („Investiert“, „Gewinn ✓“, `long` → `Figure.*`), im Kopf von Feld 1 kurz (Inv, Gew ✓, `Metric.*`).
- **Tooltips der Kennzahlen** auf einen Blick lesbar: höchstens zwei kurze Zeilen plus die Zeile mit den Zahlen (Wunsch des Nutzers, 19.12.2026). Erklärungen gehören hierher, nicht in den Tooltip.
- **Knopf „Invests“** rechts neben Arche (`count`, `ShowRatio`): Maus 0,5 s darauf zeigt eine kleine quadratische Box Gewinn über Anzahl der Investments (`Ratio`), Klick hält sie offen (`Pinned`, nicht gespeichert). Nach oben gebogen = neue Investments bringen mehr als alte, gepunktet = Durchschnitt.
- **Rekonstruiert vor dem 18.12.2026, 22 Uhr (`LiveSince`):** Alles davor ist teils geschätzt oder nachgetragen, wird aber auf ausdrücklichen Wunsch des Nutzers (19.12.2026) **wie echte Daten gezeichnet**, ohne Strichelung und ohne ≈. Abweichungen in dieser Zeit sind deshalb kein Fehler:
  - Aufteilung nach Einsatzgröße, Anzahl und FP der sicheren Investments: geschätzt (`Estimate`), nur zum Zeichnen, nie gespeichert.
  - `percent` ist dort geglättet (`Smooth`: FP und Gewinn über bis zu 12 h gemittelt, dann geteilt). Anstiege beginnen dadurch früher als in Wirklichkeit.
  - Fertige LGs von vor dem Trackerstart (52, dazu eines, das der Tracker nie sah) stammen aus der Ereignisliste im Rathaus (Buchungen `rec_ev_*`, `est: 1`): Spieler, LG, Stufe, Platz und Zeit sind exakt, die Belohnung folgt daraus (noch ohne Arche-Bonus). Die eingezahlten FP sind bei 41 geschätzt (`fpEst: 1`, ca. 2.328 FP), das betrifft auch den Fächer. Nur in `bookings`, der Kompass zählt sie nicht.
- **Ab `LiveSince` gleichartig (dem Nutzer sehr wichtig):** Alle Kurven kommen aus denselben Ständen (halbe Stunde, solange gespielt wird), haben dieselben Zeitpunkte (`Axis`) und dieselbe Zeichenart: echte Werte, nur die Linie dazwischen gerundet. Keine Kurve zusätzlich glätten.
- **Summe** = Stand zu jedem Zeitpunkt, höchstens `MaxSteps` Punkte, Schritte wachsen mit der Aufzeichnung, Balken werden also nie beliebig dünn. **Tag/Woche** = Änderung in diesem Tag/dieser Woche, als Balken (`percent`: Prozentpunkte).
- Maus über einem Feld zeigt überall denselben Zeitpunkt, den Wert in der Kopfzeile jedes Felds und Details am Mauszeiger (`Hover`, eigenes HTML statt Chart.js-Tooltip).
- **Gleiche Grundlage:** `profit`, `percent`, `count`, Fächer und Gewinn / Invests zählen dieselben Investments, fertig + sicher. Unsichere laufende zählen nie mit, ihre Anzahl steht nur im Tooltip hinter „·“ (`openN` − `openSafeN`, seit 18.12.2026).
- „Net Invests“ als FP-Summe (Inv + Gew ✓) ist verworfen. Ideen für später (Prototypen, nicht umgesetzt): Eisberg (sichere über, unsichere unter Wasser), Trefferblasen, Aktivität als Kästchen nach Tag und Uhrzeit.
- Farben je Wert sind fest und auf Farbenblindheit geprüft, `gblevels` nutzt sie mit. Muss in 807 × 281 px ohne Scrollen passen (`Fit`). Achsenbeschriftung 9 px.
