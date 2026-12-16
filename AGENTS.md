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
- Commit und Push nur auf ausdrücklichen Auftrag. Upstream-Abgleich: `git fetch upstream && git merge upstream/main` (nur auf Auftrag).
- **PR-Branches** (`pr/*`, je ein Thema auf `upstream/main`): Änderungen erst auf `main` committen, dann per `git cherry-pick` als **zusätzlichen Commit** auf den passenden PR-Branch übernehmen. Kein `--amend` und kein Force-Push, da die Branches im Fork gepusht sind; zusammengefasst wird erst beim Einreichen (Squash). `dev/`, `AGENTS.md` und `.gitattributes` gehören nie in PR-Branches.

## Live testen (Brave)

Einmalig vom Nutzer eingerichtet: `brave://extensions` → Entwicklermodus → „Entpackte Erweiterung laden“ → Ordner dieses Repositorys. Die Store-Version von Forge Hammer ist dabei deaktiviert.

Nach jeder Code-Änderung führt der Agent `dev/reload.sh` aus. Das Spiel-Tab erkennt die Änderung innerhalb von ca. 1,5 s, die Extension lädt sich neu und lädt danach das Spiel-Tab neu. Der Nutzer muss nichts klicken.

```
Agent ändert Code → dev/reload.sh → dev/reload-stamp.txt ändert sich
  → dev/dev-reload-content.js (Spiel-Tab, pingt alle 1,5 s)
  → dev/dev-reload-background.js vergleicht Stempel → chrome.runtime.reload()
  → nach Neustart: Spiel-Tab neu laden
```

Der Dev-Reload ist nur in entpackten Extensions aktiv (kein `update_url` im Manifest). Fork-eigene Eingriffe in Upstream-Dateien: ein `importScripts` in `background.js`, ein Content-Script-Eintrag in `manifest.json`.

Fachliche Prüfung im Spiel macht der Nutzer (Rathaus → Legendäre Bauwerke öffnen); der Agent nennt dafür vorher, was sichtbar sein soll.

## Orientierung

| Pfad | Aufgabe |
|---|---|
| `js/web/investment/js/investment.js` | Investitionen-Box: Daten aus `GreatBuildingsService.getContributions`, Speicherung in IndexedDB (`investhistory`), Tabelle mit `tableSorter()` |
| `js/web/indexdb/` | IndexedDB-Schema (Dexie) |
| `js/web/_languages/` | Übersetzungen |
| `dev/` | Fork-eigener Dev-Auto-Reload |

## Stand

| Version | Datum | Status |
|---|---|---|
| `fork-v1.0` | 16.12.2026 | **Live-Test läuft** (seit 16.12.2026): Investitionen-Box (Status, Filter, Seite/Zeile, Seitenkompass ◉, Markierung + Notiz, kompaktes Layout, Inaktiv-„!“), Boxen an Rändern ziehbar, GB-Rechner mit Spalte „Sicher“. Issue [#54](https://github.com/outoftheline/forge-hammer/issues/54) am 16.12.2026 eingereicht (alle drei Themen, PR-Branches verlinkt); wartet auf Antwort, PRs erst danach. |

Tag-Namen mit `fork-` beginnen, da `v*`-Tags von Upstream belegt sind.

## Ideen / Später

Nicht umgesetzt, erst auf Auftrag.

- **GB-Rechner: Prioritäts-LGs** (16.12.2026): Knopf ★ neben 0/80/90/100 % öffnet eine Häkchen-Liste aller LG-Typen (Mehrfachauswahl, gespeichert, gilt für das LG jedes Spielers). Die Auswahl ändert nur die **Farbe** des Faktors × (Belohnung / Sicher), nicht den Wert.

  | Faktor | normales LG | Prioritäts-LG |
  |---|---|---|
  | < 0,8 | rot | rot |
  | 0,8 bis < 1 | rot | orange (Blaupausen zählen mit) |
  | 1 bis 1,2 (inkl.) | orange | orange |
  | > 1,2 bis 2 (inkl.) | grün | grün |
  | > 2 | lila | lila |

  Offen: ob die Priorität auch für die ×-Spalte der Investitionen-Box gilt.
