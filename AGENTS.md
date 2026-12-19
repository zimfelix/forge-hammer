# Forge Hammer (Fork) – Agentenanweisungen

## Zweck

Persönlicher Fork von `outoftheline/forge-hammer` (Browser-Extension für Forge of Empires, Manifest V3, AGPL-3.0). Ziel: eigene Verbesserungen, zuerst im Modul **Investitionen** (`js/web/investment/`): Übersicht, Sortierung und Auswertung der FP-Investitionen in fremde legendäre Bauwerke (LG).

Kommunikation auf Deutsch, Code und Bezeichner englisch im Stil des bestehenden Codes (jQuery, `FH.*`-Namensraum, Tabs zur Einrückung).

## Arbeitsmodus

- **Shipping-Modus:** Der Nutzer beschreibt die gewünschte Änderung, der Agent setzt sie um und erklärt Abwägungen und Prüfungen knapp.
- Änderungen klein und nah am bestehenden Code halten, damit Upstream-Updates mergebar bleiben. Keine Umformatierung fremden Codes, keine neuen Dependencies ohne Rückfrage.
- Neue sichtbare Texte über `FH.t(...)` und die Sprachdateien unter `js/web/_languages/json/` (mindestens `de` und `en`).
- **Prozente sind immer Zuwachs:** Gewinn / Einsatz mit Vorzeichen, +20 % = 1,2x zurück, +100 % = 2x. Gewinn und Einsatz müssen dieselben LGs zählen. Ausgenommen sind Anteile (Eigenanteil, Fortschritt) und die Förderfaktoren des LG-Rechners (1,9 = 190 %, Upstream und Spielkonvention).
- **Nur anzeigen und auswerten, nichts im Spiel automatisieren:** Keine Features, die Spielaktionen auslösen (Klicks, FP einzahlen, Requests senden). Das hält die Extension innerhalb der Regeln von InnoGames.
- **Datenquellen:** Nur Daten verwenden, die beim normalen Spielen ohnehin ankommen (passiv mitgelesene Server-Antworten), niemals eigene Server-Anfragen. Fokus sind die **eigenen Investments** des Nutzers. Fehlende Daten werden nicht abgefragt, sondern als gemerkter Wert **mit Datum** angezeigt oder vom Nutzer manuell erfasst (Markierung, Notiz). „Sicher“ nur anzeigen, wo es mathematisch feststeht.
- **Hauptquellen für Spieldaten:** LG-Werte = Einzelseiten der FoE-Bibel (`dev/docs/gblevels.md`, nicht ohne Erlaubnis veröffentlichen), Quests = Fandom-Wiki (`dev/docs/questguide.md`). Die Anzeige im Spiel geht immer vor.
- Commit und Push nur auf ausdrücklichen Auftrag. **`main` immer in beide Repos pushen:** `git push origin main && git push personal main`.
  - `personal` = `zimfelix/forge-hammer-personal` (öffentlich, kein Fork): eigene Version; nur hier zählen die Commits als GitHub-Contributions.
  - `origin` = `zimfelix/forge-hammer` (Fork): Grundlage für PRs an `upstream`. `pr/*`-Branches nur hierhin pushen.
- Upstream-Abgleich: `git fetch upstream && git merge upstream/main` (nur auf Auftrag).
- **PR-Branches** (`pr/*`, je ein Thema auf `upstream/main`): Änderungen erst auf `main` committen, dann per `git cherry-pick` als **zusätzlichen Commit** auf den passenden PR-Branch übernehmen. Kein `--amend` und kein Force-Push, da die Branches im Fork gepusht sind; zusammengefasst wird erst beim Einreichen (Squash). `dev/`, `AGENTS.md` und `.gitattributes` gehören nie in PR-Branches.

## Live testen (Brave)

Einmalig vom Nutzer eingerichtet: `brave://extensions` → Entwicklermodus → „Entpackte Erweiterung laden“ → Ordner dieses Repositorys. Die Store-Version von Forge Hammer ist dabei deaktiviert.

