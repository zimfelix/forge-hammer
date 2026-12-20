# friendscompass

## Freunde-Kompass

Fork: Freunde-Kompass (Freundesliste, Kategorien, offene Anfragen, Aktivität, Verlauf). Maßgebliche Fenstergröße 633 × 294 px (Fenster des Nutzers, 18.12.2026): Kopf in einer Zeile, Gilde stark gekürzt (voller Name im Tooltip), der Spielername bekommt die restliche Breite (ca. 105 px, die Zahlen gehen vor), Gewinn linksbündig in zwei festen Plätzen (verbucht, ⧗ laufend; ab 10.000 als K), schmaler fallen unwichtige Spalten weg (`@container`). Fertige und laufende Investments sehen gleich aus (grau), laufende haben ⧗.

## Gesicherte Fakten (18.12.2026, Welt de1)

- **Richtung:** Das Spiel markiert erhaltene Anfragen mit `incoming: true`, auch nach der Annahme (im Spiel bestätigt). Bestätigte Freunde ohne die Markierung haben eine eigene Anfrage angenommen (→); im Backup vom 18.12.2026 deckungsgleich mit den Ereignissen bei allen 34 Freunden. Ein fehlendes Ereignis beweist nichts (Lücke, wenn die Extension nicht lief). Speicher `FriendsCompassOrigin` liefert nur noch das Datum der Annahme und ergänzt unbestätigte Einträge. Wartende erhaltene Anfragen werden nicht angezeigt und nicht gezählt.
- **Offene Anfragen** haben `isInvitedFriend: true`, echte Freunde `accepted: true`. `getAwaitingFriendRequestCount` zählt wartende erhaltene Anfragen.
- **Kapazitätszeile** `→ 28 + ⧗46 = 74 · ← 4 · Σ 78/140`: **Keine eigene Sendegrenze** (vom Nutzer bestätigt 20.12.2026): Ob gesendet oder erhalten ist egal, entscheidend ist nur Σ 140/140. Deshalb kein „/?“ mehr; die Pfeile (wer hat angefragt) und ⧗ offen bleiben als Info. Am 19.12.2026 gingen 130 gesendete bei 10 erhaltenen. Die Zeile bleibt immer in normaler Farbe, auch wenn die Liste voll oder über 140 ist (Wunsch des Nutzers, 19.12.2026). 140 ist als Maximum bestätigt (InnoGames-Support, vom Nutzer bestätigt am 19.12.2026).
- **„Dieser Spieler kann keine weiteren Freunde haben“** liegt am Empfänger, nicht an der eigenen Grenze.
- **Gilden:** Rang und Rollen nur aus im Spiel geöffneten Fenstern, Speicher `FriendsCompassGuilds`. Krone nur in den Top 20 (Einstellung `crownTopOnly`).

**Im Spiel bestätigt (18.12.2026), jeweils ohne Neustart:** Annahme der eigenen Anfrage (⧗ −1, → +1, Summe gleich); neue Anfrage sofort mit Name, Punkten und Gilde; eigene Anfrage zurückziehen; erhaltene Anfrage annehmen (←); Kapazitätszeile.

## Punkte-Änderung 7 Tage (20.12.2026)

Wunsch des Nutzers: ⇄ im Kopf der Spalte „Seit“ schaltet zwischen „Seit“ (erstmals erfasst) und **„7 T“** = Punkte-Zuwachs der letzten 7 Tage (kurz wie die Punkte, voller Wert und Stand im Tooltip, sortierbar, Speicher `FriendsCompassDateCol`). Nur die 7 Tage werden gezeigt („am sinnvollsten“); 1 T, 30 T, Kämpfe und % bleiben nur gespeichert. In der Liste „Entfernt“ immer das Datum.

- **Startwert einmalig aus ForgeDB** (Ausnahme in `AGENTS.md`): Der Agent liest per Sitegeist auf `foestats.com/de/de1/players/` die Suche je Freund (Schnittstelle `api.forge-db.com/api/datatables/players/de/de1`, Zuordnung über die **Spieler-ID**, nicht den Namen) und schreibt `js/web/friendscompass/data/forgedb-start.json` (`players[id]`: `points`, `d1`, `d7`, `d30`, `battles`, `b1`, `upd` = Stand bei ForgeDB, `inactive`). Die Datei steht in `.git/info/exclude`, nie committen. Nur Welt **de1**.
- **Danach passiv:** Punkte aus der Tracking-Tabelle `scores`, der Liste selbst (`score`, `scoreAt`) und `PlayerTrace` (`sc`, `scl`). Rechnung (`FriendsCompass.Points`): bekannte Punkte über die Zeit (ForgeDB: Stand, Stand − d1/d7/d30 an den Tagen davor), dazwischen gerade, 7 T = letzter Wert − Wert 7 Tage davor; vor dem ersten bekannten Wert „–“.

