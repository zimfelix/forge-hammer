# questguide

## Wegweiser (`js/web/questguide/`)

Fork: hängt sich an die Box „Wiederkehrende Quests“ (`js/web/recurring-quests/`, unverändert): Wegweiser (Abbrüche bis zur nächsten offenen Quest, gelernt aus der Reihenfolge der angebotenen Quests), noch mögliche Diamanten im Zeitalter, Versuche und Trefferquote. Speicher `QuestGuide`. Annahmen aus Spielerberichten: Diamanten je Quest einmal pro Zeitalter, danach Medaillen, fester Kreis. `samples` speichert je Zustand eine rohe Belohnung, um das an echten Daten zu prüfen (noch offen). Nicht geholte Diamanten verfallen laut Spielerberichten beim Zeitalterwechsel (keine offizielle Bestätigung, 18.12.2026).

## Quest-Sammlung (`js/web/questguide/data/`, `dev/quest-data.py`)

Fork: Quest-Sammlung aus dem Fandom-Wiki (deutsche und englische Ausgabe, CC BY-SA 3.0, Quelle nennen), für „Deine Quests: Diamanten?“ in derselben Box. Skript von Hand starten, schreibt `dev/data/quests.json` (alles) und `data/quests.json` (Auszug für die Extension). Im Spiel wird nichts nachgeladen. Aufbau der Box: aktuelle Quests, darunter 5 weitere je Spalte (Haupt, Neben, Bonus; Belohnung und gekürzte Aufgabe, Namen nur im Tooltip; muss ohne Scrollen in 310 × 575 passen), „Vorbereiten“ (Produktionen, Einsammeln und Motivieren/Polieren der nächsten 50, Dauer aus den Gebäudedaten), Bonusquests, ganze Liste des Zeitalters. Reihenfolge, Position und Bonus: siehe „Einbau“ unten. Produktionen zählen laut Wiki beim Einsammeln. Die Art kommt vom Spiel (`type`: `story`, `bonus`, `normal` = Nebenquest), nicht aus dem Wiki; `flags` enthält auch bei sichtbaren Belohnungen `boosted`, das Würfelergebnis steht vorab nicht in den Daten (geprüft 18.12.2026). Würfel = zufällig (ca. 7 % Diamanten laut Wiki), „versteckt“ = fester Wert. Vorrang: Spielanzeige, dann Wiki; Unbekanntes nie als „kann weg“. `QuestGuide.others` speichert die rohe Belohnung beim ersten Sehen (`first`) und beim Abholen (`last`), damit sich Wiki und Würfel prüfen lassen (noch offen). Für Raumfahrt: Titan fehlen deutsche Titel, für die Weltraumbasis alle Nebenquests.

## Gegenprüfung der Quellen (19.12.2026)

Das Fandom-Wiki bleibt Hauptquelle für Quests. Die FoE-Bibel (gdz.bplaced.net) hat keine Questlisten, nur die wiederkehrenden Quests von zwei Zeitaltern ohne Belohnungen. Weltraumbasis verglichen: Aufgabenart 15 von 15 gleich, mit allen Zahlen nur 9 von 15, wer recht hat, ist offen. Gegenprobe ist allein die Spielanzeige (`QuestGuide.others`).

- Laut InnoGames gibt es in „Stellare Zeitalter: Entdeckung“ keine Diamanten aus Quests (noch nicht eingebaut).

## Test vor dem Einbau: Main- und Nebenquests (19.12.2026)

