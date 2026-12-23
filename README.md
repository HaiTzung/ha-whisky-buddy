# Whisky-Buddy für Home Assistant

Eigenständige Custom Integration für **Home Assistant 2026.12.1**, Version
**0.1.0**. Sie sichert gespeicherte Proben über `/json`, zeigt sie in einer
Lovelace-Karte an und liefert Verkostungsmetriken.

**Kein HA-Core-Checkout, kein Devcontainer und kein lokal gestarteter HA-Server
notwendig.** Keine Firmwareänderungen; keine Schreibzugriffe auf den Buddy.

## Funktionen

- Einrichtung mit IPv4-Adresse; später über **Neu konfigurieren** ändern,
  ohne das Archiv zu verlieren.
- Sicherung alle 60 Sekunden; unter **Konfigurieren** zwischen 30 und 3600 Sekunden
  einstellbar. Zusätzlich Button **Jetzt sichern**.
- UUID-Archiv: neue Proben hinzufügen, höhere Revisionen übernehmen und frühere
  Fassungen behalten. Auf dem Buddy fehlende Proben bleiben archiviert.
- Gleiche Revision mit anderem Inhalt oder veränderte Identität erzeugt einen
  Konflikt, statt die aktuelle Fassung zu ersetzen. Ältere Revisionen werden ignoriert.
- Karte mit Datumsgruppen, Suche, Wasserfilter und Seiten mit je 50 Proben.
- Sieben Bewertungen, Metadaten, Notizen und **Pur / Mit Wasser**. `null` ist
  **Nicht bewertet**, bestätigte `0` bleibt **0 / 5**.
- JSON-Download einschließlich früherer Fassungen, Konflikte und letztem
  erfolgreichen Export. Unfertige Entwürfe werden nicht gespeichert.
- Archiv bleibt offline sichtbar. **Sicherungsverbindung** und Fehleranzeige
  melden gescheiterte Abrufe/Sicherungen; **Proben auf dem Buddy** ist dann nicht verfügbar.

## Auf deiner vorhandenen HA-Instanz installieren

1. Den gesamten Ordner **`custom_components/whisky_buddy/`** nach
   **`/config/custom_components/whisky_buddy/`** kopieren, einschließlich
   `frontend/` und `translations/`. Andere Integrationen nicht verändern.
2. **Home Assistant neu starten.**
3. **Einstellungen → Geräte & Dienste → Integration hinzufügen → Whisky-Buddy**.
4. Lokale IPv4-Adresse eingeben, z. B. `192.168.178.187`, ohne URL, Port oder Pfad.
   HA muss `http://<IP>/json` aus seinem Netzwerk erreichen können.
5. Die Sensoren und **Jetzt sichern** prüfen.
6. Dashboard bearbeiten und eine **manuelle Karte** hinzufügen:

   ```yaml
   type: custom:whisky-buddy-card
   title: Whisky-Buddy
   ```

Die Integration registriert das Kartenmodul selbst; keine zusätzliche Ressource
nötig. Bei mehreren Buddys bietet die Karte eine Auswahl. Optional auf einen
Eintrag festlegen:

```yaml
type: custom:whisky-buddy-card
entry_id: DEINE_CONFIG_ENTRY_ID
```

Die ID steht im Attribut `entry_id` der Sensoren. Bei Updates alle Dateien erneut
kopieren, HA neu starten und die Browserseite neu laden.

**Archivkarte und Download sind in Version 0.1.0 nur für HA-Administratoren
zugänglich.** Sensoren folgen normalen HA-Berechtigungen. Statische Frontend-
Dateien enthalten nur Code, keine Proben. Kein öffentlicher Archiv-Endpunkt,
keine Router-Portfreigabe und keine zusätzlichen Zugangsdaten erforderlich.

## Sensoren und Verkostungszählung

- **Archivierte Proben:** unterschiedliche UUIDs.
- **Proben auf dem Buddy:** Anzahl im letzten erfolgreich gesicherten Abruf.
- **Verkostungen gesamt / dieses Jahr / diesen Monat / heute:** unterschiedliche
  datierte Erstellungstage mit mindestens einer archivierten Probe.