### Dauerbetrieb (geprüft 20.12.2026, Auftrag des Nutzers: „akkurat in der Zukunft“)

**Rollierendes Fenster:** 7 T = Punkte jetzt − Punkte 7 Tage vorher, jeden Tag weiter, auch Monate nach dem Import. Eine **Summe** über 7 Tage, kein Tagesdurchschnitt. „Jetzt“ ist der letzte bekannte Stand (Datum im Tooltip).

```
Spiel schickt Spielerlisten (Freundesliste, Social-Bar beim Start, jede andere Liste)
  → FriendsCompass.UpdateFromList: score + scoreAt (= Zeit, zu der das Spiel den Wert geschickt hat)
  → PlayerTrace.SeeScore: sc + scl (jede Liste, auch außerhalb der Freundesliste)
  → Points.Seen(p) = der neuere der beiden
  → Tracking.SyncScores (60 s nach Start, dann alle 5 min): scores[player+Tag] = { score, time }
       (eine Zeile je Spieler und Tag, behält den letzten Stand des Tages mit dessen echter Uhrzeit)
  → Points.Known: scores-Zeilen + aktueller Stand
       + ForgeDB-Anker NUR für Zeiten vor dem ersten eigenen Wert des Spielers
  → Points.At(t − 7 Tage): gerade zwischen den zwei Nachbarwerten
       liegen die > 2 Tage auseinander (ForgeDB-Anker, Tage ohne Spiel) → kursiv + Tooltip „Geschätzt“
       vor dem ersten bekannten Wert → „–“
  → 7 T = letzter Wert − Wert 7 Tage davor (sinkende Punkte → negativ, rot)
```

