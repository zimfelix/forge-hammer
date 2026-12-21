# questguide

Fork-Zusatz der Box „Wiederkehrende Quests“ (`js/web/recurring-quests/` bleibt unverändert). Speicher `QuestGuide`. „(N, Datum)“ = Entscheidung oder Wunsch des Nutzers. Verlauf steht in `git log`.

## Quellen und Regeln

- **Vorrang:** Spielanzeige, dann Fandom-Wiki (deutsche und englische Ausgabe, CC BY-SA 3.0, **Quelle nennen**). **Unbekanntes nie als „kann weg“.** Die FoE-Bibel hat keine Questlisten. foe-wiki.gildenforum.net sperrt automatische Abrufe (`robots.txt`): nicht auslesen.
- Gegenprobe ist allein die Spielanzeige: `QuestGuide.others` speichert die rohe Belohnung beim ersten Sehen (`first`) und beim Abholen (`last`), außerdem `task` und den gefundenen Wiki-Namen `wiki`. Prüfung von Wiki und Würfel daran **noch offen** (Weltraumbasis: Aufgabenart 15/15 gleich, alle Zahlen nur 9/15).
- **Diamanten der wiederkehrenden Quests** (Fandom-Wiki `Random_Reward`, geprüft 21.12.2026): feste Chance **1/14 = 7,14 %** je Abschluss (`DiamondChance`), 20 Grundwert, einmal je Quest; dieselbe Aufgabe in einem anderen Zeitalter zählt als eigene Quest. Danach Medaillen auf demselben Platz. Angezeigt wird die feste Chance, nicht die eigene Trefferquote (N, 21.12.); Treffer/Versuche nur zur Kontrolle. **Zeitalter werden nie summiert.** Dass nicht geholte Diamanten beim Zeitalterwechsel oder Überspringen weg sind, ist nur abgeleitet (jedes Zeitalter bietet nur eigene Quests an), eine ausdrückliche Quelle fehlt. `samples` speichert je Zustand eine rohe Belohnung zum Prüfen (offen). Laut InnoGames in „Stellare Zeitalter: Entdeckung“ keine Diamanten aus Quests (noch nicht eingebaut).
- **Art** kommt vom Spiel (`type`: `story`, `bonus`, `normal` = Nebenquest), nicht aus dem Wiki. `flags` enthält auch bei sichtbaren Belohnungen `boosted`; das Würfelergebnis steht vorab nicht in den Daten. Würfel = zufällig (ca. 7 % Diamanten laut Wiki), „versteckt“ = fester Wert. Produktionen zählen laut Wiki beim Einsammeln.
- **Bonus nie fest eintragen** (`Boost`): angebotene Quest / Wiki-Wert, wenn das zum eigenen Château passt, sonst Château, sonst der letzte bekannte (`QuestGuide.boost`); ohne Wert Tooltip „Grundwert ohne deinen Bonus“. Gilt für Münzen, Vorräte, Medaillen, Diamanten und Güter, nicht für FP, Blaupausen, Einheiten und Gebäude. Eventwährung ohne Château-Bonus.

## Quest-Sammlung (`dev/quest-data.py`, `js/web/questguide/data/`)

Skript von Hand starten; schreibt `dev/data/quests.json` (alles) und `data/quests.json` (Auszug für die Extension). Im Spiel wird nichts nachgeladen. Erzeugte Dateien nie ganz lesen.

- **Hauptquests:** `arrange()` nimmt Reihenfolge und Zeitalter aus der englischen Seite `Story_Quests`; Seiten nur auf Deutsch hängen sich über „Vorherige/Nächste Quest“ dazwischen. Alternativen („or“) teilen sich eine Nummer (`i` = Schritt im Zeitalter), `z` = Doppelseite oder Seitenzweig, nicht gezeigt. Die Quest-`id` im Spiel steigt in der Reihenfolge der Wiki-Liste. **Unsicher:** Bronzezeit, Arktische, Ozeanische, Virtuelle Zukunft und Raumfahrt: Venus haben mehr Schritte als die englische Liste; das Skript gibt „numbered/listed“ je Zeitalter aus. Raumfahrt: Titan fehlen deutsche Titel, der Weltraumbasis alle Nebenquests.
- **Nebenquests:** viele nur als englische Seite; Zuordnung über Belohnung und Reihenfolge der Seite `Side_Quests`.
- `GAME_TITLES` im Skript: deutsche Spieltitel für Seiten, die es nur englisch gibt. Neue Fälle aus `QuestGuide.others` dort ergänzen.
- **Doppelte Wiki-Einträge** (gleiche Aufgabe und Belohnung im selben Zeitalter) zählen in `Next` als ein Schritt; deshalb zeigt die Übersicht keine Wiki-Nummern.

## Zuordnung im Spiel

