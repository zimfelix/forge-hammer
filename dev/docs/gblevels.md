# gblevels

Tab „Meine LGs“ der Investitionen-Box (`js/web/gblevels/`, ersetzt `Investment.ShowMyGBs` von außen) mit drei Ansichten. „(N, Datum)“ = Entscheidung oder Wunsch des Nutzers. Verlauf steht in `git log`. Muss in 807 × 281 passen (`Fit`).

**Nur sichtbar zeichnen** (21.12.2026): `Show` baut den Tab nur bei aufgeklappter Box und aktivem Tab, sonst `Dirty`; `WatchShow` zeichnet beim Sichtbarwerden einmal. Erfasst wird unabhängig davon (`Snap`, `Flush`).

## Datenquelle für LG-Werte

- **Hauptquelle: FoE-Bibel, nur die Einzelseiten** (`https://www.gdz.bplaced.net/<lg>/`, `dev/gb-bonuses.py`). Geprüft: Kosten gleich mit `GreatBuildings.Levels` (16.100 Werte aller 49 LGs), Belohnungen gleich mit 374 laufenden Investments, Alcatraz 1–500 gleich mit dem offiziellen Wiki, Höchstwerte von 13 LGs gleich mit InnoGames. Boni der übrigen LGs nicht Stufe für Stufe offiziell geprüft.
- **Nicht** die Übersicht „LGs/LBs Änderungen v3“ (widerspricht den Einzelseiten), nicht die Mäzen-Anteile ab Stufe 201, **nicht das Fandom-Wiki für LG-Boni** (Werte von vor dem Umbau am 05.11.2026).
- **Rechte:** keine freie Lizenz, Verbreitung nur mit schriftlicher Zustimmung. `dev/gb-bonuses.py`, `dev/data/gb-bonuses.json` und `js/web/gblevels/data/gb-bonuses.json` stehen in `.git/info/exclude`: **nie committen, nicht veröffentlichen**, solange keine Erlaubnis vorliegt. Fehlt die Datei, zeigt das Feld einen Hinweis.
- **Arche-Tabelle der Box „Great Buildings“** (21.12.2026): `greatbuildings.js` steht wieder auf dem Upstream-Stand (veraltet, 181 Stufen). `UseArcBonus` ersetzt die Werte beim Laden durch die lokale Datei (Stufe 1–300). Ohne Datei gilt die Upstream-Tabelle. In Commit `b9f4ef164` und in den Tags `fork-v1` und `fork-v2` stehen die Werte noch.
- Daten bis Stufe 300 (`MAX_LEVEL`), je LG so weit, wie Seite und Kostentabelle reichen: 21 LGs mit Goldstufe bis 300, 28 bis 200. Goldspalten haben Werte erst ab Stufe 101. Relikttempel: „Gewöhnlich“/„Ungewöhnlich“ ab 121 leer → `null`.

## Gebäude

- Aufklappbare Liste, **nach Stufe absteigend** (geänderte LGs oben, gleiche Stufe nach Name). Spalte Stufe = aktuell / freigeschaltet (`max_level`); **Spalte ★** = Goldstufe möglich (`IsGold`: `FPCosts.length > 200`), auch bei nicht gebauten; Klick auf den Kopf filtert (`GoldOnly`). Sortierköpfe: erste Richtung, Gegenrichtung, neutral.
- **Nicht gebaute LGs** blass unter den eigenen (aus `GreatBuildings.Levels`), aufgeklappt nur Prognose und Effekte. Nach dem Start gebaute ergänzt `AddBuilt` aus `CityMapData`, **gelöschte** nimmt es heraus (N, 21.12.): sofort aus Gebäude, Mäzene, Übersicht und den Summen, die erfassten Daten (`levels`, `progress`) bleiben. „Spent“ (`fpspent`) zählt ihre FP weiter, weil brutto (N, 21.12.). Offen: Wird ein gelöschtes LG neu gebaut, gelten seine alten Stufen wieder als erfasst.
- **Aufgeklappt drei Felder** nebeneinander: Prognose | Effekte | Gold (N, 20.12.; „Kosten“ und „Stufe über Zeit“ entfernt).
  - **Prognose** ab der laufenden Stufe bis +150 (`Ahead`), Kopf „Prognose · Gesamt · Eigenanteil · nächste 150 Stufen“; Gesamt hell, Eigenanteil violett (`PlanColors`), Eigenanteil bei voller Förderung, laufende Stufe gestrichelt; bei Gold-LGs dünner heller Strich bei Stufe 100. Tooltip: Σ Gesamt und Σ Eigenanteil von der laufenden bis zur Stufe unter der Maus. `Plan`: Kosten aller Stufen bis laufende + 50/100/150/200/300 (`AheadSteps`, Knopf „Next 100“ schaltet weiter, **nie gespeichert**, Neuladen und `Reset` → 100).
  - **Effekte** über alle Stufen (ab 0), **Gold** ab Stufe 100; gebaute Stufe als gestrichelte Marke, echte X- und Y-Achse, nie zwei Y-Achsen. Je Feld nur die erste Linie gezeichnet (Effekte orange = Hauptfähigkeit, Gold gelb), weitere nur im Tooltip, Name im Feldkopf. **Hauptfähigkeit** = erster Effekt, der keine allgemeine Produktion ist (`FxSide`: Gildengüter, FP, Münzen, Vorräte, Güter, Medaillen, Bevölkerung, Zufriedenheit; nur solche → der erste); gleichnamige Spalten gehören dazu; **Gold-Effekte (Werte erst ab 101) nie Hauptfähigkeit**. Ohne Goldstufe „Keine Goldstufe“.
  - Hover zeigt Kreuz und Punkte derselben Stufe in allen Stufen-Diagrammen des LGs (`sync`), ein Tooltip.
