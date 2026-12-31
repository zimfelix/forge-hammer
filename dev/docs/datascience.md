# Data-Science-Projekt: Wie gut optimiere ich meine Freunde?

Leichtes Protokoll des Vorgehens (ab 21.12.2026), damit es am Ende als Fallbeispiel beschrieben werden kann. Nur Schritte, Überlegungen und Abwägungen; Zahlen sind Momentaufnahmen. Rohdaten und Analyse-Skripte bleiben lokal (Sicherungen, Scratchpad), nie im Repository.

## 1. Frage finden statt Grafik bauen

- **Ausgang:** Feld 3 der Auswertung (Fächer „Ertrag nach Einsatz“) sah immer gleich aus. Drei Runden Entwürfe (Zeitbalken, Zeitraum gegen davor, Raster; Rendite × Bindung, Gewinn je LG-Typ) wurden abgelehnt: „basically dieselben Darstellungen“.
- **Lehre:** Erst die Entscheidung klären, die eine Kennzahl unterstützen soll, dann die Form. Hier: *Welche Freunde lohnen ihren Platz (Σ 140)?*
- **Ziel verschiebt sich:** Künftig zählen Blaupausen (später Gold) mehr als FP; FP werden Mittel zum Zweck.

## 2. Daten verstehen

- **Quellen:** Gesamtsicherungen (ZIP) mit Tracking-DB (`bookings` = fertige Invests: `fp`, `rw`, `safe`, `est`, ab 20.12. exaktes `bp`) und Einstellungen (`ProfitTracker`, `FriendsCompass`-Kategorien).
- **Fallstricke:** `t` ist „zuletzt gesehen“, nicht Einzahlzeit; Einzahlzeit nur rekonstruierbar (Join über Spieler, LG, Stufe, ab 18.12.). Rekonstruierte Buchungen (`est`) haben keinen Status sicher/unsicher. Erfassung erst seit 16.12.: je Freund 0–10 Invests, also wenig Daten.

## 3. Befunde (348 fertige Invests, 21.12.)

- **Schwere Verteilung:** Top 10 % der Invests = 56 % des Gewinns; Rendite Mittel +6.527 %, Median +171 %. Mittelwerte sind hier wertlos.
- **Zwei Geschäfte in einem:** Treffer bei AFK-Freunden (unsicher) 1.000 FP → +43k; sichere 21.000 FP → +15k. Gemeinsam gemittelt verzerrt jede Kennzahl, auch „Kosten je BP“ (misst dann die Freundesauswahl).
- **Nach Kompass-Kategorie:** Snipe trägt fast alles (227 von 348 Invests). Gruppe unsicher: Median −72 %, Σ −1.163 – einziger klar negativer Bereich. 41 von 109 Snipe-Freunden brachten noch nichts; Top 5 Freunde = 44 % des Snipe-Gewinns.

## 4. Abwägungen

| Entscheidung | Gewählt | Verworfen, weil |
|---|---|---|
| Ausreißer (Treffer) | getrennt zeigen | still filtern versteckt die Hälfte des Gewinns |
| Lagemaß | Median, Quantile | Mittelwert kippt durch einzelne +1.000-%-Treffer |
| Form für Feld 3 | Balken je Tag + Trendlinie (→ Kapitel 6) | Pareto-Kurve (abstrakt), Box plot / Matrix / Treemap (nur Ist-Zustand), vier Kategorie-Linien (unübersichtlich) |
| Laufendes im Kompass | Spalte ⧗ = Gewinn der laufenden sicheren | laufende FP allein sagen nichts über Nutzen |
| „Return by stake“ | Mini-Balken 1–50 / > 50 FP in der Infobox von „Ausgang“ | eigenes Feld zeigte immer dasselbe; vier Bänder (erst gebaut) waren zu viel |
| Pareto-Kurve (gebaut 21.12.) | verworfen | N: „was soll das aussagen?“ – Anteilskurven sind abstrakt; gesucht ist eine XY-Darstellung je Freund |
| Negativer Gewinn (Boostgruppe) | Kurve darf über 100 % steigen und fallen, Summe ≤ 0 nur als Zahl | Anteile an einer negativen Summe sind sinnlos |

## 4b. Umsetzung (21.12.)

Feld 3 = Pareto je Kompass-Kategorie, Feld 4 = Ausgang mit vier Bändern. Erwartung aus der Sicherung: Snipe 109 Freunde, Top 20 % → ca. 82 % des Gewinns, 33 ohne Invest; Treffer 1–50 FP: 929 FP → +48,8k.

## 4c. Ziel geklärt (21.12., nach Pareto)

