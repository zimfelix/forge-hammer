# autofold

## Automatisches Auf- und Zuklappen

Fork: klappt Investitionen (`getContributions`) und LG-Rechner (`getConstruction`) auf und nach dem Verlassen zu, je Box im Zahnrad abschaltbar (Speicher `AutoFold`, Standard an). Das Schließen eines Spielfensters meldet der Server nicht. `Stack` bildet deshalb die offenen Fenster nach (Rathausliste, Liste eines Spielers, LG): ein Klick neben das Fenster oder Escape schließt das oberste, Anfragen anderer Spielbereiche (`Elsewhere`) alle. Beim Öffnen eines LGs fragt das Spiel die Listen dahinter innerhalb von ca. 0,3 s neu ab, das korrigiert den Stapel. Trifft so eine Abfrage erst nach dem Schließen ein (`Closed`, bis `LateRefresh`), zählt sie nicht als neues Öffnen. Maße je Fenster (`Window`) und Ablauf aus echten Klicks vom 18.12.2026 (Fenster 1470 × 923); die Rathausliste ist niedriger (± 240 px), für Spielerliste und LG ist die Höhe nur geschätzt.

**Ereignisliste** (19.12.2026, Wunsch des Nutzers: dort schaut er nach fertigen LGs): `OtherPlayerService.getEventsPaginated` zählt wie die Rathausliste (`town`, anderer Reiter desselben Fensters, gleiche Maße angenommen). Die Box klappt auf, schließen klappt sie zu und gilt als Rathaus verlassen. Weil dabei keine neue LG-Liste kommt, wird eine zugeklappte Box neu aufgebaut (`BuildBox`), damit „Neu“ wie beim Öffnen der LG-Liste startet.


**LG-Rechner sofort** (20.12.2026, Wunsch des Nutzers): klappt mit der Antwort `getConstruction` im nächsten Tick auf (vorher 150 ms und nur, solange `gb` im Stapel war). LG nur kurz öffnen und gleich wegklicken lädt den Rechner trotzdem; er bleibt dann offen, bis eine Anfrage aus `Elsewhere` oder das Schließen des letzten Fensters ihn zuklappt.
