# Forge Hammer (Fork) – Agentenanweisungen

## Zweck

Persönlicher Fork von `outoftheline/forge-hammer` (Browser-Extension für Forge of Empires, Manifest V3, AGPL-3.0). Ziel: eigene Verbesserungen, zuerst im Modul **Investitionen** (`js/web/investment/`): Übersicht, Sortierung und Auswertung der FP-Investitionen in fremde legendäre Bauwerke (LG).

Kommunikation auf Deutsch, Code und Bezeichner englisch im Stil des bestehenden Codes (jQuery, `FH.*`-Namensraum, Tabs zur Einrückung).

## Arbeitsmodus

- **Shipping-Modus:** Der Nutzer beschreibt die gewünschte Änderung, der Agent setzt sie um und erklärt Abwägungen und Prüfungen knapp.
- Änderungen klein und nah am bestehenden Code halten, damit Upstream-Updates mergebar bleiben. Keine Umformatierung fremden Codes, keine neuen Dependencies ohne Rückfrage.
- Neue sichtbare Texte über `FH.t(...)` und die Sprachdateien unter `js/web/_languages/json/` (mindestens `de` und `en`).
- **Prozente sind immer Zuwachs:** Gewinn / Einsatz mit Vorzeichen, +20 % = 1,2x zurück, +100 % = 2x. Gewinn und Einsatz müssen dieselben LGs zählen. Ausgenommen sind Anteile (Eigenanteil, Fortschritt) und die Förderfaktoren des LG-Rechners (1,9 = 190 %, Upstream und Spielkonvention).
- **Geschwindigkeit: Erfassen immer, Anzeigen nur bei Bedarf** (Entscheidung des Nutzers). Server-Antworten werden sofort und vollständig gespeichert. Boxen, Tabs und Grafen werden nur gebaut, wenn sie sichtbar werden (öffnen, aufklappen, Tab wechseln, auch ohne Klick aktiv); sonst nur „veraltet“. Im Rathaus aktualisieren sich live nur „Neu“ und „Finished GBs“; übrige Zeilen bekommen neue Werte ohne neue Sortierung. Zeitgeber laufen nur bei sichtbarer Box. Lange Listen ohne Filter sind begrenzt. Umsetzung: `dev/docs/investment.md` („Geschwindigkeit“).
  - **Jede Zeichenfunktion prüft selbst**, ob ihr Bereich sichtbar ist; sonst nur `Dirty`, beim Sichtbarwerden einmal zeichnen. Aufrufer müssen davon nichts wissen (sonst kommt die Bremse über alte Aufrufwege zurück).
  - **Speichern und Neuzeichnen nur bei echter Änderung** (Vergleich mit dem gespeicherten Stand).
  - **Messung bei neuen Auslösern** (Entscheidung des Nutzers, 20.12.2026): Hängt ein Feature an neuen Server-Antworten oder bringt neue Zeichenwege, 2 min `perfprobe` beim Durchklicken der Freunde; Grenze **Fork-Long-Tasks unter 300 ms pro Minute** (ohne Start). Darüber ist das Feature nicht fertig.
- **Zahlen, die unbegrenzt wachsen, immer kürzen** (Wunsch des Nutzers, mehrfach gesagt, 21.12.2026): Kennzahlen, Feld-Köpfe, Achsen, Knöpfe und Kacheln dürfen bei großen Werten nie überlaufen oder umbrechen. Ab 10.000 „84,8k“, ab 1.000.000 „1,2M“, Prozente ebenso („+1,1k%“); geteilte Felder („a / b“) immer kurz (`InvestChart.FigShort`). Die volle Zahl steht im Tooltip. Einzige Ausnahme: „Spent“ im Tab Stats ist bis 10 Mio. ausgeschrieben (Wunsch des Nutzers, 21.12.2026: man soll sie wachsen sehen). Jede neue Anzeige vor „fertig“ mit 100-mal größeren Werten durchdenken.
- **Nur anzeigen und auswerten, nichts im Spiel automatisieren:** Keine Features, die Spielaktionen auslösen (Klicks, FP einzahlen, Requests senden). Das hält die Extension innerhalb der Regeln von InnoGames.
- **Datenquellen:** Nur Daten verwenden, die beim normalen Spielen ohnehin ankommen (passiv mitgelesene Server-Antworten), niemals eigene Server-Anfragen. Fokus sind die **eigenen Investments** des Nutzers. Fehlende Daten werden nicht abgefragt, sondern als gemerkter Wert **mit Datum** angezeigt oder vom Nutzer manuell erfasst (Markierung, Notiz). „Sicher“ nur anzeigen, wo es mathematisch feststeht.
  - **Ausnahme ForgeDB-Startimport** (Entscheidung des Nutzers, 20.12.2026): Der Agent darf die Punkteverläufe der Freunde **einmalig** per Sitegeist (Brave) von ForgeDB lesen und als **datierten Startwert** importieren. Danach nur passives Live-Tracking. Die Extension selbst fragt nie extern ab; nur im Fork, nie Upstream.
