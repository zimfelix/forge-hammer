# tracking

## Verlaufsdatenbank

Fork: ungekürzter Verlauf für spätere Grafen, Datenbank `ForgeHammerDB_Tracking_<id>`: `friends` (Kompass-Verlauf), `bookings` (Profit-Tracker), `daily` (eine Zeile pro Tag: Investments, Gewinn, FP, Freunde), `wealth` (Frei, Inv, Gew ✓ je halbe Stunde, zusammen Σ der oberen Zeile, Version 5; die Zeit vor dem 19.12.2026 wurde einmalig aus Screenshots und Backups ergänzt, `est: 1` = geschätzt; dazu seit 19.12.2026 der Anteil der Einsätze von 1–10 FP als `openFpSmall`/`openSafeProfitSmall` und alle ausgegebenen FP je Teil → `fpspent.md`), `levels` (Mäzene je Stufe) und `progress` (Stufe und FP der eigenen LGs über Zeit, beide von `gblevels`). Neue Tabellen immer als neue Dexie-Version, bestehende Versionen nie ändern. Kürzt die Listen der Module (500/300) erst, wenn die Einträge in der Datenbank sind. Schaltet das automatische Löschen der Tagesstatistiken (Lager, Einheiten …) ab, solange der Nutzer keine Frist gewählt hat. Neue Verläufe hier ergänzen.
