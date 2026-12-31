# friendscompass

Freunde-Kompass (`js/web/friendscompass/`): Freundesliste, Kategorien, offene Anfragen, Aktivität, Verlauf, Gewinn und BP je Freund. „(N, Datum)“ = Entscheidung oder Wunsch des Nutzers. Verlauf steht in `git log`.

## Layout

- **Maßgeblich 633 × 294 px** (Fenster des Nutzers): Kopf in einer Zeile, Gilde stark gekürzt (voller Name im Tooltip), der Spielername ist fest auf 80 px gekürzt (N, 30.12.: etwa halb so breit wie davor, der Platz gehört den Zahlen; voller Name im Tooltip), schmaler fallen unwichtige Spalten weg (`@container`). Punkte, Inv, Gewinn und BP mit 2 px Abstand, „Arc“ direkt am Namen (1 px).
- **Leiste:** Filter-Auswahl und Suche je 46 px; rechts daneben die Auswahl der Spezial-LGs ◆ (**dieselbe** wie in den Investitionen, `Investment.ToggleSpecialList($button)`, schwebend; N: keine eigene Liste) und ◉ (Punkte je Spielseite `#fc-compass` wie ◉ in den Investitionen, **Standard aus**, `FriendsCompassDots`; aus = Block gar nicht gebaut).
- **Zahlen kompakt** in K-Schreibweise wie die Punkte (`FriendsCompass.ShortNumber`); Σ in ganzen K („12K“), genauer Wert im Tooltip. Fertige und laufende Investments sehen gleich aus (grau).
- **Einheiten der Punkte** (N, 21.12., Punkte und Punkte-Änderung, `UnitHtml`): K grau, M und B heller; Zahl und Buchstabe immer in derselben Farbe (kein Gold, kein Fett). Blass heißt nur noch K; Geschätztes ist deshalb nur kursiv.
- **Gewinn:** nur verbuchter in der Zelle, Sortierung „Gewinn“ nur nach verbuchtem. Σ zählt laufende FP mit, % und Gewinn nur fertige.
- **Spalte ⧗** (N, 21.12.: „was aktuell drin ist“, entscheidet, ob ein Snipe-Freund seinen Platz wert ist): Gewinn der laufenden **sicheren** Invests (steht fest, `openProfit`), etwas blasser; Zahl und FP aller laufenden, auch unsicherer, im Tooltip. Sortierbar (`run`).
- **Köpfe kurz** (N, 21.12.: „Namen sonst nicht lesbar“): Änderungsspalte nur „3T“/„7T“ (Prozent erkennt man an der Nachkommastelle, Punkte am K; Tooltip des Kopfs nennt es), „Seit“ heißt „ab“, ⇄ ohne Abstand.