- **Fehler vorher (behoben):** `Line` begann erst beim aktuellen Zeitalter. Die Hauptquest des Nutzers hängt aber ein Zeitalter zurück, deshalb „?/23“ und falsche nächste Quests. Die 23 ist auch falsch: Das Hochmittelalter hat 18 Hauptquests, 19–23 sind schon Spätmittelalter.
- **Nebenquests:** Viele stehen nur als englische Seite in den Daten, deshalb findet die Suche nach dem deutschen Titel sie nicht. Zuordnen über Belohnung und Reihenfolge der Seite `Side_Quests` klappt: 14 von 15 echten Nebenquests gefunden, „Nimm Kaltenweiher ein“ fehlt. Alle 13 vergleichbaren Belohnungen (Main + Side) gleich, wenn man mit dem Bonus des Nutzers (× 2,19) rechnet.
- Die Nummern der Quests im Spiel (`id`) steigen in der Reihenfolge der Wiki-Liste „Upon entering the age“.
- Testdaten: `dev/data/quest-test.json` (nächste 51 Quests ab dem Backup vom 19.12.2026, 04:36, vor dem Einbau mit `QuestGuide.others` aus einem neueren Backup vergleichen).
- foe-wiki.gildenforum.net sperrt automatische Abrufe (`robots.txt`), nicht auslesen.
- **Im Spiel bestätigt (Bild vom 19.12.2026, ca. 04:55):** Nach „Augen nach Osten“ steht die Hauptquest bei „Die Moral steigern“, wie vorhergesagt (Nr. 2 der Liste). Belohnungen 2.380 und 47.600 Vorräte = Wiki-Wert × **2,38**, der Bonus ist also seit dem Backup von 2,19 gestiegen (Château Frontenac). **Bonus nie fest eintragen**, sondern aus einer sichtbaren Belohnung oder dem LG ableiten.
- Als einzige Nebenquest wird „Das gesamte Hochmittelalter erforschen“ angeboten (12/20 Technologien). Die übrigen Side-Quests der Testliste sind also gerade nicht verfügbar: noch gesperrt oder schon vorbei, offen.

## Einbau: Reihenfolge, Position und Bonus (19.12.2026)

- **Hauptquests:** `arrange()` nimmt Reihenfolge und Zeitalter aus der englischen Seite `Story_Quests`. Seiten, die es nur deutsch gibt, hängen sich über „Vorherige/Nächste Quest“ dazwischen. Alternativen („or“) teilen sich eine Nummer (`i` = Schritt im Zeitalter). `z` = Doppelseite oder Seitenzweig, wird nicht gezeigt. Stimmt mit allen 26 Hauptquests der Testliste überein. Hochmittelalter: 19 Schritte (18 in der englischen Liste, „Erkunde die Region“ gibt es nur deutsch).
- **Unsicher:** Bronzezeit, Arktische Zukunft, Ozeanische Zukunft, Virtuelle Zukunft und Raumfahrt: Venus haben deutlich mehr Schritte als die englische Liste (Doppelseiten ohne Verbindung). Beim Lauf gibt das Skript „numbered/listed“ je Zeitalter aus.
- **Position (`Line`):** die angebotene Quest, sonst die letzte erledigte oder abgebrochene, auch in einem früheren Zeitalter. `Resolve` nimmt bei gleichen Titeln das nächste Zeitalter.
- **Nebenquests (`Possible`):** keine Nummer und keine Vorhersage (Entscheidung des Nutzers). Unter der angebotenen stehen die noch nie gesehenen des Zeitalters, Diamanten zuerst. Sie können gesperrt oder vorbei sein, das steht im Tooltip. „Klick = hatte ich schon“ ist entfernt.
- **➜💎** entfällt, wenn die Diamantenquest der Reihe schon erledigt oder abgebrochen ist (`Later`).
- **Bonus (`Boost`):** angebotene Quest / Wiki-Wert, wenn das zum eigenen Château passt, sonst Château, sonst der letzte bekannte (`QuestGuide.boost`). Ohne Wert steht im Tooltip „Grundwert ohne deinen Bonus“. Gilt für Münzen, Vorräte, Medaillen, Diamanten und Güter, nicht für FP, Blaupausen, Einheiten und Gebäude (bei FP und Medaillen nicht im Spiel geprüft).
- `GAME_TITLES` im Skript: deutsche Titel aus dem Spiel für Seiten, die es nur englisch gibt. Neue Fälle aus `QuestGuide.others` dort ergänzen.
