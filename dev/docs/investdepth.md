# investdepth

## Tabs „BP“ und „Güter“ (`js/web/investdepth/`)

Fork, seit 19.12.2026 (Wunsch des Nutzers): ersetzen den Tab „Depth“. Gestaltung im Browser-Entwurf `dev/mockups/bp-goods2.html` mit dem Nutzer abgestimmt (19.12.2026, „bunt“; „hell“ nur im Entwurf als Vergleich). Aufbau beider Tabs gleich: Leiste (Zeitraum 1 T / 7 T / 30 T / alle wie „Stats“), links drei Spalten flach im Stil von „Stats“ (keine Kästen: Name, Wert, farbiger Strich, Kurve), rechts eine abgesetzte Spalte (eigener Hintergrund, goldener Rand) mit zwei Kurven und einem Streifen mit Kennzahlen dazwischen. Gezeichnet beim Öffnen des Tabs über das Tabslet-Event `_before` (nicht `click`: Tabslet beendet den Klick mit `return false`, deshalb blieben beide Tabs am 19.12.2026 leer), ein Fehler erscheint als Zeile ⚠ im Tab, offen jede Minute neu (nicht, solange die Maus darauf ist oder ein Ziel bearbeitet wird). Rathaus verlassen, Tab wechseln oder die Box neu öffnen setzt den Zeitraum auf „alle“ (`Reset`). Kurven: eigenes SVG (`InvestDepth.Plot`), gerade Linien zwischen echten Werten, Sprünge bleiben Sprünge, Achse vom kleinsten zum größten Wert (`InvestChart.Room`).

### BP (`InvestBP`, Speicher `InvestBP`)

- **Standard 3 hochkant**, optional 3×2 (`layout`). Das LG jeder Spalte ist wählbar (▾ am Namen, tauscht den Platz mit seiner bisherigen Spalte, `slots`). Ohne Wahl: Spezial-LGs (`Investment.GetSpecial()`, blau in den Investitionen, ★) zuerst, dann nach Bestand. Der ★ zeigt die Spezial-Liste nur an.
- Je Spalte: Netto-Bronze, Zuwachs im Zeitraum, Stufe des eigenen LGs (`GBLevels.Entity`) oder „nicht gebaut“, Gold nur wenn vorhanden, „erhalten ≥ n“ (= erster gemerkter Stand + jeder Zuwachs danach, `Gross`; Verbrauch ist nicht bekannt, deshalb „≥“).
- **Ziele in Stufen** je LG (✎ / „+ Ziel“, z. B. „50, 100“, `goals`): Wert „27 / 50“ = nächste Stufe, farbiger Strich bis zum Endziel mit Marken, links ein senkrechter **Zielbalken** (0 → Endziel, hell = Zuwachs im Zeitraum, weißer Strich = jetzt). Der Balken rechnet in Prozent des Endziels, eine Zieländerung verschiebt nur die Marken. Je Stufe „noch n · ≈ T“ (Ø Zuwachs im Zeitraum).
- Spalten mit und ohne Ziel haben denselben Aufbau (Wunsch des Nutzers): ohne Ziel blasser leerer Balken und „kein Ziel“, darunter immer die Zeile „Zuwachs · Ø/T“ mit Trennstrich und die kleine Zuwachskurve.
- Rechts: Netto Bronze und Netto Gold aller LGs (jedes LG mit seinem letzten Stand ab dem ersten Sehen), dazwischen Brutto Bronze, Brutto Gold, Ø BP je Invest (nur echte Buchungen mit `bp`).
- **Quelle:** Tracking-Tabelle `blueprints` (`LoadBlueprints`): `newReward` (kompletter Bestand des LGs nach jeder Belohnung) und `getGreatBuildingInventoryForGreatBuilding` (beim Öffnen). Ein Teil ohne `amount` zählt 0. **Lücke:** Es gibt keinen regelmäßigen Stand; Verbrauch oder Tausch ohne eine dieser Antworten fehlt in der Kurve (Himeji fiel am 19.12.2026, 19:16 laut Antwort von 9 auf 0: vom Nutzer verbraucht, bestätigt 20.12.2026; die Antwort ohne `amount` = 0 ist also richtig).

### Güter (`InvestGoods`, Speicher `InvestGoods`)

- Hauptfläche = **Ziele** (höchstens 3, ✎ bearbeiten, „+ Ziel“, entfernen). Arten:
  - **nächstes Zeitalter**: was die Forschung bis zum Ende des aktuellen Zeitalters noch braucht („bereit für …“).
  - **Ziel-Zeitalter**: alles bis einschließlich des gewählten Zeitalters.
  - **BP per Tausch** (Standard: Arche 110): fehlende BP × Kosten je Tausch aus `getExchangeCosts` des LGs (gemerkt mit Datum), Münzen/Vorräte, höchstens 5 (oder `exchangesLeft`) Tausche je Tag. Ohne gemerkte Kosten: Hinweis, den Tausch einmal im Spiel zu öffnen. BP aus Investments sind nicht verrechnet.
- Je Ziel: „% gedeckt“ (Σ min(Bestand, Bedarf) / Σ Bedarf), Prognose (größte Dauer eines Guts: fehlt / Ø Änderung der letzten 7 Tage, `Flow`; kein Zufluss → „offen“), je Zeitalter eine Zeile mit den 5 Gütern (Füllung = Bestand / Bedarf, Zahl = fehlt oder ✓).
- **Forschungsbedarf** (`Research`): aus `Technologies.AllTechnologies` (Meta `research`) und `UnlockedTechnologies` (`ResearchService.getProgress`), beide beim Spielstart passiv. Rechnung wie `Technologies.CalcBody`: Sackgassen (optionale Forschungen) entfernt, bezahlte Teile abgezogen, bei Wahlzweigen der gewählte oder der günstigste.
- Rechts: Netto Güter (`InvestChart.Goods`, mit Rekonstruktion) und eine **frei wählbare Kurve** (jedes Zeitalter oder jedes einzelne Gut, `pick`), damit der Nutzer prüfen kann, dass jedes Gut mitgeschrieben wird. Dazwischen Ø/Tag (7 T), Anzahl Güter > 0, Zeitalter.
- **Quelle je Gut:** Güter-Journal der Tracking-DB vor der ersten Messung, dann `statsTreasurePlayerD`/`H`, zuletzt der Bestand im Spiel (`FH.RessourceStock`).
- Verworfen im Entwurf (19.12.2026): Teile 1–9 je LG, 5 oder 10 Karten, Kästen um jede Karte, Gold-Minikurve je LG, große Kurve mit Ziel (Ziel drückt die Kurve platt).
