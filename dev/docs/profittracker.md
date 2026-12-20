# profittracker

## Profit-Tracker

Fork: Rendite (%) und Gewinn (Belohnung inkl. Arche-Bonus − Einsatz) je Spieler, abgeleitet aus denselben Listen wie die Investitionen-Box; fällt ein Eintrag heraus, wird er verbucht: sofort, wenn der Platz beim Öffnen des LGs laut Rechner-Daten feststand (`SeeGB`: eigene FP ≥ Rest + FP des Nächsten) oder bei mindestens der Hälfte aller FP (`IsSure`), alle anderen erst, wenn das Ereignis `great_building_contribution` den Endplatz nennt (nie schätzen, sonst zählen 1-FP-Einsätze als Riesengewinn). Gerechnet wird mit dem Mäzen-Bonus zum Zeitpunkt des Aufstiegs (`boosts` = Verlauf des eigenen Bonus); Verbuchtes ändert sich nie durch ein Arche-Upgrade. Erfasst alle Spieler, Spalten Σ (Einsatz), % und Gewinn in allen Ansichten des Freunde-Kompass (Einsatz = alle eingezahlten FP seit Trackerstart, auch unsichere). Die Notiz-Spalte ist dafür entfallen, gespeicherte Notizen stehen nur noch im Tooltip des Spielernamens. Nicht für Upstream.

## Bestätigt (18.12.2026)

- Laufende Investments (⧗ und %): Anzeige bei einem Spieler mit 6 LGs gegen die Backup-Datei nachgerechnet, stimmt; nur „sichere“ zählen mit.
- Verbuchen nach dem Aufstieg: Galataturm 37→38, Platz 3, 30 FP Einsatz, 49 FP Belohnung inkl. Arche-Bonus (19 %), Gewinn +19; vom Nutzer im Spiel bestätigt.
- Schutz der Tracker-Summen (`55d14acab`): Kompass lädt normal, kein Fehlalarm. Die Warnung und das Wiederherstellen sind nur simuliert getestet (greift erst ab 5 verbuchten Investments).

**Blaupausen** (seit 19.12.2026, erst einmal Sammelstelle): Jeder Eintrag merkt Platz `r` und Blaupausen dieses Platzes ohne Bonus `bb` (aus `reward.blueprintRewards`, wie das Spiel sie schickt). Beim Verbuchen `bp` = `bb` mit dem Bonus des Aufstiegs, nur wenn der Platz feststeht (sicher, oder Endplatz = `r`), sonst ohne `bp`. Nie schätzen; ältere Buchungen haben keinen Wert.

- **Spalte 🏰 im Freunde-Kompass** (20.12.2026): nur abgeschlossene Investments, laufende nicht. Gezählt werden alle Buchungen der Tracking-DB je Spieler, auch rekonstruierte (`c`), plus wartende (`Done`/`LoadDone`, lädt beim Zeichnen des Kompass im Hintergrund nach).

**Arche-Bonus live** (20.12.2026): Das Boost-Modul las die Boni eigener LGs nur beim Start und nach eigenen Einzahlungen (`CityMapService.reset`). Levelten Freunde die Arche, blieb `FH.Main.ArkBonus` bis zum Neuladen alt, und in der Zeit fertige LGs wurden mit dem alten Bonus verbucht. Jetzt liest `profittracker` jede `CityMapService.updateEntity` (HTTP und Websocket, dasselbe Signal wie „Meine LGs“) mit eigenen LGs und ruft `Boosts.InitLB` (ersetzt je LG) plus `SeeBoost`. Contributions rechnen mit der nächsten Liste neu (`forceFullUpdate`).

**LG-Rechner Σ** (20.12.2026, Wunsch des Nutzers, nie Upstream): Spalte rechts von +/-: Belohnung − (schon eingezahlt + noch fehlend bis sicher) = Ergebnis des ganzen Investments beim Absichern. Ohne eigene FP gleich +/- und blass. Gleich dem Gewinn der Investitionen-Box nur, wenn der eigene Platz schon sicher ist.

**Plätze im LG-Rechner** (20.12.2026, Wunsch des Nutzers, Modul `gbhistory`, nie Upstream): Unter „Remaining FPs“ eine kleine Tabelle mit Spalten Platz 1–7 (dazu „?“ = 8+ oder unbekannt, nur wenn vorhanden) und den Zeilen Gesamt, Sicher (grün), Unsicher (gelb). Darüber vier große Zahlen ohne Beschriftung (Bedeutung im Tooltip): Σ eingezahlte FP (weiß), Net sicher (grün), Net unsicher (gelb), Net gesamt (blau). Die Zeile Net je Platz und die Summenzeile darunter sind am 20.12.2026 entfallen (Wunsch des Nutzers; die Zahlen liefen über). Bei zugeklappter Box ausgeblendet (`.closed`, der Körper hat dort nur Höhe 0). Grundlage: alle Buchungen beim Spieler dieses LGs (alle seine LGs), Tracking-DB plus `done`. Sicher/unsicher = `safe` beim letzten Blick (wie Feld „Ausgang“). Endplatz seit 20.12.2026 beim Verbuchen als `rf` gemerkt; ältere: Ereignis in `places`, sicherer oder rekonstruierter Platz `r`, sonst die Belohnung, die genau einem Platz gehört. **Nie geschätzt**, sonst „?“. Laufende und wartende zählen nicht. Gelesen nur beim Zeichnen des Rechners (`Calculator.ShowBody` umhüllt), je Spieler zwischengespeichert, bis eine neue Buchung kommt.
