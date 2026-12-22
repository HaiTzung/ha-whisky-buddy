# Whisky-Buddy für Home Assistant — Plan

Eine eigenständige Custom Integration, ohne lokalen Checkout von Home Assistant
Core. Die Firmware bleibt im benachbarten Verzeichnis `monitor-buddy/` unverändert.

## Einrichtung

- Einrichtung über **Einstellungen → Geräte & Dienste → Integration hinzufügen**.
- Konfiguration mit der IPv4-Adresse des Whisky-Buddys; Verbindungstest über
  `http://<IP>/json`. Die Firmware erwartet genau diese IP im HTTP-Host-Header.
- IP später über die Integration änderbar, ohne das Archiv zu verlieren.
- Vorschlag: Abruf alle 60 Sekunden, konfigurierbar; zusätzlich manuelle
  Synchronisierung. Ein fehlgeschlagener Abruf darf keine gespeicherten Daten löschen.
- Nur lokale, lesende HTTP-Zugriffe. Keine Router-Portfreigabe, keine Schreib- oder
  Löschbefehle an den Buddy und keine zusätzlichen Zugangsdaten erforderlich.

## Dauerhaftes Archiv

- Integrationseigener, versionierter Speicher über Home Assistants `Store` in
  `/config/.storage/`; unabhängig von der Aufbewahrungsdauer des Recorders.
- Zusammenführen anhand der unveränderlichen Sample-UUID, nicht anhand der IP,
  des Namens oder der Probennummer.
- Originalfelder einschließlich unbekannter Felder, `at: null`, bestätigter
  Null-Bewertungen und Wasserexperimenten erhalten.
- Neuere Revisionen übernehmen; ältere Revisionen nicht über neuere schreiben.
  Unterschiedliche Inhalte mit gleicher Revision als Konflikt behandeln, nicht
  stillschweigend überschreiben. Vorschlag: frühere Versionen im Archiv erhalten.
- Fehlende Proben nach einem Abruf niemals aus dem HA-Archiv entfernen: Der Buddy
  löscht ältere Proben nach sechs Kalendermonaten und exportiert nur lesbare Dateien.
  „Nicht im letzten Export enthalten“ bedeutet deshalb nicht sicher „gelöscht“.
- Unfertige Entwürfe separat als Live-Information behandeln, nicht als gespeicherte
  Proben zählen oder archivieren.
- Ungültige Antworten, unbekannte Export-Schemas und Netzwerkfehler dürfen das
  bisherige Archiv nicht ersetzen. Erfolgszeitpunkt erst nach erfolgreichem Speichern
  aktualisieren. Schreibzugriffe serialisieren.
- Letzten erfolgreichen Roh-Export zusätzlich erhalten; JSON-Download des gesamten
  HA-Archivs vorsehen. Das Archiv kann nur Daten sichern, die HA mindestens einmal
  erfolgreich abgerufen hat.
- HA-Backups müssen den Integrationsspeicher einschließen. Entfernen der Integration
  und Löschen des Archivs brauchen eine explizite, dokumentierte Regel.
- Ein JSON-Download ist noch keine Wiederherstellung auf den Buddy: Die Firmware
  besitzt derzeit keinen Import-Endpunkt.

## Darstellung in Home Assistant

Vorschlag: eine mitgelieferte Lovelace-Karte, statt aller Proben als Attribute einer
Sensor-Entität. So landet nicht bei jeder Änderung das gesamte Archiv im Recorder.

- Datumsgruppen, neueste zuerst; Tagesgrenzen nach HA-Zeitzone, da `/json` keine
  lokale Geräte-Zeitzone exportiert. Undatierte Proben separat am Ende anzeigen.
- Whiskyname als Titel, ersatzweise **Probe N**.
- Detailansicht mit allen sieben Bewertungen, Herkunft, ABV, Alter, Notizen,
  Erstellungsdatum, UUID und Vergleich **Pur / Mit Wasser**.
- Suche und Filter sowie schrittweises Laden größerer Archive.
- Archiv bleibt bei ausgeschaltetem Buddy sichtbar; Verbindungsstatus und letzter
  erfolgreicher Abgleich werden separat angezeigt.
- Archivzugriff über authentifizierte HA-WebSocket-Befehle, nicht über eine
  öffentliche Datei oder einen ungeschützten HTTP-Endpunkt.