Der Agent sammelt Code-Änderungen und führt `dev/reload.sh` **gebündelt** aus: erst, wenn ein prüfbarer Stand fertig ist oder der Nutzer darum bittet, und mit kurzer Ankündigung, da das Spiel-Tab dabei neu lädt (Wunsch des Nutzers, 17.12.2026). Das Spiel-Tab erkennt die Änderung innerhalb von ca. 1,5 s, die Extension lädt sich neu und lädt danach das Spiel-Tab neu. Der Nutzer muss nichts klicken.

```
Agent ändert Code → dev/reload.sh → dev/reload-stamp.txt ändert sich
  → dev/dev-reload-content.js (Spiel-Tab, pingt alle 1,5 s)
  → dev/dev-reload-background.js vergleicht Stempel → chrome.runtime.reload()
  → nach Neustart: Spiel-Tab neu laden
```

Der Dev-Reload ist nur in entpackten Extensions aktiv (kein `update_url` im Manifest). Fork-eigene Eingriffe in Upstream-Dateien: je ein `importScripts` in `background.js` (Dev-Reload, Backup), zwei Content-Script-Einträge und die Permissions `downloads` und `offscreen` in `manifest.json`.

Fachliche Prüfung im Spiel macht der Nutzer (Rathaus → Legendäre Bauwerke öffnen); der Agent nennt dafür vorher, was sichtbar sein soll.

## Orientierung

**Vor Änderungen an einem Modul die verlinkte Datei unter `dev/docs/` lesen** (Verhalten, Maße, Entscheidungen des Nutzers) und neue Details dort eintragen. In dieser Tabelle steht je Modul nur eine kurze Zeile.

| Pfad | Aufgabe |
|---|---|
| `js/web/investment/js/investment.js` | Investitionen-Box: Daten aus `GreatBuildingsService.getContributions`, Speicherung in IndexedDB (`investhistory`), Tabelle mit `tableSorter()` |
| `js/web/investment/` (Contributions, „Neu“) | Fork: Orange = noch nicht angeschaute FP je LG (**nie nach Zeit** zurücksetzen), Haken ✓, abgeschlossene LGs als Zeilen über der Tabelle → `dev/docs/investment.md` |
| `js/web/indexdb/` | IndexedDB-Schema (Dexie) |
| `js/web/_languages/` | Übersetzungen |
| `dev/` | Fork-eigener Dev-Auto-Reload |
| `js/web/friendscompass/` | Fork: Freunde-Kompass (Freundesliste, Kategorien, offene Anfragen, Aktivität, Verlauf). Muss in 633 × 294 px passen → `dev/docs/friendscompass.md` |
| `js/web/boxlayout/` | Fork: ⊞ im Box-Kopf (Standard-Position/Größe je Box), offene Boxen nach Spielstart wieder öffnen |
| `js/web/autofold/` | Fork: klappt Investitionen und LG-Rechner mit den Spielfenstern auf und zu (`Stack` bildet die offenen Fenster nach) → `dev/docs/autofold.md` |
| `js/web/hotkeys/` | Fork: frei belegbare Hotkeys für alle Boxen (⌥K/W/O/L), Hinweise im Kopf von Kompass und Investitionen |
| `js/web/playertrace/` | Fork: Aktivitäts-Schätzung für Fremde aus Punkteänderungen und Ereignissen (hüllt `FH.Main.UpdatePlayerDictCore`) |
| `js/web/backup/` | Fork: Spiegel aller Einstellungen in `chrome.storage.local`, Schutz bei Datenverlust (`Guards`, `Lock`) → `dev/docs/backup.md` |
| `js/web/fullbackup/` | Fork: Gesamtsicherung als ZIP nach `Downloads/ForgeHammer-Backup/`, **nie überschreiben, nie löschen, nie committen** (kann Discord-Webhooks enthalten) → `dev/docs/backup.md` |
| `js/web/tracking/` | Fork: Datenbank `ForgeHammerDB_Tracking_<id>` für alle Verläufe. Neue Tabellen immer als neue Dexie-Version, **bestehende Versionen nie ändern** → `dev/docs/tracking.md` |
| `js/web/gblevels/` | Fork: Tab „Meine LGs“ (Gebäude, Mäzene, Übersicht), Stufen passiv mitgelesen. Bonus und fehlende FP **nie verrechnen**. Muss in 807 × 281 px passen → `dev/docs/gblevels.md` |
| `js/web/questguide/` | Fork: Wegweiser und Diamanten in der Box „Wiederkehrende Quests“, Speicher `QuestGuide` → `dev/docs/questguide.md` |
| `js/web/questguide/data/`, `dev/quest-data.py` | Fork: Quest-Sammlung aus dem Fandom-Wiki (CC BY-SA 3.0, **Quelle nennen**), Skript von Hand starten. Unbekanntes **nie als „kann weg“** zeigen → `dev/docs/questguide.md` |
| `js/web/profittracker/` | Fork: Rendite und Gewinn je Spieler. Endplatz **nie schätzen**, Verbuchtes ändert sich nie. Nicht für Upstream → `dev/docs/profittracker.md` |
| `js/web/investstats/` | Fork: Tab „Auswertung“ der Investitionen-Box, nur Grafen, Filter 1–10 / > 10 / alle → `dev/docs/investstats.md` |
| `js/web/investchart/` | Fork: Grafen im Tab „Auswertung“ (Chart.js), fünf verschiedene Formen, nie eine gemeinsame Achse. Daten **vor 18.12.2026, 22 Uhr sind rekonstruiert**, aber bewusst wie echte gezeichnet. Muss in 807 × 281 px passen → `dev/docs/investstats.md` |
| `js/web/fpspent/` | Fork: Kennzahl „Ausgegeben“ im Tab „Auswertung“: alle je ausgegebenen FP brutto, Rückfluss **nie abziehen**, immer mit „≥“ → `dev/docs/fpspent.md` |
| `js/fork/` | Fork: Extension-Seite des Backups (Brücke, Downloads, Offscreen) → `dev/docs/backup.md` |
| `dev/backup-copy.sh` | Fork: kopiert Backups nach `~/Documents` und iCloud, fügt nur hinzu. **Der Hintergrundjob läuft direkt aus dem Repo:** Änderungen vorher mit eigenem `HOME` testen. Backup-Daten nie committen → `dev/docs/backup.md` |