- **Position (`Line`):** die angebotene Quest, sonst die letzte erledigte oder abgebrochene, auch in einem früheren Zeitalter (die Hauptquest kann ein Zeitalter zurückhängen). `Resolve` nimmt bei gleichen Titeln das nächste Zeitalter.
- **Ohne Titeltreffer über die Aufgabe** (`ByTask`): Wörter ab 4 Buchstaben, ≥ 60 % gleich, Zeitalter ±1, deutsche Seite bevorzugt; zwei verschiedene Schritte gleich gut = **keine Zuordnung** (lieber nichts als falsch). Grund: das Spiel benennt Hauptquests nach der englischen Seite, die deutsche Wiki-Seite heißt oft anders.
- **Nebenquests:** keine Vorschau mehr (N, 21.12.: die erwartete Reihenfolge #1–#5 traf nicht, `Possible` entfernt). Gezeigt wird nur die angebotene Nebenquest; `others[].at` (erstes Sehen) wird weiter gespeichert.
- **Alternativen aus dem Spiel:** `successConditionGroups` (in einer Gruppe = oder, zwischen Gruppen = und). `QuestGuide.Conds` baut daraus „a / b & c“ wie in den Wiki-Daten, `LiveTask` lässt erledigte Gruppen weg; `others[].task` wird jedes Mal neu geschrieben.

## Ansicht „Regulär“

Muss ohne Scrollen in 310 × 575 passen. Leerraum ist erwünscht (Platz für später).

- **Spalten** Haupt | Wiederkehrend (| Bonus, nur wenn das Zeitalter eine Bonusquest anbietet; sonst teilen sich zwei Spalten die Breite). **Wiederkehrend** (N, 21.12., ersetzt die Nebenquest-Vorschau): oben die angebotene Nebenquest, **💎❗** = Diamanten möglich, nicht abbrechen (`Judge` ≠ `none`); darunter ➜ Weg und 💎 offen (`BuildRecurring`; kurze Zeilen, die **umbrechen statt abgeschnitten** zu werden, N, 21.12.). **Statt Weitblick** unter dem Strich: Name des Zeitalters, 🎲 feste Chance und Treffer/Versuche **nur dieses Zeitalters** (jedes Zeitalter hat eigene wiederkehrende Quests; alle Zeitalter im Tooltip) und ⏭ Abbrüche heute. Die Übersicht stand vorher über der Tabelle; Weitblick im Zahnrad nur noch für Haupt und Event. Haupt und Bonus #1–#5 (`data-nr`, #1 = laufende), jede Quest **eine Zeile** (16 px): Belohnung, Kurzaufgabe, Nummer; Name, ganze Aufgabe, Vorbereitung und Wiki-Nummer im Tooltip.
- **Weitblick** (für den Nutzer das Wichtigste): zweite Reihe derselben Spalten unter einem waagrechten Strich, aktuelle und nächste 50 Quests mit etwas Vorzubereiten; je Zeile Abstand (▶, +n, bei Nebenquests #n), ❗ nicht abbrechbar / ⏭ kann weg, Kürzel. **Einzeilig**, Kürzel nennen nur, was zu tun ist: 🔨 Anzahl, kurzes Produkt, Dauer („🔨4× Bier 24h“, „🔨5× 15min“), 🧺 Rohstoff und Stand („🧺🪙22/30K“), 👍 Motivieren/Polieren mit Stand. Füllwörter und Gebäudenamen fallen weg. Umfang je Spalte im Zahnrad (`QuestGuide.ahead`): aus / nur Vorproduktion (🔨🧺) / alles (🔨🧺👍); Standard Haupt und Neben = Vorproduktion, Event = alles.
- **„💎 Diamanten in Sicht“** über die volle Breite: Zeitpunkt (▶, +n, ? = Nebenquest), Art (H/N/B/E), Diamanten-Chip, Aufgabe als Symbole (⚔ 🤝 🔭 🕵 🧪 🪖 🏗 🔨 👍 🪙 📦 ⚒) mit Kurztext; 3 Zeilen sichtbar, Rest aufklappbar. Diamanten stehen nicht mehr zuerst in den Spalten (N, 19.12.). Angebotene Quests stehen auch mit Würfel 🎲 oder unbekannter Belohnung 🔒? darin (N, 21.12.: kann Diamanten bringen). ➜💎 entfällt, wenn die Diamantenquest der Reihe schon erledigt oder abgebrochen ist (`Later`). Zuletzt die ganze Liste des Zeitalters.

## Tooltip und Sprache

- **Tooltip als Tabelle** (`TipGrid`, N, 20.12.): Name, Nr., Art, wann; Aufgabe (je Bedingung eine Zeile, Alternativen mit dünnem „oder“), 🏠 Gebäude (genannt oder Hersteller des Produkts), ⛏ Vorbereiten (dieselben Kürzel), 🎁 Belohnung (gold, fett), Abbrechen (Farbe je Art: ❗/💎/⏭). Keine Legende.
- **⏭ (`Skip`):** abbrechbar und laut Spiel/Wiki keine Diamanten (kein fester Wert, kein Würfel, keine Folgequest mit 💎, nicht unbekannt); andere Belohnungen zählen nicht. ❗ = Hauptquest oder nicht abbrechbar, 💎 = behalten. Eventquests ohne Angabe.
- **Forschung ohne Alternative** (`Forced`: jede Alternative einer Bedingung ist Forschung): orange mit 🧪, in der Vorschau „🧪!“, auch wenn sonst nichts vorzubereiten ist.
- **Texte:** aktuelle Quests aus dem Spiel (Spielsprache). Wiki-Aufgaben ohne deutsche Seite übersetzt `German()`: Gebäude- und Produktnamen aus `CityEntities` (Id-Endung „…_Bakery“ = englischer Schlüssel, `available_products` je Dauer), übrige Wörter über `Words_de`. Englisch bleiben Quest-Namen ohne deutsche Seite, Produkte ohne Gebäude und Dauer, Event-Belohnungen. Überschriften über `FH.t`.

## Events

- **Erkennung** (aus `QuestService.getUpdates`): Quests, deren `type`/`category`/`questGiver.id` „event“ enthält (ohne `rival`/`challenge`). `QuestGuide.events` speichert sie roh (höchstens 300). Winterevent 2026 (`type` `SeasonSpecial_winter_event_2026_<art>`): `rush` (ohne Aufgabe), 5 × `counter` („… Quests der Questreihe abschließen 0/70“, erscheinen nicht als Quest), `free` (Tagesgeschenk). `QuestGuide.eventSeen` hält die erste Antwort je Dienst/Methode mit dem Event-Schlüssel roh fest (höchstens 30, je 8 KB); `events[id].raw` die ersten 40 Eventquests ganz. Ob das Eventfenster eine Vorschau sendet: **offen**.
- **Tabs** „Regulär | Event (n)“ nur solange Eventquests angeboten werden (`QuestGuide.tab`); der Event-Tab blendet alles andere aus (`qg-tab-event` am Body).
- **Event-Tab:** „Questreihe 12/70“ mit Balken und nächstem Zähler samt Belohnung; Quelle (Wiki-Seite, Nr.-Feld mit Vorschlag) oder gelber Hinweis „noch nicht im Wiki“; „Laufend“: Geschenke einzeilig (🎁), Quests zweizeilig (▶, Nr., Kürzel fett, Belohnung; Aufgabe bis 2 Zeilen); Weitblick (50 Quests) mit Filter „nur Vorbereitung | alle“ (`eventFilter`), scrollt für sich bis zum unteren Rand. Grüner Rand links bei 🔨/🧺/👍 oder 🧪!. **Alternative** („ / “ in der Aufgabe): `?` nach dem Symbol (`🔨?24h`), blass (`qg-alt`), allein kein grüner Rand (`Needs().must`). „some“ = Menge hängt vom Zeitalter ab → Kürzel ohne Anzahl.
- **Position:** Wiki englisch, Spiel deutsch, kein Textabgleich. Nummer aus den Zähler-Quests (abgeschlossene + 1, `EventDone`/`EventAt`); eine eingetragene Nummer (`eventAt`) geht vor und zählt mit dem Zähler weiter (`eventBase`); ohne Zähler +1 je abgeholter Eventquest mit Aufgabe. Annahme: Wiki-Nummern (Haupt 1–38, täglich 39–70) folgen der Spielreihenfolge, **nicht geprüft**.
- **Wiki-Import:** `python3 dev/quest-data.py --event "<Seite>"` liest nur die Seite des laufenden Events (Vorlage `Event Quest`, „Main Quests“ und „Daily Quests“) in `events`; ohne Seite leert es `events`, ein voller Lauf behält sie. Für 2026 gibt es (Stand 20.12.) keine Seite; **Daten eines anderen Jahres nie als Vorschau** (2024 und 2025: nur 2 von 70 gleich). Sobald da: `--event "2026 Winter Event"`.
- **todofoe (nur eigene Version):** `dev/event-local.py <todofoe-URL> --key <spiel_schlüssel> --until <JJJJ-MM-TT>` schreibt `js/web/questguide/data/event-local.json`; Skript und Datei in `.git/info/exclude`, **nicht frei lizenziert: nie committen, nie in PRs**. `LoadWiki` hängt sie an `events`; `Event()` nimmt sie nur, solange das Spiel Quests mit `key` anbietet **und** vor `until` (Winterevent 2026: `winter_event_2026`, 2027-01-31). Ohne neuen Lauf erscheint nach dem Event nichts. Die Daten auf todofoe gelten zuerst für den Beta-Server.

## Geschwindigkeit

Zugeklappt nur „veraltet“, Aufklappen zeichnet einmal (MutationObserver auf die Klasse), Aufrufe im selben Tick werden einer (Upstream und Fork rufen beide `Recurring.RefreshGui`, ~70 ms je Aufbau). Mitgelesen wird immer.

Testdaten: `dev/data/quest-test.json` (nächste 51 Quests ab Sicherung 19.12.2026, 04:36).
