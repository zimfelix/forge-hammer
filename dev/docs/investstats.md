# investstats

Tab „Stats“/„Auswertung“ der Investitionen-Box (`js/web/investstats/`) mit den Grafen aus `js/web/investchart/`. „(N, Datum)“ = Entscheidung oder Wunsch des Nutzers. Verlauf steht in `git log`. Muss in 807 × 281 px ohne Scrollen passen (`Fit`), Achsenbeschriftung 9 px.

## Tab

- **Nur Grafen** (N, 19.12.). Leiste: Zeitraum · Arche · Knöpfe. `mode` ist immer `sum` (Summe/Tag/Woche entfernt, N, 20.12.; Code für Tag/Woche ungenutzt). `size` ist immer −1 = alle (Filter Einsatzgröße entfernt; `Sizes`, `OfSize`, `Layers` bleiben, die Fächer teilen weiter nach `Bands`). **Die Grenze 10 FP nie ändern**, die Stände sind danach gespeichert.
- **Quelle:** `bookings` der Tracking-DB plus `ProfitTracker.done`. Auswahl im Speicher `InvestStats`; `InvestChart.Defaults.design` hochzählen, wenn eine alte Auswahl nicht mehr passt.
- **Standard muss immer gelten** (N, 20.12.): Rathaus verlassen, Tab verlassen und jedes Öffnen der Box setzen Zeitraum „alle“ und Arche an (`Reset`, beim Öffnen aus `Init`); dabei schließt die Box eines Knopfs und vergisst das Festhalten (`InvestChart.CloseRatio`), ebenso wenn das Browserfenster den Fokus verliert. `ShowRatio` öffnet nichts in einem unsichtbaren Tab.
- **Nur sichtbar zeichnen und nie leer:** zugeklappt oder anderer Tab → `Dirty`; `WatchShow` zeichnet beim Aufklappen, beim Klick auf den Tab und wenn der Tab ohne Klick aktiv wird (gemerkter Tab beim Neubau), auch wenn `#invest-stats` leer ist. Schlägt Laden oder Zeichnen (`Html`, `Draw`) fehl, bleibt `Dirty` gesetzt und es wird nach 3 s erneut versucht.
- **Zeitraum 1 T:** letzte 24 h in Stundenschritten (`Steps`); gilt auch für „BP“ und „Güter“-Grafik.

## Grundsätze der Grafen

- **Fünf Felder nebeneinander, jedes mit einer anderen Form** (N, 19.12.: „immer der gleiche Graph“ war langweilig, sechs zu viele). Chart.js aus `vendor/`, Fächer eigenes SVG. **Nie eine gemeinsame Achse für verschiedene Arten von Werten.** Kennzahlen darüber sind Wert und Schalter zugleich, standardmäßig alle an.
- **Gleiche Grundlage:** `profit`, `percent`, `count`, Fächer und Gewinn / Invests zählen dieselben Investments, fertig + sicher. Unsichere laufende zählen nie mit, ihre Anzahl nur im Tooltip hinter „·“ (`openN` − `openSafeN`).
- **Ab `LiveSince` (18.12.2026, 22 Uhr) gleichartig** (dem Nutzer sehr wichtig): alle Kurven aus denselben Ständen (halbe Stunde, solange gespielt wird), dieselben Zeitpunkte (`Axis`), dieselbe Zeichenart: echte Werte, nur die Linie dazwischen gerundet. **Keine Kurve zusätzlich glätten.**
- **Davor rekonstruiert, aber wie echte Daten gezeichnet** (ausdrücklicher Wunsch, 19.12.), ohne Strichelung und ohne ≈; Abweichungen dort sind kein Fehler:
  - Aufteilung nach Einsatzgröße, Anzahl und FP der sicheren Investments geschätzt (`Estimate`), nur zum Zeichnen, nie gespeichert.
  - `percent` geglättet (`Smooth`: FP und Gewinn über bis zu 12 h gemittelt, dann geteilt); Anstiege beginnen früher.
  - Fertige LGs von vor dem Trackerstart (52 + 1) aus der Ereignisliste (Buchungen `rec_ev_*`, `est: 1`): Spieler, LG, Stufe, Platz, Zeit exakt, Belohnung folgt daraus (ohne Arche-Bonus); eingezahlte FP bei 41 geschätzt (`fpEst: 1`, ca. 2.328 FP). Nur in `bookings`, der Kompass zählt sie nicht.
