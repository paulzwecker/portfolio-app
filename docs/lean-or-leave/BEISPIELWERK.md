# Werk 07 als Beispiel für die Werksaufnahme

[Northstar](NORTHSTAR.md) · [Roadmap](ROADMAP.md) · [Architektur](ARCHITEKTUR.md)

**Planungsstand 0.1.** Diese Vorlage beschreibt die erste Parametrierung für den Site Builder. Sie lässt sich heute als Testfall lesen. Eine Importfunktion ist noch offen. Die [bestehenden Spielwerte](../../apps/web/src/app/lean-or-leave/parameters.ts) bleiben unverändert.

**Herkunft der Werte** wird im Builder pro Feld sichtbar. „Vorgabe“ stammt aus der Werksbeschreibung. „Beispiel“ ist eine frei änderbare Annahme. „Offen“ bezeichnet eine Regel, deren tatsächliche Ausprägung wir beim Test prüfen wollen. Geänderte Felder zeigen den eigenen Wert neben der Vorgabe. Ein zurückgesetztes Feld übernimmt wieder seine Ausgangsregel.

## Raum und Anlagen

Beispielhalle mit 60 × 40 m. Ursprung oben links, x nach rechts, y nach unten. Die Position beschreibt die linke obere Ecke des Grundrisses. Beim Verschieben werden angeschlossene Wege neu geprüft. Alle Maße, Stellplätze und Zuordnungen in dieser Tabelle sind Beispiele.

| Element                  | Position x / y in m | Breite × Tiefe in m | Weitere Werte                                                                |
| ------------------------ | ------------------- | ------------------- | ---------------------------------------------------------------------------- |
| M1, M2                   | 2 / 3 und 9 / 3     | je 5 × 4            | 250 bzw. 350 kg pro Batch                                                    |
| M3                       | 16 / 3              | 6 × 4               | 500 kg, zwei Personen, beide Film Lines zugelassen                           |
| Freezer und Auftaufläche | 25 / 2 und 36 / 2   | 9 × 6 und 8 × 6     | 18 bzw. 8 Stellplätze                                                        |
| Kühlraum und Labor       | 46 / 2 und 53 / 2   | je 5 × 6            | 4 °C mit 6 Plätzen, Labor mit 3 Prüfplätzen                                  |
| F1, F2                   | 3 / 16 und 3 / 24   | je 9 × 5            | je zwei Personen                                                             |
| T1, T2                   | 22 / 16 und 22 / 24 | je 13 × 5           | je drei Personen für A, vier für B                                           |
| S1, S2                   | 42 / 16 und 42 / 24 | je 7 × 5            | je zwei Personen                                                             |
| U1, U2                   | 53 / 16 und 53 / 24 | je 5 × 5            | zwei beispielhafte Umspuler, je zwei Personen aus dem Tape- und Slitter-Team |

**Puffer und Versorgung.** Vorgesehen sind je ein Film- und Tape-Puffer mit 8 bzw. 6 Plätzen, Wareneingang, Faser- und Papierlager, Sperrlager und Versand. Am Beispielregal von T1 liegen höchstens 4 Faserspulen. Sobald nur noch eine verfügbar ist, wird einmalig bis auf 4 nachbestellt. Offene Nachfüllaufträge zählen mit. Bei vollem Zielplatz wartet der Transport am Ausgangspunkt.

**Wegprobe.** Vom Übergabepunkt von M3 bei (19, 7) über (19, 12) und (29, 12) zum Freezer bei (29, 8) sind es 5 + 10 + 4 = 19 m. Vorerst gelten 60 bis 90 Minuten als gesamte Transportdauer. Für die spätere Distanzrechnung ersetzt die Summe aus Warte-, Lade-, Fahr- und Entladezeit diese Pauschale. Die Fahrzeit ergibt sich aus Strecke geteilt durch Geschwindigkeit. Beispiel mit 60 m/min und 60 m Umweg bei sonst gleichen Bedingungen ergibt eine zusätzliche Minute. Keine Fahrzeit doppelt ansetzen.

## Material und Arbeitsgänge

