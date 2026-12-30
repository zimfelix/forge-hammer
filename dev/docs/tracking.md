# tracking

Verlaufsdatenbank `ForgeHammerDB_Tracking_<id>` (`js/web/tracking/`): ungekürzter Verlauf für Grafen und Auswertungen. „(N, Datum)“ = Entscheidung oder Wunsch des Nutzers. Verlauf steht in `git log`.

## Regeln

- **Neue Tabellen immer als neue Dexie-Version, bestehende Versionen nie ändern.** Neue Verläufe hier ergänzen.
- Bewusst **ungekürzt**. Die Listen der Module (500/300) werden erst gekürzt, wenn die Einträge in der Datenbank sind.
- Das automatische Löschen der Upstream-Tagesstatistiken (Lager, Einheiten …) ist abgeschaltet, solange der Nutzer keine Frist gewählt hat.
- Rekonstruierte Zeilen tragen `est: 1`; echte Zeilen werden nie überschrieben. Seed-Funktionen löschen bei jedem Lauf alle rekonstruierten Zeilen und schreiben sie neu.
- Externe Verläufe (ForgeDB, per Turnstile geschützt) werden **nie abgefragt**, auch nicht von der Extension. Vor dem 16.12.2026 gibt es keine Daten.

## Tabellen

| Tabelle | Inhalt |
|---|---|
| `friends` | Verlauf des Freunde-Kompass |
| `bookings` | Buchungen des Profit-Trackers (→ `profittracker.md`) |
| `daily` | eine Zeile pro Tag: Investments, Gewinn, FP, Freunde |
| `wealth` (v5) | Frei, Inv, Gew ✓ je halbe Stunde (Σ der oberen Zeile); Anteil der Einsätze 1–10 FP (`openFpSmall`/`openSafeProfitSmall`), ausgegebene FP je Teil (→ `fpspent.md`); seit 30.12. `openSafeArc` = Arche-Anteil im Gewinn der sicheren (→ `investstats.md`, „Früher“). Vor dem 19.12. einmalig aus Screenshots und Sicherungen ergänzt (`est: 1`). |
| `levels`, `progress` | Mäzene je Stufe; Stufe und FP der eigenen LGs über Zeit (beide `gblevels`) |
| `own` (v6) | eigene Punkte, gewonnene Kämpfe und Zeitalter je halbe Stunde, aus jeder Liste mit der eigenen Stadt (`null` = unbekannt) |
| `blueprints` (v6) | jede Antwort des `BlueprintService` roh mit Methode und Anfrage, dazu `max` (freigeschaltete Stufen in dem Moment, weil Freischalten keine BP-Antwort schickt) |
| `goods` (v7) | Güter-Journal vor der ersten Stundenmessung (siehe unten) |
| `goodsflow` (v8) | Herkunft jeder Güteränderung (siehe unten) |
| `scores` (v2) | eine Zeile je Spieler und Tag (`[player+date]`), letzter Stand des Tages (`score`, `time`) und seit 21.12.2026 auch der erste (`first`, `firstTime`, `MergeScore`; ältere Zeilen haben ihn nicht, keine neue Dexie-Version nötig); `time` = Zeit, zu der das Spiel die Punkte schickte (`FriendsCompass.Points.Seen`: `scoreAt` oder `scl`, der neuere; eigene Stadt `selfScoreAt`). Nutzung → `friendscompass.md` |
| `othergbs`, `othergbslog` (v9) | letzter Stand jedes LGs anderer Spieler aus deren LG-Liste (`key` = Spieler_Entity, Stufe, Fortschritt, MAX, eigene FP, Zeit, `fresh`); Log-Zeile, wenn ein LG neu ist, die Stufe wechselt oder MAX erreicht. Schreibt `opengbs` (→ `investment.md`) |
| `online` (v10) | eine Zeile je Stunde: `slot` (Beginn), `ms` gemessen, `est` rekonstruiert, `rough` = nur geschätzt (siehe unten) |

**Güter** schreibt Upstream schon mit: `statsTreasurePlayerH`/`D` in der Haupt-DB (alle Ressourcen stündlich bzw. täglich), jeder Handel anderer in der Ereignis-DB.

## Rekonstruktion vor dem Mitschreiben