- **Ablauf:** Ziel → Entscheidung → Kennzahl → Datenlage → erst dann Darstellung. Pareto entstand ohne geklärte Entscheidung und sagte dem Nutzer nichts.
- **Kennzahl (N):** Ertrag je Freund und Tag, je Segment (Kompass-Kategorie, später Gilde). Steigt sie, wird die Freundesliste besser.
- **Austauschbare Kennzahl:** Darstellung fest, Wert wählbar: FP, Blaupausen, Gold-Blaupausen. Kein Umrechnungskurs nötig, weil beides getrennt erfasst wird.
- **Störvariable:** eigene Aktivität (wie viel man investiert). Deshalb zusätzlich Ertrag je eingesetztem FP betrachten.

## 5. Übertragbar auf andere Projekte

Segmentanalyse über eine Verteilung mit langem Schwanz (Kunden, Vertriebskanäle, Kampagnen): nach Segment trennen, Ausreißer als eigenes Segment statt löschen, Median/Quantile, Konzentration als Pareto-Kurve („x % der Kunden bringen y % des Umsatzes“), flacher Schwanz = Kandidaten zum Austauschen. Vorsicht bei kurzen Zeiträumen: erst normieren (z. B. Gewinn je Tag als Freund), wenn die Dauer streut.

## 6. Fallstudie: Liste von 140 Freunden – Fortschritt über Zeit (21.12.)

**Frage:** Wird meine Freundesliste (140 Plätze) besser? **Entscheidung dahinter:** wen tauschen, welche Art Freund (Snipe, Boostgruppe, Freund, Gilde) aufnehmen.

```
Pareto (Anteile)  →  Box plot · Portfolio-Matrix · Treemap  →  4 Kategorie-Linien  →  A–D Formen  →  1 Kennzahl über alle
"was sagt das?"      "nur Ist-Zustand"                         Median = 0, zu voll     Sparkline · Heatmap · Slope   Balken + Trend
```

| Schritt | Gewählt | Verworfen, weil |
|---|---|---|
| Zeitpunkt oder Verlauf | **Verlauf** (N: „Ich will die Entwicklung sehen“) | Momentaufnahmen (Box plot, BCG-Matrix, Treemap) zeigen nicht, ob Austauschen wirkt; BP haben erst 2 Tage, in einem Schnappschuss sinnlos |
| Lagemaß je Tag | **Ø je Freund** (Σ ÷ Freunde), Median nur im Tooltip | **Nullinflation:** an einem Tag bringen > 50 % der Freunde nichts (Boost 1–5 von 19, Gilde 0 von 28) → Median fast immer 0 |
| Segmente | **eine Kennzahl über alle Freunde**, Filter All / Snipe | vier Linien auf 150 px überlagern sich nahe 0; Unbekannt (1–3 Freunde) trägt keine Linie; Gilde (0 Invests) liegt flach |
| Nenner | **alle Freunde des Tages**, auch die ohne Ertrag | nur aktive Freunde zu zählen versteckt die toten Plätze – genau die soll man tauschen |
| Rate oder kumuliert | **Rate je Freund und Tag**, Trend gleitend 3 Tage | kumuliert steigt fast immer (misst die Zeit), dafür gibt es schon „Total profit“ |
| Form | **Balken je Tag (grün/rot um 0) + Trendlinie**, gestrichelt ohne Treffer | Linie allein = gleiche Form wie Feld 2 (Regel: jedes Feld eine andere Form); Lollipop ungewohnt |
| Wert | **Net Profit** (Belohnung − Einsatz) in FP, umschaltbar BP / Gold-BP | Prozente (Rendite) verzerren bei kleinen Einsätzen; BP und Gold kosten nichts, dort Net = Anzahl |

**Fallstricke, die im Tooltip abgefangen werden:** Liste verkleinern hebt den Wert je Freund ohne mehr Ertrag (Σ dazu zeigen, Liste ist fast immer voll); eigene Aktivität (an faulen Tagen fällt die Kurve) → „je eingesetztem FP“; Treffer lassen die Kurve springen → Trend ohne Treffer gestrichelt.

**Kurze Datenlage:** Kategorien erst ab 17.12., also 4 echte Tage. Für den Entwurf wurden 14 Tage **simuliert** (Bootstrap: jeder Freund zieht einen echten Tag eines Freundes derselben Kategorie), nur um zu sehen, wie die Form mit mehr Daten wirkt – nie im Code.

**Ergebnis (Sicherung 21.12.):** alle Freunde ≈ +150 FP und 4,4 BP je Freund und Tag, Snipe ≈ +200 FP; Boostgruppe als einzige Kategorie im Minus.

