# investdepth

## Tab „Depth“ (`js/web/investdepth/`)

Fork, seit 19.12.2026 (Wunsch des Nutzers): vierter Tab der Investitionen-Box nach „Auswertung“, de „Tiefe“. Ziel: jede Blaupause und jedes Gut verfolgen und später Statistik darauf anwenden. **Erste Version, Aussehen zweitrangig**; befüllen, rekonstruieren und mitschreiben folgen.

- Leiste wie „Auswertung“: Zeitraum (7 T / 30 T / alle, eigener Speicher `InvestDepth`), daneben die Hauptkategorien **BP** und **Güter** als Knöpfe mit aktuellem Wert (`Views`, Schlüssel aus `InvestChart.OwnViews` mit `depth: true`). Immer eine Kategorie aktiv, sie bleibt gespeichert.
- Darunter eine große Kurve der aktiven Kategorie (`InvestChart.OwnPoints`/`OwnConfig`, gerade Linien, Sprünge bleiben Sprünge), Kopf mit Wert und Änderung im Zeitraum, Maus zeigt Wert und Zeit. Füllt die Höhe der Box (`Fit`).
- Daten und Rekonstruktion kommen aus `investchart` (`LoadOwn`, `BlueprintRows`, `Goods`, `GoodsBefore`) → `investstats.md`.
- Verhalten wie „Auswertung“: Rathaus verlassen oder Tab wechseln setzt den Zeitraum auf „alle“ zurück (`Reset`); beim ersten Anzeigen der Liste eines neuen Besuchs springt die Box auf „Contributions“ (gemeinsam über `ShowLook`/`JumpPending`). Gezeichnet beim Klick auf den Tab, offen jede Minute neu.