- **Spalte „Arc“** (N, 21.12., statt Activity, die fast überall ● zeigte; `Arcs`, `BuildArcCell`): Stufe der Arche aus `othergbs`, gold ab Stufe 100, „–“ = Liste gesehen, keine Arche, „?“ = Liste nie geöffnet; Datum im Tooltip. Weniger aktive behalten ihr farbiges „!“, die Aktivität steht im Tooltip. Neu gezeichnet nur, wenn sich die Arche ändert (`OpenGBs.Save`).
- **Spalte ⛔ rechts der Kategorie** (N, 31.12.; Modul `nosnipe`, → `investment.md`): Spieler will nicht gesnipt werden, Klick setzt oder löscht (hakt in den Investitionen auch dessen Änderungen ab), auch bei Anfragen und Entfernten. Kein Snipe-Vorschlag „S?“ für Markierte. Die Gilde ist dafür von 46 auf 36 px gekürzt (N).
- **Spalte „T“ links von Punkte** (N, 30.12.; `Age`): farbige Zahl 0 / 7 / 30 = Freund seit mindestens so vielen Tagen (N, 30.12.: Untergrenzen, ohne „<“, alle im selben Stil mit weißer Schrift). Zählt ab der Annahme (Verlauf in Tracking-DB und Log, `FriendsCompassOrigin.acc`), nicht ab der Anfrage; ältere Freunde ab Beginn der Aufzeichnung (17.12.), weil auch ihre Investments erst seitdem bekannt sind. **Sortieren nach 🏰, Σ, %, Gewinn, ⧗ und BP bleibt innerhalb der Gruppen** (`Cols`), längste zuerst in beiden Richtungen, Linie dazwischen. Filter: Klick auf die Zahl oder Zeile im Trichter-Menü, mehrere möglich, nur im Speicher.
- **Filter „Check“** (N, 31.12., ersetzt „schwacher Zuwachs“; `Check.Judge`, Grenzen `Check.Days`/`FP`/`BP`, Test `dev/test-check.js`): Kandidaten zum Entfernen = Snipe-Freunde **ohne Goldarche** (sie schützt immer, N), seit mindestens 7 Tagen Freund, pro Woche **unter 500 FP** Gewinn (verbucht + sichere laufende) **und unter 20 BP** (Bronze + Gold), schwächste FP pro Woche zuerst. Jüngere nur als Anzahl darunter, mit unbekannter Arche **nie in der Liste**, nur mit Namen. „+n“ hinter 🏰 = laufende. BP kann bei Buchungen ohne genaue Zahl zu niedrig sein („≥“ im Tooltip der Zelle). Grenzen gesetzt, nicht hergeleitet: Die erste Fassung (Summe ≤ 0 und unter 10 BP pro Woche, mindestens 5 fertige) traf am 31.12. niemanden, diese 5 von 92 Snipe-Freunden. Zuwachs fiel weg, weil er späteren Gewinn kaum voraussagt (`datascience.md`, Kapitel 9). Entfernen macht der Nutzer im Spiel.
- **Weitere Filter** (Trichter zwischen ◉ und ◆; N, 21.12.; `Adv`): schwebendes Menü, je Wert (Punkte, Zuwachs 7/30 T, BP, ◆ BP, Gewinn, Arche) die untersten 10 / 25 / 50 % oder eine eigene Zahl; derselbe Knopf noch einmal = aus. Mehrere gelten zusammen (UND), zusätzlich zu Kategorie und Suche; Sortieren per Spaltenkopf bleibt.
  - **Ränge fest bis zum Neuladen des Spiels** (N: sonst rücken beim Entfernen andere in die unteren 25 % nach), je Wert beim ersten Gebrauch genommen und erst, wenn seine Daten geladen sind. Nichts davon wird gespeichert.
  - Zuwachs nur innerhalb der Größengruppe, wie im Vergleich. Gleiche Werte haben denselben Rang (viele mit 0 BP erscheinen alle). Ohne Wert (z. B. Arche unbekannt) nie in der Liste, nur gezählt.
  - Solange aktiv, stehen statt 👑, Gildenrang und Gilde der Rang in % (Mittel der Filter, einzeln im Tooltip), niedrigste zuerst. Nicht bei „Anfragen“ und „Entfernt“.

## BP-Spalten

Vier Spalten rechts vom Gewinn (`ProfitTracker.BPCols`, `BPCells`, Summen `ProfitTracker.BP` aus `LoadDone`): **BP braun** = Bronze, **BP gold** = Gold (Buchung auf Gold-Stufe, `g`), **◆ Bronze** und **◆ Gold** = nur Spezial-LGs (N, 21.12.: zwei Spalten statt Schalter). Zahlen in der Farbe ihrer Art, ◆-Köpfe blau mit Strich in der Farbe der Art (`::after`; ein `box-shadow` überschrieb den Schatten der Upstream-Köpfe), Spalten mittig. Jede einzeln im Zahnrad ausblendbar (`bpBronze`, `bpGold`, `bpSpecBronze`, `bpSpecGold` in `FriendsCompassSettings`); eine ausgeblendete sortiert nicht. Klick auf den Kopf sortiert.

**Laden:** `ProfitTracker.LoadDone` braucht die Tracking-Datenbank (`Tracking.Init`, 5 s nach Start); ist der Kompass vorher offen (Box-Layout), lädt `Tracking.Init` die BP nach und zeichnet einmal neu.

**Werte** (Rechnung → `profittracker.md`, „Blaupausen“): gespeicherte `bp`, ältere Buchungen aus Endplatz nachgerechnet, wo das nicht exakt geht die sichere Untergrenze. **Die Zelle zeigt nur die Zahl, ohne „≥“** (N, 21.12.: der Kompass soll Freunde nur nach BP ordnen); „≥“ und die Zahl ungenauer Buchungen stehen im Tooltip.

## Kategorien, Anfragen, Kapazität (gesicherte Fakten, Welt de1)