- **Förderfaktoren:** Bonus = FP − Belohnung × 1,9, bei Gold-Stufen ab 101 × 1,2 (Annahme, `SupportOf`, Leiste ● 1,9 ● 1,2; Klick ändert, leer = Standard, `GBLevelsSupport`, geändert = orange unterstrichen). Erst ab mehr als 3 FP (`Tolerance`). Faktoren werden als 1,9 = 190 % geschrieben (Spielkonvention).

## Mäzene

Rangliste je Stufe. **Bonus (grün) und fehlende FP (rot) nie verrechnen.** Spalte Beziehung = Freund (Kategorie des Kompass), Gilde, Ex-Gilde, Nachbar **zum Zeitpunkt der Einzahlung** (`Relation`, `rel` je Spieler, nur bei laufend gesehenen Stufen gespeichert, der erste Wert bleibt; sonst blass mit dem heutigen Stand). Gildenaustritt über `ClanId`, `IsGuildMember` wird nie zurückgesetzt.

## Übersicht (`history`)

FP (Standard) oder Stufe der LGs über Zeit: oben fest die 3 größten oder die im Zahnrad gewählten (`top`), weitere über die Liste „Alle LGs“ (`Shown`, zurückgesetzt beim Zuklappen oder Schließen; Klick schaltet die Linie, Cmd + Klick öffnet das LG unter Gebäude; schließt bei Klick daneben, Tab- oder Fensterwechsel). Daneben FP gesamt (Du / Verbündete, `Totals`). Zeitraum ab dem ersten Wert, gestaucht, nichts fällt weg; höchstens ca. 30 echte Punkte je Linie (`Thin`), monotone Interpolation (`Path`, schwingt nie über), dünn ohne Punkte, Verlauf unter jeder Linie, ab 6 Linien blasser. Tooltip dunkel mit allen Linien (`Hover`; Du blau / Verbündete orange / gesamt weiß, FP nie erfasster Stufen „… ?“, Zahlen ausgeschrieben). Schalter und Kennzahlen teilt der Tab mit `investstats.css` (`.is-bar`, `.is-figure`): Änderungen dort wirken auf beide. Eigenes SVG, kein Chart.js.

## Erfassung und Zustand

Stufen passiv (Tabelle `levels`), Stufe und FP laufend aus `CityMapData` (Tabelle `progress`). `Watch` aktualisiert sofort, wenn das Spiel ein eigenes LG meldet; `FinishOwn` schließt eine selbst fertig bezahlte Stufe ab. Zustand je Stufe (`Level`): `done` = Endstand, `part` = fertig, zuletzt laufend gesehen (≈, nie „zu wenig“), `run`, `none`. **Gegencheck:** bekannte FP = Kosten der Stufe → Endstand, sonst ⚠ am Tab, am LG und Liste „prüfen“ (`Gaps`) mit den Stufen, die der Nutzer einmal öffnen soll. Erfassungsstand nie wie eine Stufe zeigen. `Reset` (Rathaus verlassen) setzt Aufgeklapptes, Sortierung, LG-Auswahl, Goldfilter und Linien zurück; beim Öffnen der LG-Liste wird neu geladen.
