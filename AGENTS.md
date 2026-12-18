# Forge Hammer (Fork) – Agentenanweisungen

## Zweck

Persönlicher Fork von `outoftheline/forge-hammer` (Browser-Extension für Forge of Empires, Manifest V3, AGPL-3.0). Ziel: eigene Verbesserungen, zuerst im Modul **Investitionen** (`js/web/investment/`): Übersicht, Sortierung und Auswertung der FP-Investitionen in fremde legendäre Bauwerke (LG).

Kommunikation auf Deutsch, Code und Bezeichner englisch im Stil des bestehenden Codes (jQuery, `FH.*`-Namensraum, Tabs zur Einrückung).

## Arbeitsmodus

- **Shipping-Modus:** Der Nutzer beschreibt die gewünschte Änderung, der Agent setzt sie um und erklärt Abwägungen und Prüfungen knapp.
- Änderungen klein und nah am bestehenden Code halten, damit Upstream-Updates mergebar bleiben. Keine Umformatierung fremden Codes, keine neuen Dependencies ohne Rückfrage.
- Neue sichtbare Texte über `FH.t(...)` und die Sprachdateien unter `js/web/_languages/json/` (mindestens `de` und `en`).
- **Nur anzeigen und auswerten, nichts im Spiel automatisieren:** Keine Features, die Spielaktionen auslösen (Klicks, FP einzahlen, Requests senden). Das hält die Extension innerhalb der Regeln von InnoGames.
- **Datenquellen:** Nur Daten verwenden, die beim normalen Spielen ohnehin ankommen (passiv mitgelesene Server-Antworten), niemals eigene Server-Anfragen. Fokus sind die **eigenen Investments** des Nutzers. Fehlende Daten werden nicht abgefragt, sondern als gemerkter Wert **mit Datum** angezeigt oder vom Nutzer manuell erfasst (Markierung, Notiz). „Sicher“ nur anzeigen, wo es mathematisch feststeht.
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

