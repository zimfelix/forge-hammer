# Ideen / Später

Nicht umgesetzt, erst auf Auftrag.

- **Langfristige Ziele des Nutzers** (19.12.2026):
  - **Aufräumen:** Projekt kleiner und besser strukturiert, damit Agenten weniger Tokens brauchen (Vorrang) und Menschen es leichter lesen.
  - **Mehrere Spielwelten und Accounts:** v1 ist offiziell nur für eine Spielwelt und einen Account ausgelegt (Entscheidung des Nutzers, 19.12.2026). Stand laut Code: Welten sind schon getrennt (`localStorage`, IndexedDB und Backup-Spiegel je Adresse der Welt), aber nie mit mehreren getestet. Echte Lücke: Zwei Accounts auf derselben Welt im selben Browser-Profil teilen sich `FH.Storage` (Freundesliste, Gewinne, Markierungen vermischen sich), nur die Datenbanken sind je Spieler getrennt. Vorgehen: erst eine zweite Welt testen, dann Speicher je Spieler trennen. Vorhandene Daten müssen dabei umziehen, also vorher Backup und Tests.
  - **Punkte aus ForgeDB:** einmalig per Serper die Punkte aller Freunde holen, in den Freunde-Kompass eintragen und danach ranken, dann live weiterführen; nach 3 Tagen Abgleich. Wichtig für Snipe-Freunde. Vorher klären: externe Abfrage widerspricht der Regel „Datenquellen“, API-Key nie ins Repo.
  - **LGs der Freunde verfolgen,** auch ohne eigenes Investment: Beim Öffnen der LG-Liste eines Freundes neue Stufen und LGs ohne eigenen Einsatz markieren. Nur passiv.
  - **Status „out“** (grau) für unsichere Investments, bei denen kein Platz mehr möglich ist. Annahme: Jeder Platz ist grundsätzlich erreichbar.

- **LG-Werte der FoE-Bibel ab Stufe 101** (18.12.2026): Die von `https://www.gdz.bplaced.net/<lg>/` übernommenen Werte je Stufe sind vorerst bewusst auf **Stufe 1 bis 100** begrenzt. Die Seiten haben teils Werte bis Stufe 500, bei Bedarf später nachziehen.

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