- **Proben ohne Datum**, **Proben mit Wasserexperiment**, **Archivkonflikte**.
- **Letzte Verkostung:** neuester bekannter Erstellungszeitpunkt einer Probe.
- **Letzte erfolgreiche Sicherung:** HA-Abrufzeitpunkt nach erfolgreichem Speichern.

Ein Abend mit sechs Proben am selben Datum zählt **einmal**. Die **HA-Zeitzone**
bestimmt Tagesgruppen und Kalendergrenzen; über Mitternacht zählt ein Abend
zunächst als zwei Tage. Mehrere Sitzungen am selben Tag sind nicht unterscheidbar.
Undatierte Proben zählen nicht als Verkostungen und erhalten kein erfundenes Datum.
Bearbeitungen und Wasserexperimente erzeugen keine neue Verkostung. Kalenderwerte
aktualisieren sich beim nächsten Poll, auch wenn der Buddy offline ist.

## Bearbeitungen und Backups

Auf dem Buddy oder seiner Website bearbeiten. Die Firmware erhöht `revision`;
HA übernimmt die neue Fassung beim nächsten Abruf und behält die vorherige.
**Änderung erkannt am** ist nicht der exakte Bearbeitungszeitpunkt. Zwischenstände
zwischen zwei Abrufen sind nicht rekonstruierbar.

Archiv: **`/config/.storage/whisky_buddy.<entry_id>.archive`**, versioniert über
HA `Store`, unabhängig von Recorder-Aufbewahrung. Atomare, private Speicherung mit
anschließender Prüfung durch erneutes Lesen vom Datenträger: Neue Daten werden
erst nach erfolgreicher Prüfung veröffentlicht. Fehler ersetzen das bisherige
Archiv nicht; beschädigtes JSON wird vor dem HA-Ladevorgang erkannt.

- HA-Backups verwenden, die Eintragskonfiguration **und `.storage`** enthalten.
  Zusätzlich **Archiv herunterladen** und die Datei extern sichern.
- Keine automatische Archivlöschung; auch die Versionshistorie wächst. Speicher überwachen.
- Nur mindestens einmal erfolgreich abgerufene Proben sind sicherbar. HA verhindert
  nicht die automatische Sechs-Monats-Löschung auf dem Buddy.
- Entfernen/Entladen der Integration löscht das Archiv **nicht**. **Vor Entfernen
  trotzdem herunterladen:** ein neuer Eintrag bekommt eine neue ID und verbindet
  sich nicht automatisch mit dem alten Archiv.
- Eine vollständige HA-Backup-Wiederherstellung erhält Eintrags-ID und Speicher.
  Version 0.1.0 bietet noch keinen Archivimport oder Wiederverknüpfungsdialog.
- Auch der Buddy hat keinen Import-Endpunkt. JSON-Download ist noch keine
  Wiederherstellung auf dem Gerät. Keine Bearbeitung oder Löschung aus HA.

## Minimal lokal testen

Python **3.12+**, Node **24**; kein HA-Paket installieren:

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements-test.txt
.venv/bin/python -m pytest -q
.venv/bin/ruff check .
node --test tests/*.test.mjs
```

Tests prüfen echte Validierungs-, Archiv-, HTTP- und Metrikmodule ohne HA.
HA-Adapter- und Karten-Tests verwenden kleine Testdoubles, nicht einen echten
HA-Server oder Browser. **Ein Installationstest in HA 2026.12.1 bleibt erforderlich.**

### Auf HA prüfen

1. Erste Sicherung, Karte und Archivdownload öffnen.
2. Probe am Buddy bearbeiten: neue Revision und frühere Fassung im Download prüfen.
3. Bereits gesicherte, entbehrliche Testprobe auf dem Buddy löschen: Archiv bleibt.
4. Buddy ausschalten und HA neu starten: Archiv bleibt sichtbar, Verbindung aus.
5. IP neu konfigurieren und Intervall ändern: Archiv bleibt erhalten.
6. HA-Backup erstellen und enthaltenen Archivspeicher kontrollieren.

Bei `Custom element doesn't exist`: `frontend/` vollständig kopieren, HA neu
starten, Browser neu laden. Bei Verbindungsfehlern `/json` aus dem **HA-Netzwerk**
testen. Bei `unauthorized`: Karte mit Administratorkonto öffnen.

Der ursprüngliche [Plan](docs/PLAN.md) bleibt als Referenz erhalten.
