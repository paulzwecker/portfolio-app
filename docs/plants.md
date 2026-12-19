# Blattwerk

[App Hub](architecture/personal-universe.md#web-routing) · [Model routing](agent-routing.md)

## Pflege im Alltag

Öffne **Blattwerk** im App Hub. Mit **Erste Pflanze hinzufügen** kannst du ein Handyfoto aufnehmen, ein Bild auswählen oder die Pflanze von Hand anlegen. Wähle **Pflanze erkennen**, wenn du einen Vorschlag für die Art und den Gießplan möchtest. Prüfe Namen, Standort, Intervalle und erste Termine vor dem Speichern. Sobald du speicherst, erscheinen die Termine im Kalender.

- Der Gießtermin ist eine Feuchteprüfung. **Gegossen** dokumentiert Wasser und startet das Intervall am heutigen Tag. **Noch feucht** speichert eine Kontrolle und legt die nächste auf morgen.
- Für Trockendünger übernimmst du den Abstand von der Packung. Der voreingestellte Abstand von 56 Tagen ist ein veränderbarer Prüftermin. **Gedüngt** dokumentiert die Gabe. **+ 7 Tage** verschiebt eine fällige Prüfung ohne Düngeeintrag. Bei Wachstumspausen kannst du die Düngung im Pflegeplan aussetzen.
- Verpasste Prüfungen bleiben heute sichtbar. Spätere Termine sind eine Vorschau. Die Pflanzenansicht erlaubt auch die Erfassung außerhalb des Plans. Der zuletzt gespeicherte Vorgang je Pflanze und Pflegeart lässt sich zurücknehmen.
- Der Gießplan zeigt den Anteil pünktlicher Kontrollen an allen Kontrollen der letzten 30 Kalendertage plus noch überfälligen Prüfungen. Heute fällige, bislang offene Termine zählen erst ab morgen als verspätet. Ohne Beobachtungen erscheint kein Prozentwert.

## Fototagebuch

Öffne eine Pflanze und wähle **Neues Foto**. Für den Vergleich helfen ähnliches Licht, der gleiche Blickwinkel und ein gleichbleibender Abstand. Auffällige Stellen lassen sich mit einer zusätzlichen Nahaufnahme dokumentieren. Gespeichert wird das Datum des Eintrags. Die Galerie kann zwei aufeinanderfolgende Aufnahmen nebeneinander anzeigen.

Die Analyse vergleicht das neue Bild mit dem letzten Foto und berücksichtigt die bisherigen Pflegeabstände sowie die letzten tatsächlichen Gaben. Sie beschreibt mögliche Ursachen, sichtbare Warnzeichen und einfache nächste Kontrollen. Ein Bild allein erlaubt keine sichere Diagnose. Unklare Bilder ändern den Plan nicht. Ein früherer Warnhinweis bleibt bei einer unklaren Folgeaufnahme sichtbar. Änderungen an bestehenden Intervallen erfordern eine aktive Bestätigung. Ein Fotovorschlag darf den Abstand für Trockendünger nur verlängern.

Pflegehinweise orientieren sich an [RHS zu Zimmerpflanzen](https://www.rhs.org.uk/plants/types/houseplants/growing-guide), [Iowa State University zu Düngemitteln](https://yardandgarden.extension.iastate.edu/faq/how-often-should-i-fertilize-houseplants) und [University of Minnesota zu Schädlingen](https://extension.umn.edu/garden-and-home/yard-and-garden/yard-and-garden-insects/insects-on-indoor-plants).

## Speicherung und Datenschutz

Die Sammlung liegt in IndexedDB im aktuellen Browserprofil und unter der jeweiligen Webadresse. Sie wird weder in der Portfolio-Datenbank gespeichert noch zwischen Geräten synchronisiert. Die App hat keine Push-Benachrichtigungen. Andere Nutzer desselben Browserprofils können die lokalen Daten einsehen. Das Löschen von Websitedaten, privates Surfen oder die Speicherbereinigung des Browsers können die Sammlung entfernen.

Unter **Speicher & Sicherung** kannst du die Sammlung als unverschlüsselte JSON-Datei samt verkleinerten Fotos herunterladen. Bewahre die Datei privat auf. Die Wiederherstellung prüft das Dateiformat und ersetzt nach Bestätigung die lokale Sammlung. Sichere den aktuellen Stand zuvor. Mit einer Sicherung kannst du auch von einer Vorschau auf die endgültige Adresse umziehen.

Erst die Schaltfläche für die Analyse sendet ein oder zwei verkleinerte JPEGs, Art, Datum und Pflegedaten über den geschützten Server an OpenAI. Name, Raum und Notiz werden nicht mitgeschickt. Achte auf den Bildhintergrund. Die App speichert die Originale nicht. Für die Text- und Bildverarbeitung gilt die Datenrichtlinie des Anbieters. Die Anfrage verwendet `store: false`. Bei einem Ausfall kannst du Fotos ohne Analyse speichern und den Kalender von Hand pflegen.

## Betrieb und Prüfung

Der geschützte Client unter `/plants` nutzt ausschließlich `POST /api/plants/analyze` für die Fotoanalyse. Der Webserver prüft Zugang und Origin und ruft `POST /v1/plants/analyze` mit dem bestehenden API-Token auf. FastAPI begrenzt das gesamte JSON auf 2.100.000 Bytes und jedes JPEG auf 1.000.000 Zeichen als Data-URL. Die App akzeptiert keine externen Bildadressen. Der Aufruf nutzt die Aufgabe `plant_photo` mit mittlerem Modell und mittlerer Denktiefe, 45 Sekunden Zeitlimit und 2.500 Ausgabetokens. Er benötigt ein Modell mit Bildverarbeitung und strukturierten Antworten. Ein Aufruf kann Kosten verursachen.

Keine Datenbankmigration und keine neuen Schlüssel. Nach Freigabe zuerst die API, dann das Web-Frontend ausliefern. Für die Abnahme den Link im App Hub, die Zugriffsprüfung, einen Kalendertermin sowie die Fotoerkennung und einen Vergleich mit zwei freigegebenen Aufnahmen prüfen. Bei einem Rollback zuerst die Webversion zurücksetzen. Die lokale Sammlung bleibt unter derselben Adresse im Browser erhalten.

Die Tests verwenden synthetische Bilder und simulierte Modellantworten.

```sh
npm run test --workspace @portfolio/web -- src/components/features/plants src/app/api/plants src/proxy.test.ts
npm run test:e2e -- --managed-production plants.spec.ts production-access.spec.ts
uv run --locked --project apps/api pytest apps/api/tests/test_plants.py apps/api/tests/test_agent_router.py
npm run contracts:check
```