**Übertragbar:** Kundenstamm, Vertriebsgebiete, Abonnenten: Wert je Kopf und Tag über **alle** Köpfe (auch die inaktiven), Rate statt Summe, bei vielen Nullen Mittelwert + Anteil „hat etwas gebracht“ statt Median, Ausreißer als zweite Linie statt löschen, Segmente als Filter statt als viele Linien.

**Daten (nur lokal, nie committen):** `dev/mockups/data/friends-2026-12-21.json` – alle 218 Freunde des Kompass (138 aktuell, 80 entfernt): `id`, `name`, `category`, `guildMember`, `firstSeen`, `removed`, `finished` (`n`, `stake`, `net`, `hitNet`, `bp`, `gold`), `running`, `days` (je Datum dieselben Felder). Erzeugt aus der Sicherung `de1-full-2026-12-21-011928.zip`. Entwürfe: `dev/mockups/friends-prod.html` (Ist-Zustand), `friends-trend.html` (A–D), `friends-net.html` (gewählt).

## 7. Umsetzung im Spiel und letzte Wendungen (21.12.)

```
Entwurf Balken+Trend  →  im Spiel: Balken  →  N: „lieber durchgängige, geglättete Kurve wie Total profit“  →  Kurve je Freund, 24-h-Fenster, Punkt alle 2–4 h
```

| Wendung | Auslöser (N) | Lösung |
|---|---|---|
| Tagesbalken → geglättete Kurve | „Änderungen der Freundesliste sollen sichtbar werden“; Tage zu grob | Wert alle 2 h (bis 2 Tage), 4 h, ab 12 Tagen 12 h; je Punkt die letzten 24 h ÷ Freunde zu dem Zeitpunkt; nur die Linie zwischen echten Punkten gerundet |
| BP / Gold nur ab 20.12. | „BP sollte rekonstruierbar sein, es gibt den BP-Verlauf“ | exakt `bp`, sonst Belohnung des Platzes `bb`, sonst 3 je Investment – dieselbe Regel wie der BP-Verlauf; Gold = Buchungen auf Gold-Stufen |
| „0 GBP/d“, obwohl 29 GBP da sind | Rundung: ≈ 0,04 GBP je Freund und Tag wurde zu 0 | kleine Werte mit zwei gültigen Ziffern |
| Kompass zeigt Gold, Feld 0 | Kompass = laufende (sichere Untergrenze), Feld = fertige | bewusst **nur fertige** (N bestätigt): nur sie haben einen festen Zeitpunkt |
| Zahlen liefen über | „habe ich schon oft gesagt“ | Regel in `AGENTS.md`: unbegrenzt wachsende Zahlen kürzen (k/M), geteilte Felder immer |
| Feld 1 sah anders aus | neues Design setzte die eigene Zahnrad-Wahl zurück | Standard „FP“, Designwechsel behalten die eigene Wahl |
| Unklare Bedienung | „All/Snipe muss man raffen“, gestrichelte Linie unklar | All \| Snipe als Knöpfe, Einheit klickbar (FP → BP → GBP), Legende „┄ nur sicher“, Einheit ausgeschrieben „FP/Freund/T“ |

**Netto-Ergebnis:** eine Kennzahl über alle Freunde – Net Profit je Freund und Tag, live, umschaltbar FP / BP / GBP und Alle / Snipe. Erster Stand: ≈ +160 FP, ≈ 4 BP, ≈ 0,04 GBP je Freund und Tag.

**Lehren für den Bericht:** (1) Der Nutzer erkennt die richtige Form oft erst im echten Umfeld – Entwürfe in Originalgröße und mit echten Daten sparten mehrere Runden. (2) Momentaufnahmen beantworten keine Frage nach „besser werden“. (3) Seltene Ereignisse (Gold) brauchen Darstellung und Rundung, die kleine Raten zeigt. (4) Gespeicherte Nutzerwahl nie bei Designwechseln verwerfen.

## Screenshots (für den späteren Bericht)

Ablage lokal in `dev/mockups/screenshots/` (nicht committen). Vorhanden: `2026-12-21-compass-stats-friends.png` (**Endstand**: Friends compass Filter Snipe nach Profit sortiert + Tab Stats mit Feld 3 „Friends All | Snipe“, Kurve je Freund ≈ +202 FP/Freund/T), `2026-12-21-compass-stats-pareto.png` (Friends compass Snipe mit ⧗-Spalte + Tab Stats mit Pareto und Outcome, Stand vor dem neuen Feld 3). Jeweils als Klickpfad:

