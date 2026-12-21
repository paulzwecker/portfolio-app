# Werk 07 als Beispiel für die Werksaufnahme

[Northstar](NORTHSTAR.md) · [Roadmap](ROADMAP.md) · [Architektur](ARCHITEKTUR.md)

**Vorschau 2** · Die [ausführbare Vorlage](../../apps/web/src/app/lean-or-leave/site-builder/example.ts) lässt sich lokal bearbeiten und als JSON sichern. Alle exakten Maße, Belegungen, Materialien und Zeiten sind illustrative Testwerte. Die [bestehenden Spielwerte](../../apps/web/src/app/lean-or-leave/parameters.ts) bleiben unverändert.

## Raum und Anlagen

Das 800 × 500 m große Beispielgelände enthält fünf Hallen. Der Ursprung liegt links oben, X wächst nach rechts und Y nach unten. Die Tabelle gibt die linke obere Ecke in Metern an.

| Objekt        | X / Y                   | Breite × Tiefe | Beispiel                                                                        |
| ------------- | ----------------------- | -------------- | ------------------------------------------------------------------------------- |
| Prepreg-Halle | 290 / 186               | 136 × 90       | Zwei Linien, drei Mischer, zwei Umspuler, Lagerflächen und Fahrgänge            |
| Logistik      | 119 / 188               | 128 × 88       | Wareneingang                                                                    |
| Technik       | 476 / 185               | 118 × 92       | Labor mit drei Prüfplätzen                                                      |
| Rohstoffe     | 290 / 60                | 136 × 82       | Fasern und Papier                                                               |
| Versand       | 291 / 322               | 135 × 85       | Gekühlte Fertigwaren                                                            |
| M1, M2        | 296 / 198 und 311 / 198 | je 10 × 11     | 250 und 350 kg                                                                  |
| M3            | 326 / 197               | 11 × 12        | 500 kg, zwei Personen, Rührwerk alle 500 und Antrieb alle 1.500 Betriebsstunden |

**Anschlüsse und Distanzen** · Der rechte Abholanschluss von M3 liegt bei (337, 203). Der linke Rand des Freezers liegt auf derselben Höhe bei (346, 203). Die Luftlinie ist 9 m. Eine Trennwand versperrt den direkten Weg. Eine künftige Wegsuche soll den Fahrgang nutzen und Warte-, Lade- und Entladezeit gesondert berechnen. Die bisherige Transportpauschale von 60 bis 90 Minuten darf dabei nicht zusätzlich anfallen.

**Produkte und Personal** · Comet mit H1 und Boreal mit H2 haben getrennte Stücklisten und Freigaben. Der Ablauf von Comet erlaubt für Ober- und Unterfilm M3 → F1. Bei Boreal darf M3 F2 beliefern. Die Harzmengen dienen als Rechenbeispiel mit vollständiger Massenausbeute. Bei den Linien zählt die Stückliste je Arbeitsgang. Eine automatische Gesamtbilanz über alle Stufen fehlt noch. In jeder Schicht sind 24 synthetische Personen erfasst. Eine gezielte Lücke betrifft F06 und M3.

## Vier Prüfungen im Editor

| Versuch         | Eingabe                                                                                                                                                                                  | Prüfergebnis                                                                                                                                                                                                                               |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Stellfläche     | Auf der Karte AB1 bei M3 öffnen und den ganzen Batch ansetzen. In „Materialien“ anschließend bei Harz H1 die Menge pro Fass von 100 auf 125 kg ändern. In AB1 den Batch erneut ansetzen. | Bei 500 kg brauchen wir erst fünf, danach vier Fässer. Zunächst fehlt ein Platz. Im zweiten Fall reichen die vier freien Plätze aus. Die Rechnung geht von voller Nutzmenge und einem Platz je Fass aus. Die Änderung bucht keinen Zugang. |
| Wechsel         | In „Anlagen“ für M3 zwei und drei Personen vergleichen.                                                                                                                                  | H1 → H2 benötigt mit zwei Personen 20 min Rüsten und 40 min Reinigen. Bei drei Personen stehen 15 und 30 min in der Matrix. Für H2 → H1 fehlt der Dreipersonenwert. Die App schätzt ihn nicht.                                             |
| Maschinenrezept | M1 für Comet wählen und ein Rezept anlegen. Den Anteil von Basisharz A ändern. Dann M3 ansehen.                                                                                          | Bei M1 werden beim Anlegen 202,5 kg aus dem Grundrezept übernommen. M3 bleibt bei 405 kg. Ein eigenes Rezept gilt je Anlage, Produkt und Arbeitsgang.                                                                                      |
| Probe           | Unter „Prozesse“ in Comet „Harz H1 mischen“ und dann „Probe“ wählen. Zuerst nur den Meldeweg wechseln. Dann die Meldezeit von 20 auf 0 min setzen.                                       | Der Kanal allein ändert nichts. Die Zeit bis zum Befund fällt mit der kürzeren Meldezeit von 70 auf 65 min. Die Probe braucht weiterhin 15 min für den Transport. Ein Effekt auf die Produktion ist damit noch nicht belegt.               |