- **Zeitstempel:** Früher galt `lastSeen` als Zeit des Punktestands. `lastSeen` bewegt sich aber auch ohne neue Punkte (Live-Annahme einer Anfrage, `acceptInvitation` mit Punkten aus `FH.Players.Dict`, Liste ohne `score`). Dann stand ein alter Wert unter neuer Zeit, und der Zuwachs wäre im Fenster falsch verteilt (Test im Scratchpad: 200 statt 700). Jetzt `scoreAt` nur, wenn das Spiel die Punkte wirklich schickt; Punkte aus `FH.Players.Dict` bekommen die Zeit aus `PlayerTrace` (`scl`) oder `scoreAt: 0` (= Zeit unbekannt, wird nicht gespeichert). Einträge ohne `scoreAt` (vor dem 20.12.2026) nutzen bis zur nächsten Liste `lastSeen`. Eigene Punkte: `selfScoreAt`.
- **Wann kommen Punkte herein:** In den Sicherungen vom 18.–20.12.2026 kam die Freundesliste mit allen Freunden bei offenem Spiel etwa alle 2 h (auch nachts: 00:13, 02:12, 04:14, 06:10), dazu Teillisten und `PlayerTrace` aus anderen Listen. Die Punkte im Spiel sind dabei frisch: `PlayerTrace` sieht Änderungen über den Tag verteilt (z. B. 00:09, 01:02, 04:16), nicht nur einmal täglich. Ohne offenes Spiel kommt nichts; es wird nichts abgefragt.
- **Auflösung:** Eine Zeile je Tag mit dem letzten Stand des Tages reicht: Die Uhrzeit gehört zum Wert (echte Beobachtung). Der Wert 7 Tage zurück wird zwischen zwei Tageszeilen gerade gerechnet; der Fehler ist höchstens der Zuwachs innerhalb dieses einen Tages, meist ein Bruchteil davon.
- **Lücken** (Spiel oder Extension lief nicht): erzeugen keinen falschen Zuwachs, die Summe über die Lücke stimmt, nur die Verteilung ist gerade geschätzt. Liegt der Beginn des Fensters in einer Lücke > 2 Tage, ist die Zelle kursiv mit Tooltip „Geschätzt“. Endet die Messung (Freund lange nicht gesehen), endet auch das Fenster beim letzten Stand (Datum im Tooltip).
- **Übergang ForgeDB → eigene Werte:** Abgleich 20.12.2026 (alle Sicherungen 18.–20.12. zusammen): Bei **128 von 140** Freunden kam der ForgeDB-Stand genau so auch im Spiel vor, die übrigen 12 wurden um den Zeitpunkt nicht gesehen. Es gibt also keinen Versatz der Punkte. Die ForgeDB-Zeit `upd` (19.12., 06:14 UTC) liegt aber 20–40 min **nach** dem echten Stand (Spiel zeigte ihn zwischen 06:34 und 06:54 Ortszeit = 05:34–05:54 UTC), das sind < 0,5 % der 7 Tage und wird nicht korrigiert. ForgeDB-Anker zählen nur vor dem ersten eigenen Wert eines Spielers (der Anker `upd` selbst fällt damit für fast alle weg). Liegt der Beginn des Fensters nach dem ersten eigenen Wert, gehen nur noch eigene Werte ein: für die meisten Freunde ab **25./26.12.2026** (eigene Zeilen seit 18.12. abends), bis dahin sind alle Werte „Geschätzt“ (6 Tage zwischen den Ankern −7 T und −1 T).
- **Neue Freunde** ohne ForgeDB: „–“, bis 7 Tage eigene Werte vorliegen. Entfernte und offene Anfragen werden nicht mitgeschrieben (`SyncScores`).
- **Zeitzonen:** Alles rechnet in Millisekunden (UTC); der Tag in `scores.date` ist nur der Schlüssel (Ortszeit). Sommerzeit verschiebt nichts.
- **Größe:** ca. 110 Zeilen pro Tag (Freunde + eigene Stadt) ≈ 40.000 Zeilen bzw. wenige MB im Jahr. Nicht ausgedünnt (die Verlaufsdatenbank ist bewusst ungekürzt, `tracking.md`). Erst bei spürbarer Größe ausdünnen, dann nie die letzten 31 Tage.
- **Offen (nur im Spiel prüfbar):** nach dem Neuladen `scoreAt` in `FriendsCompass` gesetzt und `scores.time` = Zeit der Punkte (nicht der Annahme einer Anfrage); kursive Zellen bis ca. 26.12.2026, danach normal; Stichprobe einer 7-T-Zahl gegen ForgeDB (`d7`) ab 26.12., ohne erneuten Import.
- **Spalte Seit / Punkte-Änderung mit 4 Stufen** (20.12.2026, Wunsch des Nutzers): ⇄ schaltet Seit → 3 T → 7 T → 30 T → Seit (`FriendsCompass.Points.Next`, Speicher `FriendsCompassDateCol`: `since`/`pts3`/`pts`/`pts30`, das alte `pts` = 7 T). Texte und Sortierung folgen dem Zeitraum. Der Kopf von 👥 zeigt immer 7 T. Bestätigt im Spiel: neu angenommene Freunde bekommen ihren Verlauf (z. B. 7 T) sofort, auch live.

## Punkteverlauf je Freund (20.12.2026)

Wunsch des Nutzers (vorher im 👥 der Investitionen-Box): **Klick auf eine Freundeszeile** klappt darunter eine Zeile mit drei Kurven auf, 3 · 7 · 30 Tage nebeneinander (`FriendsCompass.ShowDetail`, `Points.Series`), rechts neben jeder Kurve der Zuwachs und das Prozent (grün/rot). Erneuter Klick schließt, immer nur ein Freund offen, bleibt beim Neuzeichnen der Box offen. Kurve über `InvestDepth.Plot` mit `data-linear` (gerade zwischen bekannten Werten statt Treppe); vor dem ersten eigenen Wert des Spielers nur ForgeDB-Stützpunkte → gestrichelt, „≈“ und Datum im Tooltip. Klicks auf Link, Kategorie-Chip und Richtung öffnen nichts. Höhe 64 px, passt in 633 × 294. **Live-Test offen.**

## Prozent, kompakte Spalten, Blaupausen (21.12.2026)

Wunsch des Nutzers: Aktivität standardmäßig in Prozent, Punkte auf Wunsch.

