# autofold

## Automatisches Auf- und Zuklappen

Fork: klappt Investitionen (`getContributions`) und LG-Rechner (`getConstruction`) auf und nach dem Verlassen zu, je Box im Zahnrad abschaltbar (Speicher `AutoFold`, Standard an). Das Schließen eines Spielfensters meldet der Server nicht. `Stack` bildet deshalb die offenen Fenster nach (Rathausliste, Liste eines Spielers, LG): ein Klick neben das Fenster oder Escape schließt das oberste, Anfragen anderer Spielbereiche (`Elsewhere`) alle. Beim Öffnen eines LGs fragt das Spiel die Listen dahinter innerhalb von ca. 0,3 s neu ab, das korrigiert den Stapel. Trifft so eine Abfrage erst nach dem Schließen ein (`Closed`, bis `LateRefresh`), zählt sie nicht als neues Öffnen. Maße je Fenster (`Window`) und Ablauf aus echten Klicks vom 18.12.2026 (Fenster 1470 × 923); die Rathausliste ist niedriger (± 240 px), für Spielerliste und LG ist die Höhe nur geschätzt.

**Ereignisliste** (19.12.2026, Wunsch des Nutzers: dort schaut er nach fertigen LGs): `OtherPlayerService.getEventsPaginated` zählt wie die Rathausliste (`town`, anderer Reiter desselben Fensters, gleiche Maße angenommen). Die Box klappt auf, schließen klappt sie zu und gilt als Rathaus verlassen. Weil dabei keine neue LG-Liste kommt, wird eine zugeklappte Box neu aufgebaut (`BuildBox`), damit „Neu“ wie beim Öffnen der LG-Liste startet.


**LG-Rechner sofort** (20.12.2026, Wunsch des Nutzers): klappt mit der Antwort `getConstruction` im nächsten Tick auf (vorher 150 ms und nur, solange `gb` im Stapel war). LG nur kurz öffnen und gleich wegklicken lädt den Rechner trotzdem; er bleibt dann offen, bis eine Anfrage aus `Elsewhere` oder das Schließen des letzten Fensters ihn zuklappt.

**Spielerliste auch außerhalb des Rathauses** (20.12.2026, Wunsch des Nutzers): Öffnet der Nutzer die LG-Liste eines **Freundes, Gildenmitglieds oder Nachbarn** (Nachbarn seit Probe 20.12.2026, Wunsch des Nutzers) (`getOtherPlayerOverview`, `AutoFold.IsMate`: Angabe des Spiels, sonst Freunde-Kompass ohne Entfernte/Offene) irgendwo im Spiel (Spielfeld, Freundesleiste), klappt die Investitionen-Box auf, 👥 folgt (`OpenGBs.Follow`). Sie bleibt offen, solange `town` oder `player` im Stapel ist; Liste schließen (Klick daneben, Escape, anderer Spielbereich) klappt sie zu. Fremde klappen nichts auf. **Live-Test offen**, ebenso die Raus-Erkennung (Konsolen-Probe `FHFold`, nur im Scratchpad, nicht im Repo).

**Probe 20.12.2026 (Fenster 915 × 711):** Rathaus, Escape und Klick in die Freundesleiste (schließt die Liste, öffnet den nächsten Spieler) wirken richtig. Eine Box, die schon vor der Liste offen war, blieb nach dem Schließen offen (Autofold klappte nur selbst Geöffnetes zu): jetzt zählt eine offene Box beim Öffnen einer Liste als automatisch geöffnet und klappt mit ihr zu.

**LG-Rechner mit der Spielerliste** (20.12.2026, Wunsch des Nutzers): Die LG-Liste eines Freundes, Gildenmitglieds oder Nachbarn klappt auch den LG-Rechner auf (wegen der Zahlen der offenen LGs unten links, `OpenGBs.Sign`); er zeigt dabei das zuletzt geöffnete LG. Wurde seit dem Start noch kein LG geöffnet (`FH.Main.CurrentGB` leer), bleibt er zu. Er klappt wie bisher mit dem letzten Fenster wieder zu.