| Arbeitsgang              | Vorgabe                                                                                                                           | Startwert oder offene Regel                                                                                                                                                                                                                   |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mischen                  | Drei Mischer, 7 bis 10 h je nach Harz. Ein Harzlos beliefert genau eine Film Line.                                                | H1 dauert 7 h, H2 dauert 10 h. M3 erzeugt im Beispiel ein Los mit fünf Gebinden à 100 kg. Die Bindung gilt für alle Gebinde gemeinsam.                                                                                                        |
| Kühlkette                | Harz zuerst in den Freezer. 100 h zulässige Zeit bei Raumtemperatur ab Batchende. Auftauen dauert 18 h.                           | Transport und Auftauen zählen im Beispiel, der Freezer pausiert die Uhr. Mindestkühlzeit im Test 0 h. Zwischenrollen direkt weiter oder bei Rückstau kühlen. Die 4-°C-Regel ist offen, deshalb läuft das Referenzlos nicht durch diesen Raum. |
| Film und Tape            | Harz auf Papier auftragen. Zwei Filme und Fasern treffen an der Tape Line zusammen. Freigaben sind produktabhängig.               | A nutzt F1 oder F2 und T1 oder T2. B ist auf F2 und T2 beschränkt. Ein Filmpaar für A liefert zwei Mutterrollen. Die kürzere Outlife gilt weiter.                                                                                             |
| Schneiden                | Etwa 10 bis 30 m/min je nach Fehlerbild. Unzulässige Fehler erfordern Stopp und Vollbreitenausschnitt.                            | Bei A 25 m/min frei, 10 m/min im markierten Abschnitt, 5 min Stopp je Schnitt als erste Annahme. Mindestlänge und Verbindung kurzer Stücke sind offen.                                                                                        |
| Umspulen                 | Umspulmaschinen für Nacharbeit vorhanden.                                                                                         | Gesperrte Mutterrolle auf U1 oder U2, Nachprüfung, dann Slitter oder Sperrlager. Im Beispiel ein Durchlauf bei 20 m/min plus 10 min Rüsten. Tatsächlicher Einsatzpunkt und Anzahl offen.                                                      |
| Prüfen und bereitstellen | Proben nach jeder Stufe, vorläufig weiterproduzieren, solange kein Verdacht besteht. Späte Beanstandung kann Nacharbeit auslösen. | Wareneingang und Prozessproben teilen drei Plätze. Zunächst nach Eingangszeit, als Versuch nach drohendem Materialmangel. Versand nach Freigabe aller betroffenen Lose.                                                                       |

Die Beispielroute wird für jeden Schritt einzeln qualifiziert. Zwei frei einsetzbare Film Lines für A erlauben keinen Wechsel der Film Line mitten in einem Harzlos. Nacharbeit und normaler Ausschuss sind verschiedene Ausgänge.

## Von Hand prüfbare Fälle

1. **Freigabe der Bereitstellung.** H1 beginnt Montag 06 Uhr und endet 13 Uhr. Bei zwei Fahrten à 60 min, sofortigem Auslagern nach Einlagerung und 18 h Auftauen steht das Harz Dienstag 09 Uhr bereit. Ohne weitere Wartezeit bleiben 80 h Outlife. Ein offener Verdachtsfall verhindert die Entnahme.
2. **Mengenerhaltung für A.** 1.000 m Oberfilm und 1.000 m Unterfilm bei 1 m Breite und je 40 g Harz pro m² benötigen zusammen 80 kg Harz. Mit genügend Fasern entstehen zwei Mutterrollen à 500 m. Bei 1.000 mm Breite, 10 mm Randabzug insgesamt und 6,35 mm Breite je Band passen 155 volle Bahnen nebeneinander.
3. **Fehlerverlust.** 500 m bei 25 m/min brauchen 20 min. Zwei getrennte Stopps à 5 min ergeben 30 min vor Langsamfahrt. Wenn insgesamt 20 m mit 10 statt 25 m/min laufen, kommen 1,2 min hinzu. Bei zwei Ausschnitten von je 1 m verbleiben 498 m vor weiteren Verlusten. Überlappende Langsamfahrzonen nur einmal rechnen.
4. **Engpass bei Nacharbeit.** Zwei Rollen zu je 500 m treffen gleichzeitig ein. Nur U1 ist zugelassen. Bei freiem Team und ohne weitere Wartezeiten dauert jeder Auftrag 35 min, der zweite endet nach 70 min. Ein zusätzlicher Umspuler hilft nur bei passender Zulassung und verfügbarem Personal.