- **Letzter Punkt = jetzt, live** (N, 20.12.): `InvestChart.States` hängt den Stand von jetzt an (`Tracking.WealthRow`, wie `SyncWealth`), **ohne ihn zu speichern**. Gespeichert wird alle 5 min (eine Zeile je halbe Stunde); die Vergangenheit wird nie überschrieben.
- **Summe** = Stand zu jedem Zeitpunkt, höchstens `MaxSteps` (45) Punkte, Schritte (bis 1 h, 6 h, 12 h …) wachsen mit der Aufzeichnung, letzter kurzer Schritt bleibt.
- **Skalierung** (N, 19.12.): Achse vom kleinsten bis größten Wert, oben und unten `Room` = 8 % der Spanne, 0 muss nicht drin sein. Ausnahmen: Balken („Ausgegeben“) ab 0.
- **Maus:** überall derselbe Zeitpunkt (abgeglichen über die **Zeit**: `Active` = Zeit, `At(xs)` sucht je Feld den nächsten Punkt), Wert in der Kopfzeile jedes Felds, Details am Mauszeiger (`Hover`, eigenes HTML), Infobox bleibt in der Box (`PlaceTip`).
- **Tooltips der Kennzahlen:** höchstens zwei kurze Zeilen plus Zahlenzeile; Erklärungen gehören in diese Doku. Farben je Wert fest und auf Farbenblindheit geprüft, `gblevels` nutzt sie mit.

## Felder

| Feld | Inhalt |
|---|---|
| 1 Σ Netto (`net`; Zahnrad-Titel bis 21.12. „Net Bank“, N: gleiche Sache, gleicher Name) | Schichten von unten Inv ⧗✓ (`openSafeFp`), Inv ⧗ unsicher (`openUnsafeFp` = `openFp − openSafeFp`, orange), Gew ⧗✓, Frei oben. **Zahnrad** (im Tab Stats nur diese Wahl, `chart.net`): „%“ = 100-%-Fläche (Standard; 100 % = alles inkl. unsicher, negative Schicht = 0, Achse 0/25/50/75/100 %, gerade Kanten, Rahmen `Frame`; oben links die Größe der 100 %) oder „FP“ = gestapelt in FP. Σ Netto = Frei + Inv ⧗✓ + Gew ⧗✓ (= Σ der Kopfzeile), die unsichere Schicht zählt dort **nie**. Unsichere FP erst seit 20.12. erfasst: davor dünner Streifen (`UnsafeHint` 1,5 %), Wert „?“. Ältere Stände bekommen `openSafeFp` aus `Estimate`. **Lücken gefüllt** (`FillGaps`: Gerade zwischen Nachbarn, vor dem ersten Stand dessen Wert). **Fenster 2 Tage in festen 1-h-Schritten** (Standard, Zahnrad „2 T“ / „alle“, `chart.netDays`, `NetDays`, `NetStep`, `Axis(start, mode, fixed)`; eigene Zeitachse, wandert mit, 1d der Leiste gewinnt), weil alte Stände die letzten Tage platt drückten; feiner als die Stände geht nicht. X-Achse bei 1–4 Tagen: Mitternacht mit Wochentag („Sa 19.“), rechts „Netto · n T“ (`NetLabel`). Infobox `BankTip`: je Schicht liegender Balken (Anteil), FP und %, Bedeutung (`Desc.<key>`), unten Σ Netto. Kopf mit Maus: Anteile in % (`Stack` setzt `share`), gekürzte Werte (9,1k). Schaltet über Σ Netto (ein Feld, `panel`). |
| 2 `profit` + `percent` | oben blaue Kurve `profit` (fertige LGs + Gew ✓, „Gewinn gesamt“; im Zeitraum Änderung seit dessen Beginn), darunter grüner Streifen `percent` (Rendite: fertig in den letzten 7 Tagen + sicher, ab 2 LGs; fällt, wenn viele alte aus den 7 Tagen herausfallen, richtig so). Ein Chart.js-Diagramm mit gestapelten Achsen (`stack`, `Strip.weight` = 0,4; `pct` muss vor `y` stehen, Chart.js legt die zuerst definierte nach unten), dieselbe Zeitachse und Mauslinie, nie zwei Y-Achsen nebeneinander. Streifen vom kleinsten bis größten Wert, höchstens 3 Beschriftungen. Kopf „Gesamt“ / „% 7 T“ (`HeadNames`). **Arche-Striche nur hier**; Arche-Label über dem Profit mit Abstand nach der Textbreite des Kopfes (`Range`). |
| 3 Fächer (`Fan`) | eingezahlt → Belohnung je Einsatzgröße (`Bands`: bis 10, 100, 500, darüber), ohne Zeit; schaltet mit `profit`. Auf derselben Grundlinie wie die Kurven (`DrawFan`), was rechts höher ist, ist Gewinn. Keine Werte links, Bänder beginnen am Rand; rechts kurze Zahlen (`Short`), Farbmarke als Strich über der ersten Zahl; Größe nur im Tooltip; „rein“ / „raus“ unten wie das Datum der anderen Felder. Bei „alle“ ist raus − rein exakt `profit` (geprüft); bei 7/30 Tagen zählen alle jetzt sicheren mit (`Desc.fanDays`). |
| 4 Ausgang (`out`, `Out`) | Unsicher gegen sicher (Ziel: Effizienz nach Net und Rendite), Fächer wie Feld 3 (`DrawFlow`). Ströme: unsicher · laufend (gelb, ohne „raus“, läuft rechts spitz und blass aus, rechts „⧗ Anzahl“ und „⧗ FP“), unsicher · fertig + raus (grün; laufende „raus“ aus `InvestmentOut` mit Belohnung 0, Verlust steht fest; Tooltip „davon raus“), sicher · fertig + laufend sicher (blau). Rechts nur Gewinn und Rendite, kurz (`+1,6k%`), nicht blass. Fertige nach `safe` der Buchung, rekonstruierte (`est`) fehlen. Bei 7/30 Tagen fertige nur im Zeitraum, laufende sichere und raus immer (`Desc.flowDays`). Beschriftung „FP rein“ / „Gewinn · %“ (`Flow.In`/`Flow.Out`, links nur, wenn beide passen); Tooltip beginnt mit „Breite der Bänder = eingezahlte FP“ (der Nutzer las die Breite als Gewinn); keine dritte Zahl (Rückfluss). |
| 5 `spent` | alles je Ausgegebene → `fpspent.md`; Balken = ausgegeben je Schritt (`rate`), Zahl darüber = Summe; nicht aufteilbar, blass. Hover als Balken je Teil (`FPSpent.TipHtml`). |

