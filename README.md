# Whisky-Buddy für Home Assistant

Eigenständige Custom Integration für **Home Assistant 2026.12.1**, Version
**0.5.0**. Sie sichert gespeicherte Proben über `/json`, zeigt sie in mehreren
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

### Über Marketplace

1. **Einstellungen → Marketplace → Vom Link hinzufügen / Add from link**.
2. `https://github.com/HaiTzung/ha-whisky-buddy` eingeben.
3. Falls abgefragt, Typ **Integration** auswählen und die GitHub-Verbindung bestätigen.
4. **Whisky-Buddy installieren**, anschließend HA neu starten.
5. Unter **Einstellungen → Geräte & Dienste** die Integration hinzufügen und
   die Buddy-IP konfigurieren, danach die gewünschten Dashboard-Karten ergänzen.

`hacs.json` liegt im Repository-Root. Marketplace installiert die Integration aus
`custom_components/whisky_buddy/` einschließlich der Kartenmodule, nicht den ganzen
Repository-Ordner. Eine öffentliche GitHub-Kopie ist erforderlich; Forgejo-Links
werden von Marketplace nicht unterstützt.

Bei bereits manuell installierter Integration die bestehende Einrichtung **nicht
entfernen**. Vor der Umstellung ein HA-Backup und einen Archivdownload erstellen;
Marketplace soll nur die Programmdateien verwalten. Eintrags-ID und Archiv liegen
außerhalb der Integrationsdateien.

### Manuell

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

**Datenkarten und Download sind in Version 0.5.0 nur für HA-Administratoren
zugänglich.** Sensoren folgen normalen HA-Berechtigungen. Statische Frontend-
Dateien enthalten nur Code, keine Proben. Kein öffentlicher Archiv-Endpunkt,
keine Router-Portfreigabe und keine zusätzlichen Zugangsdaten erforderlich.

## Fünf Dashboard-Karten

Alle Karten werden vom gleichen Modul registriert und können separat in der
Kartenauswahl oder als manuelle Karten hinzugefügt werden. Bestehende
`custom:whisky-buddy-card`-Konfigurationen bleiben gültig.

| Kartentyp | Anzeige |
|---|---|
| `custom:whisky-buddy-card` | Komplettes Archiv, Suche, Datumsgruppen und Proben-Details |
| `custom:whisky-buddy-overview-card` | Große Metrikkacheln, letzte Verkostung, Sicherungsstatus, Gesicht und Witz |
| `custom:whisky-buddy-tasting-card` | Alle Proben des neuesten datierten Verkostungstags; ältere und undatierte Proben bleiben im Archiv |
| `custom:whisky-buddy-water-card` | Nur Wasserexperimente, mit Original-/Wasservergleich |
| `custom:whisky-buddy-face-card` | Passives Gesicht mit Whisky-Witz, ohne Archiv- oder Geräteabruf; Website-Adresse aus HA |

Die warmen Bernsteinfarben passen sich dem hellen/dunklen HA-Theme an. Bewertungen
haben farbige Balken, Original und Wasser unterschiedliche Farben. Es gibt keine
neuen Sensoren und keine zusätzlichen Buddy-Abrufe je Karte: Datenkarten lesen
alle 30 Sekunden das vorhandene HA-Archiv.

Browser-Demos mit synthetischen Beispieldaten (keine HA-Screenshots):
[helles Theme](docs/media/cards-light.png) · [dunkles Theme](docs/media/cards-dark.png).

### Kartenstil: buddy oder default

Alle fünf Karten unterstützen `theme` als **Farbpreset**. Ohne Angabe bleibt
`buddy` aktiv: die bisherige warme Bernsteinoptik mit leichtem Farbverlauf.
Mit `default` verwendet die Karte die aktuellen Home-Assistant-Farben:
normalen Kartenhintergrund, Rahmen, Primär- und Akzentfarbe, ohne Buddy-Farbverlauf.

```yaml
type: custom:whisky-buddy-overview-card
theme: default
```

Das funktioniert genauso bei der reinen Gesichtskarte:

```yaml
type: custom:whisky-buddy-face-card
theme: default
```

Für die bisherige Optik `theme: buddy` setzen oder `theme` weglassen. **Form,
Abstände, Rundungen, Layout, Gesichter und Animationen bleiben gleich.** Die
Gesichtsillustrationen behalten ihre eigenen Farben. `default` folgt auch einem
Wechsel des aktiven hellen/dunklen oder benutzerdefinierten HA-Themes automatisch.
Die Einstellung wählt keinen globalen HA-Theme-Namen und verändert kein anderes
Dashboard; sie gilt nur für diese Karte. Andere Werte werden mit einer Fehlermeldung
abgewiesen.

Zum Beispiel drei kompakte Karten nebeneinander oder untereinander:

```yaml
type: vertical-stack
cards:
  - type: custom:whisky-buddy-overview-card
  - type: custom:whisky-buddy-tasting-card
  - type: custom:whisky-buddy-water-card
```

Nur ein dekoratives Gesicht mit Witz:

```yaml
type: custom:whisky-buddy-face-card
title: Papas Whisky-Buddy
face_style: classic
face_mood: happy
```

Gesichtsoptionen gelten auch für die Datenkarten:

```yaml
type: custom:whisky-buddy-overview-card
show_face: true
show_joke: true
face_style: cat
face_mood: sleepy
joke: "Whisky reift im Fass. Ich reife auf dem Sofa."
```

- `face_style`: `classic`, `cat`, `robot` oder `minimal`.
- `face_mood`: `normal`, `happy`, `sleepy`, `surprised`, `suspicious` oder `love`.
  Bei aktivierter Rotation ist dies der Startausdruck.
