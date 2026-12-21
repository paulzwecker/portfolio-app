# ROADMAP für Lean or Leave

[Produktziel](NORTHSTAR.md) · [Beispielwerk 07](BEISPIELWERK.md) · [Architektur](ARCHITEKTUR.md) · [Vorhandenes Spiel](../architecture/personal-universe.md#lean-or-leave)

**Stand 20. Dezember 2026 · Erste testbare Fassung.** Die Rückmeldung zum Entwurf ist eingearbeitet. Vor dem ersten simulierten Batch prüfen wir die Bedienung am Beispielwerk 07. Das bestehende Spiel bleibt eigenständig.

## Erste Testfahrt

Über „Site Builder“ auf der Einführung oder direkt über `/lean-or-leave/site-builder` öffnen. Das Beispiel ist fiktiv. Änderungen werden im aktuellen Browser gespeichert. Im Menü „Projekt“ vor einem Versuch die eigene Fassung exportieren. Dort lässt sich das Beispiel wiederherstellen, ein Werk neu anlegen oder eine Kopie importieren.

| Bereich    | Test                                                                                                                                                            | Erwartung                                                                                                                          |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Gelände    | „Gesamtwerk“ öffnen. Zum Produktionsbereich wechseln, die Halle versetzen und die Trennwand drehen.                                                             | 800 × 500 m. Eine reine Verschiebung der Halle nimmt eingeschlossene Anlagen, Wände und Wege mit. Die Außenstraßen bleiben liegen. |
| M3         | Nutzmenge von 500 auf 600 kg erhöhen. Anschließend die Breite von 11 auf 14 m ändern. Einen Abholplatz versetzen und das Wartungsintervall des Antriebs ändern. | Nur die Breite ändert die Stellfläche. Übergabeplätze folgen der Anlage. Rückgängig und Wiederholen arbeiten pro Änderung.         |
| Produkte   | „Harz H1 mischen“ in Comet öffnen. Stückliste und Phasen ansehen. Bei den Lieferwegen M3 → F2 mit Boreal vergleichen.                                           | Die Freigabe fehlt bei Comet und besteht bei Boreal. Eine Änderung betrifft nur die gewählte Verbindung dieses Produkts.           |
| Nacharbeit | Für den Oberfilm U2 ergänzen. Danach beim Mischer nach derselben Einstellung suchen.                                                                            | Nacharbeit ist nach Film, Tape, Schneiden und Umspulen frei konfigurierbar. Beim Mischen ist sie ausgeschlossen.                   |
| Schicht    | In „Personal“ F06 suchen und für M3 freigeben. Dann die Person der Nachtschicht zuordnen.                                                                       | Erst 23, dann 24 besetzte Plätze in der Frühschicht. Bei der Versetzung fehlt wieder eine Person. Niemand zählt zweimal.           |
| Kopie      | Exportieren, leeres Werk anlegen und die Datei wieder importieren.                                                                                              | Stücklisten, Positionen, Zuordnungen und persönliche Änderungen bleiben erhalten. Der Spielstand ist unverändert.                  |

**Rückmeldung für diese Runde** · Lässt sich eine echte Fertigung mit Maschinen, Übergabeplätzen und erlaubten Lieferpaaren verständlich beschreiben? Welche Regel wäre als Erstes für einen echten Harzbatch nötig?

## So arbeiten wir

1. **Vor jeder Runde** eine offene Frage, eine kleine Änderung und einen beobachtbaren Erfolg auswählen. Was erst später geprüft wird, bleibt explizit offen.
2. **Pro Runde** eine isolierte Vorschau mit zurücksetzbaren Beispieldaten, einem kurzen Testweg und den bekannten Grenzen liefern. Änderungen am bestehenden Spiel separat absichern.
3. **Gemeinsam testen.** Festhalten, was funktioniert, was irritiert und was fehlt. Übernehmen, korrigieren und erneut zeigen oder begründet zurückstellen. Vor der nächsten Runde die Rückmeldung und die Entscheidung dokumentieren. Eine ausstehende Rückmeldung bleibt offen.
4. **Stand pflegen.** Oben den nächsten Test und unten den Nachweis eintragen. Erst nach fachlicher Abnahme das Kästchen setzen. Automatisierte Tests, persönliche Abnahme und Veröffentlichung sind getrennte Schritte. Die [Freigaberegeln](../../AGENTS.md) bleiben bestehen.

## 1. Karte und Eigenschaften

- [ ] **1.1 Einen Mischer platzieren.** Im Beispielwerk M3 auswählen, Breite von 11 auf 14 m und Nutzmenge von 500 auf 600 kg ändern. Einen vierten Mischer aus der Palette hinzufügen. Nur die Breite verändert den Grundriss. Ungültige Eingaben erklären, letzte Änderung zurücknehmen und die Vorlage zurücksetzen. Am Handy antippen und platzieren. **Feedback:** Sind Auswahl, Raster und Feldgruppen verständlich? Die Vorschau enthält bereits lokale Speicherung. Die Anbindung der Engine folgt nach der Rückmeldung.
- [ ] **1.2 Eine eigene Kopie behalten.** Eine bearbeitete Karte lokal speichern, neu laden und als JSON für einen zweiten Versuch sichern. M3 in der Kopie verschieben. Das Original und der Spielstand müssen gleich bleiben. **Feedback:** Ist erkennbar, welche Fassung du gerade bearbeitest?
- [ ] **1.3 Lager und Wege testen.** Freezer, Auftaufläche, Regal und Übergabepunkte platzieren. Luftlinien messen und die Anschlüsse prüfen. Befahrbare Wege um Hindernisse und belegte Stellplätze sind noch offen. **Feedback:** Lässt sich die tatsächliche Abholstelle darstellen?

## 2. Prozess und erster Materialdurchlauf

- [ ] **2.1 Prozess zeichnen.** „Harz mischen“ mit M3 verbinden, den Freezer einfügen und zwischen Prozess und Standort wechseln. Anlagenqualifikation und Lieferpaare prüfen. Lager als ausführbare Prozessschritte und die Verfügbarkeitsprüfung sind noch offen. **Feedback:** Ist klar, ob eine Änderung für die Anlage oder für Produkt A gilt?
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

| Datum und Schritt      | Stand und Nachweis                                                                                                                                                                                                        | Rückmeldung und Folge                                                                                                                |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 20.12.2026, 0.1        | [Bestand aus PR #158](https://github.com/paulzwecker/portfolio-app/pull/158) und Werksaufnahme in Ziel, Beispiel und [Modellgrenzen](ARCHITEKTUR.md) überführt. Nur Planung.                                              | Vorgegeben sind eine modulare Karte, Fließdiagramme und anklickbare Eigenschaften. Zuerst 0.2 gemeinsam prüfen.                      |
| 20.12.2026, 0.2        | Entwurf als Ausgangspunkt bestätigt. Gewünscht sind ein größeres Gelände, Hallen, Wände, Übergaben, Wartung, Phasen, Lieferpaare, Stücklisten, Schichtmatrix und Nacharbeit nach allen Fertigungsschritten außer Mischen. | Diese Regeln gemeinsam in der ersten editierbaren Fassung prüfen. Orange, Teal und Sand ersetzen die Entwurfsfarben.                 |
| 20.12.2026, Vorschau 1 | [Karte und Speicherung](../../apps/web/e2e/site-builder.spec.ts) sowie [Produkt- und Personaltest](../../apps/web/e2e/site-builder-workflows.spec.ts) decken die erste Testfahrt in Teilen ab.                            | Persönliche Abnahme offen. Die Schichtmatrix prüft gleichzeitige Besetzung. Zeitverlauf, Routensuche und Mengenbilanz bleiben offen. |

**Lokale Prüfung der Vorschau** · Produktionsbuild, Typprüfung und 76 gezielte Tests für Builder, Spiel und Zugriff bestanden. 13 Browsertests am lokalen Produktionsbuild auf Desktop und Mobilgeräten bestanden. Der zusätzliche Test für das Ziehen direkt aus einer offenen Texteingabe gilt nur auf dem Desktop. Ohne Anmeldung antwortete die geschützte Route lokal mit HTTP 401. Die separate Testdatei lief auch bei 320 und 390 Pixel Breite.

Für den nächsten Eintrag genügen Schritt, Version oder Vorschau, getestete Aufgabe, Beobachtung, Entscheidung und offener Punkt. Änderungen an der Reihenfolge begründen wir hier.
