# friendscompass

## Freunde-Kompass

Fork: Freunde-Kompass (Freundesliste, Kategorien, offene Anfragen, Aktivität, Verlauf). Maßgebliche Fenstergröße 633 × 294 px (Fenster des Nutzers, 18.12.2026): Kopf in einer Zeile, Gilde stark gekürzt (voller Name im Tooltip), der Spielername bekommt die restliche Breite (ca. 105 px, die Zahlen gehen vor), Gewinn linksbündig in zwei festen Plätzen (verbucht, ⧗ laufend; ab 10.000 als K), schmaler fallen unwichtige Spalten weg (`@container`). Fertige und laufende Investments sehen gleich aus (grau), laufende haben ⧗.

## Gesicherte Fakten (18.12.2026, Welt de1)

- **Richtung:** Das Spiel markiert erhaltene Anfragen mit `incoming: true`, auch nach der Annahme (im Spiel bestätigt). Bestätigte Freunde ohne die Markierung haben eine eigene Anfrage angenommen (→); im Backup vom 18.12.2026 deckungsgleich mit den Ereignissen bei allen 34 Freunden. Ein fehlendes Ereignis beweist nichts (Lücke, wenn die Extension nicht lief). Speicher `FriendsCompassOrigin` liefert nur noch das Datum der Annahme und ergänzt unbestätigte Einträge. Wartende erhaltene Anfragen werden nicht angezeigt und nicht gezählt.
- **Offene Anfragen** haben `isInvitedFriend: true`, echte Freunde `accepted: true`. `getAwaitingFriendRequestCount` zählt wartende erhaltene Anfragen.
- **Kapazitätszeile** `→ 28 + ⧗46 = 74/? · ← 4 · Σ 78/140`: `SendLimit` in `friendscompass.js` ist `null`, bis die Sendegrenze bekannt ist. **130 gesendete** (angenommen + offen) bei 10 erhaltenen gingen am 19.12.2026 (Angabe des Nutzers). Die Regel „120 gesendet + 20 erhalten“ gilt also nicht oder nicht mehr, ob es überhaupt eine Sendegrenze gibt, ist offen. Die Zeile bleibt immer in normaler Farbe, auch wenn die Liste voll oder über 140 ist (Wunsch des Nutzers, 19.12.2026). 140 ist als Maximum bestätigt (InnoGames-Support, vom Nutzer bestätigt am 19.12.2026).
- **„Dieser Spieler kann keine weiteren Freunde haben“** liegt am Empfänger, nicht an der eigenen Grenze.
- **Gilden:** Rang und Rollen nur aus im Spiel geöffneten Fenstern, Speicher `FriendsCompassGuilds`. Krone nur in den Top 20 (Einstellung `crownTopOnly`).

**Im Spiel bestätigt (18.12.2026), jeweils ohne Neustart:** Annahme der eigenen Anfrage (⧗ −1, → +1, Summe gleich); neue Anfrage sofort mit Name, Punkten und Gilde; eigene Anfrage zurückziehen; erhaltene Anfrage annehmen (←); Kapazitätszeile.
