# autofold

## Automatisches Auf- und Zuklappen

Fork: klappt Investitionen (`getContributions`) und LG-Rechner (`getConstruction`) auf und nach dem Verlassen zu, je Box im Zahnrad abschaltbar (Speicher `AutoFold`, Standard an). Das Schließen eines Spielfensters meldet der Server nicht. `Stack` bildet deshalb die offenen Fenster nach (Rathausliste, Liste eines Spielers, LG): ein Klick neben das Fenster oder Escape schließt das oberste, Anfragen anderer Spielbereiche (`Elsewhere`) alle. Beim Öffnen eines LGs fragt das Spiel die Listen dahinter innerhalb von ca. 0,3 s neu ab, das korrigiert den Stapel. Trifft so eine Abfrage erst nach dem Schließen ein (`Closed`, bis `LateRefresh`), zählt sie nicht als neues Öffnen. Maße je Fenster (`Window`) und Ablauf aus echten Klicks vom 18.12.2026 (Fenster 1470 × 923); die Rathausliste ist niedriger (± 240 px), für Spielerliste und LG ist die Höhe nur geschätzt.