1. **Ausgangslage, vor der Umsetzung:** Menü „FP Investments“ → Box „Your FP Investments Summary“ → Tab **Stats** → Zeitraum „alle“ → das **dritte Feld von links** („Return by stake“, Bänder von links nach rechts). Ganzer Tab im Bild, damit man alle fünf Felder sieht.
2. **Gewinn je Freund:** Menü „Friends compass“ → oben Filter **Snipe** → Spaltenkopf **Profit** anklicken (größter Gewinn oben). Im Bild: die Spalten Σ, %, Profit und ⧗ der ersten ca. 10 Zeilen.
3. **Die „toten“ Freunde:** wie 2, aber Spaltenkopf **Profit** ein zweites Mal anklicken (kleinster oben): viele Zeilen mit leerem Profit und leerem ⧗.
4. **Nach der Umsetzung:** wie 1, drittes Feld (Balken + Trendlinie), Maus über den letzten Balken, damit der Tooltip sichtbar ist; einmal mit Kennzahl „Friends · All“ und einmal nach Klick darauf („Snipe“).
6. **Entwürfe der Fallstudie:** `dev/mockups/friends-prod.html`, `friends-trend.html`, `friends-net.html` in Brave öffnen, je ein Screenshot (zeigt den Weg vom Ist-Zustand zur Zeitreihe).
5. Optional, Iteration: die abgelehnten Entwürfe in Brave öffnen (`dev/mockups/stats-slot3.html`, `dev/mockups/fan-time.html`) und je einen Screenshot machen.

## 8. Wo lohnt sich aktives Investieren? (29.12.)

**Daten:** 38 Sicherungen (18. bis 29.12.), 580 unsichere und ca. 317 sichere fertige Invests, alles auf den Arche-Bonus von jetzt (78 %, Gold 0) umgerechnet. Unsicherheit: Bootstrap über **ganze Spieler** (mehrere LGs eines Spielers sind nicht unabhängig), Permutationstest ebenso, p × 45 (so viele Gruppen verglichen).

| Muster | Ø Net Profit | Beleg |
|---|---|---|
| ≤ 10 FP: Platz 1 beim ersten Sehen gegen Platz 3–5 | +425 gegen ca. +60 | stark (p × 45 = 0,01) |
| ≤ 10 FP: Snipe-Freunde gegen Rest | ca. +280 Unterschied | stark (0,02), Kategorie aber selbst vergeben |
| Snipe + Platz 1 | +490 (früh), +532 (spät) | Füllstand (< 10 % gegen > 75 %: 0,01) wirkt nur, weil man früh eher Platz 1 bekommt |
| > 50 FP, am Ende sicher | +329 [259; 409], 14 % Verlust | stark |
| > 50 FP, am Ende unsicher | −44 [−128; 55], 74 % Verlust, 40 von 42 Archen | mittel (0,12) |
| 6–10 FP gegen 1–5 FP | +180 | schwach (0,74) |
| ab Platz 6 | −3, 92 % Verlust | klar, aber winzig |

**Grenzen:** nur fertige Invests (ca. 1.190 unsichere laufen noch, schnelle LGs sind überrepräsentiert), 11 Tage, Beobachtung statt Experiment; „am Ende sicher“ steht erst hinterher fest. Der Ertrag je Invest war in der zweiten Hälfte meist niedriger.

### Der Startplatz entscheidet (31.12.)

Ø Net Profit je Startplatz: Platz 1 **+402**, 2 +169, 3 +55, 4 +16, 5 +12, 6 −2 FP. Start mit 11–50 FP und späterem Nachlegen: nur 34 % mit Gewinn. Der Startplatz sagt also mehr als das Nachfassen. Beobachtung, kein Beweis.

### Absichern, warten oder aufsteigen? (29.12., gleiche Daten)

- **Absichern gegen Warten, nur Fälle mit Gewinn nach dem Absichern** (19 beim ersten, 26 beim letzten passenden Schnappschuss, nichts nachgelegt): nicht entscheidbar. Vorteil Absichern Ø +735 [-411; 3061], ohne die zwei größten Ø -234, besser in 10 von 19 (16 von 26). Ein Fall mit ca. 18.000 FP trägt den Durchschnitt. Absichern ist dabei bestenfalls gerechnet.
- **Alle Fälle Platz 1-2, über 50 % voll** (n = 130): warten Ø +201, absichern Ø -1.936.
- **Belohnungen anderer Plätze** sind ableitbar: Platz 1 / 2 / 3 / 4 = Faktor 2 / 3 / 4 (n = 40 / 12 / 7), Platz 4 / 5 ca. 5 (n = 1).
- **Aufsteigen nur aus der Liste:** Endstand >= Stufe / (Platz + 1) wäre immer sicher, bringt aber bei 0 von 952 offenen LGs Gewinn. Bestenfalls-Rechnung: 190 Kandidaten, unbrauchbar, weil die FP der anderen fehlen (Median 89 % voll). Früher nachgelegt und aufgestiegen: 35 Fälle, Ø -102, 25 mit Verlust.
- **Folge:** Gewinn durch Aufsteigen ist erst nach dem Öffnen des LG berechenbar (`Rankings` hat FP und Belohnung jedes Platzes).

