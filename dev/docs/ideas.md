# Ideen / Später

Nicht umgesetzt, erst auf Auftrag.

Status je Idee (Sichtung mit dem Nutzer am 20.12.2026): **gewählt** = als Nächstes beauftragt (`requests-2026-12-20.md`, Block I), **später**, **verworfen**, **erledigt**.

- **Arche 80 in unter 14 Tagen** (D3, 20.12.2026): Tempo-Anzeige mit Rest-FP bis Stufe 80, nötigen FP pro Tag und Ist-Tempo. **verworfen 20.12.2026** (umgesetzt in `2db510999`, wieder entfernt: Weiterentwicklung fürs eigene Spielen beendet)
- **„Shipping ready“ erkunden** (D3, 20.12.2026): offene Live-Tests, Diagnose `fcprobe` entfernen, Hotkeys-Box (E5), neue Version. **später 20.12.2026** (ganz am Ende)

- **Langfristige Ziele des Nutzers** (19.12.2026):
  - **Aufräumen:** Projekt kleiner und besser strukturiert, damit Agenten weniger Tokens brauchen (Vorrang) und Menschen es leichter lesen. **später 20.12.2026**: einmal geschehen (`8c580ba0f`, Fork-Funktionen aus `investment.js` ausgelagert), seither sind die Fork-Module auf 550–1.400 Zeilen gewachsen.
  - **Mehrere Spielwelten und Accounts:** v1 ist offiziell nur für eine Spielwelt und einen Account ausgelegt (Entscheidung des Nutzers, 19.12.2026). Stand laut Code: Welten sind schon getrennt (`localStorage`, IndexedDB und Backup-Spiegel je Adresse der Welt), aber nie mit mehreren getestet. Echte Lücke: Zwei Accounts auf derselben Welt im selben Browser-Profil teilen sich `FH.Storage` (Freundesliste, Gewinne, Markierungen vermischen sich), nur die Datenbanken sind je Spieler getrennt. Vorgehen: erst eine zweite Welt testen, dann Speicher je Spieler trennen. Vorhandene Daten müssen dabei umziehen, also vorher Backup und Tests. **später 20.12.2026**
  - **Punkte aus ForgeDB:** einmalig per Serper die Punkte aller Freunde holen, in den Freunde-Kompass eintragen und danach ranken, dann live weiterführen; nach 3 Tagen Abgleich. Wichtig für Snipe-Freunde. Vorher klären: externe Abfrage widerspricht der Regel „Datenquellen“, API-Key nie ins Repo. **gewählt 20.12.2026, präzisiert:** nur ein **einmaliger Startimport**, kein Dauerabruf: Der Agent sieht sich per Sitegeist (Brave) die ForgeDB-Seiten aller Freunde an (Punkteverlauf per Screenshot, da die Werte nicht als Text lesbar sind), ordnet sie nach Aktivität in den Zeiträumen, die ForgeDB anbietet (kurz, 7 T, 30 T), und importiert das als datierten Startwert in die Freundesliste. Ab da nur noch passives Live-Tracking. Die Extension selbst fragt nie extern ab. Nur im Fork, nie Upstream.
  - **LGs der Freunde verfolgen,** auch ohne eigenes Investment: Beim Öffnen der LG-Liste eines Freundes neue Stufen und LGs ohne eigenen Einsatz markieren. Nur passiv. **umgesetzt 20.12.2026** (Modul `opengbs`, Knopf 👥 in der Investitionen-Box: LG-Liste des zuletzt geöffneten Spielers)
  - **Status „out“** (grau) für unsichere Investments, bei denen kein Platz mehr möglich ist. Annahme: Jeder Platz ist grundsätzlich erreichbar. **erledigt** (`627204782`, 19.12.2026)

- **Ideen vom 19.12.2026 (Abend), zur Sichtung mit den Langzeitzielen:**
  - **Punkteverlauf:** zweiter Knopf neben „Invests“ in der Auswertung („Total“ mit eigenen Punkten, z. B. 1,4 M; höchstens 3 Ziffern mit K/M/B), Graf über die Zeit. Wenn möglich Unterkategorien (woher die Punkte kommen) und rechts daneben aufklappbar Kämpfe mit Graf Zeit/Kampf. ForgeDB als Startwert, danach live im Spiel mitlesen. Vorher klären: externe Abfrage vs. Regel „Datenquellen“. **erledigt** (`83379b5ff`, `9195d0f0b`); der ForgeDB-Startwert läuft über den Startimport oben.
  - **Tooltip „Ausgegeben“** als kleines Balkendiagramm nach Kategorien (Fremde LGs, Meine LGs, Forschung, Sonstiges). **erledigt** (B6, 20.12.2026)
  - **Zeit in „Return by Stake“ und „Ausgang“:** Die Fächer sehen sonst immer gleich aus („mega lame“). Ideen gesucht, z. B. Verlauf der Rendite je Band oder Vergleich Zeitraum gegen davor. **später 20.12.2026**
  - **Was-wäre-wenn bei abgeschlossenen LGs:** Ränge, Plätze und Belegung beim Abschluss passiv festhalten (wenn das Spiel sie beim Rathausbesuch liefert) und durchrechnen: Was hätte 2, 3 oder 10 FP mehr je Investment an Gewinn, Rängen und Blaupausen gebracht? **später 20.12.2026**
  - **Güter und Blaupausen tracken:** erst alle Güter aller Zeitalter und Blaupausen (Bronze, Silber, Gold …) mitschreiben, Auswertung später festlegen. **erledigt** (Tabs BP und Güter, H4–H8, 20.12.2026)
  - **Benennung der Kennzahlen** (Σ Net, Spent, Net Invest …) mit Symbolen ordnen; Vorschlag steht noch aus. **später 20.12.2026**
  - **Einsatzgröße-Filter (1–10 / > 10) evtl. ganz entfernen**, weil „Return by Stake“ und „Ausgang“ die Größen schon zeigen. **erledigt** (`b286e94ba`)

- **LG-Werte der FoE-Bibel ab Stufe 101** (18.12.2026): Die von `https://www.gdz.bplaced.net/<lg>/` übernommenen Werte je Stufe sind vorerst bewusst auf **Stufe 1 bis 100** begrenzt. Die Seiten haben teils Werte bis Stufe 500, bei Bedarf später nachziehen. **später 20.12.2026** (Effektdaten bis 300 lokal erzeugt, G4)

- **Weitere Grafen über Zeit** (18.12.2026): Freunde aus `js/web/tracking/`, Lager aus `statsTreasurePlayerD` (Investments sind in `js/web/investchart/` umgesetzt). Daten werden seit 18.12.2026 gesammelt. **erledigt** (laut Nutzer 20.12.2026; Lager über den Güter-Gesamtverlauf H6)

- **GB-Rechner: Prioritäts-LGs** (16.12.2026): Knopf ★ neben 0/80/90/100 % öffnet eine Häkchen-Liste aller LG-Typen (Mehrfachauswahl, gespeichert, gilt für das LG jedes Spielers). Die Auswahl ändert nur die **Farbe** des Faktors × (Belohnung / Sicher), nicht den Wert. **später 20.12.2026**

  | Faktor | normales LG | Prioritäts-LG |
  |---|---|---|
  | < 0,8 | rot | rot |
  | 0,8 bis < 1 | rot | orange (Blaupausen zählen mit) |
  | 1 bis 1,2 (inkl.) | orange | orange |
  | > 1,2 bis 2 (inkl.) | grün | grün |
  | > 2 | lila | lila |

  Offen: ob die Priorität auch für die ×-Spalte der Investitionen-Box gilt.
