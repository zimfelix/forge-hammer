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
- **Danach passiv:** Punkte aus der Tracking-Tabelle `scores` und der Liste selbst (`score`, `lastSeen`). Rechnung (`FriendsCompass.Points`): bekannte Punkte über die Zeit (ForgeDB: Stand, Stand − d1/d7/d30 an den Tagen davor), dazwischen gerade, 7 T = letzter Wert − Wert 7 Tage davor; vor dem ersten bekannten Wert „–“.
