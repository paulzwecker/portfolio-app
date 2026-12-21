# Werk 07 als Beispiel für die Werksaufnahme

[Northstar](NORTHSTAR.md) · [Roadmap](ROADMAP.md) · [Architektur](ARCHITEKTUR.md)

**Vorschau 3** · Die [ausführbare Vorlage](../../apps/web/src/app/lean-or-leave/site-builder/example.ts) lässt sich lokal bearbeiten und als JSON sichern. Die Simulation verfolgt einen Harzbatch bis zum Ende eines Filmauftrags. Alle exakten Maße, Belegungen, Materialien und Zeiten sind illustrative Testwerte. Die [bestehenden Spielwerte](../../apps/web/src/app/lean-or-leave/parameters.ts) bleiben unverändert.

## Ein Batch mit vier oder fünf Abholplätzen

Für den ersten Lauf in der Simulation **Comet · H1 und Oberfilm auf F1** wählen. Die Route führt über M3, den Abholplatz AB1, den Freezer und die Auftaufläche. Falls im eigenen Entwurf der Materialweg fehlt, öffnet „Beispiel Comet testen“ die Vorlage vorübergehend. „Zurück zum Werk“ führt wieder zum eigenen Entwurf. Die Versuche selbst verändern den Werksentwurf nicht.

M3 mischt 500 kg Harz. Die vier Rezeptphasen dauern zusammen sieben Stunden einschließlich Reinigung. Ab Montag 13:00 Uhr laufen die Materialbereitstellung und die Laborprüfung parallel. Für die Rechnung gelten fünf Fässer mit je 100 kg, 60 Minuten pro Fahrt zum Freezer, 15 Minuten für eine leere Rückfahrt und keine zusätzliche Kühlzeit. Die Übergaben vom Mischer an AB1 und von der Auftaufläche an F1 dauern im Beispiel jeweils null Minuten.

| Ereignis                                       | Vier freie Plätze      | Fünf freie Plätze            |
| ---------------------------------------------- | ---------------------- | ---------------------------- |
| Start M3                                       | Mo 06:00               | Mo 06:00                     |
| Erste Abholung                                 | Mo 13:00, vier Fässer  | Mo 13:00, fünf Fässer        |
| Erste Ankunft im Freezer                       | Mo 14:00               | Mo 14:00                     |
| Letzte Abfahrt und Freigabe von M3             | Mo 14:15, fünftes Fass | Mo 13:00, erste Fahrt genügt |
| Gesamtes Los im Freezer                        | Mo 15:15               | Mo 14:00                     |
| Nach gemeinsamer Fahrt am Auftauplatz          | Mo 16:15               | Mo 15:00                     |
| Filmstart nach 18 h Auftauen und 0 h Aufwärmen | **Di 10:15**           | **Di 09:00**                 |
| Verbleibende Outtime bei Filmstart             | **78 h 45 min**        | **80 h**                     |
| Ende des ersten Filmauftrags                   | Di 11:10               | Di 09:55                     |

**Warum genau 75 Minuten?** Bei Teilabholung braucht das Fahrzeug nach der ersten Fahrt 15 Minuten zurück und weitere 60 Minuten bis zum Freezer. Die ersten vier Fässer warten dort bereits gekühlt. Das fünfte Fass hat bis zur Einlagerung 2 h 15 min seiner Outtime verbraucht. Mit 1 h Weitertransport und 18 h Auftauen ergibt das 21 h 15 min bei Raumtemperatur. Von 100 h bleiben 78 h 45 min. Bei fünf Plätzen gilt für alle Fässer dieselbe Rechnung von 1 h + 1 h + 18 h.

**Gegenprobe mit Gesamtabholung.** Vier Plätze und die Vorgabe, das gesamte Los auf einmal abzuholen, blockieren den Ablauf. Das Modell kennt kein späteres Ereignis, das einen fünften Platz schafft. Mehr Stellfläche hilft in diesem Versuch, weil die freie Platzanzahl zugleich die Anzahl der Gebinde je Fahrt begrenzt. Mit dem optionalen Fahrzeuglimit von vier Plätzen bleibt es auch bei fünf freien Abholplätzen bei zwei Fahrten, sofern Teilabholung erlaubt ist.

**Mengenbilanz.** Das Oberfilmrezept benötigt 40 kg Harz. F1 rüstet 15 Minuten, produziert 30 Minuten und reinigt 10 Minuten. Die übrigen 460 kg bleiben F1 zugeordnet. Ein weiterer Auftrag, die Verbindung von Ober- und Unterfilm und die Fertigung der Slit Tapes liegen außerhalb dieses Laufs.

### Wie viel Platz braucht das gleiche Los?

Bei vier freien Plätzen an AB1 in der Simulation nur die Verpackung variieren. Das Los bleibt bei 500 kg, die Fahrzeiten und der Probenplan bleiben gleich. Die beiden Alternativen lassen sich auch dauerhaft im eigenen Mischerrezept für M3 und Comet speichern. Dann hat das Rezept für diese Kombination Vorrang vor dem Materialstamm.

