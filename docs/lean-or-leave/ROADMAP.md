# ROADMAP für Lean or Leave

[Produktziel](NORTHSTAR.md) · [Beispielwerk 07](BEISPIELWERK.md) · [Architektur](ARCHITEKTUR.md) · [Vorhandenes Spiel](../architecture/personal-universe.md#lean-or-leave)

**Stand 20. Dezember 2026. Aktuell ist Runde 0.** Wir prüfen zuerst die Bedienidee. Die nächste Umsetzung ist ausschließlich 1.1, sobald die Rückmeldung zum Entwurf eingearbeitet und die Richtung bestätigt ist. Das bestehende Spiel bleibt unverändert.

## Runde 0 gemeinsam prüfen

- [x] **0.1 Ziel und Beispieldaten festhalten.** Der [Northstar](NORTHSTAR.md) benennt die Entscheidung. Die Beispielwerte lassen sich mit der [Werksbeschreibung](BEISPIELWERK.md) prüfen.
- [ ] **0.2 Bedienung beurteilen.** Im PDF-Entwurf oder anhand der folgenden Aufgaben die Trennung von Werkskarte, Prozessmodell und Eigenschaften prüfen. Rückmeldung und Konsequenz im Protokoll festhalten.

| Testaufgabe                                                                             | Erwartung an den Entwurf                                                                                                             |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| M3 soll statt 500 kg künftig 600 kg fassen. Wo würdest du den Wert ändern?              | Die Auswahl des Mischers öffnet seine Eigenschaften. Abmessungen und Kapazität sind als verschiedene Angaben erkennbar.              |
| Für H1 soll die Mischzeit geändert werden. Wo würdest du suchen?                        | „Harz mischen“ zeigt die produktabhängige Zeit und verweist auf die zugelassenen Mischer. Die Kapazität von M3 bleibt an der Anlage. |
| Eine Rolle muss umgespult werden. Wo geht sie hin und woher kommt die nächste Freigabe? | Im Prozess ist der Nacharbeitsweg sichtbar. Über U1 lässt sich der Standort im Werk wiederfinden.                                    |

Die PDF-Seiten zeigen mögliche Auswahlzustände. Ziehen, Eingeben und Speichern werden erst in den folgenden Vorschauen getestet. Wenn sich eine Eigenschaft am falschen Ort anfühlt, zuerst die Zuordnung im Entwurf korrigieren.

## So arbeiten wir

1. **Vor jeder Runde** eine offene Frage, eine kleine Änderung und einen beobachtbaren Erfolg auswählen. Was erst später geprüft wird, bleibt explizit offen.
2. **Pro Runde** eine isolierte Vorschau mit zurücksetzbaren Beispieldaten, einem kurzen Testweg und den bekannten Grenzen liefern. Änderungen am bestehenden Spiel separat absichern.
3. **Gemeinsam testen.** Festhalten, was funktioniert, was irritiert und was fehlt. Übernehmen, korrigieren und erneut zeigen oder begründet zurückstellen. Vor der nächsten Runde die Rückmeldung und die Entscheidung dokumentieren. Eine ausstehende Rückmeldung bleibt offen.
4. **Stand pflegen.** Oben den nächsten Test und unten den Nachweis eintragen. Erst nach fachlicher Abnahme das Kästchen setzen. Automatisierte Tests, persönliche Abnahme und Veröffentlichung sind getrennte Schritte. Die [Freigaberegeln](../../AGENTS.md) bleiben bestehen.

## 1. Karte und Eigenschaften

- [ ] **1.1 Einen Mischer platzieren.** In einer kleinen Halle stehen M1 und M2. M3 aus der linken Palette auf das Raster ziehen, auswählen, Breite von 6 auf 7 m und Nutzmenge von 500 auf 600 kg ändern. Nur die Breite verändert den Grundriss. Ungültige Eingaben erklären, letzte Änderung zurücknehmen und die Vorlage zurücksetzen. Am Handy antippen und platzieren. **Feedback:** Sind Auswahl, Raster und Feldgruppen verständlich? Noch keine dauerhafte Speicherung oder Simulation.
- [ ] **1.2 Eine eigene Kopie behalten.** Eine bearbeitete Karte lokal speichern, neu laden und duplizieren. M3 in der Kopie verschieben. Das Original und der Spielstand müssen gleich bleiben. **Feedback:** Ist erkennbar, welche Fassung du gerade bearbeitest?
- [ ] **1.3 Lager und Wege testen.** Freezer, Auftaufläche, Regal und Übergabepunkte platzieren. Den Weg um ein Hindernis führen. Längen und Platzgrenzen prüfen. **Feedback:** Lässt sich die tatsächliche Abholstelle darstellen?

## 2. Prozess und erster Materialdurchlauf

- [ ] **2.1 Prozess zeichnen.** „Harz mischen“ mit M3 verbinden, den Freezer einfügen und zwischen Prozess und Standort wechseln. Eine unzulässige Zuordnung gezielt auslösen und am markierten Element korrigieren. **Feedback:** Ist klar, ob eine Änderung für die Anlage oder für Produkt A gilt?
- [ ] **2.2 Einen Batch verfolgen.** Die erste ausführbare Kette umfasst M3, Transport, Freezer, Auftauen und F1. Die Zeiten aus der [Rechenprobe](BEISPIELWERK.md) nachstellen. Dieselbe Eingabe erzeugt dasselbe Protokoll. **Feedback:** Ist die Wartezeit bis zur ersten Entnahme nachvollziehbar?
- [ ] **2.3 Eine Gutrolle herstellen.** Oberfilm, Unterfilm und Fasern zusammenführen, Mutterrolle teilen und Freigabe prüfen. Unterfilm entfernen und wieder zuführen. Die Tape Line muss warten und anschließend genau eine reservierte Menge verbrauchen. **Feedback:** Kannst du den fehlenden Eingang direkt finden?

## 3. Abweichungen und gemeinsame Ressourcen

- [ ] **3.1 Einen Fehler verfolgen.** Zwei Vollbreitenausschnitte und eine Langsamfahrzone prüfen. Entstehung, Entdeckung und Zeitverlust je Anlage zuordnen. **Feedback:** Stimmen Fehlerzählung, Abschnittslängen und Verlustzeiten?
- [ ] **3.2 Eine Rolle nacharbeiten.** Zwei Aufträge auf einen freigegebenen Umspuler schicken. Belegung, Personal, Rückführung, Nachprüfung und endgültige Sperre testen. **Feedback:** Passt der Weg zur tatsächlichen Nacharbeit?
- [ ] **3.3 Material bereitstellen.** Wareneingang, Freigabe, Transportauftrag, Kanban-Nachschub, 4-Grad-Raum und begrenzte Stellplätze verbinden. Eine verspätete Probe, danach einen fehlenden Stapler provozieren. **Feedback:** Sind beide Warteursachen unterscheidbar?
- [ ] **3.4 Schichtübergabe spielen.** Kalender je Anlage und Dienst, Qualifikationen, Pausen, Springer und geteilte Instandhaltung einführen. Samstag um 22 Uhr einen laufenden Auftrag beobachten. **Feedback:** Welche Arbeit wird beendet, unterbrochen oder übergeben?
- [ ] **3.5 Eine Fertigungskampagne ändern.** Für eine Anlage 8 und 16 Rollen vergleichen. Reinigung je Rolle, Harzwechsel und externe Vorbereitung getrennt zählen. **Feedback:** Ist der Zielkonflikt zwischen Wechselzeit, Bestand und Liefertermin sichtbar?

## 4. Entscheidungen vergleichen

- [ ] **4.1 Wochenendbetrieb prüfen.** Varianten A, B und C mit gemeinsamem Start, gleichen Aufträgen und paarweise identischen Zufallseingaben vergleichen. Geänderte Werte und nicht vergleichbare Läufe kennzeichnen. **Feedback:** Welcher zusätzliche Dienst hat für die Gutmenge einen messbaren Effekt?
- [ ] **4.2 Engpass gegenprüfen.** Vom verspäteten Auftrag zu einer Warteursache springen. Nur eine Ressource verändern, erneut rechnen und Unterschiede samt Streuung anzeigen. **Feedback:** Würdest du auf dieser Grundlage einen weiteren Versuch im Werk planen?
- [ ] **4.3 Modell kalibrieren.** Mit freigegebenen anonymisierten Schichtverläufen zuerst Parameter schätzen und anschließend andere Zeiträume prüfen. Toleranzen für Menge, Wechsel, Bestände und Wartezeiten vor dem Vergleich vereinbaren. **Feedback:** Für welche Entscheidungen reicht die Übereinstimmung?

## Protokoll

| Datum und Schritt | Stand und Nachweis                                                                                                                                                           | Rückmeldung und Folge                                                                                           |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 20.12.2026, 0.1   | [Bestand aus PR #158](https://github.com/paulzwecker/portfolio-app/pull/158) und Werksaufnahme in Ziel, Beispiel und [Modellgrenzen](ARCHITEKTUR.md) überführt. Nur Planung. | Vorgegeben sind eine modulare Karte, Fließdiagramme und anklickbare Eigenschaften. Zuerst 0.2 gemeinsam prüfen. |

Für den nächsten Eintrag genügen Schritt, Version oder Vorschau, getestete Aufgabe, Beobachtung, Entscheidung und offener Punkt. Änderungen an der Reihenfolge begründen wir hier.