- `show_face` / `show_joke`: unabhängig mit `false` ausblenden. Im Archiv sind
  beide standardmäßig aus, in den neuen Karten an.
- `joke`: optional eigener, fester Text. Ohne eigenen Text startet die Karte mit
  einem tagesabhängigen Buddy-Witz und rotiert durch die zwölf vorhandenen Witze.
- `joke_index`: optional feste Nummer ab `0`; größere Nummern werden zyklisch
  auf die zwölf Witze abgebildet.
- `entry_id`: optional bei allen Karten zur Auswahl eines bestimmten Buddys.

### Website öffnen

Alle fünf Karten haben einen Button **Website öffnen**, der die Buddy-Website
in einem neuen Browser-Tab öffnet. Datenkarten verwenden automatisch die aktuell
konfigurierte IP des ausgewählten Buddys, auch wenn die letzte Sicherung fehlgeschlagen
ist. Bei einem Buddy-Wechsel wird der alte Link bis zur neuen Antwort deaktiviert.

Auch die Gesichtskarte ermittelt die Website **automatisch** aus den geladenen
Whisky-Buddy-Einträgen in HA. Ohne `entry_id` verwendet sie den ersten Buddy,
wie die Datenkarten. Bei mehreren Geräten lässt sich der gewünschte Eintrag
mit `entry_id` festlegen. Sichtbare Karten aktualisieren diese Metadaten alle
30 Sekunden; sie rufen weder Proben noch das Gerät dafür ab.

`website_url` bleibt ein optionaler manueller Override und hat Vorrang:

```yaml
type: custom:whisky-buddy-face-card
website_url: http://192.168.178.187/
```

Die automatische Ermittlung benötigt ein HA-Administratorkonto. Ohne Berechtigung
oder ohne geladenen Buddy bleibt der Button deaktiviert; Gesicht und Witze
funktionieren trotzdem. Eine manuelle `website_url` funktioniert auch ohne Admin
und ohne Metadatenabrufe. Es sind nur HTTP-/HTTPS-
Adressen ohne eingebettete Zugangsdaten erlaubt. Der Button sendet keine automatischen
Anfragen und überträgt keine Tokens. Dein **Browser** muss den Buddy erreichen können;
bei Fernzugriff auf HA ist dafür gegebenenfalls ein VPN ins Heimnetz nötig, keine
Router-Portfreigabe für die Buddy-Website.

### Animation und Rotation

Standardmäßig blinzeln die Augen, das Gesicht atmet sanft, und Ausdruck sowie
Witz wechseln **alle acht Sekunden**. Die Animationen sind dekorativ und benötigen
keine Interaktion. Alle Optionen lassen sich unabhängig konfigurieren:

```yaml
type: custom:whisky-buddy-face-card
face_style: classic
face_mood: happy
animate_face: true
rotate_expressions: true
rotate_jokes: true
rotation_interval: 8
```

- `animate_face`: Blinzeln und Atmen; Standard `true`.
- `rotate_expressions`: Ausdruck wechseln; Standard `true`.
- `rotate_jokes`: Witze wechseln; Standard `true`. Eigener `joke`-Text oder eine
  feste `joke_index` bleiben unabhängig davon unverändert.
- `rotation_interval`: Sekunden zwischen Wechseln, `3` bis `300`; Standard `8`.
- Für ein ganz statisches Gesicht alle drei Schalter auf `false` setzen.

Unsichtbare Karten und versteckte Browser-Tabs pausieren Bewegung und Rotation.
Beim Wiederanzeigen wird ohne Nachhol-Burst fortgesetzt. Die Systemeinstellung
**reduzierte Bewegung** schaltet automatisch alle Bewegungen und Rotationen aus.
Archiv-Polling setzt die Rotation nicht zurück; ein Wechsel des Buddys oder der
Kartenkonfiguration startet dagegen neu. Suchfelder und offene Proben bleiben
von den Ausdruckswechseln unberührt.

**Die Gesichter sind lokale Illustrationen, keine Live-Spiegelung des Geräts.**
Keine Klicks, Schreibbefehle oder Geräteanfragen durch das Gesicht.
Gesicht und Witze benötigen kein Administratorkonto. Die automatische Website-
Ermittlung verwendet nur authentifizierte HA-Metadaten, keine Proben. Probeninhalte
bleiben über HA authentifiziert geschützt.

### Aktualisierung von 0.1.0 / 0.2.0 / 0.3.0 / 0.4.0 / 0.4.1

Den vollständigen Ordner `custom_components/whisky_buddy/` erneut nach HA kopieren,
auch die Frontend-Dateien `faces.js`, `presentation.js` und `animation.js`. HA neu starten
und Browser hart neu laden. **Die vorhandene Integration nicht entfernen oder
neu anlegen:** Eintrags-ID, Sensoren und Archiv bleiben unverändert. Das neue
Frontend-Modul erhält einen neuen Versionsparameter, um alten Cache zu vermeiden.

Eine eigenständige [Browser-Vorschau](tools/card-preview.html) mit ausdrücklich
synthetischen Beispieldaten liegt bei. Lokal optional mit einem einfachen
HTTP-Server öffnen; sie benötigt keinen HA-Server und verändert kein Archiv:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Dann `http://127.0.0.1:8000/tools/card-preview.html` öffnen, für ein dunkles
Theme `?dark` anhängen. Mit `?theme=default` das HA-Farbpreset vergleichen,
kombiniert als `?dark&theme=default`. Die Vorschau ist kein HA-Installationstest.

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
  Version 0.5.0 bietet noch keinen Archivimport oder Wiederverknüpfungsdialog.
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