- **Spalte Punkte-Änderung:** ⇄ schaltet 3 T % (Standard) → 7 T % → 3 T Punkte → 7 T Punkte → Seit (`Points.Cycle`, Speicher `FriendsCompassDateCol`: `pct3`/`pct7`/`pts3`/`pts`/`since`; unbekannt oder altes `pts30` = `pct3`). Prozent = Zuwachs / Stand zu Beginn, ohne „%“-Zeichen (steht im Kopf), unter 10 mit einer Nachkommastelle. Tooltip zeigt Punkte und Prozent. 30 T nur noch in den Kurven der Detailzeile.
- **Σ, %, Gewinn kompakt** in K-Schreibweise wie die Punkte (`FriendsCompass.ShortNumber`). Der laufende Gewinn (⧗, „Pending Profits“) steht nicht mehr in der Zelle, nur noch im Tooltip; Sortierung „Gewinn“ nur nach verbuchtem.
- **Drei BP-Spalten** rechts vom Gewinn (`ProfitTracker.BP`, berechnet in `LoadDone` aus allen Buchungen): **BP braun** = Bronze, **BP gold** = Gold (Buchung auf Gold-Stufe, `g`), **◆** = beides aus den Spezial-LGs („Bronze·Gold“). Nur verbuchte BP mit Zahl (`bp`, mit Bonus); Buchungen ohne Zahl (vor 19.12.2026, Endplatz unbekannt) → „≥“, nie geschätzt. Klick auf ◆ im Kopf öffnet **dieselbe Auswahl** wie ◆ in den Investitionen (`Investment.ToggleSpecialList($button)`, schwebend), Entscheidung des Nutzers: keine eigene Liste. **Live-Test offen:** Breite in 633 × 294.
- **Kopf kurz** (21.12.2026, Wunsch des Nutzers: „Namen sonst nicht lesbar“): Kopf der Änderungsspalte nur „3T“/„7T“, ob Prozent oder Punkte, sieht man an den Werten (Prozent mit Nachkommastelle, Punkte mit K); Tooltip des Kopfs nennt es. „Seit“ heißt „ab“, ⇄ ohne Abstand. Σ, % und Gewinn ohne zusätzlichen Abstand links. ◆ bleibt **eine** Spalte „Bronze·Gold“ (Nutzer: „eine Spalte reicht“).
- **◆ neben der Suche** (21.12.2026, Wunsch des Nutzers): Auswahl der Spezial-LGs (◆) und Schalter **Br/Au** stehen rechts neben der Suche (`.fc-bp-switch`); die Spalte ◆ zeigt nur Bronze **oder** Gold der Spezial-LGs (`ProfitTracker.PrioKind`, Speicher `CompassPrioBP`), Klick auf ihren Kopf sortiert nur noch. Σ in ganzen K („12K“), genauer Wert im Tooltip.
- **BP ohne „≥“, wo nachrechenbar** (21.12.2026): ältere Buchungen aus Endplatz und gesehenen BP desselben Platzes (→ `dev/docs/profittracker.md`, „BP nachgerechnet“); „≥“ nur noch ohne Endplatz oder bei Stufen in einer Lücke.
- **Zwei ◆-Spalten statt Schalter Br/Au** (21.12.2026, Wunsch des Nutzers): ◆ links Bronze, rechts Gold der Spezial-LGs; neben der Suche bleibt nur die Auswahl ◆. Alle BP-Zahlen in der Farbe ihrer Art (braun/gold), ◆-Köpfe blau mit Strich in der Farbe der Art. Jede der vier BP-Spalten im Zahnrad einzeln ausblendbar (`bpBronze`, `bpGold`, `bpSpecBronze`, `bpSpecGold` in `FriendsCompassSettings`, `ProfitTracker.BPCols`). Speicher `CompassPrioBP` entfällt. Platz: Punkte, Inv, Gewinn und BP mit 2 px statt 4 px Abstand, der Name bekommt den Rest. Strich unter den ◆-Köpfen als `::after` (ein `box-shadow` überschrieb den Schatten der Upstream-Köpfe → grauer Kasten); BP-Spalten mittig; „Akt.“ direkt am Namen (Abstand 1 px).
- **◉ rechts neben der Suche** (21.12.2026, Wunsch des Nutzers): blendet die Punkte je Spielseite (`#fc-compass`) ein und aus wie ◉ in den Investitionen, **Standard aus**, Speicher `FriendsCompassDots`; ausgeschaltet wird der Block gar nicht gebaut. Filter-Auswahl und Suche halb so breit (je 46 px statt 88/68), damit ◉ in die Leiste passt. **Live-Test offen:** Breite in 633 × 294.