| Pfad | Aufgabe |
|---|---|
| `js/web/investment/js/investment.js` | Investitionen-Box: Daten aus `GreatBuildingsService.getContributions`, Speicherung in IndexedDB (`investhistory`), Tabelle mit `tableSorter()` |
| `js/web/investment/` (Contributions, „Neu“) | Fork: Orange im Balken = FP, die der Nutzer noch nicht angeschaut hat, je LG gemerkt (`InvestmentLook`: `base` = Stand beim letzten Anschauen, `cur` = neuester Stand, `seen` = seit Öffnen des Rathauses angeschaut). Angeschaut ist ein LG beim Öffnen im Spiel (`SeeGB`) oder per Haken in der Spalte ✓ (`SeeOne`; Klick auf den Spaltenkopf hakt alle ab und sortiert nicht, `SeeAll`), **nie nach Zeit**: Das Spiel fragt die Liste nach jedem geöffneten LG neu ab, eine Zeitgrenze löschte deshalb Orange mitten im Durchgehen. Angeschaute sind blass mit ✓, bis das Rathaus geschlossen wird (`LeaveList`, gemeldet von `AutoFold.Update`). Abgeschlossene LGs stehen als Zeilen über der Tabelle (`InvestmentNews`), bis der Nutzer sie abhakt; Ergebnis aus `ProfitTracker.done` (gleicher Schlüssel), ausgerichtet an den Spalten der Tabelle darunter (`AlignNews` misst deren Breite); unter # `#Seite/Zeile` der anderen LGs desselben Spielers mit eigenen FP (Klick springt zur Zeile), ✗ = keines. |
| `js/web/indexdb/` | IndexedDB-Schema (Dexie) |
| `js/web/_languages/` | Übersetzungen |
| `dev/` | Fork-eigener Dev-Auto-Reload |
| `js/web/friendscompass/` | Fork: Freunde-Kompass (Freundesliste, Kategorien, offene Anfragen, Aktivität, Verlauf). Maßgebliche Fenstergröße 633 × 294 px (Fenster des Nutzers, 18.12.2026): Kopf in einer Zeile, Gilde stark gekürzt (voller Name im Tooltip), der Spielername bekommt die restliche Breite (ca. 105 px, die Zahlen gehen vor), Gewinn linksbündig in zwei festen Plätzen (verbucht, ⧗ laufend; ab 10.000 als K), schmaler fallen unwichtige Spalten weg (`@container`). Fertige und laufende Investments sehen gleich aus (grau), laufende haben ⧗. |
| `js/web/boxlayout/` | Fork: ⊞ im Box-Kopf (Standard-Position/Größe je Box), offene Boxen nach Spielstart wieder öffnen |
| `js/web/autofold/` | Fork: klappt Investitionen (`getContributions`) und LG-Rechner (`getConstruction`) auf und nach dem Verlassen zu, je Box im Zahnrad abschaltbar (Speicher `AutoFold`, Standard an). Das Schließen eines Spielfensters meldet der Server nicht. `Stack` bildet deshalb die offenen Fenster nach (Rathausliste, Liste eines Spielers, LG): ein Klick neben das Fenster oder Escape schließt das oberste, Anfragen anderer Spielbereiche (`Elsewhere`) alle. Beim Öffnen eines LGs fragt das Spiel die Listen dahinter innerhalb von ca. 0,3 s neu ab, das korrigiert den Stapel. Trifft so eine Abfrage erst nach dem Schließen ein (`Closed`, bis `LateRefresh`), zählt sie nicht als neues Öffnen. Maße je Fenster (`Window`) und Ablauf aus echten Klicks vom 18.12.2026 (Fenster 1470 × 923); die Rathausliste ist niedriger (± 240 px), für Spielerliste und LG ist die Höhe nur geschätzt. |
| `js/web/hotkeys/` | Fork: frei belegbare Hotkeys für alle Boxen (⌥K/W/O/L), Hinweise im Kopf von Kompass und Investitionen |
| `js/web/playertrace/` | Fork: Aktivitäts-Schätzung für Fremde aus Punkteänderungen und Ereignissen (hüllt `FH.Main.UpdatePlayerDictCore`) |
| `js/web/backup/` | Fork: Spiegel **aller** Einstellungen (jeder `Hammer.*`-Schlüssel außer `Backup.SkipKeys`, keine Liste zu pflegen) in `chrome.storage.local`, alle 20 s. Automatische Wiederherstellung nur, wenn `FriendsCompass` und `InvestmentMarks` fehlen; fehlen dabei auch die Datenbanken, merkt `FullBackupDBMissing` das Angebot vor, nur sie aus einem ZIP zu holen. Schutz: Ist mehr als die Hälfte der Kategorien/Notizen oder der verbuchten Investments des Profit-Trackers weg (`Guards`), pausieren Spiegel und Datei, der Kompass bietet die Wiederherstellung an (betroffener Teil und ganz fehlende Schlüssel). `Lock()` sperrt nach jedem Wiederherstellen das Schreiben bis zum Neuladen, sonst schreiben Module alte Werte aus dem Speicher zurück (z. B. `BoxLayoutOpen` bei `pagehide`). |
| `js/web/fullbackup/` | Fork: Gesamtsicherung der ganzen Extension als ZIP (`info.json`, `settings.json` = alle Einstellungen, `db/*.json` = alle Datenbanken des eigenen Spielers). Alle 2 Stunden bei Änderungen (Vergleich per Hash), frühestens 3 min nach Spielstart, nach `Downloads/ForgeHammer-Backup/auto/<welt>-full-<datum>-<zeit>.zip`; von Hand gesicherte und `before-restore` liegen eine Ebene darüber, damit der Nutzer `auto` leeren kann, **nie überschrieben, nie gelöscht**. Ersetzt seit 18.12.2026 die kleine Tagesdatei (`.json`), die am selben Tag einen guten Stand überschrieben hatte; alte JSON lassen sich weiter einlesen. Der Abschnitt „Alle Daten“ hängt sich von außen in jedes Zahnrad (`FH.HTML.SettingsBox`) und speichert vor dem Wiederherstellen den aktuellen Stand (`before-restore`). Reihenfolge: Einstellungen, Sperre, Datenbanken. Layout-Schlüssel (`Backup.LayoutKeys`), die im ZIP fehlen, werden entfernt, damit Menü und Fenster genau wie gesichert zurückkommen. Solange das Angebot nach einer Neuinstallation offen ist, wird nichts gesichert. Datenbanken werden über eine Hilfsdatenbank in einer Transaktion ersetzt (der Import der Bibliothek leert die Tabellen außerhalb der Transaktion). Kann Discord-Webhooks enthalten, nie committen. |
| `js/web/tracking/` | Fork: ungekürzter Verlauf für spätere Grafen, Datenbank `ForgeHammerDB_Tracking_<id>`: `friends` (Kompass-Verlauf), `bookings` (Profit-Tracker), `daily` (eine Zeile pro Tag: Investments, Gewinn, FP, Freunde). Kürzt die Listen der Module (500/300) erst, wenn die Einträge in der Datenbank sind. Schaltet das automatische Löschen der Tagesstatistiken (Lager, Einheiten …) ab, solange der Nutzer keine Frist gewählt hat. Neue Verläufe hier ergänzen. |
| `js/web/questguide/` | Fork: hängt sich an die Box „Wiederkehrende Quests“ (`js/web/recurring-quests/`, unverändert): Wegweiser (Abbrüche bis zur nächsten offenen Quest, gelernt aus der Reihenfolge der angebotenen Quests), noch mögliche Diamanten im Zeitalter, Versuche und Trefferquote. Speicher `QuestGuide`. Annahmen aus Spielerberichten: Diamanten je Quest einmal pro Zeitalter, danach Medaillen, fester Kreis. `samples` speichert je Zustand eine rohe Belohnung, um das an echten Daten zu prüfen (noch offen). Nicht geholte Diamanten verfallen laut Spielerberichten beim Zeitalterwechsel (keine offizielle Bestätigung, 18.12.2026). |
| `js/web/questguide/data/`, `dev/quest-data.py` | Fork: Quest-Sammlung aus dem Fandom-Wiki (deutsche und englische Ausgabe, CC BY-SA 3.0, Quelle nennen), für „Deine Quests: Diamanten?“ in derselben Box. Skript von Hand starten, schreibt `dev/data/quests.json` (alles) und `data/quests.json` (Auszug für die Extension). Im Spiel wird nichts nachgeladen. Aufbau der Box: aktuelle Quests, darunter die nächsten 5 in drei Spalten (Haupt, Neben, Bonus; Belohnung und gekürzte Aufgabe, Namen nur im Tooltip; muss ohne Scrollen in 310 × 575 passen), „Vorbereiten“ (Produktionen, Einsammeln und Motivieren/Polieren der nächsten 50, Dauer aus den Gebäudedaten), Bonusquests, ganze Liste des Zeitalters. `number()` im Skript nummeriert je Art und Zeitalter nach den Verweisen „Vorherige/Nächste Quest“ (passt zu 99 % der Verweise bei Haupt-, 91 % bei Nebenquests). `Position` = letzte angebotene, erledigte, abgebrochene oder per Klick als „hatte ich schon“ markierte Quest, davon hängt „in ca. X Quests“ ab. Produktionen zählen laut Wiki beim Einsammeln. Die Art kommt vom Spiel (`type`: `story`, `bonus`, `normal` = Nebenquest), nicht aus dem Wiki; `flags` enthält auch bei sichtbaren Belohnungen `boosted`, das Würfelergebnis steht vorab nicht in den Daten (geprüft 18.12.2026). Würfel = zufällig (ca. 7 % Diamanten laut Wiki), „versteckt“ = fester Wert. Vorrang: Spielanzeige, dann Wiki; Unbekanntes nie als „kann weg“. `QuestGuide.others` speichert die rohe Belohnung beim ersten Sehen (`first`) und beim Abholen (`last`), damit sich Wiki und Würfel prüfen lassen (noch offen). Für Raumfahrt: Titan fehlen deutsche Titel, für die Weltraumbasis alle Nebenquests. |
| `js/web/profittracker/` | Fork: Rendite (%) und Gewinn (Belohnung inkl. Arche-Bonus − Einsatz) je Spieler, abgeleitet aus denselben Listen wie die Investitionen-Box; fällt ein Eintrag heraus, wird er verbucht: sofort, wenn der Platz beim Öffnen des LGs laut Rechner-Daten feststand (`SeeGB`: eigene FP ≥ Rest + FP des Nächsten) oder bei mindestens der Hälfte aller FP (`IsSure`), alle anderen erst, wenn das Ereignis `great_building_contribution` den Endplatz nennt (nie schätzen, sonst zählen 1-FP-Einsätze als Riesengewinn). Gerechnet wird mit dem Mäzen-Bonus zum Zeitpunkt des Aufstiegs (`boosts` = Verlauf des eigenen Bonus); Verbuchtes ändert sich nie durch ein Arche-Upgrade. Erfasst alle Spieler, Spalten Σ (Einsatz), % und Gewinn in allen Ansichten des Freunde-Kompass (Einsatz = alle eingezahlten FP seit Trackerstart, auch unsichere). Die Notiz-Spalte ist dafür entfallen, gespeicherte Notizen stehen nur noch im Tooltip des Spielernamens. Nicht für Upstream. |
| `js/web/investstats/` | Fork: Tab „Auswertung“ der Investitionen-Box: abgeschlossene Investments nach Einsatzgröße (1 / 2–20 / > 20 FP), LG oder Spieler, Zeitraum, Verlustliste; laufende nur als eigene Zeile. Quelle: `bookings` der Tracking-Datenbank plus `ProfitTracker.done`. 1-FP-Einsätze nie mit den anderen mischen, sie verzerren die Rendite. Standardfilter > 20 FP (Wunsch des Nutzers, 18.12.2026). Auswahl im Speicher `InvestStats`. |
| `js/web/investchart/` | Fork: Grafen im Tab „Auswertung“ (Chart.js aus `vendor/`): ruhige Übersicht über die Entwicklung, keine Treppen. Jede Art von Wert (`kind`: Summen, %, Stände, Anzahl) hat ein eigenes Feld nebeneinander, nie eine gemeinsame Achse. Kennzahlen über dem Graf sind Summe, Legende und Schalter zugleich. „Summe“: höchstens `MaxSteps` Punkte, die Schritte wachsen mit der Aufzeichnung (Stunden bis Monate); „Tag“/„Woche“: Durchschnitt über 7 Tage / 4 Wochen, echte Werte blass als Balken (nur bei einem Wert) und im Tooltip. Alle Punkte sind echt, nur die Linie dazwischen ist gerundet (`monotone`). Vergleich nach Einsatzgröße, LG oder Spieler (Top 5 + Übrige), „Relativ“ (100 % = eigener Höchstwert), Marken bei geändertem Arche-Bonus (abschaltbar). Stände (Lager, gebunden, erwartet) aus `daily`, letzter Punkt = jetzt. Farben je Wert sind fest und auf Farbenblindheit geprüft, `gblevels` nutzt sie mit. Maßgebliche Fenstergröße ist 807 × 281 px (Fenster des Nutzers, 18.12.2026), ohne Scrollen (`Fit`). |
| `js/fork/` | Fork: Extension-Seite des Backups. `backup-content.js` (Brücke Seite ↔ `chrome.storage.local` per `postMessage`, Quelle `fh-backup`), `backup-background.js` (Gesamt-ZIP per `chrome.downloads` nach `Downloads/ForgeHammer-Backup/`), `backup-offscreen.*` (Blob-URL für Dateien ab ca. 1 MB) |
| `dev/backup-copy.sh` | Fork: kopiert die Backup-Dateien aus `Downloads` nach `~/Documents/ForgeHammer-Backup/` und von dort nach iCloud Drive (`ForgeHammer-Backup`, abschaltbar mit `FH_BACKUP_CLOUD=""`). Fügt nur hinzu: kein Löschen, kein Überschreiben; gleicher Name mit anderem Inhalt bekommt die Dateizeit angehängt. Vom Unterordner `auto` abgesehen werden Unterordner (Schutzkopien) nicht kopiert. Zum Aufräumen `auto` zuerst in Downloads leeren, sonst kommen die Dateien zurück; Dateien in `auto` lösen den Job nicht sofort aus, sie folgen mit dem 30-Minuten-Takt. `install`/`uninstall` richtet den Hintergrundjob `com.forgehammer.backup-copy` ein (neue Datei, Login, alle 30 min; Log in `~/Library/Logs/`). Der Job führt das Skript direkt aus dem Repo aus, Änderungen gelten sofort: vorher mit eigenem `HOME` testen. Backup-Daten nie committen, `.gitignore` schließt sie aus. |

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