- **Nur beim Nutzer** (v2, 21.12.2026): Die Startwerte stehen in `js/web/tracking/data/own-before.json` (`own`, `goodsMade`; geladen als `Tracking.Before`), in `.git/info/exclude`, **nie committen**. Fehlt die Datei, wird nichts rekonstruiert und nichts gelöscht: andere Installationen starten leer (auch `InvestBP.Past`; `InvestGoods.Origin` beginnt dann bei der ersten Messung). Vorher bekam jede Installation den Verlauf des Nutzers.
- **Punkte** (`Before.own`, `SeedOwn`): ab 16.12.2026 nach Schilderung des Nutzers (bis 17.12. mittags ca. 100.000 → 200.000, dann vier Sprünge durch Upgrades auf ca. 1 Mio. innerhalb von 8 h, danach geometrisch schneller). Exakt aus ForgeDB nur 18. und 19.12. um Mitternacht. Kämpfe folgen den ForgeDB-Grafen. Bis zur ersten echten Zeile wachsen die Punkte in 4-h-Schritten geometrisch, Kämpfe gerade.
- **Güter** (`goods`, `SeedGoods`): eine Zeile je Änderung eines Guts `{ time, good, change, stock, src, ref, player }` vom 16.12., 0 Uhr, bis zur ersten Stundenmessung (18.12., 16 Uhr). `src`: `trade` = Handel, den andere angenommen haben (exakt, Ereignislog vollständig), `made` = 100 Wein und 100 Bronze alle 8 h am 16./17.12. (`Before.goodsMade`, Angabe des Nutzers), `start` = Bestand vor dem ersten Handel, `use` = Forschung. Kein Gut fällt unter 0. Ergebnis je Gut exakt gleich der ersten Messung.

## goodsflow (seit 20.12.2026)

- Jede Antwort `ResourceService.getPlayerResources` bzw. `getPlayerResourceBag` wird mit dem letzten Stand verglichen (`GoodsFlowLast`, damit Offline-Änderungen beim nächsten Start zählen). Je geändertes Gut eine Zeile `{ key, time, good, change, stock, src, req }`, Schlüssel mit laufender Nummer (`FlowSeq`). Nur Zeitalter-Güter (`Stats.goodsSubTypes`).
- `src` aus den übrigen Anfragen derselben Antwort (`Tracking.Sources`): `trade` (TradeService, MarketService), `battle` (Battlefield, GE, GG, Kampagne, PvP), `quest`, `made` (CityProductionService), `research`, sonst `other`. `req` = Klassen.Methoden (Diagnose für `other`). Offen: welche `requestClass` die Bestandsantworten wirklich tragen (`postData` ist vom Proxy auf dieselbe `requestId` gefiltert). Ein eigenes Angebot zieht die Ware schon beim Einstellen ab (geprüft, → `investdepth.md`).
- **Handel, den andere annehmen,** kommt live als `OtherPlayerService.newEvent` (`trade_accepted`), der Bestand erst mit der nächsten Antwort: gemerkt in `PendingTrades`, beim nächsten Bestand als `trade` mit `ref` = Ereignis-ID gebucht (nur wenn der Bestand den Zuwachs enthält; abgegebene Ware nur, wenn sie wirklich fehlt). Die Auswertung (`InvestGoods.Origin`) zählt Log-Einträge (`EventHandler.db.Events`), deren ID schon in `goodsflow` steht, nicht doppelt und zieht übrige bei `other` ab. Eigene Annahmen am Markt stehen nur in `goodsflow` (`trade`, `TradeService.acceptOfferById`).
- Der Güter-Tab zeichnet nach jedem Bestand neu.

## online (seit 30.12.2026)

- **Regel** (N, 30.12.): Zeit zählt, solange Brave läuft und das Spiel in einem Tab offen ist, auch im Hintergrund und ohne Eingabe. Zugeklappt, Schlaf, Sperre und kurzes Aufwachen im Schlaf (Power Nap, etwa alle 15 min) zählen nicht.
- **Ablauf** (`OnlineTime`): ein Takt je Minute, weil Chromium Hintergrund-Tabs nicht mehr gibt.

```
Takt → Schlaf dazwischen? (Uhr läuft weiter, performance.now steht; oder Lücke > 3 min)
  ja   → Zeit verwerfen, warten
  nein → vorgemerkt (Maybe) → Zustand des Macs (js/fork/idle-background.js)
           gesperrt → verwerfen, warten
           sonst    → speichern; nach „warten“ erst, wenn seit dem Aufwachen eine Eingabe kam
```

- Nach echtem Aufwachen zählt die Zeit rückwirkend ab dem ersten Takt. Bei Sperre oder Schlaf geht höchstens gut eine Minute verloren.
- **Zwei Tabs** derselben Welt: nur der Tab mit dem Lock `OnlineTime` (`navigator.locks`) zählt, beim Schließen übernimmt der nächste. Verschiedene Welten zählen getrennt.
- Antwortet die Extension nicht (z. B. gerade neu geladen), gelten nur die Uhren; nach Schlaf zählt es dann erst ab einer Eingabe im Spiel.
- **Grenze:** Friert Brave den Tab länger als 3 min ein, fehlt diese Zeit. Ist der Mac wach und entsperrt, zählt sie auch, wenn niemand davorsitzt.
- **Davor rekonstruiert** (15. bis 30.12., 21:20 Uhr) aus Spuren im Spiel: `js/web/tracking/data/online-before.json`, nur lokal, **nie committen**. Misst Aktivität (Pausen bis 10 min), nicht offene Zeit: gemessene Tage fallen deshalb eher höher aus. Zwischen 21:20 Uhr und dem Einbau fehlt die Zeit.