| Variante                           | Aufteilung der 500 kg                                             | Plätze | Abholfahrten | Filmstart |
| ---------------------------------- | ----------------------------------------------------------------- | -----: | -----------: | --------- |
| Vorgabe im Materialstamm           | 5 einzelne Fässer mit je 100 kg                                   |      5 |            2 | Di 10:15  |
| 80 kg je Fass, 2 Fässer je Palette | 6 volle Fässer und ein siebtes mit 20 kg auf insgesamt 4 Paletten |      4 |            1 | Di 09:00  |
| Gussformen in Kisten               | 2 Kisten mit je 250 kg Harz netto                                 |      2 |            1 | Di 09:00  |

Die drei vollen Paletten tragen je 160 kg. Das letzte Fass mit 20 kg belegt die vierte Palette. Bei den Kisten ist nur die gesamte Harzmenge je Kiste festgelegt. Anzahl und Größe der einzelnen Gussformen bleiben offen.

Jede Palette oder Kiste belegt genau einen Platz an AB1, im Fahrzeug, im Freezer und auf der Auftaufläche. Das Fahrzeug hat in diesem Versuch so viele Plätze wie an AB1 frei sind. Beide Varianten sparen gegenüber den fünf einzelnen Fässern **75 Minuten**. Die zwei zusätzlichen freien Plätze bei den Kisten bringen hier keinen weiteren Zeitgewinn, da in beiden Fällen eine Fahrt genügt.

**Gegenprobe mit zwei Plätzen am Fahrzeug.** Unter „Versuchsparameter“ das Abholfahrzeug begrenzen. Unter „Abfüllungen vergleichen“ gelten für alle Zeilen dieselben Bedingungen. Die fünf einzelnen Fässer benötigen drei Fahrten (Filmstart Di 11:30), vier Paletten zwei Fahrten (Di 10:15) und zwei Kisten eine Fahrt (Di 09:00). Diese Rechnung enthält keine verpackungsspezifischen Zusatzzeiten. Ein veränderter Bedarf für Abfüllen, Stapeln oder Auftauen müsste erst gemessen werden.

### Wann wirkt sich das Labor aus?

Bei der Übergabe um 13:00 Uhr bleibt eine Rückstellprobe am Mischer. Die 5 Minuten für die Probenahme dienen der Vorbereitung einer Teilprobe. Danach laufen 15 Minuten Probentransport und 20 Minuten Meldezeit parallel. Mit 10 Minuten Planung, 30 Minuten Messung und 5 Minuten Rückmeldung liegt der erste Befund am Montag um **14:10 Uhr** vor. Eine einmalige Wiederholung aus einer zweiten Teilmenge der Rückstellprobe endet um **15:20 Uhr**. Die Fässer können währenddessen zum Freezer fahren.

Vorschau 3 setzt die Laborfreigabe vor dem ersten Filmauftrag voraus. Beide Freigabezeitpunkte liegen lange vor der Verfügbarkeit des Harzes am Dienstag. Der Filmstart bleibt gleich. Bei Sperre darf F1 das Los nicht einsetzen.

Als Gegenprobe die Meldezeit auf 10 Minuten setzen. Beginnt die Planung nach Eintreffen von Probe und Meldung, dauert die Prüfung 65 Minuten. Darf die Planung bereits mit der Meldung beginnen, dauert sie 60 Minuten. Das Labor gewinnt fünf Minuten, der Filmauftrag im Beispiel keine. Erst wenn die Freigabe später als das Material vorliegt, kann eine schnellere Meldung den Filmstart vorziehen.

**Verzögerte Messung.** Bei vier freien Plätzen den Prüfplatz testweise mit 1.220 Minuten zusätzlicher Wartezeit belegen. Die Meldezeit bleibt bei 10 Minuten. Das Material steht weiterhin am Dienstag um 10:15 Uhr bereit. Die Freigabe verschiebt sich je nach Beginn der Planung auf 10:25 Uhr oder 10:20 Uhr. Hier kommen die fünf Minuten Zeitgewinn vollständig bei F1 an.

Die [Modellgrenzen](ARCHITEKTUR.md#was-dieser-lauf-aussagt) sind für die Auswertung entscheidend. Insbesondere konkurrieren in diesem Versuch keine weiteren Lose um Stellplätze, Personal oder Laborkapazität. Die Zeitdifferenz eines Batches erlaubt keine Hochrechnung auf eine Jahresmenge.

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

## Annahmen für die nächsten Ausbaustufen

Die folgenden Prüffälle erweitern den einzelnen Batch auf einen längeren Produktionsablauf. In den Produktbeispielen steht Produkt A für Comet und Produkt B für Boreal.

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

1. **Freigabe der Bereitstellung.** Der [Referenzfall mit fünf Abholplätzen](#ein-batch-mit-vier-oder-fünf-abholplätzen) ergibt Dienstag 09:00 Uhr und 80 h verbleibende Outtime. Bei weiteren Aufträgen soll derselbe Fall reproduzierbar bleiben, solange sie keine seiner Ressourcen blockieren.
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