- **Hauptquellen für Spieldaten:** LG-Werte = Einzelseiten der FoE-Bibel (`dev/docs/gblevels.md`, nicht ohne Erlaubnis veröffentlichen), Quests = Fandom-Wiki (`dev/docs/questguide.md`). Die Anzeige im Spiel geht immer vor.
- Commit und Push nur auf ausdrücklichen Auftrag. **`main` immer in beide Repos pushen:** `git push origin main && git push personal main`.
  - `personal` = `zimfelix/forge-hammer-personal` (öffentlich, kein Fork): eigene Version; nur hier zählen die Commits als GitHub-Contributions.
  - `origin` = `zimfelix/forge-hammer` (Fork): Grundlage für PRs an `upstream`. `pr/*`-Branches nur hierhin pushen.
- **Tagesabschluss:** Gab es neue Änderungen, in der `README.md` das Datum in der Versionszeile unter dem Titel mit aktualisieren. Die Versionsnummer, der Tag `fork-v<n>` und der Download-Link ändern sich nur, wenn der Nutzer eine neue Version beauftragt.
- Upstream-Abgleich: `git fetch upstream && git merge upstream/main` (nur auf Auftrag).
- **PR-Branches** (`pr/*`, je ein Thema auf `upstream/main`): Änderungen erst auf `main` committen, dann per `git cherry-pick` als **zusätzlichen Commit** auf den passenden PR-Branch übernehmen. Kein `--amend` und kein Force-Push, da die Branches im Fork gepusht sind; zusammengefasst wird erst beim Einreichen (Squash). `dev/`, `AGENTS.md`, `.gitattributes` und `.ignore` gehören nie in PR-Branches. Funktionen aus `investnews` und `investview` stehen in `pr/investment-overview` noch in `investment.js`: dort von Hand übertragen statt `cherry-pick`.

## Live testen (Brave)

Einmalig vom Nutzer eingerichtet: `brave://extensions` → Entwicklermodus → „Entpackte Erweiterung laden“ → Ordner dieses Repositorys. Die Store-Version von Forge Hammer ist dabei deaktiviert.

Der Agent sammelt Code-Änderungen und führt `dev/reload.sh` **gebündelt** aus: erst, wenn ein prüfbarer Stand fertig ist oder der Nutzer darum bittet, und mit kurzer Ankündigung, da das Spiel-Tab dabei neu lädt (Wunsch des Nutzers, 17.12.2026). Das Spiel-Tab erkennt die Änderung innerhalb von ca. 1,5 s, die Extension lädt sich neu und lädt danach das Spiel-Tab neu. Der Nutzer muss nichts klicken.

```
Agent ändert Code → dev/reload.sh → dev/reload-stamp.txt ändert sich
  → dev/dev-reload-content.js (Spiel-Tab, pingt alle 1,5 s, nur sichtbar)
  → dev/dev-reload-background.js vergleicht Stempel → chrome.runtime.reload()
  → nach Neustart: Spiel-Tab neu laden
```

Der Dev-Reload ist nur in entpackten Extensions aktiv (kein `update_url` im Manifest). Fork-eigene Eingriffe in Upstream-Dateien: je ein `importScripts` in `background.js` (Dev-Reload, Backup, Idle), zwei Content-Script-Einträge und die Permissions `downloads`, `offscreen` und `idle` in `manifest.json`.

Fachliche Prüfung im Spiel macht der Nutzer (Rathaus → Legendäre Bauwerke öffnen); der Agent nennt dafür vorher, was sichtbar sein soll.

**Orte immer als vollständigen Klickpfad nennen** (Wunsch des Nutzers, 21.12.2026), bei Prüfungen und Screenshot-Wünschen: Box (Name wie im Menü) → Tab → Filter/Bereich → Element, mit den Namen, die die Oberfläche zeigt (Sprache der Extension, derzeit Englisch). Beispiel: „Your FP Investments Summary → Tab Stats → drittes Feld von links (Return by stake)“, „Friends compass → Filter Snipe → Spalte Profit anklicken (sortieren)“. Nie nur „Feld 3“ oder „der Fächer“.

