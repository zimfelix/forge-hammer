# Ideen / Später

Nicht umgesetzt, erst auf Auftrag. **Einzige Liste für Zukünftiges** (N, 21.12.2026): nur Offenes; Erledigtes und Verworfenes fliegt raus und steht in `git log`.

## Größere Vorhaben

- **„Shipping ready“** (20.12.2026, ganz am Ende): fertige Version für andere. Offene Live-Tests abschließen, lokale Diagnose (`perfprobe`, `wsprobe`) bleibt draußen, Hotkeys-Box prüfen (war beim Öffnen verdeckt, ⌥↩ leicht abgeschnitten), neue Version mit Tag `fork-v<n>`.
- **Mehrere Spielwelten und Accounts** (19.12.2026): v1 ist offiziell nur für eine Welt und einen Account. Welten sind schon getrennt (`localStorage`, IndexedDB und Backup-Spiegel je Adresse der Welt), aber nie mit mehreren getestet. Echte Lücke: Zwei Accounts auf derselben Welt im selben Browser-Profil teilen sich `FH.Storage` (Freundesliste, Gewinne, Markierungen vermischen sich), nur die Datenbanken sind je Spieler getrennt. Vorgehen: erst eine zweite Welt testen, dann Speicher je Spieler trennen; vorhandene Daten müssen umziehen, also vorher Backup und Tests.
- **Aufräumen Phase 3: Module teilen** (21.12.2026): große Fork-Dateien nach Aufgaben in kleinere zerlegen (`friendscompass.js` 1.412, `investchart.js` 1.409, `investdepth.js` 1.190, `investview.js` 965 Zeilen), damit Agenten weniger lesen müssen. Kein sichtbarer Nutzen im Spiel, danach muss die ganze Box neu getestet werden. Wenn, dann eine Datei als Versuch. Phase 1 (Doku) und 2 (toter Code) sind erledigt; Tag/Woche und Einsatzgröße in `investchart` bleiben bewusst (N, 21.12.).

## Kleinere Ideen

- **Zeit in „Return by Stake“ und „Ausgang“** (19.12.2026): Die Fächer sehen sonst immer gleich aus. Ideen gesucht, z. B. Verlauf der Rendite je Band oder Vergleich Zeitraum gegen davor.
- **Benennung der Kennzahlen** (19.12.2026): Σ Net, Spent, Net Invest … einheitlich benennen und mit Symbolen ordnen; Vorschlag steht noch aus.
- **GB-Rechner: Prioritäts-LGs** (16.12.2026): Knopf ★ neben 0/80/90/100 % öffnet eine Häkchen-Liste aller LG-Typen (Mehrfachauswahl, gespeichert, gilt für das LG jedes Spielers). Standard aus, manuell einschaltbar (N, 21.12.). Die Auswahl ändert nur die **Farbe** des Faktors × (Belohnung / Sicher), nicht den Wert. Offen: ob die Priorität auch für die ×-Spalte der Investitionen-Box gilt.

  | Faktor | normales LG | Prioritäts-LG |
  |---|---|---|
  | < 0,8 | rot | rot |
  | 0,8 bis < 1 | rot | orange (Blaupausen zählen mit) |
  | 1 bis 1,2 (inkl.) | orange | orange |
  | > 1,2 bis 2 (inkl.) | grün | grün |
  | > 2 | lila | lila |