- Texte auf Deutsch mit korrekt dargestellten Umlauten; sämtliche importierten
  Texte als Text anzeigen, niemals als HTML ausführen.

## Metriken

Geplant sind kleine Sensor-Entitäten für:

- **Archivierte Proben:** Anzahl unterschiedlicher UUIDs im HA-Archiv.
- **Proben auf dem Buddy:** Anzahl im letzten erfolgreichen Export; bei Ausfall
  als veraltet beziehungsweise nicht verfügbar kennzeichnen.
- **Verkostungen dieses Jahr / diesen Monat / heute:** Definition noch festlegen.
- **Proben ohne Datum** und **Proben mit Wasserexperiment**.
- **Letzte Verkostung**, **Letzte erfolgreiche Sicherung** und Verbindungsstatus.

Zeitbezogene Metriken ausschließlich aus bekannten Erstellungszeitpunkten in der
HA-Zeitzone berechnen, nicht aus dem ersten Abrufzeitpunkt. Auch beim Monats- oder
Jahreswechsel ohne neue Gerätedaten aktualisieren.

### Noch zu entscheiden: Was zählt als Verkostung?

Der aktuelle Export enthält pro gespeicherter Probe eine UUID, einen
Erstellungszeitpunkt und optional ein Wasserexperiment. Er enthält keine eigene
Historie wiederholter Verkostungen oder Sitzungs-IDs. Bearbeitungen erhöhen die
Revision, sind aber nicht automatisch neue Verkostungen.

Mögliche Definitionen:

1. Eine gespeicherte Probe = eine Verkostung. Gesamtverkostungen und Gesamtproben
   sind dann gleich; die Monats-/Jahreswerte zählen datierte Proben.
2. Ein Tag mit mindestens einer datierten Probe = ein Verkostungstag. Diesen Wert
   ausdrücklich **Verkostungstage** nennen, nicht Sitzungen.
3. Pur und Wasser separat zählen. Das ist eine vereinbarte Ableitung, keine
   verlässlich exportierte Ereignishistorie; Wasser hat aktuell kein eigenes Datum.

Für echte wiederholte Verkostungen derselben Probe wäre später ein eigenes
Ereignismodell auf dem Buddy oder in HA erforderlich.

## Minimale Entwicklungsumgebung

Geplante Struktur:

```text
ha-integration/
  custom_components/whisky_buddy/
    manifest.json
    __init__.py
    config_flow.py
    coordinator.py
    api.py
    archive.py
    sensor.py
    websocket.py
    strings.json
    translations/de.json
    frontend/whisky-buddy-card.js
  tests/
  pyproject.toml
  README.md
```

- Kleine virtuelle Python-Umgebung für Archiv-, Validierungs-, Sortier- und
  Metriktests mit `pytest`; diese Logik soll ohne HA-Imports testbar sein.
- Frontendtests mit Nodes eingebautem Test-Runner, ohne Frontend-Buildsystem.
- Kein HA-Core-Checkout, kein Core-Devcontainer, kein lokal laufender HA-Server.
- Installation zum Integrationstest durch Kopieren von
  `custom_components/whisky_buddy` nach `/config/custom_components/whisky_buddy`
  in eine vorhandene HA-Installation und anschließenden Neustart.
- Tests ohne HA prüfen nicht das tatsächliche Config-Flow-/Entity-/Frontend-
  Verhalten. Dieses muss zusätzlich in der vorhandenen HA-Installation geprüft
  werden; die unterstützte HA-Version muss vor der Implementierung feststehen.

## Umsetzung in Etappen

1. IP-Einrichtung, validierter Abruf, dauerhaftes UUID-Archiv, Offline-Verhalten und
   Tests für Zusammenführung und Fehlerfälle.
2. Sensoren, deutsche Übersetzungen, manuelle Synchronisierung und Archivexport.
3. Authentifizierter Archivzugriff und Lovelace-Karte mit Datumsgruppen und Details.
4. Installationstest in der vorhandenen HA-Version und dokumentierter Backup-Test.

Offen vor der Implementierung: verwendete HA-Version, Definition der
Verkostungsmetriken und Zustimmung zur mitgelieferten Lovelace-Karte.