## Orientierung

**Überblick:** Datenfluss, Speicher und geänderte Upstream-Dateien stehen in `dev/docs/architecture.md`.

**Erzeugte Daten nie ganz lesen** (`dev/data/*.json`, `js/web/questguide/data/*.json`, bis ca. 100.000 Zeilen): gezielt per Skript oder `jq` abfragen, nur über das Erzeugerskript ändern. `.ignore` hält sie aus `rg`-Suchen heraus, `grep` und `git grep` nicht.

**Vor Änderungen an einem Modul die verlinkte Datei unter `dev/docs/` lesen** (Verhalten, Maße, Entscheidungen des Nutzers) und neue Details dort eintragen. In dieser Tabelle steht je Modul nur eine kurze Zeile.

| Pfad | Aufgabe |
|---|---|
| `js/web/investment/js/investment.js` | Investitionen-Box: Daten aus `GreatBuildingsService.getContributions`, Speicherung in IndexedDB (`investhistory`), Tabelle mit `tableSorter()` |
| `js/web/investment/` (Contributions, „Neu“) | Fork: Orange = noch nicht angeschaute FP je LG (**nie nach Zeit** zurücksetzen), Haken ✓, abgeschlossene LGs als Zeilen über der Tabelle → `dev/docs/investment.md` |
| `js/web/opengbs/` | Fork: speichert fremde LG-Listen, Leiste offener LGs im GB-Rechner (gelb normal, blau Spezial). Nie Upstream → `dev/docs/investment.md` |
| `js/web/nosnipe/` | Fork: ⛔ „will nicht gesnipt werden“ je Spieler (Investitionen, Kompass, Leiste im GB-Rechner), von Hand gesetzt; Änderungen dort haken sich in den Investitionen selbst ab. Nie Upstream → `dev/docs/investment.md` |
| `js/web/investnews/`, `js/web/investview/` | Fork: eigene Funktionen des Objekts `Investment` (`investnews` = „Neu“, `investview` = Filter, Kompass, Sortierung, Markierung). Neue Funktionen hier ergänzen, nicht in `investment.js` → `dev/docs/architecture.md` |
| `js/web/indexdb/` | IndexedDB-Schema (Dexie) |
| `js/web/_languages/` | Übersetzungen |
| `dev/` | Fork-eigener Dev-Auto-Reload |
| `js/web/friendscompass/` | Fork: Freunde-Kompass (Freundesliste, Kategorien, offene Anfragen, Aktivität, Verlauf). Muss in 633 × 294 px passen → `dev/docs/friendscompass.md` |
| `js/web/boxlayout/` | Fork: ⊞ im Box-Kopf (Standard-Position/Größe je Box), offene Boxen nach Spielstart wieder öffnen |
| `js/web/autofold/` | Fork: klappt Investitionen und LG-Rechner mit den Spielfenstern auf und zu (`Stack` bildet die offenen Fenster nach) → `dev/docs/autofold.md` |
| `js/web/hotkeys/` | Fork: frei belegbare Hotkeys für alle Boxen (⌥K/W/O/L, ⌥↩ = Investitionen alle abhaken), Hinweise im Kopf jeder Box mit genug Platz (nur per CSS entschieden) |
| `js/web/playertrace/` | Fork: Aktivitäts-Schätzung für Fremde aus Punkteänderungen und Ereignissen (hüllt `FH.Main.UpdatePlayerDictCore`) |
| `js/web/backup/` | Fork: Spiegel aller Einstellungen in `chrome.storage.local`, Schutz bei Datenverlust (`Guards`, `Lock`) → `dev/docs/backup.md` |
| `js/web/fullbackup/` | Fork: Gesamtsicherung als ZIP nach `Downloads/ForgeHammer-Backup/`, **nie überschreiben, nie löschen, nie committen** (kann Discord-Webhooks enthalten) → `dev/docs/backup.md` |
| `js/web/tracking/` | Fork: Datenbank `ForgeHammerDB_Tracking_<id>` für alle Verläufe. Neue Tabellen immer als neue Dexie-Version, **bestehende Versionen nie ändern** → `dev/docs/tracking.md` |
| `js/web/gblevels/` | Fork: Tab „Meine LGs“ (Gebäude, Mäzene, Übersicht), Stufen passiv mitgelesen. Bonus und fehlende FP **nie verrechnen**. Muss in 807 × 281 px passen → `dev/docs/gblevels.md` |
| `js/web/questguide/` | Fork: Wegweiser und Diamanten in der Box „Wiederkehrende Quests“, Speicher `QuestGuide` → `dev/docs/questguide.md` |
| `js/web/questguide/data/`, `dev/quest-data.py` | Fork: Quest-Sammlung aus dem Fandom-Wiki (CC BY-SA 3.0, **Quelle nennen**), Skript von Hand starten. Unbekanntes **nie als „kann weg“** zeigen → `dev/docs/questguide.md` |
| `js/web/profittracker/` | Fork: Rendite, Gewinn und BP je Spieler. Endplatz **nie schätzen**, Verbuchtes ändert sich nie, gespeichert wird nur exaktes `bp`. Nicht für Upstream → `dev/docs/profittracker.md` |
| `js/web/gbhistory/` | Fork: Log 📜 der fertigen LGs (3 Tage) und Σ im LG-Rechner. Endplatz **nie schätzen**. Upstream: nur das Log (Entscheidung des Nutzers, 21.12.2026), Σ nie → `dev/docs/profittracker.md` |
| `js/web/investstats/` | Fork: Tab „Auswertung“ der Investitionen-Box, nur Grafen, Filter 1–10 / > 10 / alle → `dev/docs/investstats.md` |
| `js/web/investdepth/` | Fork: Tabs „BP“ und „Güter“ der Investitionen-Box: LGs je Spalte wählbar, Ziele in Stufen, Güter-Ziele aus Forschung und BP-Tausch. Muss in 807 × 281 px passen → `dev/docs/investdepth.md` |
| `js/web/investchart/` | Fork: Grafen im Tab „Auswertung“ (Chart.js), fünf verschiedene Formen, nie eine gemeinsame Achse. Daten **vor 18.12.2026, 22 Uhr sind rekonstruiert**, aber bewusst wie echte gezeichnet. Muss in 807 × 281 px passen → `dev/docs/investstats.md` |
| `js/web/fpspent/` | Fork: Kennzahl „Ausgegeben“ im Tab „Auswertung“: alle je ausgegebenen FP brutto, Rückfluss **nie abziehen**, immer mit „≥“ → `dev/docs/fpspent.md` |
| `js/web/online/` | Fork: Onlinezeit als Kacheln im Tab „Auswertung“. Zählt, solange das Spiel offen und der Mac wach und entsperrt ist, auch im Hintergrund → `dev/docs/tracking.md` („online“) |
| `js/fork/` | Fork: Extension-Seite des Backups (Brücke, Downloads, Offscreen) → `dev/docs/backup.md` |
| `dev/backup-copy.sh` | Fork: kopiert Backups nach `~/Documents` und iCloud, fügt nur hinzu. **Der Hintergrundjob läuft direkt aus dem Repo:** Änderungen vorher mit eigenem `HOME` testen. Backup-Daten nie committen → `dev/docs/backup.md` |