- **Richtung:** Das Spiel markiert erhaltene Anfragen mit `incoming: true`, auch nach der Annahme (bestätigt). Bestätigte Freunde ohne die Markierung haben eine eigene Anfrage angenommen (→). Ein fehlendes Ereignis beweist nichts. `FriendsCompassOrigin` liefert nur das Datum der Annahme und ergänzt unbestätigte Einträge. Wartende erhaltene Anfragen werden nicht angezeigt und nicht gezählt.
- **Offene Anfragen** haben `isInvitedFriend: true`, echte Freunde `accepted: true`. `getAwaitingFriendRequestCount` zählt wartende erhaltene Anfragen.
- **Kapazitätszeile** `→28 · ←4 · ⧗46 · Σ78/140` (N, 21.12.: nur durch Punkte getrennt, ohne „= Summe gesendet“, damit sie in eine Zeile passt; die Summe steht im Tooltip): **Nur Σ 140/140 zählt**, gesendet oder erhalten ist egal, **keine eigene Sendegrenze** (bestätigt 20.12.; 140 als Maximum vom InnoGames-Support bestätigt). Pfeile und ⧗ bleiben als Info. Die Zeile bleibt immer in normaler Farbe, auch voll oder über 140 (N).
- **„Dieser Spieler kann keine weiteren Freunde haben“** liegt am Empfänger.
- **Gilden:** Rang und Rollen nur aus im Spiel geöffneten Fenstern (`FriendsCompassGuilds`). Krone nur in den Top 20 (`crownTopOnly`).
- Im Spiel bestätigt, ohne Neustart: Annahme der eigenen Anfrage (⧗ −1, → +1), neue Anfrage sofort mit Name, Punkten und Gilde, Zurückziehen, erhaltene Anfrage annehmen (←), neue Freunde bekommen ihren Verlauf sofort.

## Punkte-Änderung

- **Spalte** ⇄ schaltet 3 T % (Standard) → 7 T % → 3 T Punkte → 7 T Punkte → Seit (`Points.Cycle`, Speicher `FriendsCompassDateCol`: `pct3`/`pct7`/`pts3`/`pts`/`since`; unbekannt oder altes `pts30` = `pct3`). Prozent = Zuwachs / Stand zu Beginn, ohne „%“-Zeichen, unter 10 mit einer Nachkommastelle; Tooltip zeigt Punkte und Prozent, voller Wert und Stand. Sortierung folgt dem Zeitraum. In der Liste „Entfernt“ immer das Datum.
- **Startwert einmalig aus ForgeDB** (Ausnahme in `AGENTS.md`, nur Welt **de1**): Der Agent liest per Sitegeist auf `foestats.com/de/de1/players/` die Suche je Freund (Schnittstelle `api.forge-db.com/api/datatables/players/de/de1`, Zuordnung über die **Spieler-ID**) und schreibt `js/web/friendscompass/data/forgedb-start.json` (`players[id]`: `points`, `d1`, `d7`, `d30`, `battles`, `b1`, `upd`, `inactive`). In `.git/info/exclude`, **nie committen**.
- **Danach passiv** (Rechnung `FriendsCompass.Points`):

```
Spielerlisten (Freundesliste, Social-Bar, jede andere Liste)
  → FriendsCompass.UpdateFromList: score + scoreAt (Zeit, zu der das Spiel den Wert schickte)
  → PlayerTrace.SeeScore: sc + scl          → Points.Seen(p) = der neuere
  → Tracking.SyncScores (1 s nach jeder Freundesliste oder neuen Anfrage, sonst alle 5 min): scores[player+Tag] = { score, time }
       (eine Zeile je Spieler und Tag: erster und letzter Stand des Tages, je mit echter Uhrzeit)
  → Points.Known: scores + aktueller Stand + ForgeDB-Anker NUR vor dem ersten eigenen Wert
  → Points.At(t − n Tage): gerade zwischen den Nachbarwerten; > 2 Tage auseinander → kursiv, „Geschätzt“
  → Änderung = letzter Wert − Wert n Tage davor (rollierend, Summe, sinkend → rot); reicht der Verlauf nicht so weit: seit dem ersten Stand
```