## Stand

**Einziges nächstes Ziel (Stand 18.12.2026):** Maximum der Freundesliste finden, also die Sendegrenze für Freundschaftsanfragen (siehe „Offene Tests“). Alles Weitere erst danach.

| Version | Datum | Status |
|---|---|---|
| `fork-v1.0` | 16.12.2026 | **Live-Test läuft** (seit 16.12.2026): Investitionen-Box (Status, Filter, Seite/Zeile, Seitenkompass ◉, Markierung + Notiz, kompaktes Layout, Inaktiv-„!“), Boxen an Rändern ziehbar, GB-Rechner mit Spalte „Sicher“. Issue [#54](https://github.com/outoftheline/forge-hammer/issues/54) am 16.12.2026 eingereicht (alle drei Themen, PR-Branches verlinkt); wartet auf Antwort, PRs erst danach. |
| `main` (ohne Tag) | 17.12.2026 | **Nur persönliche Version, bleibt im Fork:** Investitionen-Box mit Frei, /Tag, Gewinn %, ↩, Spalten Akt. (Spielwert bzw. Schätzung ○) und ✓ (neue FP als gesehen abhaken, Kopf = alle), gemerkte Sortierung; Freunde-Kompass (Kategorien Freunde/Boostgruppe/Snipe/Unbekannt, Working, Suche, Sortierung, Snipe-Vorschlag, Gilde, Aktivität, Anfragen live); Box-Standard-Layout und Wiederöffnen nach Start; Hotkeys; Backup (Spiegel, Tagesdatei, Sichern/Wiederherstellen). |

**Upstream-Rückmeldung zu #54** (17.12.2026, Maintainer): Die Spalte „Sicher“ im GB-Rechner wird **abgelehnt**, weil sie das Snipen erleichtert; InnoGames ließ 2020 eine ähnliche Spalte im FoE Helper entfernen. Branch `pr/calculator-safe-cost` wird **nicht eingereicht** (bleibt bestehen, nicht löschen ohne Auftrag). `pr/investment-overview` und `pr/box-edge-resize` warten auf Review. Antwort im Issue ist gepostet. **Nächster Schritt (ca. 24.12.2026):** neues Issue vorbereiten und anhand dieser Antwort prüfen, welche Fork-Funktionen upstream passen. Funktionen, die vor allem dem Snipen dienen (Spalte „Sicher“, Snipe-Teile des Freunde-Kompass), sind nicht dafür vorgesehen.

**Plan Freundesliste für Upstream** (18.12.2026):

1. Vor dem Issue weiter im Spiel testen (siehe „Offene Tests“), dann Diagnose entfernen.
2. Rückmeldung zu `pr/investment-overview` und `pr/box-edge-resize` abwarten.
3. Neues Issue mit Screenshots: Interesse an einer Freundesliste?
4. Erst nach Zusage `pr/friends-list` auf `upstream/main` anlegen, abgespeckt. Vorschlag: **hinein** Liste mit Suche/Sortierung, offene Anfragen, Richtung →/←, Kapazitätszeile, Gilde, Verlauf, Notizen; **nicht hinein** Kategorie Snipe und Snipe-Vorschlag, Verknüpfung mit Investitionen, Backup, Hotkeys, Box-Layout, Aktivitäts-Schätzung.

### Freunde-Kompass: gesicherte Fakten und offene Tests (18.12.2026, Welt de1)

- **Richtung:** Das Spiel markiert erhaltene Anfragen mit `incoming: true`, auch nach der Annahme (im Spiel bestätigt). Bestätigte Freunde ohne die Markierung haben eine eigene Anfrage angenommen (→); im Backup vom 18.12.2026 deckungsgleich mit den Ereignissen bei allen 34 Freunden. Ein fehlendes Ereignis beweist nichts (Lücke, wenn die Extension nicht lief). Speicher `FriendsCompassOrigin` liefert nur noch das Datum der Annahme und ergänzt unbestätigte Einträge. Wartende erhaltene Anfragen werden nicht angezeigt und nicht gezählt.
- **Offene Anfragen** haben `isInvitedFriend: true`, echte Freunde `accepted: true`. `getAwaitingFriendRequestCount` zählt wartende erhaltene Anfragen.
- **Kapazitätszeile** `→ 28 + ⧗46 = 74/? · ← 4 · Σ 78/140`: `SendLimit` in `friendscompass.js` ist `null`, bis die Sendegrenze bekannt ist. 89 gesendete (angenommen + offen) gingen schon. 140 stammt nur vom InnoGames-Support.
- **„Dieser Spieler kann keine weiteren Freunde haben“** liegt am Empfänger, nicht an der eigenen Grenze.
- **Gilden:** Rang und Rollen nur aus im Spiel geöffneten Fenstern, Speicher `FriendsCompassGuilds`. Krone nur in den Top 20 (Einstellung `crownTopOnly`).

**Im Spiel bestätigt (18.12.2026), jeweils ohne Neustart:** Annahme der eigenen Anfrage (⧗ −1, → +1, Summe gleich); neue Anfrage sofort mit Name, Punkten und Gilde; eigene Anfrage zurückziehen; erhaltene Anfrage annehmen (←); Kapazitätszeile.

**Backup und Profit-Tracker, bestätigt (18.12.2026):**

- Gesamt-ZIP, Kopie in Documents und iCloud Drive: echte Datei geprüft. Wiederherstellen aus dem ZIP vom Nutzer im Spiel bestätigt. Websitedaten weg, Neuinstallation und Teilverlust sind nur im Test-Browser geprüft.
- Laufende Investments (⧗ und %): Anzeige bei einem Spieler mit 6 LGs gegen die Backup-Datei nachgerechnet, stimmt; nur „sichere“ zählen mit.
- Verbuchen nach dem Aufstieg: Galataturm 37→38, Platz 3, 30 FP Einsatz, 49 FP Belohnung inkl. Arche-Bonus (19 %), Gewinn +19; vom Nutzer im Spiel bestätigt.
- Schutz der Tracker-Summen (`55d14acab`): Kompass lädt normal, kein Fehlalarm. Die Warnung und das Wiederherstellen sind nur simuliert getestet (greift erst ab 5 verbuchten Investments).

**Offene Tests:**

- **Sendegrenze** (aktiv): weiter senden bis zur ersten Ablehnung mit anderer Meldung (Screenshot, Kompass-Zeile, Diagnose kopieren) oder bis über 100 gesendete.
- **Ablehnung durch andere** (nur abwarten, blockiert nichts): Spieler verschwindet aus den offenen Anfragen (⧗ −1, → gleich), im Verlauf steht „Anfrage abgelehnt oder zurückgezogen“. Läuft über `LiveAnswer` wie die Annahme (`friend_revoked`). Fehler nur, wenn das Spiel die Ablehnung meldet und der Spieler im Kompass offen bleibt.

**Diagnose:** `js/web/fcprobe/` und der Eintrag `fcprobe` in `js/internal.json` liegen nur lokal, **nie committen**; löschen, sobald die Sendegrenze geklärt ist.

Tag-Namen mit `fork-` beginnen, da `v*`-Tags von Upstream belegt sind.

## Ideen / Später

Nicht umgesetzt, erst auf Auftrag.

- **Langfristige Ziele des Nutzers** (19.12.2026):
  - **Aufräumen:** Projekt kleiner und besser strukturiert, damit Agenten weniger Tokens brauchen (Vorrang) und Menschen es leichter lesen.
  - **Punkte aus ForgeDB:** einmalig per Serper die Punkte aller Freunde holen, in den Freunde-Kompass eintragen und danach ranken, dann live weiterführen; nach 3 Tagen Abgleich. Wichtig für Snipe-Freunde. Vorher klären: externe Abfrage widerspricht der Regel „Datenquellen“, API-Key nie ins Repo.
  - **LGs der Freunde verfolgen,** auch ohne eigenes Investment: Beim Öffnen der LG-Liste eines Freundes neue Stufen und LGs ohne eigenen Einsatz markieren. Nur passiv.
  - **Status „out“** (grau) für unsichere Investments, bei denen kein Platz mehr möglich ist. Annahme: Jeder Platz ist grundsätzlich erreichbar.

- **LG-Werte der FoE-Bibel ab Stufe 101** (18.12.2026): Die von `https://www.gdz.bplaced.net/<lg>/` übernommenen Werte je Stufe sind vorerst bewusst auf **Stufe 1 bis 100** begrenzt. Die Seiten haben teils Werte bis Stufe 500, bei Bedarf später nachziehen.

- **Weitere Grafen über Zeit** (18.12.2026): Freunde aus `js/web/tracking/`, Lager aus `statsTreasurePlayerD` (Investments sind in `js/web/investchart/` umgesetzt). Daten werden seit 18.12.2026 gesammelt.

- **GB-Rechner: Prioritäts-LGs** (16.12.2026): Knopf ★ neben 0/80/90/100 % öffnet eine Häkchen-Liste aller LG-Typen (Mehrfachauswahl, gespeichert, gilt für das LG jedes Spielers). Die Auswahl ändert nur die **Farbe** des Faktors × (Belohnung / Sicher), nicht den Wert.

  | Faktor | normales LG | Prioritäts-LG |
  |---|---|---|
  | < 0,8 | rot | rot |
  | 0,8 bis < 1 | rot | orange (Blaupausen zählen mit) |
  | 1 bis 1,2 (inkl.) | orange | orange |
  | > 1,2 bis 2 (inkl.) | grün | grün |
  | > 2 | lila | lila |

  Offen: ob die Priorität auch für die ×-Spalte der Investitionen-Box gilt.