## Stand

**🏁 Projekt abgeschlossen am 31.12.2026** (Entscheidung des Nutzers): Ziel Arche 100 erreicht, er hat mit dem Spiel aufgehört. Nichts von sich aus weiterbauen, vorschlagen oder live testen; die README sagt dasselbe. Bei Wiederaufnahme: `dev/docs/ideas.md`, „Bei Wiederaufnahme zuerst“. Der Backup-Job auf dem Mac ist abgeschaltet (→ `dev/docs/backup.md`).

Der Datums-Bug nach einer Pause ist seit 28.12.2026 behoben (→ `dev/docs/profittracker.md`, „Nach einer Pause“; Test: `node dev/test-break.js`).

| Version | Datum | Status |
|---|---|---|
| `fork-v1.0` | 16.12.2026 | Live-Test seit 16.12.2026. Issue [#54](https://github.com/outoftheline/forge-hammer/issues/54) eingereicht (drei Themen, PR-Branches verlinkt; geschlossen am 21.12.2026, ersetzt durch #58). |
| `fork-v2` | 21.12.2026 | `DATA-SCIENCE.md`. Die `README.md` ist seit 21.12.2026 wieder der Text von v1 (nur Version und Download-Link zeigen auf v2; Entscheidung des Nutzers: der v2-Text war zu „sloppy“, er wird später neu gemacht). Entwurf: `dev/docs/readme-v2.md`. Persönliche Startwerte nur noch lokal (→ `dev/docs/tracking.md`). |
| `main` (ohne Tag) | laufend | **Nur persönliche Version, bleibt im Fork** (Kompass, Profit-Tracker, Auswertung, BP/Güter, Backup, Hotkeys, Box-Layout …). |

**Upstream: nicht weiter verfolgt** (Entscheidung des Nutzers, 31.12.2026; #58 bleibt ohne Abschlusskommentar offen, keine PRs). Letzter Stand, nur zum Nachlesen (#54, Maintainer 17.12.2026): Spalte „Sicher“ im GB-Rechner **abgelehnt** (erleichtert Snipen; InnoGames ließ 2020 eine ähnliche Spalte im FoE Helper entfernen). `pr/calculator-safe-cost` wird nicht eingereicht (bleibt bestehen, nicht löschen ohne Auftrag). **Aktuell: Issue [#58](https://github.com/outoftheline/forge-hammer/issues/58)** (21.12.2026, am selben Tag umgeschrieben): **Hotkeys und Standard-Layout je Box** (`hotkeys`, `boxlayout`, ohne die Investment-Aktionen), **Ränder ziehen** (`pr/box-edge-resize`; dort fehlen noch der Fix der Zugrichtung (`ui-resizable-*`), Mindestgröße je Box über `minSize` und Hotkey-Hinweise im Kopf jeder Box, alles im Fork seit 21.12.2026) **und Wiederkehrende Quests** (`questguide`, ohne `event-local.json`). **Antwort des Maintainers** (21.12.2026): schaut es sich an, denkt selbst über Hotkeys nach (bestimmte Boxen öffnen, GG-Nachricht an Discord), möchte die Oberfläche anpassen dürfen (vom Nutzer zugesagt) und prüft, ob InnoGames kommende Quests erlaubt. Offen ist seine Antwort auf die Frage, ob zuerst ein kleiner PR für Hotkeys und Standard-Layout kommen soll (Stand 27.12.2026). Vorgesehen war: erst nach Zusage je Thema ein Branch `pr/<thema>` auf `upstream/main` und ein PR. Alles andere (Investments, Stats, Freundesliste …) ist zurückgestellt, bis es überarbeitet ist (Entscheidung des Nutzers). `pr/investment-overview` bleibt liegen. Snipe-Funktionen (Spalte „Sicher“, Snipe-Teile des Kompass, `opengbs`, Σ im LG-Rechner) nie anbieten. Der Branch `proposal` im Fork enthält die Bilder von #58: **nicht löschen**.

**Freundesliste für Upstream** (verworfen mit dem Abschluss; vorher wären die Regeln von InnoGames mit dem Maintainer zu klären gewesen): Variante A = Liste mit Suche/Sortierung, offene Anfragen, Richtung →/←, Kapazitätszeile, Gilde, Verlauf, Notizen. Variante B = zusätzlich Kategorien und Investments, braucht die Daten der Investitionen-Übersicht. In beiden nie: Kategorie Snipe und Snipe-Vorschlag, Backup, Aktivitäts-Schätzung.

**Nicht mehr gemacht** (Stand 31.12.2026, nur bei Wiederaufnahme): `perfprobe`-Messung zum Einzahlen-Auslöser der GB List (`PaidToPay`), am 31.12.2026 entfallen; im Spiel ist die GB List bestätigt. Erst bei Wiederaufnahme: Punkte-Änderung im Kompass ohne ForgeDB-Anker prüfen (→ `dev/docs/friendscompass.md`).

**Diagnose, nur lokal, nie committen** (`.git/info/exclude`): `js/web/perfprobe/` (Bremsen messen, `copy(FHPerf())`) und `js/web/wsprobe/` (Websocket-Nachrichten, `copy(FHWs())`). Für eine Messung den Eintrag in `js/internal.json` vorübergehend ergänzen und vor dem Commit wieder entfernen (`js/internal.json` dann nicht mit committen).

Tag-Namen mit `fork-` beginnen, da `v*`-Tags von Upstream belegt sind.

Ideen und langfristige Ziele (nicht beauftragt): `dev/docs/ideas.md`, einzige Liste für Zukünftiges, nur Offenes. Lesen, wenn es um neue Vorhaben geht, und **nach jeder Umsetzung einmal prüfen**: Erledigtes streichen (steht in `git log`), Betroffenes anpassen.