- **Kennzahlen:** Σ Netto · Gewinn gesamt · Gewinn % 7 T · Rendite unsicher / sicher (Unterstrich in den drei Farben der Ströme) · Ausgegeben. „Investiert“ und „Gewinn ✓“ nur im Kopf und Tooltip von Feld 1 (`hidden`).
- **Tooltips der Fächer** (auch auf Strichen und Zahlen): rein → raus, Gewinn und Minus der einzelnen Investments (`plus`/`minus` in `InvestStats.Sum`), daraus Net.

## Knöpfe rechts neben Arche

Maus 0,5 s zeigt eine kleine Box, Klick hält sie offen (`Pinned`, nicht gespeichert); immer nur eine offen, eine festgehaltene kommt nach dem Ansehen einer anderen zurück.

- **„Invests“** (`count`, `ShowRatio`): Gewinn über Anzahl der Investments (`Ratio`); nach oben gebogen = neue bringen mehr als alte, gepunktet = Durchschnitt.
- **„Punkte“ und „Kämpfe“** (`OwnViews`, `OwnPoints`, `ShowRatio(kind)`): Wert im Knopf mit höchstens drei Ziffern (`OwnText`, 1,2M); Verlauf im Zeitraum aus den Zeilen selbst mit geraden Linien (nicht auf `Axis`, nicht gerundet, Sprünge bleiben), ab `MaxOwn` Zeilen die letzte je Schritt. Quelle: Tabelle `own`, davor aus ForgeDB rekonstruiert (→ `tracking.md`), gezeichnet wie echt.
- **BP und Güter** stehen in eigenen Tabs (→ `investdepth.md`); Daten und Rekonstruktion liegen hier in `investchart` (`LoadOwn`). BP aus abgeschlossenen Investments zur Buchungszeit: `bp` der Buchung (→ `profittracker.md`), sonst 3 je Investment (`BpEach`, Angabe des Nutzers, × `c`). Güter = alle Zeitalter-Güter (`Stats.goodsSubTypes`) aus `statsTreasurePlayerH`, davor `D`; vor der ersten Messung (18.12., 16 Uhr) ab 16.12. die Summe des Güter-Journals (`GoodsBefore` aus `goods`, → `tracking.md`), jede Änderung ein Sprung, endet exakt auf der ersten Messung (Handel mit 1 ms Abstand = ein Sprung).

## Verworfen

Treffer 37 / 42, Wasserfall, Punktwolke, Perlenkette, zweistufiger Weg, Gewinn oben / Minus unten, „Net Invests“ als FP-Summe, „Offen (FP)“, offene FP nach Größe und als Blasen, Stauchung des Prozentstreifens ab 200 %. Ideen (nicht umgesetzt): Eisberg (sichere über, unsichere unter Wasser), Trefferblasen, Aktivität als Kästchen nach Tag und Uhrzeit. Entwürfe in `dev/mockups/` (nur lokal, nie committen).