## Wochenendversuch

Als Beispiel starten alle Varianten Montag 06 Uhr mit demselben Bestand, denselben Aufträgen und Paaren von Zufallsstartwerten. Bis zum folgenden Montag 14 Uhr rechnen. Damit lässt sich auch der Wiederanlauf beobachten. Den 7-Tage-Vergleich bis Montag 06 Uhr und die folgenden 8 h getrennt ausweisen. Ergebnisse liegen noch nicht vor.

| Variante             | Produktion                                                                         | Labor, Logistik und Instandhaltung                                                  |
| -------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| A, heutiger Kalender | Mischer durchgehend, übrige Anlagen Samstag 22 Uhr bis Sonntag 22 Uhr ohne Betrieb | Beispielhaft während der Pause keine reguläre Besetzung, tatsächliche Dienste offen |
| B, Produktion 24/7   | Drei zusätzliche Schichten mit passender Besetzung                                 | Wie A                                                                               |
| C, Gesamtwerk 24/7   | Wie B                                                                              | Auch die Dienste sind durchgehend besetzt                                           |

**Beispielaufträge.** Für A mit H1 sind 20 Mutterrollen bis Donnerstag 14 Uhr und 10 weitere bis Montag 06 Uhr fällig. Für B mit H2 sind 30 Rollen bis Montag 06 Uhr fällig. Für die Vergleichbarkeit gelten hier zunächst dieselben Abmessungen wie für A. Das Beispiel startet je Produkt mit einem freigegebenen gefrorenen Los aus M1 oder M2, einem freigegebenen Filmpaar und einer Mutterrolle. Die übrigen Materialien stehen im Referenzlauf ausreichend zur Verfügung. Beim Versuch zu Lieferproblemen reduzieren wir gezielt einen Bestand. Ist die Nachfrage bereits vor dem Wochenende gedeckt, bleibt das ein gültiges Ergebnis. Ein zusätzlicher Versuch mit höherer Nachfrage bekommt eine eigene Ausgangslage.

**Betriebsregeln zum Start.** Für Mischen und Film getrennte Personalgruppen, für Tape und Slitter eine gemeinsame. Springer decken Pausen nach Qualifikation ab. Beispiel je besetzter Schicht mit 6 Personen am Mischen, 4 an Film, 12 für Tape, Slitter und Umspulen plus je einem Springer. Eine gemeinsame Instandhaltung und ein Stapler. Früh-, Spät- und Nachtschicht arbeiten mit 100 %, 94 % und 87 % der Nennleistung der Linien. Zum geplanten Stopp unterbrechen die betroffenen Anlagen im Beispiel den Auftrag mit Restzeit. Der tatsächliche Umgang mit laufenden Rollen ist offen.

**Weitere isolierte Gegenproben.** Zuerst 8 gegenüber 16 Mutterrollen je Kampagne an T1. Pro Rollenwechsel 16 min Reinigung, beim Harzwechsel stattdessen 85 min, bei verpasster externer Vorbereitung zusätzlich 30 min. Danach separat Besetzung, zulässigen WIP oder Lagerfläche verändern. Jeweils nur einen Hebel ändern, den neuen Engpass beschreiben und mit einer Gegenprobe prüfen.

**Auswertung.** Gutfläche entspricht der Summe verkaufsfähiger Bandbreite in Metern mal freigegebener Länge je Abschnitt. Termintreue ist der Anteil pünktlich und vollständig gelieferter fälliger Aufträge. Gutfläche je bezahlter Stunde bezieht alle beteiligten Dienste ein. Bei leerem Nenner bleibt der Wert offen. Zusätzlich je Stufe Wartezeit nach Ursache, Spitzenbestand, Überalterung, Fehler je 1.000 geprüfte Meter und Nacharbeit ausweisen. Fehler nach Entstehungs- und Entdeckungsort getrennt auswerten.
