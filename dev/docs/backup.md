# backup

## Spiegel der Einstellungen (`js/web/backup/`)

Fork: Spiegel **aller** Einstellungen (jeder `Hammer.*`-Schlüssel außer `Backup.SkipKeys`, keine Liste zu pflegen) in `chrome.storage.local`, alle 20 s. Automatische Wiederherstellung nur, wenn `FriendsCompass` und `InvestmentMarks` fehlen; fehlen dabei auch die Datenbanken, merkt `FullBackupDBMissing` das Angebot vor, nur sie aus einem ZIP zu holen. Schutz: Ist mehr als die Hälfte der Kategorien/Notizen oder der verbuchten Investments des Profit-Trackers weg (`Guards`), pausieren Spiegel und Datei, der Kompass bietet die Wiederherstellung an (betroffener Teil und ganz fehlende Schlüssel). `Lock()` sperrt nach jedem Wiederherstellen das Schreiben bis zum Neuladen, sonst schreiben Module alte Werte aus dem Speicher zurück (z. B. `BoxLayoutOpen` bei `pagehide`).

## Gesamtsicherung (`js/web/fullbackup/`)

Fork: Gesamtsicherung der ganzen Extension als ZIP (`info.json`, `settings.json` = alle Einstellungen, `db/*.json` = alle Datenbanken des eigenen Spielers). Alle 2 Stunden bei Änderungen (Vergleich per Hash), frühestens 3 min nach Spielstart, nach `Downloads/ForgeHammer-Backup/auto/<welt>-full-<datum>-<zeit>.zip`; von Hand gesicherte und `before-restore` liegen eine Ebene darüber, damit der Nutzer `auto` leeren kann, **nie überschrieben, nie gelöscht**. Ersetzt seit 18.12.2026 die kleine Tagesdatei (`.json`), die am selben Tag einen guten Stand überschrieben hatte; alte JSON lassen sich weiter einlesen. Der Abschnitt „Alle Daten“ hängt sich von außen in jedes Zahnrad (`FH.HTML.SettingsBox`) und speichert vor dem Wiederherstellen den aktuellen Stand (`before-restore`). Reihenfolge: Einstellungen, Sperre, Datenbanken. Layout-Schlüssel (`Backup.LayoutKeys`), die im ZIP fehlen, werden entfernt, damit Menü und Fenster genau wie gesichert zurückkommen. Solange das Angebot nach einer Neuinstallation offen ist, wird nichts gesichert. Datenbanken werden über eine Hilfsdatenbank in einer Transaktion ersetzt (der Import der Bibliothek leert die Tabellen außerhalb der Transaktion). Kann Discord-Webhooks enthalten, nie committen.

## Extension-Seite (`js/fork/`)

Fork: Extension-Seite des Backups. `backup-content.js` (Brücke Seite ↔ `chrome.storage.local` per `postMessage`, Quelle `fh-backup`), `backup-background.js` (Gesamt-ZIP per `chrome.downloads` nach `Downloads/ForgeHammer-Backup/`), `backup-offscreen.*` (Blob-URL für Dateien ab ca. 1 MB)

## Kopie nach Documents und iCloud (`dev/backup-copy.sh`)

**Abgeschaltet seit 31.12.2026** (Projektende); letzte Sicherung 31.12., 16:20 Uhr, liegt an allen drei Orten. Wieder an: `launchctl enable gui/$(id -u)/com.forgehammer.backup-copy`, dann `dev/backup-copy.sh install`.

Fork: kopiert die Backup-Dateien aus `Downloads` nach `~/Documents/ForgeHammer-Backup/` und von dort nach iCloud Drive (`ForgeHammer-Backup`, abschaltbar mit `FH_BACKUP_CLOUD=""`). Fügt nur hinzu: kein Löschen, kein Überschreiben; gleicher Name mit anderem Inhalt bekommt die Dateizeit angehängt. Vom Unterordner `auto` abgesehen werden Unterordner (Schutzkopien) nicht kopiert. Zum Aufräumen `auto` zuerst in Downloads leeren, sonst kommen die Dateien zurück; Dateien in `auto` lösen den Job nicht sofort aus, sie folgen mit dem 30-Minuten-Takt. `install`/`uninstall` richtet den Hintergrundjob `com.forgehammer.backup-copy` ein (neue Datei, Login, alle 30 min; Log in `~/Library/Logs/`). Der Job führt das Skript direkt aus dem Repo aus, Änderungen gelten sofort: vorher mit eigenem `HOME` testen. Backup-Daten nie committen, `.gitignore` schließt sie aus.

## Bestätigt (18.12.2026)

- Gesamt-ZIP, Kopie in Documents und iCloud Drive: echte Datei geprüft. Wiederherstellen aus dem ZIP vom Nutzer im Spiel bestätigt. Websitedaten weg, Neuinstallation und Teilverlust sind nur im Test-Browser geprüft.