- **Zeitstempel:** `scoreAt` nur, wenn das Spiel die Punkte wirklich schickt (`lastSeen` bewegt sich auch ohne neue Punkte, das verteilte den Zuwachs falsch). Punkte aus `FH.Players.Dict` bekommen die Zeit aus `PlayerTrace` (`scl`) oder `scoreAt: 0` (= unbekannt, nicht gespeichert). Eigene Punkte: `selfScoreAt`.
- **Eingang:** Die Freundesliste kommt bei offenem Spiel etwa alle 2 h (auch nachts), dazu Teillisten und `PlayerTrace`. Ohne offenes Spiel kommt nichts; es wird nichts abgefragt. Eine Zeile je Tag reicht (Fehler höchstens der Zuwachs eines Tages). **Lücken** erzeugen keinen falschen Zuwachs, nur die Verteilung ist gerade geschätzt. Endet die Messung, endet das Fenster beim letzten Stand (Datum im Tooltip).
- **ForgeDB → eigene Werte:** bei 128 von 140 Freunden kam der ForgeDB-Stand genau so im Spiel vor (kein Versatz); `upd` liegt 20–40 min nach dem echten Stand, nicht korrigiert. Ab ca. **25./26.12.2026** rechnen die meisten Freunde nur noch mit eigenen Werten, bis dahin „Geschätzt“. **Zu prüfen ab 26.12.:** kursive Zellen verschwinden; Stichprobe einer 7-T-Zahl gegen ForgeDB `d7`, ohne erneuten Import.
- **Neue Freunde** ohne ForgeDB (N, 21.12.): Die Änderung zählt ab dem ersten gespeicherten Stand, sobald ein zweiter mit neuerer Zeit da ist (`Change().since`); gepunktet unterstrichen, Tooltip „Punkte seit …“, beim Sortieren am Ende, weil kürzer als der Zeitraum. „–“ nur bei einem einzigen Stand. Im Vergleich (`Growth`) und in den Filtern zählen sie erst mit vollem Zeitraum. Kein ForgeDB-Abruf für neue Freunde. Bei sehr vielen Punkten steht in Prozent lange „0.0“ (1,2M von 15B = 0,008 %), sichtbar in Punkten (⇄). **Offene Anfragen** werden ab dem Absenden mitgeschrieben (N, 21.12.; das Spiel schickt ihre Punkte in der Freundesliste mit), Entfernte nicht. Alles rechnet in UTC-Millisekunden, `scores.date` ist nur der Schlüssel (Ortszeit). Ca. 110 Zeilen pro Tag, nicht ausgedünnt (`tracking.md`); erst bei spürbarer Größe, dann nie die letzten 31 Tage.

## Punkteverlauf je Freund

**Klick auf eine Freundeszeile** klappt darunter drei Kurven auf, 3 · 7 · 30 Tage (`FriendsCompass.ShowDetail`, `Points.Series`), rechts je Prozent (grün/rot; Zuwachs in Punkten im Tooltip). Erneuter Klick schließt, immer nur ein Freund offen, bleibt beim Neuzeichnen offen. Kurve über `InvestDepth.Plot` mit `data-linear` (gerade zwischen bekannten Werten statt Treppe, sonst erschien der Zuwachs zwischen zwei ForgeDB-Stützpunkten als Sprung); vor dem ersten eigenen Wert gestrichelt (`data-dash`, `data-real`), „≈“ und Datum im Tooltip. Klicks auf Link, Kategorie-Chip und Richtung öffnen nichts. Höhe 84 px (N, 21.12.: mehr Luft).

**Neue Freunde** (N, 21.12.): 3 Tage laufen sofort live ab dem ersten Stand (Kurve und Prozent, unter 0,05 % mit zwei Nachkommastellen), statt Median und Rang steht „⧗“, bis 3 volle Tage bekannt sind. 7 und 30 Tage zeigen nur „⧗ … ab <Datum>“, bis der Verlauf so weit reicht.

**Vergleich** (N, 21.12.: „Sind 6,1 % gut?“; `Points.Compare`): Rechts drei gleich große fette Zahlen (N, 21.12.): eigener Prozentwert, orange der Median gleich großer Freunde, unter dem Strich der Rang `n / Gruppe` (1 = stärkster). Orange Linie im Graf (`data-ref`) = Stand bei Median-Zuwachs. „Punkte n T“ steht nur noch im Tooltip. **Drei feste Gruppen** nach heutigen Punkten (`Groups`: unter 100M, bis 1B, ab 1B; Zustimmung N), weil der Zuwachs mit der Größe abflacht (117 Freunde, 30 Tage, Median 23 / 10 / 7 %; über 1B kein weiterer Abfall). Median statt Durchschnitt, einzelne Freunde mit +100 % verzerren. Unter 5 Freunden kein Vergleich.
