# profittracker

## Profit-Tracker

Fork: Rendite (%) und Gewinn (Belohnung inkl. Arche-Bonus − Einsatz) je Spieler, abgeleitet aus denselben Listen wie die Investitionen-Box; fällt ein Eintrag heraus, wird er verbucht: sofort, wenn der Platz beim Öffnen des LGs laut Rechner-Daten feststand (`SeeGB`: eigene FP ≥ Rest + FP des Nächsten) oder bei mindestens der Hälfte aller FP (`IsSure`), alle anderen erst, wenn das Ereignis `great_building_contribution` den Endplatz nennt (nie schätzen, sonst zählen 1-FP-Einsätze als Riesengewinn). Gerechnet wird mit dem Mäzen-Bonus zum Zeitpunkt des Aufstiegs (`boosts` = Verlauf des eigenen Bonus); Verbuchtes ändert sich nie durch ein Arche-Upgrade. Erfasst alle Spieler, Spalten Σ (Einsatz), % und Gewinn in allen Ansichten des Freunde-Kompass (Einsatz = alle eingezahlten FP seit Trackerstart, auch unsichere). Die Notiz-Spalte ist dafür entfallen, gespeicherte Notizen stehen nur noch im Tooltip des Spielernamens. Nicht für Upstream.

## Bestätigt (18.12.2026)

- Laufende Investments (⧗ und %): Anzeige bei einem Spieler mit 6 LGs gegen die Backup-Datei nachgerechnet, stimmt; nur „sichere“ zählen mit.
- Verbuchen nach dem Aufstieg: Galataturm 37→38, Platz 3, 30 FP Einsatz, 49 FP Belohnung inkl. Arche-Bonus (19 %), Gewinn +19; vom Nutzer im Spiel bestätigt.
- Schutz der Tracker-Summen (`55d14acab`): Kompass lädt normal, kein Fehlalarm. Die Warnung und das Wiederherstellen sind nur simuliert getestet (greift erst ab 5 verbuchten Investments).

**Blaupausen** (seit 19.12.2026, erst einmal Sammelstelle): Jeder Eintrag merkt Platz `r` und Blaupausen dieses Platzes ohne Bonus `bb` (aus `reward.blueprintRewards`, wie das Spiel sie schickt). Beim Verbuchen `bp` = `bb` mit dem Bonus des Aufstiegs, nur wenn der Platz feststeht (sicher, oder Endplatz = `r`), sonst ohne `bp`. Nie schätzen; ältere Buchungen haben keinen Wert.

- **Spalte 🏰 im Freunde-Kompass** (20.12.2026): nur abgeschlossene Investments, laufende nicht. Gezählt werden alle Buchungen der Tracking-DB je Spieler, auch rekonstruierte (`c`), plus wartende (`Done`/`LoadDone`, lädt beim Zeichnen des Kompass im Hintergrund nach).