Der Anlieferplatz AN1 hat einen belegten und drei freie Plätze. Der Kanbanplatz von T1 ist im Beispiel den Fasern A zugewiesen. Ein Gebinde ist sein Meldebestand. Die Markierung löst noch keinen Transport aus. Materialplätze haben eine eigene Grundfläche. Beim Verschieben einer einzelnen Maschine bleiben sie vor Ort, ihre Zuordnung bleibt bestehen.

Die 16 Materialien der Vorlage umfassen alle Positionen der beiden Stücklisten und die fertigen Slit Tapes. Für Harz H1 und H2 sind 18 h Auftauen, 0 h zusätzliches Aufwärmen und 100 h zulässige Zeit bei Raumtemperatur eingetragen. Beide Vorbereitungszeiten lassen sich unabhängig ändern. Die Werte sind reine Modellparameter. Die Gefahrmerkmale sind im Beispiel leer. Daraus lässt sich keine Aussage zur tatsächlichen Gefährdung ableiten.

## Annahmen für die spätere Simulation

Die folgenden Beispiele zur zeitlichen Entwicklung, Materialbilanz und Laborprüfung dienen als spätere Prüffälle. In der Vorschau entsprechen A und B den Produkten Comet bzw. Boreal.

## Material und Arbeitsgänge

| Arbeitsgang              | Vorgabe                                                                                                                           | Startwert oder offene Regel                                                                                                                                                                                                                   |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mischen                  | Drei Mischer, 7 bis 10 h je nach Harz. Ein Harzlos beliefert genau eine Film Line.                                                | H1 dauert 7 h, H2 dauert 10 h. M3 erzeugt im Beispiel ein Los mit fünf Gebinden à 100 kg. Die Bindung gilt für alle Gebinde gemeinsam.                                                                                                        |
| Kühlkette                | Harz zuerst in den Freezer. 100 h zulässige Zeit bei Raumtemperatur ab Batchende. Auftauen dauert 18 h.                           | Transport und Auftauen zählen im Beispiel, der Freezer pausiert die Uhr. Mindestkühlzeit im Test 0 h. Zwischenrollen direkt weiter oder bei Rückstau kühlen. Die 4-°C-Regel ist offen, deshalb läuft das Referenzlos nicht durch diesen Raum. |
| Film und Tape            | Harz auf Papier auftragen. Zwei Filme und Fasern treffen an der Tape Line zusammen. Freigaben sind produktabhängig.               | A nutzt F1 oder F2 und T1 oder T2. B ist auf F2 und T2 beschränkt. Ein Filmpaar für A liefert zwei Mutterrollen. Die kürzere Outlife gilt weiter.                                                                                             |
| Schneiden                | Etwa 10 bis 30 m/min je nach Fehlerbild. Unzulässige Fehler erfordern Stopp und Vollbreitenausschnitt.                            | Bei A 25 m/min frei, 10 m/min im markierten Abschnitt, 5 min Stopp je Schnitt als erste Annahme. Mindestlänge und Verbindung kurzer Stücke sind offen.                                                                                        |
| Umspulen                 | Nacharbeit nach jeder Anlage außer Mischern.                                                                                      | Gesperrte Mutterrolle auf U1 oder U2, Nachprüfung, dann Slitter oder Sperrlager. Im Beispiel ein Durchlauf bei 20 m/min plus 10 min Rüsten. Tatsächlicher Einsatzpunkt und Anzahl offen.                                                      |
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

**Betriebsregeln zum Start.** Für Mischen und Film getrennte Personalgruppen, für Tape und Slitter eine gemeinsame. Springer decken Pausen nach Qualifikation ab. Für die Besetzungsprobe je Schicht 6 Personen am Mischen, 4 an Film, 14 für Tape, Slitter und Umspulen. Für die spätere Zeitstudie kommen Springer dazu. Eine gemeinsame Instandhaltung und ein Stapler. Früh-, Spät- und Nachtschicht arbeiten mit 100 %, 94 % und 87 % der Nennleistung der Linien. Zum geplanten Stopp unterbrechen die betroffenen Anlagen im Beispiel den Auftrag mit Restzeit. Der tatsächliche Umgang mit laufenden Rollen ist offen.

**Weitere isolierte Gegenproben.** Zuerst 8 gegenüber 16 Mutterrollen je Kampagne an T1. Pro Rollenwechsel 16 min Reinigung, beim Harzwechsel stattdessen 85 min, bei verpasster externer Vorbereitung zusätzlich 30 min. Danach separat Besetzung, zulässigen WIP oder Lagerfläche verändern. Jeweils nur einen Hebel ändern, den neuen Engpass beschreiben und mit einer Gegenprobe prüfen.

**Auswertung.** Gutfläche entspricht der Summe verkaufsfähiger Bandbreite in Metern mal freigegebener Länge je Abschnitt. Termintreue ist der Anteil pünktlich und vollständig gelieferter fälliger Aufträge. Gutfläche je bezahlter Stunde bezieht alle beteiligten Dienste ein. Bei leerem Nenner bleibt der Wert offen. Zusätzlich je Stufe Wartezeit nach Ursache, Spitzenbestand, Überalterung, Fehler je 1.000 geprüfte Meter und Nacharbeit ausweisen. Fehler nach Entstehungs- und Entdeckungsort getrennt auswerten.
