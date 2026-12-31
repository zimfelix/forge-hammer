# Projektstruktur

Überblick für Menschen und Agenten: woher die Daten kommen, wer sie verarbeitet, wo sie liegen. Was jedes Modul tut, steht in der Tabelle „Orientierung“ in `AGENTS.md`, Details je Modul in den übrigen Dateien dieses Ordners.

## Datenfluss

```
Spielserver ─ Antworten, die beim Spielen ohnehin kommen
  → js/foeproxy.js (liest mit, puffert bis alle Module geladen sind)
  → js/web/<modul>/js/<modul>.js (Handler: FH.proxy.addHandler)
  → Speicher im Browser des Nutzers
  → Boxen im Spiel

Fandom-Wiki → dev/quest-data.py (von Hand) → dev/data/quests.json (alles, Rohdaten)
                                           → js/web/questguide/data/quests.json (Auszug)
                                           → Box „Wiederkehrende Quests“
```

Die beiden Wege sind getrennt: Quest-Daten haben nichts mit den LG-Investments zu tun. Spieldaten eines Nutzers stehen nie im Repository, jede Installation startet leer.

## Ordner

| Pfad | Inhalt |
|---|---|
| `js/web/<modul>/` | ein Modul je Ordner (`js/`, `css/`, teils `data/`). Geladen in der Reihenfolge von `js/internal.json`; Ordner und Datei müssen gleich heißen |
| `js/fork/` | Extension-Seite des Backups (darf speichern und herunterladen, die Spielseite nicht) und `idle-background.js` (Mac benutzt, untätig oder gesperrt, für `online`) |
| `dev/` | nur für die Entwicklung: Reload, Skripte, Doku |
| `dev/data/`, `js/web/questguide/data/` | **erzeugte Daten, kein Code**: nicht von Hand ändern, nicht ganz lesen (markiert in `.gitattributes` und `.ignore`) |
| alles andere | Upstream |

## Investitionen-Box

Eine Box, mehrere Module:

```
investment (Upstream + Anpassungen: Box, Tabelle, Speichern)
  ├─ investnews   was neu ist: Orange, ✓, abgeschlossene LGs
  ├─ investview   Filter, Seitenkompass, Sortierung, Markierung, Zellen
  ├─ gblevels     Tab „Meine LGs“
  ├─ investstats → investchart   Tab „Stats“
  ├─ investdepth  Tabs „BP“ und „Güter“
  └─ gbhistory    Log 📜 der fertigen LGs
       ↑ Daten: profittracker (Verbuchtes, BP), tracking (Verlauf), fpspent (Ausgegeben), online (Onlinezeit)
opengbs: speichert fremde LG-Listen, Leiste offener LGs im LG-Rechner
```

`investnews` und `investview` erweitern das Objekt `Investment` per `Object.assign`. Aufgerufen wird deshalb immer `Investment.X`, egal in welcher Datei X steht. Neue eigene Funktionen gehören dorthin, nicht in `investment.js`.

## Speicher (im Browser, je Welt und Spieler)

Schlüssel nie umbenennen, bestehende Dexie-Versionen nie ändern: sonst fehlen den Nutzern Daten.

| Modul | Schlüssel in `FH.Storage` |
|---|---|
| `investment`, `investnews`, `investview` | `InvestmentSettings`, `InvestmentArcBonus`, `InvestmentLook`, `InvestmentNews`, `InvestmentNewsSort`, `InvestmentMarks`, `InvestmentSpecial`, `InvestmentOut`, `InvestmentFilter`, `InvestmentSort`, `InvestmentPositions` |
| `investdepth`, `opengbs`, `nosnipe` | `InvestBP`, `InvestGoods`, `OpenGBsSign`, `NoSnipe` |
| `profittracker`, `investstats`, `fpspent` | `ProfitTracker`, `InvestStats`, `FPSpent`; `InvestFriends` ungenutzt seit 30.12.2026 (Feld Freunde entfernt), bleibt liegen |
| `online` | `OnlineView` |
| `gblevels` | `GBLevels`, `GBLevelsSupport` |
| `friendscompass` | `FriendsCompass`, `FriendsCompassSettings`, `FriendsCompassOrigin`, `FriendsCompassGuilds`, `FriendsCompassDateCol`, `FriendsCompassDots` |
| `playertrace`, `questguide`, `autofold`, `tracking` | `PlayerTrace`, `QuestGuide`, `AutoFold`, `GoodsFlowLast` |
| `hotkeys`, `boxlayout` | `HotkeysConfig`, `BoxLayoutDefaults`, `BoxLayoutOpen`, `BoxLayoutOpeners` |

Dazu IndexedDB: `investhistory` (Upstream) und `ForgeHammerDB_Tracking_<id>` (Fork, `tracking.md`). `backup` und `fullbackup` sichern beides (`backup.md`).

## Geänderte Upstream-Dateien

Bei einem Upstream-Merge sind nur diese Dateien konfliktgefährdet. Aktuelle Liste: `git diff --diff-filter=M --stat upstream/main...main`.

| Datei | Änderung |
|---|---|
| `js/web/investment/` | Spalten, Kennzahlen, Tabs, Einbindung der Fork-Module |
| `js/web/calculator/` | Spalte „Sicher“, alle Plätze und Belohnungen, GB List zum Abhaken (→ `investment.md`) |
| `js/web/_helper/js/_helper.js`, `css/boxes.css` | Boxen an den Rändern ziehbar, Mindestgröße je Box (`minSize: {w, h}` in `FH.HTML.Box`, ohne Angabe 220 × 100 px). Die Randgriffe brauchen die Klasse `ui-resizable-<Richtung>`, sonst zieht jeder wie die rechte untere Ecke |
| `js/web/_menu/js/_menu.js` | Menüpunkte Freunde-Kompass und Hotkeys |
| `js/web/gbCalc/`, `js/web/greatbuildings/`, `js/web/part-calc/` | kleine Korrekturen (neue LGs ohne Stufe, Werte, Boxgröße) |
| `js/web/_languages/json/de.json`, `en.json` | neue Texte |
| `js/internal.json`, `manifest.json`, `background.js` | Einbindung der Fork-Module, Permissions |
| `js/web/_main/js/_main.js` | GB List: die nächste Chatnachricht wird mit der eigenen letzten verglichen |
| `README.md`, `.gitignore` | Fork-Abschnitt, Backup-Dateien |
