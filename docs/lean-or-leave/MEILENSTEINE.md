# Factory Twin · Wo stehen wir heute?

[Northstar und Erfolgskriterien](NORTHSTAR.md#woran-wir-erfolg-erkennen) · [Aktuelle Prioritäten](ROADMAP.md#prioritäten-für-factory-twin)

## Bericht nach jedem Meilenstein

Nach jedem erreichten Meilenstein, auch einem Teilschritt wie V21.1, einen datierten Bericht oben ergänzen und mit dem Nutzer besprechen. Frühere Einschätzungen bleiben erhalten. Die nächste Iteration richtet sich nach der größten belegten Lücke zum Northstar.

1. **Stand und Veränderung.** Version, geprüften Stand und wichtigste neue Fähigkeit nennen. Was gelingt einer Fachkraft heute, das beim letzten Mal noch scheiterte?
2. **Praxistest.** Dieselbe Aufgabe vom gleichen Ausgangspunkt ohne KI und mit Assistenz prüfen. Je Weg Ergebnis, nötige Hilfe, manuelle Korrekturen und erste Hürde festhalten. Kann die Fachkraft ohne Chat fortfahren? Stimmen nach erneutem Öffnen die bestätigten Werte, Verknüpfungen und fachlichen Ergebnisse überein?
3. **Produktreife.** Die Bereiche unten fortführen. Für geänderte Bewertungen Vorwert, neuen Wert und Beleg nennen. Ungeprüfte Bereiche kennzeichnen. Automatisierte Tests, echte Bedienprobe, Abgleich mit Werksdaten und Veröffentlichung getrennt ausweisen.
4. **Plausibilität.** Was würde im Werk anders ablaufen? Eine Gegenprobe dokumentieren. Unterscheiden, ob Daten fehlen, eine vorhandene Funktion schwer auffindbar ist, das Modell falsch verknüpft ist oder ein Baustein fehlt.
5. **Konsequenz.** Festhalten, was wir vorziehen, beibehalten oder verschieben und warum. Die Roadmap mit dem nächsten beobachtbaren Abnahmetest aktualisieren. Ausstehende Rückmeldungen offenlassen.
6. **Bedienbarkeit je Zwischenschritt.** Den ersten sinnvollen Klick, die Übersichtlichkeit der betroffenen Ansichten und den Weg zurück bei einem Fehler beurteilen. Auf Desktop und Smartphone mit geschlossenem und offenem Assistenten prüfen, ob Beschriftungen, Einheiten, Status und Vorschau verständlich und die benötigten Aktionen erreichbar sind. Beobachtungen aus einer Nutzerprobe separat festhalten.

## V21.7 Abschluss · 30. Dezember 2026

**Ergebnis.** Auf [PR #196](https://github.com/paulzwecker/portfolio-app/pull/196) führen der direkte und der unterstützte Weg zum selben Mischrezept. Die zusätzliche Rezeptblattprobe aus der Roadmap ist Teil dieses Abschlusses. Die Freigabe durch den Menschen bleibt sichtbar. Ein Entwurf allein ändert keine bestätigten Werksdaten.

**Aufgabe zum Nachstellen.** In einem leeren Werk die Materialien „Base“, „Private hardener“ und „Resin B“ in kg anlegen. Unter „Equipment → Recipe library → New mixer recipe“ 90 kg Basis und 10 kg Härter wählen, 30 Minuten mischen und das Ergebnis speichern. Danach denselben Vorgang über „Recipe sheet“ beginnen. Für die lokale Vorschau diese Zeilen in „Recipe sheet text“ einfügen und „Review locally“ wählen.

```text
recipe;Reviewed blend
output;Resin B
input;Base;90;kg
input;?;10;kg
phase;Mix;30
```

**Erste Hürde und Korrektur.** Der zweite Rohstoff ist unbekannt. „Use draft“ bleibt gesperrt, bis die Fachkraft einen passenden Härter auswählt oder im Entwurf neu anlegt. Die Auswahl erfolgt lokal. Eine falsche Einheit verhindert die Zuordnung. Nach „Create recipe“ und erneutem Laden vergleicht der [Browserfall](../../apps/web/e2e/plant-recipe-sheet.spec.ts) Ein- und Ausgangskennungen, Mengen, Einheiten, Schritte und Dauer. Drei Materialstämme bleiben drei. Im Chatversuch stammt die Übertragung aus einer kontrollierten Modellantwort. Die Erkennungsqualität echter Fotos bleibt offen.

| Bereich                                                                                          | Direkter Weg                                                     | Mit Assistenz und Gegenprobe                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Werkskarte](../../apps/web/e2e/plant-assistant-storage.spec.ts)                                 | Raumtor zeichnen, Regalplätze und Material auswählen             | Ein Tor und die Abholung auf der Karte prüfen. Eine geteilte Übergabe braucht keine feste Anlage.                                                                                  |
| [Rezepte und Wartung](../../apps/web/e2e/plant-assistant-v21.spec.ts)                            | Personal je Phase und Bauteil in der Wartungstabelle pflegen     | „Use field“ am Schritt wählen. Automatik setzt die Personenzahl auf null. Ein Wartungsvorschlag lässt sich vor der Übernahme von 35 auf 55 Minuten korrigieren.                    |
| [Personal und Ressourcen](../../apps/web/e2e/plant-assistant-parity.spec.ts)                     | Stapler reaktivieren und eine qualifizierte Lagerkraft einteilen | Beide Änderungen prüfen. Die gespeicherte Planquelle bleibt dieselbe. Personen in Einarbeitung schließen die Besetzungslücke allein nicht.                                         |
| [Schichtregeln](../../apps/web/src/app/lean-or-leave/site-builder/assistant-maintenance.test.ts) | Schichtvorgabe für Team oder Person übersteuern                  | Wahrscheinlichkeit oder Beobachtungsreihe vorgeben. Die speziellste Ebene gewinnt, auch bei 0 %. Persönliche Werte werden nicht automatisch im nächsten Werkskontext mitgeschickt. |
| [Material und Prüfplan](../../apps/web/e2e/plant-assistant-packs.spec.ts)                        | Alternative Gebinde anlegen und mehrere Prüfereignisse wählen    | Ein weiteres Gebinde prüfen, anpassen und bestätigen. Das Standardgebinde bleibt erhalten. Die Altersprüfung bei 75 % von 60 Tagen liegt bei Tag 45.                               |
| [Plan und Versuch](../../apps/web/e2e/plant-resource-planning.spec.ts)                           | Fahrzeuge und Laborgeräte in „People“ pflegen                    | Die verknüpfte Kapazität nach dem Wiederöffnen prüfen. Festgeschriebene Versuche behalten ihren Stand.                                                                             |

**Reifegrad.** Subjektive Einschätzung gegenüber der letzten dokumentierten Bewertung. Die Zahlen beschreiben die fachliche Nutzbarkeit. Sie sind keine Testabdeckung. Für die übrigen Bereiche gelten die bisherigen Bewertungen weiter.

| Bereich                            | Bisher | Jetzt | Beleg und verbleibende Grenze                                                                                                 |
| ---------------------------------- | -----: | ----: | ----------------------------------------------------------------------------------------------------------------------------- |
| Werksstruktur und Stammdaten       |   88 % |  90 % | Gemeinsame Materialkennungen über Rezept, Abfüllung und Lager hinweg. Noch keine Kalibrierung mit echtem Bestand.             |
| Anlagen, Rezepte und Wechselzeiten |   80 % |  85 % | Geprüfte Zuordnung eines fehlenden Rohstoffs und lokaler Vergleich der Schritte. Keine Feldstudie mit echten Chargenblättern. |
| Personal und Qualifikationen       |   75 % |  80 % | Einarbeitung und Einteilung getrennt, Abwesenheiten je Team und Person. Der Produktivitätsbeitrag von Lernenden bleibt offen. |
| KI-gestützte Modellierung          |   60 % |  65 % | Korrigierbare Vorschläge bis hin zu Bauteil und Gebinde. Sprachverständnis und Fotoqualität im Betrieb bleiben ungeprüft.     |
| Visualisierung und Bedienbarkeit   |   50 % |  55 % | Desktop und schmale Ansicht geprüft. Der Weg über „Use field“ muss sich noch in einer Nutzerprobe ohne Einweisung bewähren.   |
| Modellvalidierung und Kalibrierung |   15 % |  15 % | Automatisierte Vergleiche belegen Konsistenz. Ein Abgleich mit real gemessenen Schichtdaten steht aus.                        |

**Nächste Abnahme.** In V22 eine reale Frühschicht mit Bereitstellung, Mischen, Probe, Abfüllung und Übergabe nachbauen. Als Gegenprobe die qualifizierte Lagerkraft entziehen. Die Bereitstellung muss trotz freier Produktionskräfte warten. Wartezeit und Auslöser am selben Los mit dem Schichtprotokoll vergleichen. Die Gebindestreuung, Auslösung von Alters- und Versandprüfungen und Zufallseinflüsse auf die reale Transportzeit bleiben getrennte Aufgaben.

## V21.7 · 30. Dezember 2026

**Stand auf [PR #196](https://github.com/paulzwecker/portfolio-app/pull/196).** Orange markiert die Auswahl, Türkis die Aktionen und Violett die Assistenz. Auf kleinen Bildschirmen stehen Besetzung und Personenzahl direkt unter dem Arbeitsschritt. Im Materialstamm führt „Used by“ zurück zu Rezepten und Lagerorten.

**Bedienprobe ohne Chat.** Unter [„Filling“](../../apps/web/e2e/plant-equipment.spec.ts) den Materialeditor öffnen und das gemeinsame Gebinde auf 70 kg setzen. M1 benötigt für 100 kg zwei Behälter, M2 für 200 kg drei. Unter [„People“](../../apps/web/e2e/plant-people.spec.ts) die Frühschicht auf 12 %, die Produktion auf 8 % und ein Profil auf 0 % setzen. Die persönliche Ausnahme zurücknehmen und den geerbten Wert prüfen. Eine Person in Einarbeitung lässt sich über „Assignment“ im Profil einteilen.

**Mit Assistenz.** Im [Vergleich beider Wege](../../apps/web/e2e/plant-assistant-parity.spec.ts) denselben Stapler verfügbar machen und eine qualifizierte Lagerkraft für die Frühschicht ergänzen. Nach Freigabe und Wiederöffnen stimmen beide Kopien überein. Für die neuen Felder prüfen Modelltests unter anderem die Zuweisung einer Person in Einarbeitung, die Rückkehr zum geerbten Abwesenheitswert und mehrere Prüfereignisse. Komplexe Gebindevarianten werden im Materialeditor gepflegt.

**Gegenprobe.** Eine eingeteilte Person in Einarbeitung kann die Anlage allein nicht besetzen. Ein zusätzlicher Prüfanlass bei Anlieferung muss die Prüfung nach der Produktion erhalten. Für drei bestellte Rollenlängen bleiben Streuung und Ladehöhe getrennt. Bei 60 Tagen Haltbarkeit und 75 % zeigt der Editor den Test nach 45 Tagen an.

**Prüfumfang und Entscheidung.** Automatisierte Chromium-Tests auf Desktop und Mobilgeräten, lokale API mit PostgreSQL und kontrollierte Chatantworten. Keine neue Nutzerstudie, Modellgüteprüfung oder Kalibrierung mit Betriebsdaten. Die Reifegrade bleiben unverändert. Die Vereinfachung der drei Editoren hatte Vorrang. Der Rezeptblattvergleich folgt in V21.8. Die zufällige Gebindewahl und die Terminierung von Versand- und Alterstests bleiben offen.

## V21.6 · 29. Dezember 2026

**Stand auf [PR #196](https://github.com/paulzwecker/portfolio-app/pull/196).** Der Assistent kann Schichten, Qualifikationen, Einteilungen, Fahrzeuge und Laborgeräte gemeinsam zur Prüfung vorlegen. Dazu kommen Pausenregeln, Trägermaße und Lagereigenschaften von Materialien sowie die Zuordnung und Aufteilung von Regalen. Einzeln ausgewählte Eingabefelder im offenen Editor ergänzen diese Bearbeitungswege.

**Bedienprobe ohne Chat.** In einer Beispielkopie unter „People → Transport vehicles“ den Stapler „Forklift 01“ von Wartung auf verfügbar stellen. Unter „Warehouse“ eine Person für die Frühschicht anlegen, den Stapler einmal zur Qualifikation und ein zweites Mal zur Einteilung wählen. Nach „Save“ decken drei Personen die drei Fahrzeuge der Frühschicht ab. Die Spät- und Nachtschicht haben jeweils nur zwei eingeteilte Personen.

**Mit Assistenz.** Im [Vergleichstest](../../apps/web/e2e/plant-assistant-parity.spec.ts) dieselbe Aufgabe in einer zweiten Kopie prüfen. Die Anfrage enthält ausdrücklich eine zusätzliche qualifizierte Person. „Review changes“ zeigt Fahrzeug und Personalprofil. Erst „Accept all“ übernimmt beide. Nach dem Wiederöffnen stimmen die gespeicherten Teams und Fahrzeugregister mit der manuellen Kopie überein. Plan und Simulation verwenden die drei Fahrzeuge mit der gemeinsamen Untergrenze von einem Platz. Die Fahrerzahl im Plan bleibt eine eigene Vorgabe.

**Gegenprobe.** W001 von „Tugger 01“ auf „Forklift 01“ umzusetzen lässt den bisherigen Arbeitsplatz offen. Eine neue Qualifikation allein stellt keine zusätzliche Person bereit. Eine manuelle Einteilung während der [Vorschau](../../apps/web/e2e/plant-assistant-resources.spec.ts) sperrt die veraltete Übernahme. „Decline all“ behält die manuelle Änderung. „Undo assistant edit“ nimmt eine bestätigte Sammeländerung in einem Schritt zurück. Beim Ausmustern werden die betroffenen Verknüpfungen angezeigt. Für Wartung bleiben Qualifikationen erhalten.

**Bedienbarkeit.** Der Vorschlag führt zur passenden Teammatrix oder Geräteliste. Dort lassen sich Entwürfe vor der Übernahme ändern. Auf kleinen Bildschirmen scrollt die Bereichswahl mit. Für eine Einzelkorrektur das Eingabefeld fokussieren und „Use field“ im Chat wählen. Ein Rezeptentwurf bleibt nach der Namenskorrektur offen. Die Schaltfläche zum Speichern bleibt beim Nutzer.

**Prüfumfang und Entscheidung.** Desktop- und Mobilproben mit Chromium, isoliertem PostgreSQL, lokaler Vorschau und kontrollierten Antworten der Chat-Schnittstelle. Die sprachliche Qualität des verbundenen Modells bleibt ungeprüft. Die Reifegrade bleiben unverändert. V21.7 prüft als Nächstes den vollständigen Weg vom Rezeptblatt bis zur freigegebenen Stückliste.

## V21.5 · 29. Dezember 2026

**Stand auf [PR #196](https://github.com/paulzwecker/portfolio-app/pull/196).** Wer eine Ressource in „People“ ändert, sieht die wirksame Kapazität samt Quelle in „Plan“ und „Simulate“. Bei Material und Lagerplatz gilt dieselbe Prüfung für Katalog, Bestandsvorgabe und Entnahme. Gespeicherte Widersprüche lassen sich am Ursprungsort beheben.

**Bedienprobe ohne Chat.** In einer neuen Beispielkopie „People → Transport vehicles → Forklift 01“ auf „Available“ und „Lab equipment → Test bench B“ auf „Maintenance“ setzen. Unter „Resources“ wechseln zwei Fahrzeuge mit je vier Plätzen auf drei mit je einem Platz und zwei Prüfplätze auf einen. Der Stapler mit einem Platz setzt die gemeinsame Grenze. [Plan und Simulation](../../apps/web/e2e/plant-resource-planning.spec.ts) zeigen dieselben Werte. Nur die Prüfplätze festsetzen, das Gerät reaktivieren und das Werk erneut öffnen. Die Flotte bleibt gekoppelt. „Follow lab equipment“ stellt die Verbindung für das Labor wieder her. Bei leerer Flotte stoppt der Lauf. „Undo“ stellt die Verfügbarkeit wieder her.

**Assistenz.** Beim selben Staplerwechsel zeigt der [Kontexttest](../../apps/web/e2e/plant-assistant-context.spec.ts) die Lücke in der Frühschicht und führt zur richtigen Matrix. Die lokale Vorschau beantwortet Fragen zur Geräteverfügbarkeit. Plan und Simulation geben bei aktivierter Kontextfreigabe die Quelle, wirksame Werte und zusammengefasste Warnungen weiter. Die Fachkraft ändert Status und Besetzung weiterhin selbst. Die Übernahme einzelner Ressourcenänderungen aus dem Chat bleibt offen.

**Gegenproben.** Bei 25 synthetischen Aufträgen und gemeinsamer Flotte lieferten drei Fahrzeuge mit zwei Fahrern im [Versuch und in der manuellen Planung](../../apps/web/src/app/lean-or-leave/site-builder/trial-replay.test.ts) dieselbe Ereignisfolge und 19.000 m². Vorher erhöhte der Versuch ungewollt auch die Fahrerzahl. Im [Lagerfall](../../apps/web/src/app/lean-or-leave/site-builder/inventory-runtime.test.ts) passen 3.200 kg auf acht Plätze. Wird der Träger zu hoch, bleiben die 3.200 kg gespeichert und der Lauf meldet den Konflikt. Nach der Korrektur werden wieder 500 kg entnommen. Ein [Transport zum Raum](../../apps/web/src/app/lean-or-leave/site-builder/process-v7-storage.test.ts) und einer direkt zum Regal nutzen denselben letzten freien Platz.

**Prüfumfang und Entscheidung.** Lokal bestanden 2.304 Webtests, 217 API-Tests für Lean Lab und Factory Twin und 106 Browsertests. Acht weitere Browserläufe mit isoliertem PostgreSQL prüften Speichern und Wiederöffnen für Schichtteams, Flotte, Laborgeräte, Kapazitätsquellen und Räume. Sichtprüfung auf Desktop und emuliertem Smartphone mit offener und geschlossener Assistenzvorschau. Unter „Resources“ steht die Herkunft vor den Einstellmöglichkeiten. Bei knapper Höhe bleibt die Leiste einklappbar. Nutzerprobe mit einer Fachkraft, Werksdaten, Live-KI und Veröffentlichung stehen aus. Die Bewertungen aus V21.1 bleiben bis zur Nutzerprobe bestehen. Als Nächstes [Ressourcenänderungen mit Assistenz prüfen](ROADMAP.md#v21--karte-anlagen-und-materialien), danach folgt das Rezeptblatt.

## V21.4 · 29. Dezember 2026

**Stand auf [PR #196](https://github.com/paulzwecker/portfolio-app/pull/196).** Unter „People“ stehen die Schichten von Produktion, Lager und Labor nebeneinander im Menü. „Transport vehicles“ und „Lab equipment“ zeigen die Verfügbarkeit. Erst beim Bearbeiten eines Fahrzeugs erscheinen Nutzlast, Geschwindigkeit und Kühlung. Für ein Laborgerät genügen Name und Status. Die Zuordnung zu einem Labor auf der Karte ist optional.

**Bedienprobe ohne Chat.** In einer neuen Beispielkopie unter „People → Warehouse“ die Frühschicht ansehen. Zwei Personen decken beide verfügbaren Fahrzeuge ab. „Transport vehicles → Forklift 01“ auf „Available“ setzen. Nun ist im Lager ein Fahrzeug unbesetzt. Im [Browsertest](../../apps/web/e2e/plant-people.spec.ts) außerdem eine Einteilung zurücknehmen und Schichten, Qualifikationen und die Löschung eines Fahrzeugs im gespeicherten Werk prüfen. Auf dem Smartphone verdeckte die fixierte Schichtauswahl bei offenem Assistenten Zellen. Sie scrollt dann mit.

**Assistenz.** Der [Kontexttest](../../apps/web/e2e/plant-assistant-context.spec.ts) prüft in denselben Ansichten, ob die Hilfe zwischen Team, Inventar und Schichteinstellungen wechselt. Änderungen an der Flotte und die Einteilung führt die Fachkraft in den Tabellen aus. Ein Vorschlag für eine pauschale Stellenzahl darf ein erfasstes Team nicht überschreiben.

**Gegenprobe.** Ein Stapler in Wartung zählt bei der Abdeckung nicht mit. Die Qualifikation bleibt erhalten. Im [Planungstest](../../apps/web/e2e/plant-resource-planning.spec.ts) übernehmen zwei verfügbare Fahrzeuge mit zwei und sechs Plätzen eine gemeinsame Kapazität von je zwei Plätzen. Die Fahrerzahl bleibt bei eins. Ein mobiles Prüfgerät ohne Labor bleibt außerhalb der Prüfplatzberechnung. Gemischte Flotten und einzelne Fahrberechtigungen erfordern für die spätere Disposition eine genauere Zuordnung.

**Prüfumfang und Entscheidung.** Automatisierte Desktop- und Mobilproben mit Chromium, isoliertem PostgreSQL und lokaler Assistenzvorschau. Die Bewertungen aus V21.1 bleiben bis zur Nutzerprobe bestehen. Werksabgleich, Live-KI und Veröffentlichung stehen aus. Die [Abnahme am Rezeptblatt](ROADMAP.md#v21--karte-anlagen-und-materialien) bleibt offen.

## V21.3 · 29. Dezember 2026

**Stand auf [PR #196](https://github.com/paulzwecker/portfolio-app/pull/196).** „Equipment → Recipe library“ führt direkt zum Anlagentyp. Unter „Recipes & BOM“ stehen Stückliste, Ablauf und beim Mischer die Abfüllung getrennt bereit. Standort, technische Kapazität und Besetzung stehen im Kopf. „Equipment details“ bündelt Stammdaten, Freigaben und Wartung. Im Materialstamm öffnen sich Träger, Lageranforderungen, passende Plätze, Lieferung, Prüfplan und Verwendungen einzeln.

**Manuelle Bedienfolge im [Browsertest](../../apps/web/e2e/plant-recipe-library.spec.ts).** In einem leeren Werk einen Rohstoff vorab anlegen, einen weiteren und den Ausgang mit IBC im Rezept ergänzen. Ofen, Mischen und Kühlen eintragen. Das Grundrezept vor der ersten Maschine speichern, auf 90 kg anpassen und zweimal zuweisen. Bei Alpha auf 180 kg ändern. Beta bleibt bei 90 kg. „Used by“ springt vom Material zur Vorlage und zur Anlage. Nach dem Wiederöffnen stimmen Mengen und Reihenfolge, es gibt keine Nachfrage. Die erste Hürde war die automatische Materialsuche. Bei kleinen Katalogen bleiben jetzt alle Einträge sichtbar.

**Assistenz.** Der [Kontexttest](../../apps/web/e2e/plant-assistant-context.spec.ts) prüft den Wechsel von M1 zur übergreifenden Bibliothek. Der Assistent erklärt Vorlagen und passende Lagerplätze. Der [Stammdatentest](../../apps/web/e2e/plant-master-data.spec.ts) vergleicht manuelle und vorgeschlagene Materialeinträge nach dem Wiederöffnen. Die automatische Übernahme einer vollständigen Stückliste aus einem Rezeptblatt bleibt als gesonderte Abnahme offen.

**Gegenprobe.** Im [Lagerbeispiel](../../apps/web/e2e/plant-materials.spec.ts) passen vier Fässer zu je 100 kg auf eine Europalette mit 420 kg Bruttogewicht. Ein Platz von acht erlaubt eine der benötigten Eigenschaften nicht. Sieben Plätze passen bei 1.100 mm Höhe, keiner bei 1.600 mm. Die zweite Materialart mit gleichen Einschränkungen könnte dieselben Plätze benötigen. Vor einer gemeinsamen Kapazitätszusage fehlen zeitliche Belegung und Traglasten.

**Prüfumfang und Entscheidung.** Automatisierte Desktop- und Mobilproben mit Chromium, lokalem PostgreSQL und lokaler Assistenzvorschau. Die Bewertungen aus V21.1 bleiben bis zur Nutzerprobe bestehen. Werksabgleich, Live-KI und Veröffentlichung stehen aus. Als Nächstes [die fachliche Korrektur eines unvollständigen Rezeptblatts prüfen](ROADMAP.md#v21--karte-anlagen-und-materialien).

## V21.2.3 · 29. Dezember 2026

**Stand auf [PR #196](https://github.com/paulzwecker/portfolio-app/pull/196).** Beim Wechsel zum nächsten Regal ist die Vorderansicht direkt geöffnet. „Entire rack“, eine Feldüberschrift oder eine Ebene beginnen eine Auswahl. Ein Klick auf einen Platz schaltet ihn um. „Clear“ leert die Auswahl. Der Zähler zeigt die Anzahl vor jeder Änderung. Rechts lässt sich die Vorderansicht einklappen und am Seitenrand wieder öffnen. Auf dem Smartphone springt „Edit“ von der Auswahl zu den Einstellungen. „Front view“ führt zurück.

**Manuelle Probe.** Im [Regaltest](../../apps/web/e2e/plant-storage.spec.ts) hat die unterste Ebene sechs Plätze. Einen Platz abwählen, einen auf Ebene 3 hinzufügen und den sechs markierten Plätzen eine gemeinsame Abholung zuweisen. Der ausgelassene Platz behält die ursprüngliche Nutzung und Temperatur. Im [Tortest](../../apps/web/e2e/plant-gates.spec.ts) über „Gates → Draw gate“ eine Wand antippen, das Tor verschieben, benennen, die Breite anpassen und den gespeicherten Stand erneut öffnen.

**Mit Assistenz.** Die [lokale Vorschau](../../apps/web/e2e/plant-assistant-storage.spec.ts) legt im selben Aufbau ein Tor zur Prüfung vor. Vor der Übernahme wird der Name korrigiert. Zwei getrennte Plätze für „Shared pickup“ markieren, die Auswahl vor der Annahme wechseln und den Vorschlag bestätigen. Nur die beiden ursprünglichen Plätze ändern sich. Die Bearbeitung ohne Chat bleibt jederzeit möglich.

**Gegenprobe.** Wenn zwei Anlagen gleichzeitig denselben Verbrauchsstoff benötigen, darf ein vorhandenes Gebinde nur einmal zugesagt werden. Die gemeinsame Kanbanregel reserviert Bestand und löst den Nachschub aus. Eine anlagenspezifische Regel hat Vorrang. Anlieferung und Abholung ohne feste Anlage berücksichtigen die Reihenfolge der Anfragen. Tore liefern erste Wegpunkte für Transporte. Für belastbare Durchfahrtszeiten fehlen Angaben zu Fahrwegen und Wartezeiten.

**Prüfumfang und Entscheidung.** Lokale Browserproben mit Chromium und isolierter PostgreSQL-Datenbank sowie Tests für gemeinsame Entnahmen und Transporte. Die Assistenzprobe verwendet lokale Antworten. Eine Nutzerprobe im Werk, Live-KI und die Veröffentlichung stehen aus. Die Bewertungen aus V21.1 bleiben bis zur Nutzerprobe bestehen. [V21.3](ROADMAP.md#v21--karte-anlagen-und-materialien) verbindet das erste Mischrezept mit Materialverwaltung und Platzbedarf.

## V21.2.2 · 29. Dezember 2026

**Stand auf [PR #196](https://github.com/paulzwecker/portfolio-app/pull/196).** Unter „Storage“ stehen Room, Rack und Buffer. Ein Klick auf das Regal und „Usage & conditions“ öffnet die Vorderansicht. Über L1 lässt sich die unterste Ebene über alle Felder auswählen. Rechts stehen die Einstellungen für die markierte Fläche. Am Smartphone folgen sie unter der Auswahl. „Front view“ führt zum Raster zurück. Die Angaben zu Maßen, Aufbau und Bedingungen sind zunächst eingeklappt. Hinweise stehen am jeweiligen Info-Symbol.

**Praxistest.** Im [Lagerbeispiel](../../apps/web/e2e/plant-storage.spec.ts) liefern die unteren Ebenen von R2 und R3 an verschiedene Mischer. In R4 liegen auf zwei benachbarten Plätzen Basisharz und Härter für dieselbe Anlage. Ein Bodenplatz mit 13 Stellplätzen dient zur Abholung. Nach dem Wiederöffnen sind alle vier Zuordnungen und der Bodenplatz separat auswählbar. „Inherit usage“ hebt die eigene Nutzung eines Platzes auf. Die andere Kanban-Zuordnung bleibt bestehen. Eine eigene Temperatur lässt sich unabhängig davon zurücksetzen.

**Mit Assistenz.** Die [Vergleichsaufgabe](../../apps/web/e2e/plant-setup.spec.ts) prüft anhand einer Skizze, ob der manuelle Aufbau und die übernommenen Vorschläge für Anlieferung und Abholung dieselben Bodenplätze mit M1 verknüpfen. Die Fachkraft legt die Feinaufteilung eines Regals in der Vorderansicht selbst fest. Der Assistent erklärt diesen Schritt und zeigt fehlende Anlagen oder Materialien am betroffenen Ort. Die Antworten der Vergleichsaufgabe sind vorgegeben.

**Gegenprobe.** Eine reservierte Ebene mit vier Plätzen kann nach zwei einzelnen Ausnahmen nur noch zwei Plätze für ihre eigene Nutzung bereitstellen. Auch der Nachschub darf die zwei anderen Plätze nicht mitzählen. Die Karte zeigt die physische Kapazität. Reale Auslastung und Wartezeiten hängen von Aufträgen und Planung ab. Eine blaue oder gelbe Kontur zeigt den eingestellten Temperaturwert. Gefahrensymbole beschreiben die erlaubten Eigenschaften und sagen nichts über den aktuellen Bestand aus.

**Prüfumfang und Entscheidung.** Lokale Browserproben in Chromium auf Desktop und emuliertem Smartphone mit isolierter PostgreSQL-Datenbank sowie Tests der Materialflüsse und des Nachschubs. Der Abgleich mit realen Lagerbewegungen und eine Nutzerprobe fehlen. Die Bewertungen aus V21.1 bleiben bestehen. [V21.3](ROADMAP.md#v21--karte-anlagen-und-materialien) soll zeigen, ob ein Mischrezept bei anderer Gebindegröße die richtige Zahl an Abholplätzen beansprucht.

## V21.2.1 · 29. Dezember 2026

**Stand auf [PR #196](https://github.com/paulzwecker/portfolio-app/pull/196).** Nach der Rückmeldung zu V21.2 bleibt auf der Karte ein Vorschlag zum Weiterbauen sichtbar. Die ausgewählte Anlage und der aktuelle Reiter bestimmen die Hilfe in Equipment. „Setup gaps“ führt aus dem Assistenten zur fehlenden Angabe. Noch nicht angenommene Vorschläge schließen keine Lücken. „Objects“ zeigt dieselben Kategorien wie „Blocks“. Die Schalter am Rand der Leisten zeigen, welche Seite sich öffnet oder schließt.

**Praxistest.** Die [Vergleichsaufgabe](../../apps/web/e2e/plant-setup.spec.ts) beginnt auf beiden Wegen mit einem leeren Werk. Auf der Karte ein Gebäude, zwei Räume, M1, Anlieferung und Abholung anlegen. Beim manuellen Weg für den zweiten Raum „Room use → Freezer“ wählen und die 18 Bodenplätze eintragen. Im geprüften Skizzenvorschlag die Position korrigieren. Nach dem Wiederöffnen stimmen die sechs Objekte und die Zuordnungen überein. Das Gebäude auf der Skizze hat verbindliche Maße. Ein neuer Standardbaustein nutzt höchstens ein Achtel der Werksfläche und sucht freien Platz.

**Zusatzprobe zum Lager.** Unter „Building → Add room → Add rack“ ein Regal mit 3 Feldern, 3 Ebenen und 2 Plätzen je Ebene anlegen. Ein zweites Regal bringt 8 Plätze. Der Raum zeigt nach erneutem Öffnen 26 Plätze. Das erste Regal ist bei 1,30 m Ebenenhöhe 3,90 m hoch. Die Raumtemperatur wechselt von −18 auf −15 °C. Platz 1 auf Ebene 3 im zweiten Feld bleibt auf −24 °C, bis „Restore inheritance“ die Ausnahme aufhebt. Die Werte sind Testdaten. Die Fachkraft legt die Platzdetails im Editor fest. Der Assistent erklärt den Weg und zeigt unvereinbare Zuordnungen an.

**Gegenprobe und Korrektur.** Der Bestand eines belegten Regals darf beim Duplizieren weder erneut verfügbar sein noch einen zweiten Nachschub für dasselbe Material an derselben Anlage auslösen. Die Kopie beginnt leer und ohne aktiven Nachschub. Nach einer Änderung der Raumfreigaben muss auch ein bereits eingerichtetes Kanbanregal die Bedingungen aller Plätze erfüllen. Die Modellprüfung kann fehlende Zuordnungen aufzeigen. Freitext zu Lagerbedingungen reicht für eine automatische Temperaturprüfung nicht aus.

**Prüfumfang.** [Lagertests](../../apps/web/e2e/plant-storage.spec.ts) und [Kontextwechsel](../../apps/web/e2e/plant-assistant-context.spec.ts) in Chromium auf Desktop und emuliertem Smartphone. Für den Speichertest laufen Next.js, FastAPI und ein isoliertes PostgreSQL lokal. Die schmale Raumauswahl und das Kopieren eines aktiven Regals wurden im zweiten Durchgang korrigiert. Die KI-Antworten der Vergleichsaufgabe stammen aus Testfällen. Die Bedienprobe im Werk, Live-KI und die Produktionsveröffentlichung stehen aus. Die Bewertungen aus V21.1 bleiben bis zur Nutzerprobe bestehen.

**Nächste Abnahme.** Die Lücke „Missing recipe“ an M1 öffnen, die beiden Rohstoffe verknüpfen und nach einer Gebindeänderung den Platzbedarf mit der nutzbaren Regalkapazität vergleichen. [V21.3 bleibt der nächste Schritt](ROADMAP.md#v21--karte-anlagen-und-materialien).

## V21.2 · 29. Dezember 2026

**Stand auf [PR #196](https://github.com/paulzwecker/portfolio-app/pull/196).** Wer in „My plants“ startet, findet gespeicherte Werke und das Beispiel unter den drei Startaktionen. Die Tabelle verwendet die Suche, Spaltenfilter und Sortierung der übrigen App. Am Ende des neuen [Stammdaten-Tests](../../apps/web/e2e/plant-master-data.spec.ts) hat M1 eine bestätigte maximale Chargengröße und eine Freigabe für Resin H1. Im nächsten Schritt fehlt die Stückliste.

**Beobachtung aus V21.1.** Beim ersten Start waren Bausteine, Hilfe und die Prüfung eines Vorschlags schwer zu finden. Der Assistent ließ sich durch Ziehen nur verkleinern. Jetzt sind „Blocks“ und der kompakte Assistent beim leeren Werk sichtbar. Die Hinweise markieren den nächsten Schritt bei der ersten Verwendung. „Edit in Equipment“ hebt sich nach dem Platzieren einer Anlage ab. Der Umriss zeigt die Position vor dem Ablegen. Ziehen bis „Release to close“, Escape und der vergrößerte Schalter erhalten den Chatentwurf. Die Vorschläge wechseln mit dem Werksstand. Violett kennzeichnet die vorgeschlagenen Felder und die Aktionen zum Prüfen und Übernehmen.

**Praxistest.** Beide Durchläufe begannen mit einer eigenen Kopie derselben sechs Kartenobjekte aus V21.1. Die Gebinde und Kapazitäten sind Testwerte. „Base resin“ und „Hardener“ kommen in Fässern mit 50 und 25 kg bei Raumtemperatur, „Resin H1“ in 80-kg-Fässern mit der Lagervorgabe „Freezer“.

| Bedienweg     | Erste Hürde und Korrektur                                                                                                                                                                                                                          | Gespeichertes Ergebnis                                                                                                                                                            |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Manuell       | Die Materialien zuerst in „Materials“ anlegen. „Plant data → Model check“ führt von der fehlenden Zuordnung zum richtigen Platz und vom Einheitenfehler zum Gebinde. Die absichtlich falsche Angabe 50 L anhand der Vorgabe auf 50 kg berichtigen. | Beide Rohstoffe am gemeinsamen Lager und am Anlieferplatz, Resin H1 am Abholplatz. M1 in „Equipment“ auf 280 kg setzen und die Freigabe für Resin H1 bestätigen. Kein Chat nötig. |
| Mit Assistenz | Die Testantwort enthält das vorhandene Lager als neuen Vorschlag. Der Namens- und Typabgleich verwendet das vorhandene Objekt. Die falsche Einheit blockiert die Übernahme. Im Vorschlag korrigieren, Änderungen prüfen und übernehmen.            | Dieselben drei Materialien, Verweise und 280 kg. Die Fachkraft bestätigt die Freigabe wie beim manuellen Weg in „Equipment“.                                                      |

**Gegenprobe.** Beim Wechsel der Einheit bleibt die Zahl unverändert. Ohne Dichte wäre eine Umrechnung von Volumen in Masse unbegründet. Der Test korrigiert einen Übertragungsfehler. Eine Lagerzuordnung erzeugt keinen Anfangsbestand. Die Freigabe erzeugt hier einen leeren Mischschritt. Nach erneutem Öffnen zeigen beide Wege dieselben noch offenen Prozess- und Personalfragen. Kein Auftrag und keine stillschweigend ergänzten Einsatzmengen.

**Prüfumfang und Reife.** Automatisierte Browserdurchläufe in Chromium auf Desktop und emuliertem Smartphone, Sichtprüfung schmaler und breiter Ansichten sowie Speichern und Wiederöffnen mit Next.js, FastAPI und isoliertem PostgreSQL. Die KI-Antworten stammen aus reproduzierbaren Testfällen. Die lokale Vorschau nutzt eine Beispielskizze und Beispielmaterialien ohne private Anfragen. Der Live-Anbieter, eine unabhängige Bedienprobe und echte Werksdaten stehen aus. Keine Produktionsveröffentlichung. Die subjektiven [Werte aus V21.1](#v211--28-dezember-2026) bleiben bis zur Rückmeldung bestehen. Die weiteren Bereiche wurden hier nicht neu bewertet.

**Nächster Versuch.** [V21.3](ROADMAP.md#v21--karte-anlagen-und-materialien) ergänzt die fehlenden Rezeptmengen für M1 und prüft, wie eine geänderte Gebindegröße die Verwendungen und den Platzbedarf beeinflusst.

## V21.1 · 28. Dezember 2026

**Stand auf [PR #196](https://github.com/paulzwecker/portfolio-app/pull/196).** Ein eigenes Werk lässt sich jetzt in Factory Twin leer starten, bearbeiten, speichern und aus „My plants“ erneut öffnen. Die erste Teilaufgabe des Northstars ist damit in der Anwendung nachvollziehbar. Der Aufbau eines produzierenden Harz- und Prepregwerks erfordert als Nächstes Materialstamm, Freigaben und Rezept.

**[Praxistest](../../apps/web/e2e/plant-setup.spec.ts).** Ausgangspunkt waren zwei leere private Werke mit 160 × 100 m und derselben synthetischen, bemaßten Skizze. Wir haben einen Ausschnitt aufgebaut. Weitere Produktionslinien, Schichten und reale Kundendaten waren nicht Teil der Prüfung.

| Bedienweg | Eingabe und Korrektur                                                                                                                                                                                                                          | Nach dem Wiederöffnen                                                                                                                                                 |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ohne KI   | Hallenwand auf der lokalen Bildunterlage mit zwei Punkten und 60 m skalieren. Gebäude, Rohstofflager, Tiefkühllager, M1, Anlieferung und Abholung einzeln setzen. Beide Übergabepunkte M1 zuweisen. Das Tiefkühllager bei X = 86 m platzieren. | Sechs Objekte, beide Zuordnungen, kein Auftrag. Kein Chat-Aufruf. Die Bildunterlage bleibt nur im Browser beim zugehörigen Werk.                                      |
| Mit KI    | Dasselbe Bild im Chat mit der bekannten Hallenbreite und den Zuordnungen anfordern. Das Modell lieferte sechs Vorschläge. X des Tiefkühllagers vor der Übernahme von 85 auf 86 m ändern.                                                       | Dieselben Positionen, Abmessungen, Kapazitäten und Zuordnungen. Eigene Kennungen und gesonderte Herkunftshinweise. Keine Bilddaten im Werksdokument und kein Auftrag. |

**Prüfumfang.** Browserdurchläufe auf Desktop und Smartphone mit Next.js, FastAPI und isoliertem PostgreSQL. Ein unabhängiges KI-Modell erhielt im lokalen Test die aus dem Editor erstellte Anfrage, Skizze und Antwortstruktur. Die Antwort durchlief die API-Prüfung mit Testanmeldung und wurde im Browser in die reguläre Vorschlagsprüfung eingespeist. In den wiederholbaren Browser-Tests ersetzen feste Antworten den Anbieter. Der produktive KI-Dienst, unbemaßte Handskizzen, die Bedienung durch eine externe Fachkraft und echte Werksdaten sind offen. Keine Veröffentlichung.

**Bedienprobe und Gegenprobe.** Beim schnellen Verlassen während des Speicherns konnte die letzte Zuordnung fehlen. „My plants“ wartet jetzt auf die Bestätigung. Bei einem Revisionskonflikt bleibt das Werk zur Wiederherstellung offen. Eine kompaktere Ansicht hält die Skizze auf kurzen Displays beim Korrigieren sichtbar. Der manuelle Weg bleibt ohne Chat erreichbar. Ein importiertes Modell mit freigegebenen Routen startet ohne Nachfrage. Ein einzelner manueller Auftrag bleibt über 52 Wochen ein Auftrag. Die öffentliche Kopie und das zuerst angelegte Werk bleiben getrennt.

**Veränderung gegenüber V20.11.** Die Werte bleiben subjektive Orientierung. Alle übrigen Bereiche behalten ihre [Ausgangswerte](#v2011--28-dezember-2026) und wurden hier nicht neu bewertet.

| Bereich                          | Bisher | Jetzt | Beleg und offene Grenze                                                                                                |
| -------------------------------- | -----: | ----: | ---------------------------------------------------------------------------------------------------------------------- |
| Werksstruktur und Stammdaten     |   85 % |  88 % | Eigene, dauerhaft getrennte Werke ab leerer Karte. Eine vollständige Materialkette fehlt im Test.                      |
| KI-gestützte Modellierung        |   55 % |  60 % | Ein Modell übersetzt eine bemaßte Skizze in sechs korrigierbare Objekte. Freie Skizzen eines Kunden stehen aus.        |
| Visualisierung und Bedienbarkeit |   45 % |  50 % | Einstieg, Speicherrückmeldung und Korrektur in beiden Bildschirmgrößen geprüft. Nutzerprobe ohne Einweisung steht aus. |

**Entscheidung.** V21.2 bleibt vorn. Wir prüfen, ob eine Fachkraft am selben Mischer zwei Rohstoffe und das erzeugte Harz bis zu den Materialplätzen verfolgen und falsche Einheiten korrigieren kann. Eine unklare Zuordnung fällt dadurch bereits vor einem Simulationslauf auf.

## V20.11 · 28. Dezember 2026

**Einordnung.** Am Beispielwerk können wir mit einer Fachkraft bereits eine Studie durchführen. Mit [V20.11 auf PR #196](https://github.com/paulzwecker/portfolio-app/pull/196) kann die Fachkraft für neue Experimente Genauigkeitskriterien wählen und die Konvergenz verfolgen. Ob sie ihr eigenes Werk ohne Entwicklerhilfe einrichten und eine Entscheidung aus realen Schichtdaten ableiten kann, ist offen.

**Automatisierte Prüfung am Stand [d01394a](https://github.com/paulzwecker/portfolio-app/commit/d01394ae4125fb978a62e9764ed67f72aa520853).** Lokal bestanden 26 Browserprüfungen auf Desktop und Mobilgeräten. 14 prüfen [Anlagen](../../apps/web/e2e/plant-equipment.spec.ts), [Materialien](../../apps/web/e2e/plant-materials.spec.ts) und [Verknüpfungen](../../apps/web/e2e/plant-model-links.spec.ts) am vorhandenen Werk. 12 prüfen [Assistenzvorschläge](../../apps/web/e2e/plant-assistant-objects.spec.ts) mit lokalen Beispielen oder vorgegebenen Antworten. Die fachliche Qualität eines realen KI-Entwurfs bleibt offen.

**Erste Hürde.** Im Projektarchiv ließ sich ein leerer lokaler Entwurf über „Project → New plant“ bei 390 und 1.440 Pixeln ohne KI anlegen und erneut öffnen. In der [Hauptansicht](../../apps/web/src/app/lean-or-leave/site-builder/builder.tsx) fehlt „New plant“. Beim [ersten Laden ohne privaten Stand](../../apps/web/src/app/lean-or-leave/site-builder/twin-api.ts) erscheint das Beispielwerk. Ein vollständiger Vergleich beider Bedienwege ab einem leeren privaten Werk fehlt.

**Ausgangswerte aus der ersten Produkteinschätzung.** Die Prozentwerte sind subjektive Orientierungswerte je Bereich. Sie messen weder Testabdeckung noch Datenqualität oder verbleibenden Entwicklungsaufwand. Es gibt keine gewichtete Gesamtnote.

| Bereich                              | V20.11 | Woran wir Fortschritt erkennen                                                   |
| ------------------------------------ | -----: | -------------------------------------------------------------------------------- |
| Werksstruktur und Stammdaten         |   85 % | Eigenes Werk leer aufbauen und mit allen Verweisen wieder öffnen                 |
| Anlagen, Rezepte und Wechselzeiten   |   80 % | Ein Rezept auf einem Mischer ändern und die übrigen Freigaben erhalten           |
| Personal und Qualifikationen         |   75 % | Eine fehlende Qualifikation erkennen und eine qualifizierte Vertretung einteilen |
| Materialfluss und Logistik           |   70 % | Eine Ladeeinheit über Abholung, Lagerung und Bereitstellung verfolgen            |
| Modularer Prozesseditor              |   60 % | Wirkung einer selbst gezeichneten Regel im Werkskalender belegen                 |
| Produktionsplanung                   |   60 % | Bei einem gemeldeten Verzug umplanen und den ursprünglichen Plan erhalten        |
| Simulationsengine                    |   80 % | Dieselbe Charge im Einzelversuch und im Kalender fachlich erklären               |
| Monte-Carlo-Experimente              |   85 % | Verteilungen und Unterschiede bei gleicher Nachfrage reproduzieren               |
| KI-gestützte Modellierung            |   55 % | Eine echte Wertstromkarte prüfen und Vorschläge im Editor korrigieren            |
| KI-gestützte Ergebnisanalyse         |   35 % | Eine Vermutung am betroffenen Los mit einer Gegenprobe überprüfen                |
| Visualisierung und Bedienbarkeit     |   45 % | Eine Fachkraft erledigt die Aufgabe ohne KI und ohne Einweisung                  |
| Modellvalidierung und Kalibrierung   |   15 % | Vorab vereinbarte Toleranzen in einer zweiten Periode einhalten                  |
| Automatische Optimierung             |   10 % | Eine umsetzbare Alternative im selben Auftragsprogramm nachweisen                |
| Wirtschaftliche Projektbewertung     |    5 % | Zahlungsströme aus belegten Annahmen und tatsächlich lieferbarer Menge ableiten  |
| Integration realer Unternehmensdaten |    5 % | Freigegebene Werksdaten mit Herkunft und Zeitbezug übernehmen                    |

**Plausibilität und Entscheidung.** Eine neu freigegebene Produktionsroute erzeugt im Werk keine Kundennachfrage. Bei fehlendem Plan kann die [Standardplanung](../../apps/web/src/app/lean-or-leave/site-builder/week-defaults.ts) aus verfügbaren Routen Beispielaufträge bilden. Deshalb prüfen wir den leeren Start auch nach der ersten gültigen Route. Erst eine bewusste Auswahl darf Testaufträge hinzufügen. [V21.1](ROADMAP.md#v21--karte-anlagen-und-materialien) hat Vorrang vor einem zweiten Industriezweig und der nächsten Simulationsmethode. Die Abnahme durch eine Fachkraft und die Validierung an echten Schichten stehen aus.
