# Ideen / Später

Nicht umgesetzt, erst auf Auftrag. **Einzige Liste für Zukünftiges** (N, 21.12.2026): nur Offenes; Erledigtes und Verworfenes fliegt raus und steht in `git log`.

## Als Nächstes (N, 29.12.2026)

Grund: Auswahl statt Nachfassen → `datascience.md`, Kapitel 8. Vor dem Bau Umfang und Ort in der Oberfläche mit dem Nutzer klären.

- **Erstbetrag anzeigen:** beim Öffnen eines fremden LG den Betrag für die erste Einzahlung nennen: Grundbelohnung Platz 5 × 1,9, mindestens 10 FP, +1, wenn dieser Betrag schon jemand eingezahlt hat. Nie „sicher“ nennen (wer mehr zahlt, überholt trotzdem). Nur Anzeige, nie Upstream (hilft beim Snipen).
- **Freundesliste strenger ausmisten:** im Friends compass Kandidaten zum Entfernen zeigen. Vorschlag für die Grenzen, noch nicht bestätigt: seit 2 Wochen kaum gelevelt, oder mindestens 5 fertige Invests mit Summe ≤ 0. Unter 5 fertigen „zu wenig Daten“, laufende Invests dazu zeigen. Summe statt Trefferquote (ein Treffer bezahlt viele Zehner). Entfernen macht der Nutzer selbst im Spiel.

## Größere Vorhaben

- **README überarbeiten** (N, 21.12.2026): Bis dahin bleibt sie der Text von v1. Verworfener v2-Entwurf als Material: `dev/docs/readme-v2.md`. `DATA-SCIENCE.md` und `ENGINEERING.md` sind seit 27.12.2026 neu (kurz, bildlich); ihre Grafiken zeichnet `dev/doc-figures.py` aus festen Summen.
  - **Material: Erkenntnis fürs Early Game** (N, 21.12.2026): Am Anfang zählt vor allem, einen Vorsprung an FP aufzubauen, weil sich das Wachstum selbst verstärkt. Ab einem gewissen Punkt sind FP nicht mehr der Engpass, sondern Goldblaupausen. Deshalb sind gute Freunde (sehr aktiv, Goldarche, zum Zusammenschließen oder Snipen) die wichtigste Investition in späteres Wachstum. Dazu: wie man die Freundesliste auswertet und aktiv gute Freunde findet.
  - **Material: Long Term Progression** (N, 31.12.2026; Einschätzung des Nutzers, nicht an Daten geprüft), Fortsetzung der Early-Game-Erkenntnis:
    - Ab einem gewissen Level sind Goldblaupausen deutlich wertvoller als FP. Ab rund 150.000 FP wachsen die FP praktisch von allein weiter.
    - Ab da zählen nur noch die Goldblaupausen. Sie kommen im Grunde nur über Fördergruppen, nicht mehr übers Snipen; Snipen rückt in den Hintergrund.
    - Entscheidend wird: in wie vielen guten, aktiven Goldfördergruppen man ist, und eine möglichst aktive Gilde, die das intern löst. Ziel ist dann, Goldblaupausen zu farmen, kaum noch FP.
  - **Beleg dazu** (Sicherung 21.12., 09:14, FP in fremde LGs, `wealth.spOut`): bis Ende 19.12. 37.484 (+ mindestens 2.342 vor dem Trackerstart), allein am 20.12. +36.458. Ein Tag also fast so viel wie alle davor zusammen. „Parabolisch“ belegt das noch nicht (nur wenige Tage); brutto, wieder angelegte Rückflüsse zählen mit.
  - **Material: Story, auch für einen Tweet** (N, 21.12.2026): Die Überraschung des Projekts. Am Anfang schien Absicherung das Wichtigste, der größte Gewinn kam aber aus kleinen, unsicheren Einsätzen. Zugespitzt: überall 10 FP einzahlen und offline gehen brächte schon den Großteil.
    - **Zahlen** (370 fertige Investments, Sicherung 21.12., 09:14; vor Verwendung neu rechnen): unsicher bis 50 FP: 169 Stück, 997 FP Einsatz, +50.672 (+5.082 %). Sicher: 137 Stück, 31.410 FP, +21.474 (+68 %). Alle bis 10 FP: 621 FP, also 1,6 % des Einsatzes, aber 55 % des Gewinns.
    - **Grenzen:** 10 % der Investments bringen gut die Hälfte des Gewinns; wenige Tage; 805 Einsätze bis 10 FP laufen noch, ihr Ausgang ist offen. „Offline gehen“ ist nicht getestet: Die Daten stammen aus aktivem Spielen mit gezielt gewählten Freunden.
    - **Warum? Vermutungen des Nutzers, nicht belegt:** Viele Spieler haben heute so viele FP, dass sie große Stufen allein füllen und keine 1,9-Förderung brauchen. LGs bis Stufe 100 werden kaum noch gefördert, weil kaum jemand Kupferblaupausen braucht; Förderungen laufen langsamer, also füllen noch mehr Spieler selbst. So bleiben Plätze frei, die früher vergeben waren.
  - **Material: Datenregeln.** Vorschlag: "Passively reads the server responses the game receives anyway. No requests of its own, no automation." Das gilt auch fürs Live-Tracking der Punkte: keine eigenen API-Aufrufe. Ausnahmen offen nennen: Quest-Daten aus dem Fandom-Wiki (mitgeliefert, CC BY-SA 3.0); LG-Effekte aus der FoE-Bibel und Event-Vorschau von todofoe (nur lokal, nicht veröffentlicht); einmaliger Startimport der Punkte von ForgeDB (nur beim Nutzer). Nicht „legal“, „von InnoGames erlaubt“ oder „kein Vorteil“ behaupten. Käme je eine eigene Abfrage dazu, müsste sie genauso gekennzeichnet sein.