### Erkenntnis: Auswahl statt Nachfassen (N, 29.12.)

```
Früher: einzahlen → beobachten → nachfassen → hoffen
Jetzt:  richtiger Freund → richtiger Erstbetrag → liegen lassen → Liste ausmisten
```

- **Der Hauptgewinn kommt aus der Freundesauswahl**, nicht aus dem Nachfassen. Belege: Absichern und Aufsteigen oben im Schnitt negativ; Top 5 Freunde = 44 % des Snipe-Gewinns, 41 von 109 Snipe-Freunden noch ohne Ertrag (21.12.). Ausnahme: Absichern mit Gewinn danach ist nicht entscheidbar.
- **Erstbetrag statt Nachlegen:** einmal so viel einzahlen, dass Platz 5 auch gegen 1,9-Förderer hält: Grundbelohnung Platz 5 × 1,9, mindestens 10 FP; +1 nur, wenn der Förderer schon eingezahlt hat (Gleichstand: der Frühere bleibt vorn). Bei rund 90 % eigenem Arche-Bonus kommt der Einsatz auf Platz 5 etwa zurück (±1 FP), bei weniger Bonus nicht ganz. Kein Schutz gegen Spieler, die mehr als 1,9 zahlen. Gerechnet, noch nicht an Daten geprüft.
- **Wichtige LGs (Arche):** mehr FP nur als Kauf von Blaupausen rechnen. Über 50 FP auf am Ende unsicheren Plätzen Ø -44.
- **Zeit ist der Engpass:** Net Profit je Minute zählt mehr als die Rendite je LG.
- **Rendite ist nicht Net Profit:** sichere größere Plätze (sofort sicher und mit Gewinn) weiter mitnehmen, sie brachten einen großen Teil des Gewinns.
- **Vermutungen (N), nicht belegt:** Städte produzieren heute viel mehr FP als vor Jahren, Besitzer füllen ihre LGs deshalb öfter selbst, und kleine Einsätze halten ihren Platz. Ein FP-Vorsprung ist dadurch weniger wert, Blaupausen mehr.
- **Prüfen:** zwei Wochen ohne Nachfassen, Net Profit je Tag vergleichen, Freundesliste und Aktivität möglichst gleich.

## 9. Vom Messwert zur Entscheidung: halten, testen, tauschen (30.12.)

**Auslöser (N):** „Es kann doch nicht sein, dass da jetzt fünf verschiedene Optionen sind … Wir müssen erst mal das Ziel klar ausfindig machen.“ Ziel: die 140 Plätze mit Freunden füllen, die sich lohnen. Entscheidung: **Wen behalte ich, wen tausche ich aus?**

| Schritt | Befund | Folge |
|---|---|---|
| FP je Versuch als Kurve | 95-%-Bereiche zweier Zeiträume überlappen (117–289 gegen 144–392) | Kurve beantwortet „besser oder schlechter?“ nicht |
| Freunde nach FP je Versuch (nur ≤ 10 FP) | 76 von 133 „offen“; ein „schwacher“ hatte insgesamt +4.124 FP gebracht | verworfen, gesamter Gewinn zählt |
| Gewinn pro Woche ≥ 200 FP | vor 5 Tagen eingeteilt, danach Median 946 FP (halten, 52) gegen 31 FP (tauschen, 10) pro Woche | trennt, aber wenige Fälle und 12 Tage |
| N: Blaupausen und Aktivität nicht vernachlässigen | 2 von 9 „tauschen“ brachten 32 BP pro Woche (Median 16) | **ein** erfülltes Kriterium reicht, statt FP und BP umzurechnen |
| Maß für „macht viel“ | Punktezuwachs sagt späteren Gewinn kaum voraus (0,23), fertige LGs sich selbst (0,51), BP ebenso (0,50) | fertige LGs als Kriterium, aus, weil mit BP 0,9 korreliert |

**Übertragbar:** Segmente nach der Entscheidung benennen (halten / testen / tauschen), „zu wenig Daten“ als eigenes Segment, Regel mit Oder statt gewichteter Note, solange der Tauschwert der Ziele nicht feststeht, und die Prioritäten dem Nutzer lassen.