- **„Shipping ready“** (20.12.2026, ganz am Ende): fertige Version für andere. Offene Live-Tests abschließen, lokale Diagnose (`perfprobe`, `wsprobe`) bleibt draußen, Hotkeys-Box prüfen (war beim Öffnen verdeckt, ⌥↩ leicht abgeschnitten), neue Version mit Tag `fork-v<n>`.
- **Mehrere Spielwelten und Accounts** (19.12.2026): v1 ist offiziell nur für eine Welt und einen Account. Welten sind schon getrennt (`localStorage`, IndexedDB und Backup-Spiegel je Adresse der Welt), aber nie mit mehreren getestet. Echte Lücke: Zwei Accounts auf derselben Welt im selben Browser-Profil teilen sich `FH.Storage` (Freundesliste, Gewinne, Markierungen vermischen sich), nur die Datenbanken sind je Spieler getrennt. Vorgehen: erst eine zweite Welt testen, dann Speicher je Spieler trennen; vorhandene Daten müssen umziehen, also vorher Backup und Tests.
- **Aufräumen Phase 3: Module teilen** (21.12.2026): große Fork-Dateien nach Aufgaben in kleinere zerlegen (`friendscompass.js` 1.412, `investchart.js` 1.409, `investdepth.js` 1.190, `investview.js` 965 Zeilen), damit Agenten weniger lesen müssen. Kein sichtbarer Nutzen im Spiel, danach muss die ganze Box neu getestet werden. Wenn, dann eine Datei als Versuch. Phase 1 (Doku) und 2 (toter Code) sind erledigt; Tag/Woche und Einsatzgröße in `investchart` bleiben bewusst (N, 21.12.).
- **Data Science: Blaupausen-Kosten, Ausreißer, Freunde** (21.12.2026, eigener Chat): Künftig zählen Blaupausen (später Gold) mehr als FP; FP werden Mittel zum Zweck.
  - **Befund** (348 fertige, Stand 21.12.): unsicher 171 Invests, 4.128 FP, +47.797 Gewinn; sicher 124, 27.795 FP, +19.558. Top 10 % der Invests = 56 % des Gewinns. Rendite Mittel +6.527 %, Median +171 %. BP je 100 FP: 1–10 FP 132, 11–100 14, 101–500 2,5, > 500 1,2 (161 mit exaktem `bp`).
  - **Folge:** Treffer bei AFK-Freunden (klein, unsicher, +1.000 % und mehr) verzerren jede Summe und jeden Mittelwert. „Kosten je BP“ misst dann vor allem die Freundesauswahl, nicht das Investieren. Treffer **getrennt zeigen** (sicher/unsicher, Kompass-Kategorie), Median statt Mittelwert (N, 21.12.).
  - **Kennzahl-Ideen:** FP je BP (Bronze/Gold), BP je 100 FP nach Einsatzgröße oder Platz, Gesamtwert FP-Gewinn + BP × Kurs (Kurs festlegen, z. B. aus dem BP-Tausch), an BP gebundene FP.
  - Offen: Bindungsdauer (Einzahlzeitpunkt nur aus `investhistory` der Sicherungen rekonstruierbar, ≥, ab 18.12.), Gewinn je Tag als Freund, sobald die Freundschaften unterschiedlich lang sind. Vorgehen → `datascience.md`.

- **Friends compass: gute Freunde erkennen und finden** (N, 21.12.2026, zurückgestellt): Ziel ist ein Netzwerk aus sehr aktiven Freunden mit Goldarche. Zahlen aus der Sicherung vom 21.12., 09:14, 121 Freunde.
  - **Finden:** Filter **Candidates** = Nicht-Freunde mit Goldarche, deren LG-Liste offen war, derzeit 57 (auch Gilde und Nachbarn möglich). Der Zuwachs braucht dafür erst mitgeschriebene Punkte dieser Spieler. Nur passiv gelesene Daten, nie Upstream (hilft beim Snipen).

## Kleinere Ideen

- **Benennung der Kennzahlen** (19.12.2026): Σ Net, Spent, Net Invest … einheitlich benennen und mit Symbolen ordnen; Vorschlag steht noch aus.
