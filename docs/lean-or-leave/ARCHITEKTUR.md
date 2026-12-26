# Werkskarte und Simulation in Lean or Leave

[Northstar](NORTHSTAR.md) · [Lieferfolge und Tests](ROADMAP.md) · [Beispielwerk](BEISPIELWERK.md)

## Arbeit am Werk

„Model“ öffnet die Werkskarte und die fünf Modellwerkzeuge. „Plan“ enthält „Schedule“, „Orders“ mit „Delivery plan“ und „Capacity“. „Simulate“ bündelt „Results“, „Replay“ und „Compare“. Beim Wechsel bleiben Planungszeitraum, Bedarf, Woche und aktive Versuchskopie erhalten. Die Karte und der Anlagenplan übernehmen das ausgewählte Ereignis aus der Wiedergabe.

**Bearbeitungsstand.** [Plan und Versuch](../../apps/web/src/app/lean-or-leave/site-builder/planning-session.ts) haben je eine eigene Historie für Planänderungen. Die Werksbearbeitung hat eine separate Historie. Eine Versuchskopie verwendet den Modellstand vom Start. „Use updated model and reset comparison“ übernimmt spätere Modelländerungen und setzt die Vergleichsbasis zurück. Die Historie behält die zusammenhängenden, mit dem neuen Werk kompatiblen Schritte in beide Richtungen. „Save draft“ sichert den Werksentwurf. Versuche und angefangene Rezepte bleiben im Tab. Vor dem Verwerfen eines bearbeiteten Versuchs fragt die App nach. „Publish“ verlangt eine eigene Bestätigung.

**Referenz.** [Compare](../../apps/web/src/app/lean-or-leave/site-builder/horizon-comparison.tsx) startet mit den tatsächlichen Eingaben des Versuchs. Die gewählte Schichtvariante verändert nur den Produktions-, Logistik- und Laborkalender. Der Vergleich zeigt abweichende Eingaben. Der Kontrolllauf ohne manuelle Startvorgaben in der Anlagenplanung beantwortet eine eigene Frage.

- **Plant map** pflegt Grundriss, Übergabepunkte und Materialplätze. Verweise öffnen die Anlage in **Equipment** oder ihre Abläufe in **Processes**. Komponenten, Wartung, Rezepturen und Wechselzeiten werden an der Anlage geändert.
- **People** wechselt je Zelle zwischen leer, qualifiziert, fest eingeteilt und wieder leer. Eine neue Einteilung löst die alte und erhält deren Qualifikation. Die automatische Besetzung verwendet die übrigen Personen. „Unassign, keep skill“ löst eine Einteilung direkt an der Zelle und erhält die Qualifikation. „Clear“ entfernt auch die Qualifikation.
- **Materials** unterscheidet Rohstoff, Zwischenprodukt, Fertigware und Verbrauchsmaterial. Die [Vorgaben](../../apps/web/src/app/lean-or-leave/site-builder/material-policy.ts) ergänzen bei älteren Entwürfen fehlende Werte für die Anzeige. Eine explizite Auswahl hat Vorrang. Prüfungen nach Wareneingang oder Herstellung und die Häufigkeit gehören zum Material. Probenweg, Ergebnis und Freigabe bleiben im Prozess.
- **Equipment** trennt „Recipes & BOM“ und „Changeover matrix“. Neue Zutaten landen im gemeinsamen Materialstamm. Bei der [Qualifizierung](../../apps/web/src/app/lean-or-leave/site-builder/recipe-scaling.ts) einer Rezeptur auf einer anderen Anlage bleiben gemischte Einheiten unverändert. Rollen behalten ihre Länge. Das relative Bahntempo bestimmt die Produktionsdauer. Die Zeiten für Handhabung und Reinigung bleiben erhalten.
- **Processes** zeigt pro Produkt eine Zeichenfläche. „Operations“ öffnet die Freigaben, Lieferpaare, Stückliste, Phasen und Proben eines Arbeitsgangs. „Whole process“ wechselt zum Fokus auf eine Station. Dort führen Proben zu „Sample“, geplante Übergaben zu ihren Produktdaten und zusätzliche modellierte Transporte und Nachrichten zum jeweiligen Baustein. „Plant services“ richtet gemeinsam genutzte Dienste für alle passenden Aufträge der Werkswoche ein.
- **Simulate** vergleicht Aufträge in der Werkswoche oder untersucht unter „Bottleneck analysis“ den Lauf eines [einzelnen Modells](../../apps/web/src/app/lean-or-leave/site-builder/process-analysis.tsx). „Edit model“ und die Verweise auf einzelne Bausteine führen zum Bearbeiten zurück.

### Vom Produkt zum Einzelversuch

„New product“ bietet eine leere Zeichenfläche, die Kopie eines Produkts oder ein [Prepreg-Beispiel](../../apps/web/src/app/lean-or-leave/site-builder/product-starter.ts). Die Vorlage nutzt eine freigegebene Route, übernimmt Materialreferenzen und teilt die Mischer- und Filmrezepte des Ausgangsprodukts. Der Wareneingang wartet auf die Prüfergebnisse der relevanten Zutaten. Fehlt ein Prüfplan für den Eingang, gibt es eine Beispielprüfung. „incoming-hold“ sperrt im Einzelversuch den Materialzugang.

Für bisherige Produkte ohne gespeichertes Modell erzeugt [die Zeichenfläche](../../apps/web/src/app/lean-or-leave/site-builder/process-board.ts) einen Ablauf aus der ersten passenden V7-Route oder den vorhandenen Arbeitsgängen. Erst die Bearbeitung des Diagramms speichert diese Variante. Änderungen an Produktdaten im Editor aktualisieren passende, unveränderte Vorgaben. Eigene Zeiten und abweichend verdrahtete Laborpfade bleiben erhalten. „Variants“ öffnet auch frühere, unabhängige Modelle.

„Library → Shared processes“ fügt eine verknüpfte Gruppe ein. „Receiving“ liefert dafür ein kleines, ausführbares Beispiel. Die übrigen Einträge bleiben Kopien. Für eine eigene Gruppe den Gruppentitel öffnen und „Share group → Make shared“ wählen. „Link to …“ verbindet nach ausdrücklicher Auswahl eine strukturell passende Kopie. Gleiche Namen reichen dafür nicht aus.

**Eine Definition, getrennte Ausführungen.** [Die gemeinsame Definition](../../apps/web/src/app/lean-or-leave/site-builder/shared-process.ts) liegt im Werk. Jede Verwendung ordnet die Schritte ihren lokalen IDs zu und kann Material und Transportziel überschreiben. „Edit shared process“ zeigt die betroffenen Modelle. „Apply to all“ aktualisiert alle zugehörigen Ablaufdiagramme in einem Bearbeitungsschritt. Die Definition enthält nur interne Verbindungen. Produktanschlüsse bleiben am bisherigen Schritt. Wer eine Freigabe vor dem Einlagern ergänzen will, fügt sie in die bestehende Verbindung ein. Das Entfernen eines extern verbundenen Schritts wird abgefangen. „Detach this use“ behält die örtlichen Einstellungen und löst nur diese Verknüpfung.

**Grenzen.** Gruppen innerhalb einer Definition dürfen verschachtelt sein. Eigenständige Verknüpfungen innerhalb einer anderen Verknüpfung sind ausgeschlossen. Jede Verwendung hat eigene Schrittzustände und wartet bei internen Signalen auf ihren eigenen Sender. Startsignale gelten für den Versuch. Gemeinsame Ressourcen behalten ihre Kapazitätsgrenzen. Ein Auftrag kann die Gruppe als [eigene Prüfung im Kalender](#modellierte-lieferungen-und-prüfungen) verwenden. Gespeicherte Versuche, frühere Versionen und das veröffentlichte Werk bleiben bei Änderungen am Entwurf erhalten.

**Ansicht.** Die Bibliothek ist links geöffnet und bleibt beim Ebenenwechsel verfügbar. Auf dem Telefon zeigt „Browse“ die ganze Auswahl. Ein Klick fügt auf der aktuellen Ebene ein, Ablegen im offenen Gruppenrahmen in der jeweiligen Gruppe. Bei einer verknüpften Verwendung öffnet sich zuerst der gemeinsame Entwurf. Die kleinen Plus- und Minusschalter ändern jeweils eine Gruppe. „Expand all“ öffnet dieselben Rahmen rekursiv. Bei kleinem Maßstab erreicht man Gruppen auch über die Suche im Diagramm. Freie Positionen werden auf der jeweiligen Ebene gespeichert. Zeigt die Ansicht mehrere Ebenen im selben Rahmen, ordnet der Editor sie vorübergehend an.

**Verbindungen.** Vom Ausgang zu einem Block ziehen oder Ausgang und Ziel nacheinander antippen. Ein Zug ins Freie öffnet passende Folgeblöcke. Der Pfeil öffnet die Übergabe. Ein Materialfluss in den Produktdaten bezeichnet einen möglichen Weg. Eine Fahrt im Zeichenmodell belegt das Transportmittel für die Dauer des Transportblocks. „Product flows“ kopiert eine vorhandene Übergabe mit ihren Parametern in den Ablauf. Ein neu erstellter Transport benötigt Material am Eingang. Wenn eindeutig, übernimmt er Material und Abholort aus der Quelle, solange am Block keine abweichende Zuordnung vorliegt. Eine Informationsmeldung liefert kein Material.

**Zuständigkeit.** „Owner“ ordnet die Arbeitszeit einer Tätigkeit oder Übergabe Planning, Warehouse, Lab, Quality, Production oder Maintenance zu. Automatische Meldungen können eine zuständige Abteilung haben und null Personenminuten kosten. Nur zusätzlich anfallende Arbeit gehört auf den Pfeil, etwa das Prüfen eines Berichts. Sie belegt das Schichtteam einmal vor dem Folgeschritt. Eine vorhandene Transportzeit bleibt auf dem Transportblock. Die Abteilungsangabe ist eine Auswertung, die Personalwahl folgt den tatsächlich hinterlegten Qualifikationen. „Resources“ markiert die Verwendungen und springt zum Schritt. Lokale Kapazitäten werden beim zugehörigen Block bearbeitet. Die Stammdaten der Anlage bleiben am Werk.

**Einzelne Gruppe prüfen.** „Test group“ führt einen [Ausschnitt](../../apps/web/src/app/lean-or-leave/site-builder/group-trial.ts) mit der Frühschicht aus. Externe Eingänge gelten ab Minute null als vorhanden. Interne Schritte und ihre Ressourcen zählen, vorgelagerte Arbeit und Zeiten auf den Schnittstellen bleiben außerhalb. Die Ansicht zeigt die ausgehenden Pfade. Ein Gruppentest belegt für sich noch keine Lieferfähigkeit des gesamten Ablaufs.

„Simulate“ führt vom Modell zur Engpassanalyse. „Use team from“ wählt die Qualifikationen und Einteilungen einer Schicht für den gesamten Lauf. „Max. working at once“ begrenzt die gleichzeitig eingesetzten Personen aus diesem Team. Zusätzliche Annahmen wie das Prüfergebnis erscheinen unter „Scenario inputs“, sofern das Modell sie verwendet. „View path through the model“ zeigt den [durchlaufenen Pfad](../../apps/web/src/app/lean-or-leave/site-builder/process-path.tsx). Die Parameter bleiben beim Bearbeiten und erneuten Simulieren desselben Modells im Tab erhalten. Die Werkswoche verwendet weiterhin ihren eigenen Schichtkalender.

### Bedarf und Anlieferung

Die [Lieferplanung](../../apps/web/src/app/lean-or-leave/site-builder/procurement-plan.ts) verwendet die Aufträge im Planungshorizont und die Stücklisten des jeweiligen Fertigungswegs. Die Bedarfszeit folgt dem geplanten Verbrauchsschritt. Tag 0 beginnt montags um 06:00 Uhr. Für Rohstoffe und Verbrauchsmaterial liegt der Liefertermin standardmäßig zehn Kalendertage davor. Das Feld „Delivery lead time“ ändert den Abstand je Material.

Der Anfangsbestand entspricht vollen belegten Plätzen mit eindeutiger Materialzuordnung. Gemeinsame Plätze ohne Mengenaufteilung und hypothetische Zugänge bleiben unberücksichtigt. Fehlmengen werden auf ganze Gebinde aufgerundet, die Lieferung auf ganze Stellplätze. Überschüsse stehen für den nächsten Bedarf zur Verfügung. Die Vorschau löst keine Bestellung aus und reserviert keine Lager- oder Laborzeit im Wochenlauf.

## Interaktive Beispiele in Factory Twin

Die [englische Einführung](../../apps/web/src/app/lean-lab/factory-twin/page.tsx) zeigt fünf voneinander unabhängige Experimente. Alle Änderungen bleiben in der jeweiligen Vorschau. Die Beispiele lesen weder den privaten Entwurf noch die veröffentlichte Kopie. „Open The Plant“ führt zu `/lean-lab/factory-twin/plant#guide`. Das Dialogfenster erklärt alle sechs Tabs. Schließen entfernt das Fragment. Die direkte Gastansicht und die Verweise auf den Basisfall und die Prozesse behalten ihren bisherigen Einstieg.

- **Simulate** vergleicht im [24-Stunden-Modell](../../apps/web/src/app/lean-lab/factory-twin/film-model.ts) die langfristige Kapazität beider Linien in Metern Tape pro Minute. Ein Meter Tape braucht je einen Meter Ober- und Unterfilm derselben Filmline (24 m/min). Die mittlere Wechselzeit folgt aus einer um vier Minuten verschobenen Lognormalverteilung. Die Regler steuern Median und Abstand zum 90. Perzentil. Die Tapeline (9 m/min) benötigt zwölf Minuten je Satz, drei Minuten je zusätzlicher Tape-Rolle und 40 Minuten je Creel-Wechsel. Vor jeder Rolle muss genug Faser dafür übrig sein.
  - Ein Satz mit 1.500 m steht anfangs zum Einbau bereit. Weitere Paare erreichen die Tapeline nach 60 Minuten Transport. Reicht der Vorrat bis zur nächsten Lieferung auch bei zwei Wechseln am 90. Perzentil, produziert die Filmline zwei Oberfilme und dann zwei Unterfilme. Sonst wechseln die Seiten nach jeder Rolle.
  - Die niedrigere nachhaltige Rate bestimmt den Engpass. Anlauf und Transport können zusätzlich Wartezeit verursachen. 128 reproduzierbare Tagesläufe liefern mittlere OEE beider Linien und Wartezeit der Tapeline. Bei idealer Geschwindigkeit ohne Ausschuss entspricht die OEE dem Laufzeitanteil. Die Zeitachsen, Wechselzahlen und der Puffer zeigen den ersten Lauf. Diese Beispielwerte gelten nur für die Einführung.
- **Plant map** rechnet die Strecke über zwei orthogonale Teilwege mit zehn Metern je Rasterfeld. Transporte und Hindernisse der vollständigen Werkskarte bleiben außerhalb dieses Beispiels.
- **Equipment** rechnet die [Jahreslast von Mischer 2](../../apps/web/src/app/lean-lab/factory-twin/annual-plan.ts) aus dem V7-Beispiel in Stunden und H2-Auftragsäquivalente um. Die [Rechnung](../../apps/web/src/app/lean-lab/factory-twin/annual-model.ts) berücksichtigt die kleinere Chargengröße auf M1. Kürzere Rüst- und Reinigungszeiten wirken ausschließlich auf die auf M2 verbleibenden Aufträge.
- **People** verwendet den [Prozesssimulator](../../apps/web/src/app/lean-lab/factory-twin/mixer-schedule.ts) mit zwei Rezeptwegen und einer bis drei Fachkräften für M1. Die Vorbereitung dauert fünf Minuten für die Materialbereitstellung, optional zehn Minuten im Ofen und acht oder zwölf Minuten für das parallele Rüsten.
- **Processes** zeigt eine Entscheidung über die Laborfreigabe. Der Block für die Prüfung lässt sich aufklappen. Der Ergebniswechsel wählt den aktiven Pfad.

## Prozessmodelle in V7

### Werkskarte und Funktionsblöcke

Das Werksmodell enthält optional mehrere [Prozessmodelle](../../apps/web/src/app/lean-or-leave/site-builder/process-v7.ts) unter `workflows`. Ein [neues Modell](../../apps/web/src/app/lean-or-leave/site-builder/process-studio.tsx) startet leer, als Kopie oder aus einem freigegebenen internen Produktionsweg. Beim Erzeugen aus einem Weg übernimmt die [Vorlage](../../apps/web/src/app/lean-or-leave/site-builder/werk-process.ts) Phasen und Zeiten einmalig. Die Auswahl eines anderen Produkts im Versuch ändert die geprüften Bedingungen. Sie ersetzt keine kopierten Rezeptzeiten.

Anlagen, Qualifikationen, Transportorte und Materialien beziehen sich über Kennungen auf das Werk. Zusätzliche Ressourcen wie ein Probendienst haben eigene Kapazitäten im Modell. Die Karte zeigt die verknüpften Bausteine eines Objekts. Der Editor kann die zugeordnete Anlage auf der Karte öffnen. Gruppen haben einen frei wählbaren Namen und optional eine übergeordnete Gruppe. Ein Wechsel der Gruppe ändert nur den Ausschnitt. Die Verbindungen zwischen den Bausteinen bleiben auch über Gruppengrenzen hinweg wirksam.

### Ein Durchlauf im Detail

Die [Modellprüfung](../../apps/web/src/app/lean-or-leave/site-builder/process-v7-validation.ts) unterscheidet speicherbare Entwürfe von ausführbaren Abläufen. Die [Simulation](../../apps/web/src/app/lean-or-leave/site-builder/process-v7-runtime.ts) aktiviert jeden Baustein einmal je erreichtem Pfad. Ein begrenzter Nachprüfpfad kann die Prüfung wiederholen. Sie protokolliert Bereitschaft, Wartegrund, Beginn, Zustände, Entscheidung und Ende.

- **Ablauf.** Tätigkeiten, Transporte, Meldungen, Entscheidungen, Wartezeiten, Verzweigungen, Zusammenführungen und Ereignisse sind frei kombinierbar. Material-, Informations- und Steuerverbindungen legen Abhängigkeiten fest. Eine Entscheidung kann ein verbundenes Ergebnis übernehmen, einen Messwert vergleichen oder eigene Ausgänge definieren. Bestehende Regeln nach Produkt, Wärmebedarf, Besetzung, Signal oder Prüfverdacht bleiben verfügbar. Eine Zusammenführung wartet auf alle aktiven Eingänge. Entfallene Pfade geben die Zusammenführung frei.
- **Prüfung.** Eine Tätigkeit liefert zwei bis sechs benannte Ergebnisse mit insgesamt 100 Prozent oder einen Messwert mit Einheit. Der Ergebnisname kann sich ändern, die Kennung hält den Pfad stabil. Die Entscheidung übernimmt das gezogene Ergebnis. Auf der Verbindung findet keine zweite Ziehung statt. Für Messwerte stehen fünf Vergleiche mit einem Grenzwert zur Verfügung.
- **Streuung.** Eine feste Dauer oder eine gleichverteilte ganzzahlige Minutenzahl zwischen Minimum und Maximum sind möglich. Die [Ziehung](../../apps/web/src/app/lean-or-leave/site-builder/process-results.ts) hängt von Startwert, Blockkennung und Versuch ab. Dauer und Prüfergebnis nutzen getrennte Ziehungen. „Next draw“ wechselt den Startwert. Ein vorgegebenes Ergebnis gilt nur beim ersten Versuch. Der Wochenlauf nutzt die hinterlegten Wahrscheinlichkeiten und Zeitspannen. Die manuelle Vorgabe bleibt im Einzelversuch.
- **Nachprüfung.** Ein Ausgang der Entscheidung darf direkt oder über eine unverzweigte Folge von Schritten zur Prüfung zurückführen. Nur dieser Teil wiederholt sich. Nach einer bis zehn erlaubten Nachprüfungen blockiert eine erneute Rückführung das Los. Die Zeitleiste zeigt den letzten Besuch, das Ereignisprotokoll und die Personenminuten berücksichtigen alle Versuche.
- **Besetzung.** Je Einzelversuch gilt ein Schichtprofil mit einer Obergrenze für gleichzeitig eingesetzte Personen. Die [Zuteilung](../../apps/web/src/app/lean-or-leave/site-builder/process-v7-resources.ts) prüft Qualifikationen, freie Plätze, Gerät und Ladung gemeinsam. Bei einer Zeitmatrix gewinnt die schnellste derzeit mögliche Besetzung, bei Gleichstand die kleinere. Transporte reservieren den Zielplatz beim Start und geben den Quellplatz sofort frei. Die Ladung steht am Ziel erst nach Ankunft bereit.
- **Zustände.** Eine Tätigkeit kann anstelle einer Zeitmatrix einen eigenen Automaten verwenden. Der erste Zustand ist der Einstieg. Ein Signal kann den Eintritt verzögern. Nach Ablauf seiner Zeit bestimmt eine optionale Bedingung den Folgezustand. Ein leeres Ziel beendet die Tätigkeit. Eine Laufgrenze stoppt Endlosschleifen. Während des Wartens innerhalb eines Zustands bleiben die Ressourcen gebunden. Ein separater Wartebaustein kann vor der Reservierung auf dasselbe Signal warten.
- **Auswertung.** „Zeitbestimmend“ verfolgt vom Ende des Durchlaufs die zuletzt wirksamen Vorgänger und Freigaben zurück. Der [Vergleich](../../apps/web/src/app/lean-or-leave/site-builder/process-report.tsx) variiert die Obergrenze innerhalb derselben Schicht und prüft getrennt eine zusätzliche, überall qualifizierte Person. Eine Blockade bleibt als solche sichtbar. Die Dauer bis zum Stopp ist keine Durchlaufzeit einer fertigen Rolle.

### Vom Einzelversuch zum Kalender

Die Vorlagen verfolgen den Weg einer Masterrolle. Der [Wochenkalender](#werkswoche) führt weiterhin die qualifizierten Prepreg-Wege mit Mengenbilanz, Schichtwechseln und konkurrierenden Losen aus. Die Option `sampleStaff` reserviert dafür während der Probenentnahme qualifizierte Personen aus dem Produktionsteam. Beim Schichtwechsel übernimmt die nächste geeignete Besetzung die Restzeit. Erst danach starten Transport und Meldung. Die Option ist im [Basisfall V7](BEISPIELWERK.md#referenzwoche) aktiv. Ältere Studien ohne diese Option behalten ihre bisherige Berechnung.

Die Engpassanalyse bietet einen [Zeitvergleich mit der Werkswoche](../../apps/web/src/app/lean-or-leave/site-builder/process-week.ts), wenn der Plan Aufträge auf dem zugehörigen Weg enthält. Zwei Läufe verwenden dieselbe Planung. Der zweite übernimmt auf diesem Weg geänderte feste Zeiten für Produktion, Rollentransport und Prüfabläufe. Bei unveränderter Zuordnung lässt sich auch die Dauer einer linearen Zustandsfolge übertragen. Bedingungen, Signale, Zeitmatrizen und geänderte Wege werden nur über eine explizite Prozesszuordnung am Auftrag ausgeführt. Abweichende Auftragslängen können den Vergleich der Linienzeiten verhindern. Die Auswertung zeigt die übernommenen Änderungen und ihre Wirkung auf das ganze Werk. Der Wochenplan bleibt unverändert.

Der [Kapazitätsbedarf im Folgejahr](BEISPIELWERK.md#kapazitätsbedarf-im-folgejahr) summiert je Anlage Rezept- und Wechselzeiten für einen eigenen Auftragsmix. Er ist unabhängig vom durchgängigen [Jahresvergleich](#planung-und-kennzahlen). Eine Überschreitung der verfügbaren Zeit zeigt, wo schon die geplanten Arbeiten zu viele Stunden erfordern. Unterhalb von 100 % können fehlende Personen, Material oder Freigaben weiterhin Aufträge verzögern.

### Modellierte Lieferungen und Prüfungen

Der [Wochenplan](../../apps/web/src/app/lean-or-leave/site-builder/week-model.ts) speichert beim Auftrag Modellkennung, optional die Gruppe, Einsatzort, Freigabeausgang und Startwert. Ein Gruppenausgang bleibt über Ursprung, Ziel und Ergebnis identifizierbar, auch wenn sich die Reihenfolge der Pfeile ändert. Die [Vorprüfung](../../apps/web/src/app/lean-or-leave/site-builder/week-process.ts) hält eine Woche mit veralteten Verweisen an. Der Entwurf bleibt reparierbar. Der Export enthält die Eingaben. Die öffentliche Kopie ersetzt Lieferkennungen durch fortlaufende Kürzel.

Ein Produktionsauftrag kann je passender Stufe einen Ablauf verwenden. Die erste Zuordnung bleibt im bisherigen Feld `process`. Weitere stehen in `additionalProcesses`. Die Simulation richtet sich nach der physischen Route, unabhängig von der Eingabereihenfolge. Ein eigenständiger Lieferauftrag hat genau einen Ablauf. Direkter Harzverkauf überspringt alle drei Rollenprüfungen. Doppelte Stufen und unpassende Kombinationen stoppen die Simulation vor der ersten Buchung.

| Einsatz        | Auslöser                          | Auswirkung auf die Woche                                                                                                                                                             |
| -------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Delivery       | Eingeplante Ankunft               | Eigenständiger Auftrag mit Termin und Personalaufwand, ohne erzeugte kg oder m²                                                                                                      |
| Receiving      | Frühester Auftragsstart           | Ersetzt nur die Eingangsprüfungen der genannten Zutaten. Ohne Materialbezug umfasst die Prüfung den kompletten Eingang der Charge.                                                   |
| Preparation    | Nach dem Eingang                  | Zusätzliche Freigabe vor dem Aufheizen der Zutaten                                                                                                                                   |
| Tempering      | Nach dem Aufheizen                | Zusätzliche Freigabe vor der Bereitstellung. Die physische Ofenzeit bleibt erhalten.                                                                                                 |
| Mixer start    | Bereitstellung am Mischer         | Zusätzliche Freigabe vor der Einplanung am Mischer. Die Rezeptzeit bleibt erhalten.                                                                                                  |
| Resin test     | Mischende                         | Ersetzt die Harzprobe samt Prüfung. Abholung und Kühlkette laufen parallel. Die Weiterverarbeitung wartet auf Material und Freigabe.                                                 |
| Film test      | Fertige Ober- oder Unterfilmrolle | Ersetzt die jeweilige Filmprüfung. Die Tapeline benötigt beide freigegebenen Filme.                                                                                                  |
| Tape test      | Fertige Mutterrolle               | Ersetzt die Prüfung jeder einzelnen Rolle, auch bei gemeinsamem Arbeitsgang.                                                                                                         |
| Slit tape test | Fertiges Bündel                   | Ersetzt die Prüfung vor der Anrechnung der Gutfläche. Bereits freigegebene Bündel behalten ihre Fläche.                                                                              |
| Shipping       | Bereit zum Versand                | Die Übergabe und die Termintreue hängen von dieser Freigabe ab. Bei Sperre bleibt die freigegebene Gutfläche bestehen. Direkt verkauftes Harz zählt erst bei Übergabe als geliefert. |

Der [gemeinsame Kalender](../../apps/web/src/app/lean-or-leave/site-builder/week-process-runtime.ts) führt jede Prüfung als eigene Instanz des Einzelversuchs aus. Die Loshistorie enthält die tatsächlichen Ausführungen mit Startwert und gegebenenfalls Rollenkennung. Je Stufe bestimmt die Position der Charge bzw. der physischen Rolle den Startwert. So bleibt die Zuordnung auch bei geänderter Reihenfolge im Labor stabil. Für eine gemeinsame Lieferung prüft er Prozess, Freigabe, Startwert und Materialbezug auf Übereinstimmung. Dann übernimmt jede weitere Verwendung die Entscheidung des ersten Loses. Nur dessen Prüfung bindet Personal und Prüfplatz. Eine Nachprüfung belegt den Platz erneut. Eine nicht erreichte Freigabe oder ausgeschöpfte Wiederholungen sperren das Los. Die Freigabe setzt einen abgeschlossenen Lauf und einen ausgeführten Erfolgsausgang voraus.

Bei modelliertem Wareneingang oder einer eigenen Vorbereitung mit Arbeitsaufwand reserviert ein Standardauftrag seine Vorbereitung erst ab dem konfigurierten Vorlauf. So kann eine Freigabe am Montag einen freien Ofen nutzen, bevor der Vorlauf für den Donnerstag beginnt. Der modellierte Auftrag darf erst ab seiner Freigabe temperieren. Ein einzelner bedingungsloser Eintrag ohne Zeit- oder Ressourcenbedarf bei Vorbereitung oder Temperierung erhält die Vorausbuchung. Vor Wochenbeginn erledigte Schritte erscheinen entsprechend gekennzeichnet.

Die Laborplätze der Karte werden auch von den regulären Produktionsproben genutzt. Die Reihenfolge berücksichtigt, wann die Prüfung am Labor ansteht. Fehlt für den älteren Auftrag eine qualifizierte Person, kann eine andere ausführbare Prüfung den freien Platz belegen. Qualifizierte Personen und Maschinen stehen während einer Reservierung keinem zweiten Auftrag zur Verfügung. Beim Schichtwechsel übernimmt die nächste geeignete Besetzung. Wartezeit ohne Besetzung erhöht die Personenminuten nicht. Im laufenden Jahresversuch bleiben Reservierungen und offene Lose erhalten. Für eine festgehaltene Vergleichswoche bleiben Auftragsmengen, Routen und Termine gleich. Die Variante kann die Prüfregel am selben Auftrag ändern. Neu aus dem Rückstand erzeugte Folgeaufträge nutzen die Standardprüfungen.

**Geltungsbereich.** Eine Gruppe erhält ihre externen Eingänge beim Start. Die Woche wertet Produktregeln am Produktionsauftrag aus. Beim eigenständigen Lieferauftrag gilt das Produkt des Modells. Die Werkswoche plant Kühlkette, Maschinenpuffer und Nacharbeit weiterhin selbst. Die Vorprüfung benennt unzulässige Überschneidungen und fehlende Sender für Warteblöcke. Der Transport folgt den modellierten Zeiten und ausgewählten Ressourcen. Die feste Fahrzeugplanung, getrennte Kapazitäten der unterstützenden Dienste und die Mengenbilanz des qualifizierten Produktionswegs bleiben erhalten.

**Auswertung.** Der [Wochenvergleich](../../apps/web/src/app/lean-or-leave/site-builder/week-review.ts) entfernt die modellierten Prüfungen aller Produktionsaufträge für einen Kontrolllauf. Eigenständige Lieferungen, Auftragstermine und Besetzung bleiben gleich. Bei veränderter Vorausbuchung ist zusätzlich eine Kontrolle mit denselben Buchungsfenstern verfügbar. Die Rückverfolgung folgt den Eltern der ausgewählten Rolle. Nur bei dokumentierter Ressourcenwartezeit und eindeutigem Übergang zum gleichen Platz verweist sie auf den vorherigen Nutzer. Die Ansicht summiert parallele Verzögerungen nicht. Der Schichtbericht schneidet jede Buchung an den Schichtgrenzen ab und zählt nur zugeordnete Personen. Beispiele und Einschränkungen stehen im [Praxischeck](PRAXISCHECK-V15.1.md).

## Anlagenplanung und Kühlkette in V16

**Ein Auftragsbuch.** [Plan](../../apps/web/src/app/lean-or-leave/site-builder/production-planning.tsx) und die Simulation greifen auf „Plan → Orders“ zu. Eine Versuchskopie hat ihren eigenen Plan. Die ersten Aufträge sind editierbar, Folgebedarf aus dem Auftragspool wird automatisch eingeplant. Ein durchgehender Kalender erhält offene Arbeit, Personalbelegung und Material über den Wochenwechsel. Bei mehreren Wochen rechnet ein Worker. Der Kontrolllauf verwendet dieselben Aufträge, Regeln und Anfangsbestände und entfernt die manuellen Startvorgaben.

**Startvorgaben.** Eine [Buchung](../../apps/web/src/app/lean-or-leave/site-builder/week-bookings.ts) enthält Chargennummer, Arbeitsgang, Anlagen-ID und Minuten seit Montag 06:00 der Auftragswoche. Ein Mischlos hat einen Mischvorgang, jedes Filmpaar zwei Filmvorgänge und einen gemeinsamen Tapelauf. Jede geschnittene Mutterrolle hat einen eigenen Schneidvorgang. Eine spätere Sollzeit gibt den frühesten Start vor. Die Anlage wartet nur bei einer tatsächlichen Belegung. Freigaben, Vorprodukte, Personal, Schichten, Wechsel und andere Aufträge können die Ausführung weiter verschieben. Modellgesteuerte Lieferungen und Nacharbeit sind sichtbar und folgen ihren eigenen Regeln. Beim Import werden ungültige Zuordnungen gemeldet. Eine bewusste Mengenänderung entfernt entfallene Schritte.

**Kapazität.** Die [Anlagenrechnung](../../apps/web/src/app/lean-or-leave/site-builder/week-capacity.ts) schneidet Arbeits- und Rüstintervalle an den Zeitgrenzen ab. Ohne Startvorgabe liefert der direkte Lauf die Sollbelegung. Fehlt dort eine Fertigmeldung, ergänzt eine markierte Schätzung die verbleibende Rezeptzeit. Verschobene Vorgänge verwenden die Arbeits- und Wechselminuten der Referenz. Der simulierte Ablauf berechnet die Wechsel der tatsächlichen Reihenfolge neu. Die Last ist die Summe der Sollminuten geteilt durch die verfügbaren Minuten. Fehlstunden sind die positive Differenz. Auch bei ausreichender Gesamtkapazität können einzelne Termine kollidieren. Verfügbarkeit berücksichtigt Schichtkalender, Qualifikation, Mindestbesetzung und die für Nacharbeit gebundenen Personen. Eine flexible Person kann zur möglichen Besetzung mehrerer Anlagen beitragen. Erst der Lauf vergibt sie für konkrete Arbeiten.

**Harz.** Eine Charge gehört genau einem Auftrag und seiner freigegebenen Route. Sind alle Filmstarts der Charge vorgegeben, wird die früheste benötigte Bereitstellung um Zuführung, Auftauen, Temperieren und Transport zurückgerechnet. Begrenzte Fahrzeuge und Plätze können den Start verschieben. Ab der Einlagerung pausiert die Outtime je Ladeeinheit bis zur Auslagerung. Die zuerst ablaufende Frist begrenzt das Los. Das Modell reserviert vor der ersten Abholung die Plätze des ganzen Loses bis zur letzten Auslagerung. Bereits freie Einzelplätze können dadurch noch gebunden sein. Die reale Belegung im Modell zählt nur eingetroffene, noch eingelagerte Ladeeinheiten. Teilgebinde belegen einen vollen Platz. Im Vergleich summieren Stellplatzstunden die Reservierungen, kg·h die tatsächlich gekühlte Masse mal Lagerdauer. Beide Werte beziehen sich auf die simulierten Lose. Anfangsbelegung aus dem Werk und zusätzliche Anfangsplätze je Freezer bleiben für den gesamten Zeitraum belegt. Für diese Plätze sind weder Masse noch Abgänge bekannt. Die Kapazitätsvorgabe im Versuch gilt für jeden Freezer. Die [Gegenprobe](BEISPIELWERK.md#m2-und-f2-getrennt-planen) prüft Modellverhalten. Der Abgleich mit realen Schicht- und Bestandsdaten steht aus.

## Lagerung und Versand in V17

### Planungsregeln ab V17.3

**Eine Regel je Übergang.** [Planning rules](../../apps/web/src/app/lean-or-leave/site-builder/planning-rules.ts) liefert die Sollzeiten für Anlagenplan, Materialbedarf, Simulation und Vergleich. Die Reihenfolge der Vorgaben ist manuelle Startvorgabe am Auftrag, Produktausnahme, Werksstandard. Ein Konflikt bleibt sichtbar. Ein eingefrorener Plan lässt sich nur auf einer Kopie ändern. Vorhandene Pläne ohne Regeln behalten ihre manuellen Vorgaben. Die Datei enthält die Regeln, Ausnahmen, Eingaben und optional den betrachteten Zeitraum. Berechnete Starts und Laufresultate sind keine Benutzereingaben.

- Planwochen beginnen Montag um 06:00 Uhr. Ein Wochenversatz bezieht sich auf die geplante Startwoche der Vorgängerstufe. Die Tapeline braucht beide passenden Filme. Bei Stunden oder Tagen zählt die spätere geplante Freigabe. Der Plan verwendet nominale Rezept- und Prüfzeiten. Der Kalender berücksichtigt tatsächliche Wartezeiten, Schichten, Störungen und Laborbefunde.
- Die früheste Rüstzeit bleibt bei einer Störung bestehen. Verspätungen verbrauchen den eingeplanten Puffer. Tatsächliche Freigabe, Bereitstellung, Auftauzeit und verfügbare Ressourcen bleiben verbindlich. Der Anlagenplan zeigt die Reserve nach Freigabe und bei Ankunft getrennt.
- Bei Abstand null zum Slitter folgt dieser der freigegebenen Rolle und dem verfügbaren Platz. Der separate Auftragsabstand steuert die ersten Starts verschiedener Aufträge je Anlage. Die Lagerstrategie und das Abholfenster ändern sich nur durch eigene Eingaben.
- [Folgeaufträge](../../apps/web/src/app/lean-or-leave/site-builder/production-plan.ts) erhalten ihre Termine aus dem Auftragsbestand. Die Planung zieht die Freigabewoche neu erzeugter Aufträge um die konfigurierten Puffer vor, auf volle Wochen aufgerundet und begrenzt durch Planungshorizont und das Wochenlimit von 48 Chargen. Sie meldet absehbare Terminprobleme. Die genaue Rückwärtsterminierung sämtlicher Ressourcen bleibt offen. Bei Wiederholung bestimmt die längste aktive Produktregel den Nachlauf. Ältere Pläne ohne Regeln behalten zwei Auslaufwochen.
- [Compare](../../apps/web/src/app/lean-or-leave/site-builder/horizon.ts) erzeugt den Kundenbedarf einmal aus der Referenz. Beide Seiten bewerten dieselben Aufträge mit denselben Lieferzusagen und Mengen. Eine andere Regel darf den internen Fertigungsbeginn neu bestimmen. Der zusätzliche Kontrolllauf entfernt die Startvorgaben. Wiederholte Prüfungen erhalten reproduzierbare Startwerte pro Woche. Eine bewusst identische Lieferkennung bezeichnet dieselbe physische Lieferung und teilt die Freigabe.
- [Materialbedarf](../../apps/web/src/app/lean-or-leave/site-builder/procurement-plan.ts) verwendet den Sollstart der verbrauchenden Operation. Ohne Startvorgabe gilt die Auftragsfreigabe. Bedarf für den direkt folgenden Slitter wird mit dem Tape bereitgestellt. Bestand aus eindeutig zugeordneten Lagerplätzen und Gebindereste werden einmal je Horizont verrechnet. Die Eingangszeit ist Bedarf abzüglich Materialvorlauf zuzüglich simuliertem Lieferverzug. Der Kalender wartet auf fehlendes Material, die Creel-Vorbereitung auf die benötigte Faser. Reale Lieferaufträge werden nicht ausgelöst.
- **Load example schedule** startet einen eigenen 25-Aufträge-Datensatz mit beispielhaften Lieferzusagen und Logistikeinstellungen. Der Plan nutzt die editierbaren Regeln. Referenzdaten bleiben von eigenen Aufträgen getrennt.

**Bestand.** Die [Platzvergabe](../../apps/web/src/app/lean-or-leave/site-builder/week-storage.ts) reserviert vor dem Transport. Der [Bestandsverlauf](../../apps/web/src/app/lean-or-leave/site-builder/buffer-history.ts) zählt erst ab Ankunft und bis zur Abfahrt oder dem Abbruch des Loses. Unbekannte Anfangsbestände belegen separat ausgewiesene Plätze. Der Wochendurchschnitt ist das Integral des tatsächlichen Bestands geteilt durch 10.080 Minuten. Ein Film, eine Mutterrolle und das Slit-Tape-Bündel einer Mutterrolle beanspruchen im Versuch jeweils einen Platz. Rollenzahlen und Harzmasse haben unterschiedliche Einheiten.

**Vorsprung und Kühlkette.** Bei späterem Bedarf geht ein Film in den Freezer. [Die Auslagerung](../../apps/web/src/app/lean-or-leave/site-builder/week-flow.ts) berücksichtigt Transport, Auftauen und Temperieren. Fahrzeuge, Schließzeiten und belegte Auftauplätze können die Bereitstellung verzögern. Für beide Teilstrecken über den Freezer gilt vorläufig je die Transportdauer der zugehörigen Materialverbindung. Während der Einlagerung pausiert die Outtime. Folgeprodukte übernehmen das knappste verbleibende Zeitbudget der Eingänge und ihre eigene Materialgrenze. Ein Filmpaar ist freigegeben, sobald beide Prüfungen bestanden sind. Die Ankunft des zweiten Films markiert die vollständige Bereitstellung an der Tape Line. „Freezer“ vergleicht beide Zeiten mit dem geplanten Start.

**Schneiden.** Freigegebene Mutterrollen gehen zur Bereitstellfläche am Slitter. Sind alle Plätze belegt oder verzögern eine Startvorgabe, ein Ausfall oder die Wochenendpause den Bedarf, geht die Rolle in den Freezer. Die Vorplanung schätzt die Wartezeit aus den offenen Rollen und der Schneiddauer. Zahl und Dauer der Fehlerschnitte sind getrennt einstellbar. Vorgabe sind fünf Minuten je Schnitt. Die Stopps verteilen sich über die Produktion. Eine eigene Fehlstellenlänge und der zugehörige Ausschuss sind noch offen. Ein technischer Stopp unterbricht einen Arbeitsgang an der gewählten Anlage. Danach arbeitet sie mit der Restzeit weiter.

**Fahrzeuge und Fahrer.** Die [Disposition](../../apps/web/src/app/lean-or-leave/site-builder/week-logistics.ts) vergibt Fahrzeug und Fahrer gemeinsam. Die erste Fahrt beginnt am Abholort. Anschließend gilt der letzte Lieferort als Standort. Ein Ortswechsel vor der nächsten Abholung dauert die eingestellte Leerfahrzeit. Je zwei Minuten entfallen auf Aufnahme und Absetzen. Fahrer sind eigenständige besetzte Positionen. Personennamen und individuelle Qualifikationen der Produktionsmannschaft werden ihnen nicht zugeordnet. Die Fahrzeiten sind Modellwerte. Fahrwege um Hindernisse sowie die Zuordnung frei definierter Prozessfahrten und Laborproben zu Staplern sind offen.

**Übergabe.** Bei aktivem Abholintervall wartet freigegebene Fertigware gekühlt auf den Versand. Das Modell reserviert den Versandplatz für das ganze Los. Ein noch ungekühltes Bündel, das zur Bereitstellung weiter auf einen Freezer-Platz wartet, darf direkt zum Versand. Die Outtime läuft während der Wartezeit weiter. Ein als Ziel hinterlegter Freezer nimmt die Bündel selbst auf. Für Direktverkauf gilt weiter die Palettenzahl des Harzloses. Startstunde am Montag, Abholtakt und frühestes Abholfenster vor Fälligkeit sind einstellbar. Die Standardwerte für Startstunde und Vorlauf sind 06:00 Uhr und 24 Stunden. Eine Abholung setzt die vollständige Bereitstellung und einen geöffneten Logistikkalender voraus. Ein verpasstes Fenster verschiebt die Übergabe. Die freigegebene Fläche gehört zur Produktionsleistung. Für OTIF müssen alle Lose fristgerecht und in der Mengentoleranz übergeben sein.

### Outtime und Disposition ab V17.4

**Ein Zeitkonto je Materialeinheit.** Die [Zeitrechnung](../../apps/web/src/app/lean-or-leave/site-builder/week-outtime.ts) beginnt für das Harz am Mischende. Die kürzeste noch laufende Frist aller verwendeten Eingänge begrenzt das Folgeprodukt zusätzlich zu dessen eigener Materialgrenze. Das gilt auch für den direkten Weg ohne Rollenkühlung. Die Frist pausiert zwischen physischer Einlagerung und Auslagerung. Reservierung, Fahrt, Auftauen, Labor und ungekühltes Warten bis zur Übergabe verbrauchen Zeit. Ein verbrauchter Eingang löst keinen späteren Abbruch mehr aus. Standardmäßig stoppt eine abgelaufene Einheit das ganze Los. Ab V17.5 kann die Planung eine rollenweise Behandlung wählen.

**Vier getrennte Entscheidungen.** Die Schalter unter **Plan → Flow settings** gelten für die gemeinsame Fahrzeugdisposition. Alte Planstände ohne diese Schalter behalten sie ausgeschaltet. Im neuen Beispieldatensatz sind sie aktiv. Ausdrücklich gespeicherte Einstellungen bleiben gültig.

- **Combine compatible rolls** bündelt bereits verfügbare Rollen desselben Loses auf derselben Strecke bis zur Fahrzeugkapazität. Die [Disposition](../../apps/web/src/app/lean-or-leave/site-builder/week-logistics.ts) wartet dafür auf keine weitere Rolle. Eine Fahrt belegt ein Fahrzeug und einen Fahrer. Jede Rolle bleibt einzeln auffindbar.
- **Earliest outtime first** berücksichtigt knappe laufende Fristen. Die **Priority window** begrenzt den Sortierschlüssel durch den Anforderungszeitpunkt plus die eingestellte Dauer (im Beispiel 24 Stunden). Eine maximale Wartezeit wird dadurch nicht garantiert.
- **Keep loads cold during shutdown** vermeidet vor Schließzeiten Auslagerungen, deren Fahrt die Pause überbrücken müsste. Die [Rückrechnung](../../apps/web/src/app/lean-or-leave/site-builder/week-flow.ts) berücksichtigt die besetzten Zeitfenster für den Weg zur Auftaufläche und zur Anlage. Das Auftauen selbst läuft auch bei geschlossener Logistik.
- **Rebook missed pickups** prüft bei getakteter Abholung den spätesten Fahrtbeginn. Der **Dispatch buffer** (im Beispiel 120 Minuten) zieht die Anforderung vor. Reicht die Zeit nicht mehr und ist das gesamte Los noch gekühlt und kein Fahrzeug fest zugeteilt, gibt der [Versand](../../apps/web/src/app/lean-or-leave/site-builder/week-shipping.ts) die Buchung frei und versucht das nächste Fenster. Bereits begonnene und gemischte Ladungen bleiben im normalen Ablauf. Kundenzusage und Zeitkonto bleiben unverändert.

**Ergebnis.** [Outtime](../../apps/web/src/app/lean-or-leave/site-builder/outtime.ts) ordnet jeden Abbruch genau einer Stufe und der auslösenden Einheit zu. Eine Wartezeit beim Ablauf ist ein Hinweis. Ihr Einfluss lässt sich erst durch einen Vergleich bei gleichem Bedarf beurteilen. Freigegebene Tape-Fläche, darunter die Fläche später abgebrochener Lose, und tatsächlich übergebene Fläche werden getrennt ausgewiesen. Letztere umfasst auch verspätete Übergaben. Direkt verkauftes Harz zählt separat in Kilogramm.

### Materiallogistik ab V17.5

**Gerichtete Wege.** [Transport leg](../../apps/web/src/app/lean-or-leave/site-builder/week-travel.ts) entsteht aus den zugelassenen Produktions- und Verkaufswegen. Das Paar aus Start- und Zielanlage bestimmt die Fahrzeit. Ein leerer Eintrag übernimmt die jeweilige Prozesszeit. Null Minuten ist ein eigener Wert. Eine eingetragene Fahrzeit gilt auf dieser Strecke produktübergreifend. Für ein Filmpaar bleiben der direkte Weg und die drei Wege über Freezer und Auftaufläche unabhängig. Die Rückrechnung für die Entnahme nutzt dieselben Zeiten wie die tatsächliche Fahrt. Bei gemischtem Versand zählen die Fahrtzeiten beider Ursprünge und die jeweils benötigten Fahrten. Parallel eingesetzte Fahrzeuge werden konservativ anhand der längeren Teilstrecke geplant. Die Fahrzeugdisposition bestimmt die tatsächlichen Zeiten. Leerfahrt, Be- und Entladen sowie Auftauen sind separate Vorgänge.

**Follow machine availability.** Bei der geplanten Auslagerung überprüft [der Kalender](../../apps/web/src/app/lean-or-leave/site-builder/week-calendar.ts) die noch anstehende Arbeit, die laufende Umrüstung, freigegebene Aufträge in der Warteschlange, eingeplante Fehlerschnitte, besetzbare Schichten und bekannte technische Stopps. Für Harz, Filme und Mutterrollen wird aus dem erwarteten Maschinenstart die Entnahme neu berechnet. Der **Staging buffer** in Minuten zieht die Bereitstellung vor, höchstens bis zur ursprünglichen Anforderung. Die Mindestkühlzeit bleibt verbindlich. Während einer zusätzlichen [Wartezeit im Freezer](../../apps/web/src/app/lean-or-leave/site-builder/week-pull.ts) sind weder Fahrer noch Auftauplatz gebucht. Am neuen Termin erfolgt eine erneute Prüfung. Vor einer zusätzlichen Kühlfahrt auf einer sonst direkten Strecke muss der erwartete Aufschub für die gesamte Umlagerung inklusive Auftauen ausreichen. Für Rollen gilt diese Logik bei aktivem Rollenpuffer. Bereits entnommenes Material wird nicht nachträglich gekühlt. Spätere Personalkonkurrenz, künftige Rüstwechsel und neue Störungen lassen sich zum Zeitpunkt der Entscheidung nur begrenzt vorhersagen.

**Isolate expired rolls.** Bei aktivierter [Rollenisolierung](../../apps/web/src/app/lean-or-leave/site-builder/week-isolation.ts) fällt bei abgelaufenem Ober- oder Unterfilm das zugehörige Filmpaar aus. Die noch verfügbare Gegenseite zählt dabei nicht als weiterer Ablauf. Eine abgelaufene Mutterrolle sperrt nur ihren eigenen Schnitt, ein abgelaufenes Bündel nur seine Übergabe. Das Modell räumt die zugeordneten Plätze, verkleinert gemeinsame Reservierungen und unterbindet nachgelagerte Arbeitsgänge. Eine bereits gestartete Fahrt bindet das Fahrzeug bis zum Ziel. Die Freigabe der restlichen Ware und das Abholfenster bleiben verbindlich. Eine abgelaufene Harzcharge und eine fehlgeschlagene Freigabe betreffen weiter das gesamte Los.

**Kennzahlen.** Die Bilanz trennt vollständige Übergaben, Teilübergaben, vollständig abgelaufene, gesperrte und noch offene Lose. Die tatsächlich übergebene Fläche enthält die nutzbare Teilmenge. Freigegebene Fläche bleibt als historische Produktionsmenge sichtbar. Die ausgeschlossene Planfläche zählt die betroffenen Endbündel einmal, auch wenn sie noch nicht hergestellt wurden. Sie ist keine Ausschussmessung. Die Anzahl betroffener Lose zählt jedes Los mit mindestens einem Ablauf einmal. Ein Los kann in der Detailansicht mehrere Ablaufereignisse haben. Ein Auftrag mit Teilübergabe erreicht im Modell auch bei großzügiger Mengentoleranz kein OTIF. Nachfertigung und spätere Ergänzungslieferungen sind offen.

**Wiedergabe.** [Dispatch](../../apps/web/src/app/lean-or-leave/site-builder/dispatch-review.tsx) zeigt den aufgezeichneten Wertstrom je Los und Woche. Der Wechsel zwischen Karte, Ereignissen und Anlagenplan erhält das Los und die gewählte Minute. Die Ereignisse können parallel stattfinden. Eine Aussage über die vermeidbare Verspätung erfordert einen Vergleichslauf.

## Modellstand V6

Das [Upgrade](../../apps/web/src/app/lean-or-leave/site-builder/recipe-upgrade.ts) läuft beim Erzeugen der Besuchervorlage oder auf ausdrückliche Auswahl beim Anlegen einer Variante. Die Quelle bleibt unverändert. Ein erneuter Aufruf auf einem V6-Stand hat keine Wirkung. Ein älterer Stand bleibt beim Öffnen unverändert. Unbekannte Zuordnungen oder eigene Abweichungen werden nicht pauschal zusammengelegt. Die V5-Beschreibungen weiter unten gelten für Bestandswerke.

| Führender Ort | Bedeutung                                                                                                                                                                                                                                                                                                               |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Material      | Gebinde, Mindestrest, Outtime, Auftauen, Aufwärmen, Spulenlänge, Prüfverfahren, Probenmenge, Häufigkeit, Personen, Entnahmezeit und Messdauer. Beispielwerte für Restgrenzen je Stück sind 1.000 m Papier, 100 m Film, 200 m Faser und 10 kg Harz. Die Grenze selbst ist noch verwendbar.                               |
| Anlage        | Qualifizierte Arbeitsgänge, gemeinsam genutztes Rezept, technische Kapazität, feste Batchmasse als Summe der Zutaten, Bearbeitungsphasen und Wechselzeiten nach Richtung und Besetzung. Die Rezeptmenge lässt sich proportional skalieren. Eine abweichende Rezeptur kann von der gemeinsamen Definition gelöst werden. |
| Prozess       | Materialausgang und freigegebene Verbindungen. Transport, Meldung, Einplanung, Labor und Rückmeldung gehören zum Ablauf. Eine ausdrückliche Ausnahme überschreibt nur den betreffenden Prüfwert. Zurücksetzen stellt die Vererbung wieder her.                                                                          |
| Auftrag       | Zugesagte Länge in laufenden Metern oder Verkaufsmasse, Toleranz, Termin, Priorität, Route, Batchzahl und Längen der WIP-Rollen. Das Rezept beschreibt den Verbrauch je Meter, Quadratmeter oder Rolle.                                                                                                                 |
| Versuchsstand | Wochenplan, Kampagnen, langfristige Zusagen und Einstellungen sind Teil des privaten Projekts. Angeheftete Vergleiche im privaten Werk werden mitgesichert. Bei Gastzugriff und Versuchskopien gelten sie nur im Tab.                                                                                                   |

### Das Filmpaar und die Wechsel

Ein Harzlos läuft vollständig über dieselbe Filmline. Ober- und Unterfilm verwenden die gleiche Soll-Länge und können verschiedene Trägerpapiere verlangen. Pro Filmpaar wird nur eine ganze Anzahl passender Mutterrollen hergestellt. Die Zahl der Paare orientiert sich am Auftrag, mit mindestens einem Paar pro eingeplantem internem Batch. Freigegebene laufende Meter zählen einmal je geschnittener Mutterrolle über die Nutzbreite. Die Gutfläche ergibt sich aus diesen Metern mal Breite. Harz wird auch bei Teilbedarf in der festen Rezeptmenge angesetzt.

Die [Wechselzeiten](../../apps/web/src/app/lean-or-leave/site-builder/changeover-time.ts) für Rüsten und Reinigen gelten zusätzlich zu den Rezeptphasen. Die Diagonale steht für Loswechsel mit Zwischenreinigung. Außerhalb der Diagonale gilt der Harzwechsel mit großer Reinigung. Spezielle Wechsel können in der Phase enthalten sein, parallel erfolgen oder zusätzliche Zeit kosten. Bei parallelen Arbeiten gilt die längste Dauer. Im Beispiel wird der Papierwechsel zusätzlich berechnet. Ein fehlender Matrixwert erzeugt einen Hinweis. Die Simulation rechnet dort ohne den fehlenden Zeitanteil.

Das Modell bilanziert übrig gebliebenes Harz und Film sowie gewechseltes Papier und Faserspulen. Unterhalb des Grenzwerts wird entsorgt. Ein Rest auf der laufenden Rolle kann bei gleichem Material weiterlaufen. Ausgelagerte Reste werden als verwertbar ausgewiesen. Eine Lagerstrategie für spätere Aufträge und ein eigenes Ablaufdatum für Restgebinde fehlen noch. Der Hauptprozess prüft standardmäßig je Los, Anlage und Ausgangsmaterial. Eine gemeinsame Freigabe erfasst auch nachfolgende Rollen des Loses. Bei Mengenintervallen wird höchstens eine Prüfung je erzeugter Rolle oder Charge angesetzt.

### Getrennte Kapazitäten und gemeinsame Ressourcen

Die [Unterstützung](../../apps/web/src/app/lean-or-leave/site-builder/support-runtime.ts) verwendet einstellbare Beispielannahmen. Ein Rohstofflieferlos reicht für vier Chargen. Je Harzrezept benötigt eine Komponente acht Stunden im Ofen. Vier Ofenplätze, zwei Creelplätze, 45 Minuten je Spulensatz und eigene Zubringer stehen im Beispiel durchgehend bereit. Die Vorbereitung darf vor dem ersten Montag beginnen. Die Faserlaufweite beträgt 3.500 m. Eine verspätete Bereitstellung verschiebt den Folgeschritt.

[Umspulaufträge](../../apps/web/src/app/lean-or-leave/site-builder/support-rework.ts) kommen aus vorhandenem Bestand. Der Startwert sind vier Rollen täglich, ein Viertel tiefgekühlt. Auftragsanlage, Bereitstellung, Auftauen, Umspulen, Labor und Rücklagerung binden Zeit. Umspuler belegen qualifizierte Personen für volle Schichten und teilen sich Fahrzeuge und Labor mit der Hauptproduktion. Die Nacharbeit erzeugt keine zusätzliche verkaufte Fläche. Die Zuordnung zu tatsächlich beanstandeten Produktionslosen und zufällige Fehlerverteilungen folgen erst mit Daten zur Kalibrierung.

### Planung und Kennzahlen

Für die [Folgewochen](../../apps/web/src/app/lean-or-leave/site-builder/commitment.ts) entstehen bei einem festen Startwert reproduzierbare Zusagen ohne Maschinenbindung. In Woche 1 vorgezogene Zusagen sind für die spätere Einplanung gesperrt. Die Vorschau für die Wochen 2 bis 52 sucht qualifizierte Wege und ganze Batchzahlen nach Mengenabweichung und ungenutzter Kapazität. Aufträge starten frühestens am Wochenanfang. Die endgültige Ausführung hängt von Warteschlangen, Priorität, Kampagnen und Ressourcen ab. Ein fixierter Plan bewahrt die Zusagen und Aufträge. Ein Entsperren ist eine eigene Entscheidung.

Der [Jahresvergleich](../../apps/web/src/app/lean-or-leave/site-builder/horizon.ts) startet in einem Web Worker mit denselben Aufträgen, Anlagenzuordnungen und Terminen für beide Läufe. Der [Kalender](../../apps/web/src/app/lean-or-leave/site-builder/week-calendar.ts) läuft 52 Wochen oder 364 Tage ohne Neustart. Die Pause Samstag 22 Uhr bis Sonntag 22 Uhr wiederholt sich je nach Dienstmodell. Eine Woche beginnt Montag um 06 Uhr. Arbeit am Stichtag zählt zur abgelaufenen Periode, wenn sie bis dahin abgeschlossen ist.

- **Ausbringung** summiert freigegebene Gutfläche in m². H4 wird separat in kg am Versand gezählt. Offene Arbeit bleibt sichtbar.
- **OTIF** ist der Anteil der im Zeitraum fälligen Aufträge, deren sämtliche bestellten Lose bis zum Termin freigegeben oder übergeben sind und deren Gesamtmenge innerhalb der Toleranz liegt. Die Voreinstellung ist ±10 %. Fehlende Routen zählen als unerfüllt. Der Termin bezieht sich auf das Werk.
- **Slitter-OEE** ist eine Schätzung über alle Slitter. Verfügbarkeit ist Arbeitszeit geteilt durch geplante Betriebszeit. Leistung ist ideale Schnittzeit bei Nennleistung geteilt durch Arbeitszeit. Qualität ist der Anteil der bis zum Stichtag freigegebenen idealen Schnittminuten. Dadurch werden unterschiedliche Produkte zeitgewichtet. Eine Obergrenze berücksichtigt ausstehende Freigaben. Fehlen plausible Nennwerte, bleibt die Schätzung offen. Mehr geöffnete Stunden können die Gutmenge steigern und zugleich die OEE senken.

Das Modell schätzt konkrete Szenarien unter Annahmen. Es liefert noch keine statistische Prognose, optimierte Produktionsplanung oder gemessene Gesamtanlageneffektivität des Werks.

## Im Site Builder verfügbar

Der [Editor](../../apps/web/src/app/lean-or-leave/site-builder/builder.tsx) zeigt Werkskarte, Anlagen, Materialien, Prozesse und Personal aus einem gemeinsamen [Werksmodell](../../apps/web/src/app/lean-or-leave/site-builder/model.ts). Jede Anlage hat eine stabile Kennung. Das [Spiel](../architecture/personal-universe.md#lean-or-leave) rechnet weiter mit acht festen Maschinen. Es liest keine Builder-Daten.

- Die Karte arbeitet in Metern. Die Bildschirmkoordinaten folgen aus dem Kameramittelpunkt und der Vergrößerung. Anschlüsse liegen mit einem prozentualen Versatz auf einer Anlagenseite. Hallen nehmen beim Versetzen vollständig eingeschlossene Objekte mit. Straßen und Wände sind rechteckige Zeichnungselemente. Überschneidungen sind erlaubt. Das Lineal misst die Luftlinie.
- Anlieferungs-, Abhol- und Kanbanplätze sind eigene Kartenobjekte mit Material und Stellplatzkapazität. Die manuelle Prüfung vergleicht Bedarf und freie Plätze. In der Batchsimulation begrenzt der Abholplatz die Größe einer Teilabholung.
- Die Wechselmatrix gilt jeweils für eine Anlage. Ausgangsharz, Zielharz und Personenzahl bestimmen die eingetragenen Minuten für Rüsten und Reinigen. H1 → H2 und H2 → H1 sind getrennte Fälle. Die Werkswoche verwendet die Matrix für die Wechsel der eingeplanten Lose. Der Einzelbatch benötigt keinen Loswechsel.
- Bauteile tragen jeweils ein Wartungsintervall in Betriebsstunden. Die Produktionsfolge liegt beim Arbeitsgang des Produkts. Jede Verknüpfung speichert die erlaubten Paare aus Lieferant und Empfänger. Entfernen einer Anlage bereinigt Zuordnungen, Nacharbeit, Lieferpaare und Qualifikationen gemeinsam. Nacharbeit ist eine Freigabeliste. Ein Mischer kann weder Ausgang noch Ziel sein.
- Die [Schichtmatrix](../../apps/web/src/app/lean-or-leave/site-builder/staffing.ts) berücksichtigt zuerst feste Einteilungen und ordnet die übrigen Personen anhand individueller Qualifikationen freien Maschinenplätzen zu. Wenn alle passenden Plätze belegt sind, prüft sie Umverteilungen. Der Vergleich ist eine Momentaufnahme bei gleichzeitiger Vollbesetzung, einschließlich Umspulern. Die Werkswoche berechnet getrennt davon die Besetzung der benötigten Anlagen im Zeitverlauf.
- [Lokale Speicherung](../../apps/web/src/app/lean-or-leave/site-builder/storage.ts) nutzt den eigenen Schlüssel `lean-or-leave.builder.v1`. Ein aktiver Entwurf, 50 rückgängig machbare Schritte in der Sitzung und separate JSON-Kopien. Import prüft Referenzen, Geometrie, Zyklen im Hauptfluss und Nacharbeitsregeln. Das Beispiel nutzt Kürzel. Erst die ausdrückliche Übernahme in die Datenbank überträgt den Entwurf. Der Browser trennt lokale Daten nicht nach Konten. Beim Test ausschließlich freigegebene Beispieldaten verwenden.

### Private Projekte und Varianten

„Werke & Varianten“ legt über die [Webschnittstelle](../../apps/web/src/app/api/lean-or-leave/%5B...path%5D/route.ts) und [FastAPI](../../apps/api/src/portfolio_api/lean_sites.py) Einträge in PostgreSQL an. Das Schema `lean_or_leave` enthält `projects` und `versions`. Nur der angemeldete Eigentümer hat Zugriff auf seine Werke. Jedes Projekt hat eine Kennung, eine Werkzuordnung, gegebenenfalls ein Elternprojekt, eine Revisionsnummer und einen eigenständigen JSONB-Stand aus Karte und optionalem Wochenversuch. Versionen sind unveränderlich. Änderungen an einer Kopie laufen unabhängig vom Original.

- Der Builder speichert Datenbankprojekte nach einer kurzen Eingabepause. Zwei parallele Sitzungen dürfen dieselbe Revision nicht überschreiben. Bei Konflikten den eigenen Entwurf als Kopie sichern oder nach bewusster Entscheidung neu laden. Die aktuelle Fassung wird vor einer Wiederherstellung als benannte Version aufbewahrt. Eine normale Autospeicherung ersetzt den Arbeitsstand und legt keine eigene historische Kopie an.
- Für eine spätere Besprechung einen Meilenstein benennen und den Projektverweis mit Revision kopieren. Der Verweis erteilt keine Berechtigung. Ein Datenbankzugriff erfordert weiterhin eine autorisierte Verbindung und den konkreten Auftrag. Die Datenbank speichert keine Gesprächsverläufe.
- Bei „Mein Werk“ werden geänderte Aufträge und Versuchsparameter mitgesichert. Für Beispielwoche und importierte Studien gibt es „Versuch als Kopie sichern“. Bei fehlenden Routen muss die Karte korrigiert oder ein neuer Standardplan gewählt werden. Das Modell berechnet Ergebnisse beim Öffnen neu.
- Für Personen werden vor dem Datenbankzugriff stabile Kürzel vergeben. Das ist Pseudonymisierung. Standorte, Schichtmuster, Bezeichnungen, Rezepturen und Quellen können selbst vertraulich sein. Für den Proof of Concept ausschließlich genehmigte, verfremdete Daten verwenden. Die Webschnittstelle begrenzt Anfragen auf 3,5 MB.

### Werksaufnahme und Modellprüfung

Der lokale Grundriss bleibt in IndexedDB pro Werk und Browser. Die Bildbreite in Metern bestimmt den Maßstab, der linke obere Bildpunkt die Position. Entwürfe und Varianten desselben Werks teilen die Unterlage auf diesem Gerät. Sie gelangt weder in Exporte noch in Datenbankprojekte oder Freigaben. „Gruppen und Kopien“ kann Prozessbezüge übernehmen. Bestand, Personalzuordnung und Nachweise werden beim Kopieren nicht übernommen.

Die Stammdatenansicht prüft CSV oder das erste Blatt einer XLSX-Datei vor der Übernahme (2 MB, 500 Datenzeilen, 20 Spalten). Der Dokumentationsgrad zählt anwendbare Felder der Anlagen- und Materialtabellen mit Schätzung, Messung oder Bestätigung. Beispielwerte und offene Angaben zählen nicht dazu. Ein geänderter Wert verliert den zugehörigen Nachweis. Die [Modellprüfung](../../apps/web/src/app/lean-or-leave/site-builder/intake-summary.ts) weist auf Lücken bei Verknüpfungen, Arbeitsgängen, Routen und Schichtabdeckung hin. Ein hoher Prozentwert belegt keine Prognosegüte.

### Interaktiver Besucherzugang

Unter `/lean-lab/factory-twin/plant` lädt der [Editor](../../apps/web/src/app/lean-or-leave/site-builder/builder.tsx) je nach bestätigter Rolle den privaten Entwurf oder die öffentliche Kopie. `?view=published` öffnet auch für den Eigentümer die Gastansicht. Die Links `#processes` und `#baseline` öffnen die Funktionsblöcke und den Basisfall. Alte Lesezeichen mit `#prozesse` oder `#basis` funktionieren weiterhin.

- **Lesen.** Nur die öffentliche GET-Route `/api/lean-or-leave/factory-twin/public` liefert Gästen Werksdaten. Sie gibt keine Browseranmeldung oder Projektkennung weiter. Fehlt eine Veröffentlichung, startet [The Plant](../../apps/web/src/app/lean-or-leave/site-builder/werk-v7.ts) mit synthetischen Aufträgen. Bei einer Störung kennzeichnet die Oberfläche die Ersatzansicht. Änderungen bleiben im Arbeitsspeicher. Die Seite liest keine lokalen Projekte, Grundrisse oder privaten Entwürfe.
- **Speichern.** „Save draft“ schreibt über `PUT /factory-twin` nur die eigene Revision. Die erste Anlage setzt Revision 0 voraus. Eine ältere Revision liefert HTTP 409. Fehler beim privaten Laden sperren die Bearbeitung bis zum erfolgreichen Abruf. Der Entwurf nutzt die bestehenden Tabellen für Projekte und Versionen, getrennt von archivierten Werken. Es gibt keine automatische Übernahme privater Projekte.
- **Planungsstand.** Die optionalen Felder `study.period` (Dauer, angezeigte Woche und Folgebedarf) und `study.pinned` (Werk mit Plan und Einstellungen) liegen im bestehenden JSONB-Dokument. Die Vergleichsbasis enthält keine weitere Vergleichsbasis. Für ältere Stände berechnet der Editor die anfängliche Dauer aus den Terminen. Die API muss vor dem ersten Schreiben dieser Felder aktualisiert sein. Eine Datenbankmigration entfällt.
- **Veröffentlichen.** „Publish“ zeigt die betroffenen Daten und die Revision vor der Bestätigung. „Publish now“ sendet nur die Revisionsnummer an `POST /factory-twin/publish`. Die [API](../../apps/api/src/portfolio_api/lean_sites.py) sperrt und prüft den Datenbankstand. Sie hält die erste Speicherung und veröffentlichte Versionen fest. Die [öffentliche Kopie](../../apps/api/src/portfolio_api/lean_public_twin.py) enthält unter anderem Objektnamen, Kennungen, Rezepte, Prozesse, Personalcodes, Schichtbesetzung, Aufträge und Einstellungen. Benannte Empfänger und Rollen werden anonymisiert. Herkunftsnachweise, private Notizen, Änderungshistorie, private Zeitraumauswahl und angeheftete Vergleiche bleiben privat. Die API und die öffentliche Webroute beschränken den Versuchsstand jeweils auf Plan und Einstellungen. Nur freigegebene Modellinhalte verwenden.
- **Wiederherstellen.** „Version history“ öffnet eine ältere Version als ungespeicherten Entwurf. Die öffentliche Kopie bleibt bis zum erneuten Speichern und Veröffentlichen gleich. Ältere Projekte und feste Freigabelinks bleiben unabhängig erreichbar.

### Lesbare Demo für Kollegen

Die [Projektion](../../apps/web/src/app/lean-or-leave/site-builder/project-demo.ts) des gespeicherten Stands enthält ausschließlich drei Anzahlen und den Dokumentationsgrad. Optional kommen Bausteintypen auf einem groben 5-Prozent-Raster und gerundete Wochenergebnisse mit Standardlauf A hinzu. Ein eigener Endpunkt liefert diese Momentaufnahme ohne Anmeldung nur mit dem gültigen Link. Der zufällige Schlüssel steht im URL-Fragment und wird per POST übertragen. In der Datenbank bleibt sein Hash. Der nächste Link ersetzt die vorige Freigabe, ein Widerruf verhindert neue Abrufe. Screenshots und bereits geladene Daten lassen sich nicht zurückholen. Die Vorschau vor jeder Veröffentlichung prüfen.

### Produktfreigaben, Rezepte und Materialstamm

Im Reiter **„Anlagen“** sind die Produktfreigaben je Anlage sichtbar. Für jeden freigegebenen Produktschritt gilt zunächst die Grundrezeptur des Schritts. Sie umfasst die Stückliste mit Material, Menge und Einheit sowie die Abfolge der Phasen mit ihrer Dauer. Ein eigenes Rezept gilt nur für die gewählte Kombination aus Anlage, Produkt und Schritt.

Ein Rollenrezept mit `speedMPerMinute` berechnet die Phase „Produktion“ aus der ersten Meterposition der Stückliste geteilt durch das Bahntempo. Bei zwei gleich langen Filmrollen zählt die Bahnlänge einmal. Rüsten und Reinigen bleiben separat. Alte Rezepte ohne Tempo verwenden weiter ihre Phasenminuten.

Für einen Materialplatz bezeichnet `materialId` das Standardmaterial. Die optionale Liste `materialIds` beginnt mit diesem Material und erlaubt mehrere Materialien bei gemeinsamer Kapazität. Ein Kanban-Platz bleibt auf ein Material beschränkt.

Der Direktverkauf verlangt einen einzelnen Mischschritt, eine ausdrückliche Versandfläche (`shippingId`) und einen durchgängigen Harzfluss in kg vom Mischer über Abholplatz und Freezer zum Versand. Das Los beansprucht dieselben Misch-, Labor-, Lager- und Transportressourcen wie die interne Produktion. Der Versand reserviert Platz für das ganze Los. Die Übergabe erfordert die Laborfreigabe, die letzte Palette und bei aktivem Abholtakt ein passendes Zeitfenster. Sie gibt die Plätze frei. Die Werkswoche plant beide Auftragsarten gemeinsam. Der Einzelbatch endet weiterhin am ersten Filmstart.

Beim ersten Kopieren einer Mischrezeptur mit ausschließlich in kg angegebenen Mengen skaliert der Editor die Anteile proportional auf die Nutzmenge des Mischers. Aus 200 kg und 50 kg werden bei einer Nutzmenge von 500 kg beispielsweise 400 kg und 100 kg. Änderungen an Nutzmenge oder Grundrezeptur verändern die Kopie danach nicht mehr. Zurücksetzen stellt den Bezug zur aktuellen Grundrezeptur wieder her.

Im eigenen Mischerrezept lässt sich optional speichern, wie das Harz die Anlage verlässt. Diese Einstellung gilt nur für den gewählten Mischer, das Produkt und den Arbeitsschritt. Die Simulation verwendet zuerst die temporäre Versuchseinstellung, dann die Vorgabe im Rezept und schließlich das Gebinde aus dem Materialstamm. Ein Versuch überschreibt keine dieser gespeicherten Angaben.

Bei Fässern auf Paletten bestimmt die Füllmenge je Fass zunächst die Anzahl der Fässer. Anschließend ergibt sich aus der Zahl der Fässer je Palette der Stellplatzbedarf. Beide Rechnungen runden auf volle Einheiten auf. Bei Gussformen zählt die Nettoharzmenge je Kiste. Die Größe einzelner Gussformen bleibt offen. Die [Packvarianten für Werk 07](BEISPIELWERK.md#wie-viel-platz-braucht-das-gleiche-los) zeigen beide Rechnungen.

Im Reiter **„Materialien“** stehen je Material Gebindeart, Menge und Einheit je Gebinde, Lagerbedingungen als Freitext, Gefahrmerkmale, Auftauzeit, Aufwärmzeit und optional die zulässige Zeit bei Raumtemperatur (Outtime). Alle Zeiten sind in Stunden angegeben. Stücklisten und Plätze können über die Material-ID auf denselben Eintrag verweisen. Ältere Freitexte bleiben auch ohne ID verwendbar. Die Angaben beschreiben das Modell. Der Editor prüft weder die Sicherheit der Lagerung noch erteilt er eine betriebliche Freigabe.

### Wertstrom je Produkt

Unter „Prozesse“ zeigt „Wertstrom“ die Ein- und Ausgänge eines Kartenobjekts oder einer benannten Rolle. Ein Klick auf die Gegenstelle wechselt die Perspektive. Am Beispiel F1 sieht man die Harzanforderung an die Logistik und die Anlieferung von der Auftaufläche.

Für das gewählte Produkt lassen sich gerichtete Verbindungen anlegen, bearbeiten und löschen. Dauer in Minuten und Personalbedarf sind optional. Ein **Materialfluss** kann auf einen Eintrag im Materialstamm verweisen und die Bereitstellung als direkt, JIT oder Kanban beschreiben. Ein **Informationsfluss** beschreibt eine analoge oder digitale Nachricht. Der erste Simulationslauf verwendet die Materialwege und die hinterlegten Zeiten auf der ausgewählten Route. Allgemeine Nachrichten und Kanbansignale lösen noch keine Aufträge aus.

Hat ein Produktschritt ein Labor, zeigt der Wertstrom für jede zugelassene Anlage automatisch den Probentransport und die zugehörigen Meldungen. Diese Verbindungen führen zurück zu „Probe“. Dort wird der Ablauf einmal gepflegt. Die Darstellung an mehreren möglichen Anlagen bedeutet keine mehrfache Entnahme.

### Zeitvorschau im Reiter „Probe“

Im Prozess lässt sich pro Produktschritt ein vorgegebener Ablauf bearbeiten. Zwei Personen nehmen beispielsweise in fünf Minuten eine Probe. Danach laufen der Transport ins Labor und eine gemeinsame Meldung an Y und Z parallel. Erst wenn beides angekommen ist, beginnen Prüfplanung, Messung und Rückmeldung.

Mit zugewiesenem Labor ergibt die Zeitvorschau bei 15 Minuten Transport und 20 Minuten Meldezeit **70 Minuten bis zum Befund**. Die Rechnung lautet `5 + max(15, 20) + 10 + 30 + 5 = 70`. Eine erneute Probenahme mit denselben Zeiten ergibt insgesamt 140 Minuten. Bei einer Meldezeit von nur 10 Minuten sinkt ein Durchgang auf 65 Minuten, weil der Transport dann länger dauert.

Personalbedarf, Zeiten, Labor und Empfänger sind einstellbar. Meldung und Befund haben jeweils einen eigenen Übermittlungsweg. Der Wechsel von analog auf digital allein verändert keine Zeit. Die Vorschau berechnet die Dauer bis zur Rückmeldung. Erst der Batchlauf stellt diese Zeit der Materialbereitstellung gegenüber.

## Werkswoche

Unter „Simulation“ treffen zwei Fragen auf dasselbe Werksmodell. Der [Einzelbatch](#ein-batch-vom-mischer-bis-zur-film-line) erklärt den ersten Filmstart. Die Werkswoche untersucht, wie viele Slit Tapes aus mehreren Aufträgen bis zum folgenden Montag freigegeben werden. Die [Wochenvorlage](BEISPIELWERK.md#produktionswege-der-werkswoche) ergänzt das Beispiel um weitere Lieferwege. Ihre Auswahl verändert den eigenen Werksentwurf nicht.

### Versuchseinstellungen und Studien

Die [Versuchsparameter](../../apps/web/src/app/lean-or-leave/site-builder/week-settings.tsx) wirken auf den betrachteten Lauf. „Nach Mischrezept“ verwendet für jede Route die Abfüllung des Mischers oder die Gebindegröße im Materialstamm. Die beiden Alternativen ersetzen sie für alle Lose durch dieselbe Verpackungsregel. Ohne Kapazitätsvorgabe gelten die Stellplätze jedes Objekts auf der Karte. Ein geänderter Wert gilt für alle Flächen der gewählten Art im Versuch. „Plätze aus Werkskarte übernehmen“ hebt diese Vorgaben wieder auf.

„Anlagenzeiten“ verkürzt im Versuch die Summe der Rezeptphasen einer ausgewählten Maschine um zehn Prozent. Das Ergebnis wird auf ganze Minuten aufgerundet. Zeiten aus der Wechselmatrix bleiben gleich. Die Gegenprobe für eine belegte Produktionsanlage wählt diese Einstellung direkt aus. Sie prüft eine Annahme über das Potenzial kürzerer Zeiten. Ob die Verkürzung im Werk technisch erreichbar ist, bleibt zu klären.

Die [Wochenstudie](../../apps/web/src/app/lean-or-leave/site-builder/week-study.ts) verwendet ab V18 das Format `lean-or-leave-week` mit Schema 6 und Rechenkern 6. Bei aktiven Schichtregeln enthält der Kennzahlenstand zusätzlich Pausen, Konflikte, Besetzungswartezeit, Wege und Übergaben. Dateien mit Schema 5 und Rechenkern 5 bleiben einschließlich ihrer damaligen Kennzahlen lesbar. Änderungen am Dateiaufbau erhöhen die Schemaversion. Bei veränderter Ergebnislogik für dieselben Eingaben muss die Rechenversion steigen. Dateien mit Schema 4 und Rechenkern 4 stammen aus mehreren Entwicklungsständen und enthalten nur Eingaben. Die Anwendung weist vor der Neuberechnung darauf hin. Unbekannte Versionen, ungültige Werksdaten, Aufträge, Routen, Kennzahlen oder Zeiträume und Dateien über 2 MB werden vor der Übernahme abgelehnt.

Der private JSON-Export speichert Werk, Aufträge, Parameter, Zeitraum und einen datierten Kennzahlenstand. In **Compare** kann der Nutzer zusätzlich die Basis und den ausgewählten Vergleichszeitraum einbeziehen. Die Basis wird bei dieser Auswahl separat geprüft und pseudonymisiert. Der Vergleich verwendet dieselbe Nachfrage wie die Bildschirmansicht. Eine gespeicherte Planwoche und ein Jahresvergleich bleiben getrennt. Der Import öffnet eine eigene Kopie. Der Editor warnt beim Ersetzen oder Neuladen einer bearbeiteten Kopie. Das gilt auch für eine geänderte Vergleichsbasis. Bestehende Projektstände und die veröffentlichte Gastansicht bleiben unverändert.

Der [Rechenlauf](../../apps/web/src/app/lean-or-leave/site-builder/study-results.ts) erhält nur die geprüften Eingaben und verwendet dieselbe Vergleichslogik wie die Anwendung. Für die Anzeige kann der Vergleich das frisch berechnete Ergebnis übernehmen, solange Werk, Aufträge, Einstellungen, Nachfrage und Basis unverändert sind. Die gespeicherten Summen dienen ausschließlich dem Abgleich. Bei einer gültigen Eingabedatei ohne Ergebnisstand bleibt der Plan auch dann zugänglich, wenn etwa die Nacharbeit wegen fehlender Qualifikationen keine gültige Rechnung liefert. Die App kennzeichnet diesen Fall und nennt den Grund. Bei Abweichungen zeigt der Import die beiden Spalten getrennt an. Es gibt keine nachträgliche Ausführung eines alten Rechenkerns. Die Datei enthält weder das vollständige Ereignisprotokoll noch die Bearbeitungshistorie. Die normale Projektspeicherung hält weiter die Modell- und Planeingaben fest.

Die [Mengenbilanz](../../apps/web/src/app/lean-or-leave/site-builder/week-isolation.ts) trennt Qualitätsfreigabe, tatsächliche Übergabe und den durch isolierte Rollen ausgeschlossenen Teil der Planfläche. Ein abgelaufenes Los kann bereits freigegebene Ware enthalten. Planfläche kann auch noch ausstehende Produktion enthalten und erlaubt daher keine Aussage über gemessenen Ausschuss. Die Outtime-Ansicht gruppiert nach Los und zeigt jedes Ereignis einzeln. Die Losmengen bleiben auch bei einem Filter auf eine bestimmte Stufe Gesamtwerte für das Los.

Bei gemeinsamer Flotte gilt die Zahl der Fahrzeuge und Fahrer im aktiven Plan. Die gespeicherten Werte für separate Bereitstellfahrzeuge und deren Rückweg werden erst wieder bei getrennter Versorgung wirksam. Wartungsintervalle, Kanban-Meldebestände und die Beschriftung der Versorgungsart lösen noch keine eigenen Aufträge im Wochenkalender aus.

**Vor einer Weitergabe** die Datei auf vertrauliche Angaben prüfen. Die Studie ersetzt Namen und Kennungen der Belegschaft durch Codes wie `P001`. Schichten, Qualifikationen, Werksdaten und freie Texte wie die Empfänger einer Meldung bleiben enthalten.

### Von der Karte zum vollständigen Fertigungsweg

Die [Wochenprüfung](../../apps/web/src/app/lean-or-leave/site-builder/week-routes.ts) baut auf den qualifizierten Harzrouten auf. Sie fordert zwei Filmaufträge mit demselben Mischer, Material, Abholplatz, Freezer, Auftauplatz und derselben Film Line. Beide Arbeitsgänge brauchen die Freigabe zur selben Tape Line. Die Anlage benötigt zwei unterschiedliche, mit dem Wertstrom verknüpfte Filme in Metern sowie Fasern in kg. Für das Schneiden müssen die Zuordnung zur Tape Line, die Mutterrolle im Slitterrezept und ein Materialausgang für die Slit Tapes zusammenpassen.

Ein Rezept beschreibt bisher seine Eingänge. Daher ordnet V4 die beiden Filmaufträge in der Reihenfolge des Arbeitsplans den beiden Filmeingängen in der Reihenfolge der Meterpositionen des Tape-Rezepts zu. Oberfilm und Unterfilm müssen in beiden Listen dieselbe Reihenfolge haben. Frei kombinierbare Rezeptausgänge mit eigenen Ausbeuten sind der nächste Schritt, wenn ein anderer Produkttyp diese Zuordnung nicht mehr erlaubt.

Die Prüfung unterscheidet zwei Arten von Hindernissen. Fehlt im Modell der Weg für den Unterfilm, ist die Route bereits bei der Planung unvollständig. Ist der Unterfilm unterwegs, bleibt die Route gültig und die Tape Line wartet im Lauf auf den zweiten Eingang.

### Auftrag, Los und Material

Das [Wochenmodell](../../apps/web/src/app/lean-or-leave/site-builder/week-model.ts) trennt den Auftragsplan und die Versuchsparameter von den im Lauf entstehenden Losen, Ladeeinheiten, Rollen und Ereignissen. Die Modellzeit beginnt am Montag um 06:00 Uhr. Ein Wochenlauf umfasst 10.080 Minuten und startet ohne laufende Fertigungslose. Für den Vergleich muss derselbe Auftragsplan gelten.

```mermaid
flowchart TD
    A["Auftrag und freigegebener Weg"] --> B["Harzlos am Mischer"]
    B --> C["Ladeeinheiten über Abholplatz und Freezer"]
    B --> D["Probe und Laborfreigabe"]
    C --> E{"Aufgetaut und freigegeben?"}
    D --> E
    E -->|Ja| F["Oberfilm"]
    E -->|Ja| G["Unterfilm"]
    F --> H["Filmpaar an der Tape Line"]
    G --> H
    I["Fasern verfügbar"] --> H
    H --> J["Mutterrollen"]
    J --> K["Schneiden und prüfen"]
    K --> L["Freigegebene Gutfläche"]
```

Der Auftragsplan legt die Charge auf einen vollständigen Fertigungsweg fest. Ein Harzlos bleibt so an genau eine Film Line gebunden. Die beiden Filmaufträge laufen dort nacheinander. Nur vollständige Paare können den nächsten Schritt auslösen. Jeder Film durchläuft nach Freigabe den Weg zur Tape Line. Für beide gilt die längere der beiden Transportzeiten. Die zugehörigen Kennungen erlauben die Rückverfolgung über Mutterrolle und Filmpaar. Ein angebrochener Rest im Harzlos ergibt keine zusätzliche Gutfläche.

Die [Wochenrechnung](../../apps/web/src/app/lean-or-leave/site-builder/week-engine.ts) verwendet höchstens 48 Chargen je Plan. Pro Charge sind 1 bis 200 Ladeeinheiten und 1 bis 160 vollständige Mutterrollen vorgesehen. Sie leitet die Sollmenge aus den Rezepten und der nutzbaren Breite ab. Die V4-Studie rechnet mit einem Meter Gesamtbreite.

- Für die Anzahl der Filmpaare gilt die Harzmenge je Los geteilt durch den Bedarf für Ober- und Unterfilm zusammen, abgerundet auf ganze Paare.
- Für die Anzahl der Mutterrollen je Paar gilt die kürzere der beiden Filmlängen aus der Tape-Stückliste geteilt durch die Länge einer Mutterrolle aus dem Schneidrezept, abgerundet auf ganze Rollen.
- Jeder freigegebene Schneidauftrag bringt einmal Rollenlänge mal nutzbare Gesamtbreite in die Gutfläche ein. Die bereits freigegebene Teilmenge eines noch offenen Auftrags zählt zur Fläche. Für die Termintreue müssen alle zugehörigen Lose bis zum Liefertermin abgeschlossen sein.

### Kühlkette und Belegung

Vor der ersten Abholung reserviert das Los Raum für alle Ladeeinheiten im Freezer. Dieselbe Regel gilt vor der Auslagerung für die Auftaufläche. Die Vollreservierung verhindert, dass mehrere halbfertige Einlagerungen den Freezer blockieren. Die Anzeige zählt reservierte Plätze bereits dann, wenn noch Material unterwegs ist.

Im Standard bedient jede Fläche die Anfragen in der Reihenfolge ihres Eingangs (FIFO). Braucht das erste Los fünf Plätze und es sind nur drei frei, wartet auch das nachfolgende kleinere Los. Bei „Passende Lose vorziehen“ kann das kleinere Los die drei Plätze nutzen. Unter hoher Last kann diese Regel das größere Los lange zurückstellen. Deshalb im [Vergleich](BEISPIELWERK.md#wochenendversuch) auf die Wartezeit einzelner Lose achten.

Die letzte Abfahrt am Abholplatz gibt den Mischer frei. Die Auslagerung aus dem Freezer beginnt erst, wenn alle Ladeeinheiten eingelagert sind, die zusätzliche Kühlzeit verstrichen ist und die gesamte Auftaufläche reserviert werden kann. Mit der letzten Abfahrt zur Auftaufläche werden die Freezer-Plätze frei. Die Auftauzeit beginnt nach Ankunft der letzten Einheit. Die Auftauplätze bleiben bis zur letzten Entnahme für die Filmproduktion reserviert.

Die Outtime läuft ab Batchende und pausiert pro Ladeeinheit von der Einlagerung bis zur Auslagerung. Das knappste Zeitbudget bestimmt die gemeinsame Frist für das Harzlos. Ist die Frist aufgebraucht, endet die weitere Verarbeitung. Das Material muss aufgetaut und freigegeben sein, bevor es auf die Film Line gelangt.

### Konkurrenz um gemeinsame Ressourcen

Der [Ereigniskalender](../../apps/web/src/app/lean-or-leave/site-builder/week-calendar.ts) springt zum nächsten Ereignis, etwa einer Freigabe, einem Arbeitsende oder einer Schichtübergabe. Zeitansätze werden auf ganze Minuten aufgerundet. Bei Gleichstand verarbeitet der Kalender zunächst fällige Abschlüsse und Freigaben, danach den Ablauf der Outtime und anschließend neue Zuweisungen. Ein abgeschlossener Auftrag darf bis genau zur Frist gutgeschrieben werden.

- **Produktion.** Freigegebene Arbeit konkurriert zunächst nach Priorität, dann nach Bereitstellungszeit. Bei gleichem Rang und gleicher Zeit entscheidet die Reihenfolge der Einplanung. Der Mischer bevorzugt bei gleicher Priorität bis zur Kampagnengröße dasselbe Harz, danach ein anderes verfügbares Harz. Fehlt eine Alternative, wartet er nicht auf einen Wechsel.
- **Loswechsel.** Beim Übergang zwischen Losen sucht die Anlage den gerichteten Eintrag für Ausgangsharz, Zielharz und erforderliche Mannschaftsstärke. Fehlt dieser Wert, erscheint ein Hinweis und es zählen nur die Rezeptzeiten. Ein Eintrag für H1 → H1 kann auch zwischen zwei Losen desselben Systems Aufwand auslösen. Rezeptphasen gelten je Arbeitsgang, Matrixzeiten zusätzlich beim Loswechsel. Einen Reinigungsanteil nur an einer der beiden Stellen erfassen.
- **Schichten.** Die Besetzung folgt der Qualifikationsmatrix für Früh-, Spät- und Nachtschicht ab 06, 14 und 22 Uhr. Der Algorithmus verteilt jede Person höchstens einmal zugleich. Reicht die Besetzung nicht aus, pausiert die betroffene Anlage. Zusätzliche Springer im Versuch sind je Schicht für alle Maschinen qualifiziert. Der Kalender kann die Produktion von Samstag 22 Uhr bis Sonntag 22 Uhr unterbrechen. Er setzt begonnene Arbeit mit Restzeit fort. Mischer bleiben vom geplanten Produktionsstopp ausgenommen. Manuelle Phasen benötigen ein berechtigtes Team. Die Übergabe benötigt freie Kapazität.
- **Pausen.** Der [Personenkalender](../../apps/web/src/app/lean-or-leave/site-builder/shift-calendar.ts) wird durch eine Regel im Werk oder die Strategiewahl im Plan aktiv. Zwei getrennte Startfenster liegen innerhalb einer Achtstundenschicht. Der feste Beginn nutzt den frühesten Zeitpunkt, die Staffelung verteilt die Personen in Listenreihenfolge. Der Zufallsmodus verwendet einen eigenen Startwert, Schichtnummer, Listenposition und Pausenart. Die adaptive Regel nutzt die erste freie Gelegenheit im Fenster. Am spätesten zulässigen Beginn hat die Pause Vorrang. Vorab fest reservierte Nacharbeit legt ihre adaptiven Pausen schon beim Buchen auf den frühesten Zeitpunkt und belegt nur zusammenhängende freie Intervalle.
- **Anwesenheit.** Rezeptphasen können eine unterbrechbare, durchgehende oder autonome Bearbeitung verlangen. Der Standard erkennt die Produktionsphase des Mischers sowie die Reinigungsphase und verwendet die Werksregeln. Schnittstopps am Slitter benötigen Personal. Für durchgehende Arbeit muss die volle Mannschaft bis zum Ende verfügbar sein. Der Kalender meldet fehlende Qualifikationen und bis zum Horizont ungelöste durchgehende Belegungen. Eine Pause während der autonomen Bearbeitung mindert deren Maschinenlaufzeit nicht.
- **Ortswechsel und Ablösung.** Der erste Einsatz je Person und Schicht kostet keinen Weg. Jeder Wechsel der Anlage belegt die Person für die eingestellte Dauer. Die eingehende Person liest nach dem Weg die Übergabe. Die abgebende Person kann bereits in Pause sein. Ein Wechsel innerhalb der Schicht ist abschaltbar. Beim Schichtwechsel bleibt die Übergabe erforderlich. Rezeptarbeit, Proben, modellierte Prozessblöcke und reservierte Nacharbeit teilen sich die Personen. Anonyme Prüfplätze und Fahrzeugpools behalten ihre eigenen Kalender. Das Wochenprotokoll zeigt die tatsächlichen Besetzungen, die Prozessübersicht die Anfangsbesetzung.
- **Vergleich.** Der [Pausenvergleich](../../apps/web/src/app/lean-or-leave/site-builder/break-comparison.ts) berechnet die gewählte Variante für die identische projizierte Basisnachfrage. Nur die zeitliche Lage der Pausen variiert. Der Wechsel der Eingaben beendet den laufenden Hintergrundvergleich. Wartezeit summiert die betroffenen Vorgänge, Weg und Übergabe summieren Personenminuten. CO/C zählt die ausgeführten Wechselzeiten. Konflikte und unvollständige Pausen werden als Einschränkung ausgewiesen.
- **Material.** Die Abholung zum Freezer und die Auslagerung zur Auftaufläche beanspruchen denselben Fahrzeugbestand. Eine Palette, eine Kiste oder ein einzelnes Standardgebinde benötigt je einen Platz. In der Referenzwoche bindet die Rückfahrt das Fahrzeug auch nach der Übergabe. Für den Weitertransport der Filme und Mutterrollen gelten dort eigene feste Zeiten. Bei gemeinsamer Disposition konkurrieren die Fahrten um dieselben Fahrzeuge und Fahrer. Die Karte zeichnet schematische Verbindungen. Aus Weglänge und Hallengeometrie wird keine zusätzliche Fahrzeit berechnet.
- **Prüfungen.** Ein eigener Probenplan des Arbeitsschritts hat Vorrang. Ohne Vorgabe gilt die Prüfdauer aus dem Versuch. Prüfplanung und Meldung einer Probe binden keinen Prüfplatz. Der nächste Verarbeitungsschritt erfordert den positiven Befund. Vorläufige Weiterproduktion und nachträgliche Sperren bleiben offen. Prüfaufträge konkurrieren um die verfügbaren Laborplätze. Die wirksame Kapazität ist durch die Zahl der Plätze im Werk begrenzt. Labor und Logistik haben getrennte Wochenendkalender. Bei konkurrierenden Anfragen erhält der jeweils zuerst bereite Vorgang die nächste verfügbare Ressource.

### Welche Informationen die Karte zeigt

Bei der Ankunft endet die Paketbewegung. Ein grauer Stapler auf einer gestrichelten Strecke zeigt eine Leerfahrt. Der Bestand bleibt am Lieferort. Die [gemeinsame Disposition](#lagerung-und-versand-in-v17) plant die Anfahrt vom letzten Standort zur nächsten Abholung.

Die [Zeitsteuerung](../../apps/web/src/app/lean-or-leave/site-builder/week-map.tsx) liest das Ergebnis des Rechenlaufs. Vor- und Zurückspringen, Zoom, Stationswahl und Wiedergabetempo ändern das Ergebnis nicht. Im Modus „Status“ zeigt die Karte den laufenden Vorgang der Station mit Beginn, Ende und dem zugeordneten Los. Die Ansicht „Auslastung“ bezieht die Zeit in Produktion auf die volle Kalenderwoche. Überlappende Produktionsintervalle derselben Anlage zählen nur einmal. Die Kennzahl allein beschreibt weder das zusätzliche Ausbringungspotenzial noch die Gesamtanlageneffektivität.

Über die [Losverfolgung](../../apps/web/src/app/lean-or-leave/site-builder/week-trace.tsx) lassen sich Wartezeiten samt vorherigen und nachfolgenden Vorgängen prüfen. „Im Werk anzeigen“ springt zum Beginn des gewählten Ereignisses und wählt die Station aus. „Verbesserung simulieren“ öffnet den Vergleich. Da Wartezeiten unterschiedlicher Vorgänge parallel anfallen können, ist ihre Summe kein Maß für die entgangene Gutfläche.

### Aussagegrenzen

[Der Wochenendversuch](BEISPIELWERK.md#wochenendversuch) ist ein deterministischer Vergleich. Rohstoffe, Fasern, Papier und Kerne gelten als verfügbar. Weder Einkaufslos noch Liefertermin dieser Teile werden simuliert. Wege um Hindernisse, individuelle Pausen, Instandhaltungsaufträge und zufällige Qualitätsfehler bleiben offen. Für die fachliche Prüfung zuerst Freigabezeitpunkte, Übergaben, Schichtgrenzen und die Zuordnung der Wartezeit an konkreten Losen mit dem Werk vergleichen.

## Ein Batch vom Mischer bis zur Film Line

Vorschau 3 baut auf dem [Site Builder aus PR #172](https://github.com/paulzwecker/portfolio-app/pull/172) auf. Ein Lauf verwendet den aktuellen Entwurf und feste Versuchsparameter. Bei identischen Eingaben müssen dieselben Ereignisse zur selben Modellzeit auftreten. Der Lauf verändert weder den gespeicherten Werksentwurf noch den Spielstand.

### Wie eine Route entsteht

Die [Routenprüfung](../../apps/web/src/app/lean-or-leave/site-builder/batch-routes.ts) sucht im Wertstrom des gewählten Produkts vier aufeinanderfolgende Materialflüsse für dasselbe Harz. Die Kette führt vom Mischer über seinen Abholplatz, den Freezer und die Auftaufläche zur Film Line. Entscheidend sind die Kennungen der Objekte und des Materials. Eine Lieferfreigabe für ein Anlagenpaar allein beschreibt noch keinen Transportweg.

Zusätzlich müssen der Arbeitsplan, die Freigaben beider Anlagen und das konkrete Lieferpaar zusammenpassen. Das jeweilige Anlagenrezept hat Vorrang vor der Grundrezeptur. Die in kg hinterlegten Einsatzmengen ergeben bei angenommener vollständiger Ausbeute die Harzmenge. Das Filmrezept bestimmt den Harzbedarf für genau einen Arbeitsgang. Eine fehlende Route oder ein unpassendes Rezept erfordert eine Korrektur im Modell. Ein belegter Abholplatz kann dagegen einen gültigen Lauf blockieren.

### Ereignisse und Wartebedingungen

Die [Batchsimulation](../../apps/web/src/app/lean-or-leave/site-builder/batch-engine.ts) beginnt am Montag um 06:00 Uhr. Sie summiert die Rezeptphasen des Mischers einschließlich der dort eingetragenen Reinigung. Erst danach starten die Outtime und bei hinterlegtem Probenplan die Laborprüfung. Dieser gemeinsame Startpunkt ist eine prüfbare Annahme für Werk 07.

```mermaid
flowchart TD
    A["Mischrezept abgeschlossen"] --> B["Ladeeinheiten abholen"]
    B --> C["Im Freezer zusammenführen"]
    C --> D["Gesamtes Los transportieren und auftauen"]
    A --> E["Teilprobe vorbereiten"]
    E --> F["Transport und Meldung parallel"]
    F --> G["Einplanen, messen und rückmelden"]
    G -->|Nachprobe, einmal| E
    G -->|Gesperrt| H["Kein Filmstart"]
    G -->|Gut| I["Material und Freigabe prüfen"]
    D --> I
    I -->|Outtime ausreichend| J["Einen Filmauftrag ausführen"]
    I -->|Zeit abgelaufen| H
```

1. **Abholen.** Eine Palette, eine Kiste oder ein einzeln transportiertes Gebinde belegt jeweils einen Platz am Abholplatz, im Fahrzeug, im Freezer und auf der Auftaufläche. Das gilt auch für eine teilweise gefüllte Einheit. Im Standard begrenzen die freien Abholplätze die Ladung einer Fahrt. Bei aktiviertem Fahrzeuglimit zählt der kleinere Wert aus freien Plätzen und Fahrzeugkapazität. Für den Weitertransport zur Auftaufläche steht ein Transport für das ganze Los zur Verfügung. Dasselbe Fahrzeug kehrt vor der nächsten Abholung leer zurück. Der Mischer bleibt bis zur letzten Abfahrt gebunden. Bei vorgeschriebener Gesamtabholung müssen alle Ladeeinheiten gleichzeitig Platz finden.
2. **Kühlen und bereitstellen.** Freezer und Auftaufläche müssen jeweils das ganze Los aufnehmen können. Die Outtime jeder Teilmenge pausiert mit ihrer Ankunft im Freezer. Erst wenn das gesamte Los eingelagert ist und die optionale zusätzliche Kühlzeit verstrichen ist, fährt es gemeinsam zur Auftaufläche. Transport, Auftauen und Aufwärmen zählen zur Outtime. Für das Los gilt die geringste Restzeit aller Teilmengen. Der [Rechenweg für Werk 07](BEISPIELWERK.md#ein-batch-mit-vier-oder-fünf-abholplätzen) zeigt den Unterschied zwischen erster und letzter Fahrt.
3. **Prüfen.** Bei der Übergabe des Batches wird eine Rückstellprobe gesichert. Die eingetragenen Entnahmeminuten gelten im Lauf als Vorbereitungszeit je Teilprobe. Dafür müssen am Mischer ausreichend Personen eingeplant sein. Eine einmalige Nachprüfung verwendet eine zweite Teilmenge der Rückstellprobe. Das Los kann also während beider Prüfungen weitertransportiert werden. Im Grundfall beginnt die Planung, sobald Meldung und Probe vorliegen. Im Gegenversuch reicht die Meldung für die Planung. Die Messung braucht in beiden Fällen die Probe und die abgeschlossene Planung.
4. **Film starten.** In Vorschau 3 ist bei hinterlegtem Probenplan die Laborfreigabe Voraussetzung für den ersten Filmauftrag. Der Versuch gibt vor, ob die Freigabe gleich oder nach einer Nachprüfung erfolgt oder das Labor das Los sperrt. Bei Freigabe verschiebt nur die Verzögerung über die Materialbereitschaft hinaus den Filmstart. Das Los bleibt an eine einzige Film Line gebunden. Die Outtime läuft während der Wartezeit und des Filmrezepts weiter. Ist sie vor Abschluss aufgebraucht, endet der Versuch vorzeitig. Bei Erfolg endet die Rechnung nach dem gewählten Filmauftrag und weist die Restmenge aus.

### Was dieser Lauf aussagt

Ein einzelner Versuch zeigt den Einfluss einer geänderten Regel auf diesen Batch. Rohstoffe, Papier und Kerne gelten als verfügbar. Die Prüfung des Personalbedarfs der Probe gegen die Mischerbesetzung ersetzt keine schichtbezogene Reservierung. Konkurrierende Lose, ein gemeinsamer Staplerpool, Springer, Wartung und parallele Laboraufträge fehlen. Die eingegebenen Transportzeiten gelten unabhängig von der gezeichneten Weglänge. Der Versuch liefert weder eine Verteilung möglicher Ergebnisse noch einen belastbaren Nachweis für die Jahresausbringung eines realen Werks.

## Zielbild für die nächsten Iterationen

Die folgenden Abschnitte beschreiben das längerfristige Zielbild. Es umfasst frei kombinierbare Abläufe über mehrere Lose, Fehlerverteilungen, durchgängige Bestandsführung und Monte-Carlo-Vergleiche. Den aktuellen Umfang beschreiben [Prozessmodelle in V7](#prozessmodelle-in-v7), [Werkswoche](#werkswoche) und [Einzelbatch](#ein-batch-vom-mischer-bis-zur-film-line).

## Zwei Sichten und ein gemeinsamer Bezug

| Sicht          | Was auf der Zeichenfläche liegt                                                                              | Was eine Verbindung bedeutet                                                                                        |
| -------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Werkskarte     | Hallen, Anlagen, Lagerflächen, Regale, Übergabepunkte und Hindernisse mit metrischer Position und Ausdehnung | Ein befahrbarer Weg mit Strecke, Richtung und zulässigem Transportmittel. Eine Linie ist eine frei wählbare Gruppe. |
| Wertstromkarte | Arbeitsgänge mit Eingängen, Ausgängen, Prüfungen, Verzweigungen und Rückführung                              | Ein Material- oder Informationsfluss. Der Arbeitsgang verweist über feste Kennungen auf geeignete Anlagen.          |

Ein Gerät kann mehrere Arbeitsgänge bedienen. Ein Arbeitsgang kann auf mehreren Geräten laufen. Verschieben auf der Werkskarte beeinflusst Wege. Verschieben im Fließdiagramm ordnet nur die Zeichnung. Umbenennen erhält die Zuordnung. Vor dem Löschen zeigt die App betroffene Prozesse und verlangt Ersatz oder eine bewusste Auflösung. Unvollständige Entwürfe dürfen gespeichert werden.

Die linke Palette bietet in jeder Sicht passende Bausteine. In der Mitte liegen Raster, Fangpunkte, Schwenken, Zoom, Verbinder sowie Rückgängig und Wiederholen. Klick oder Tastaturauswahl öffnet rechts die Eigenschaften. Am Handy wählen Nutzer erst das Element und dann den Zielort. Ein ausziehbarer Bereich unten erhält den Bezug zur Auswahl. Die Rückkehr aus einer anderen Sicht stellt Auswahl und Ausschnitt wieder her.

## Wo welcher Wert gepflegt wird

| Gültigkeit                         | Beispiel                                                                   | Ort der Bearbeitung                                       |
| ---------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------- |
| Einzelne Anlage                    | M3, Position, Breite, Nutzmenge, Schichtkalender                           | Werkskarte, Anlage                                        |
| Produkt und Arbeitsgang            | H1, Mischzeit, Materialbedarf, Rollenlänge                                 | Prozessmodell, Schritt                                    |
| Kombination aus Schritt und Anlage | Produkt A auf M3 zulässig, abweichende Mischzeit nur für diese Kombination | Zuordnung im Schritt mit Rückverweis vom Gerät            |
| Einzelner Fluss                    | Empfänger, Auslöser, Dauer, Meldeweg und mögliche Fehler                   | Verbindung in der Wertstromkarte                          |
| Lager oder Strecke                 | Stellplätze, zulässige Materialien, Temperatur, Nachschubschwelle, Distanz | Werkskarte, Lager oder Weg                                |
| Geteilte Ressource                 | Bedienqualifikation, Springer, Prüfplatz, Stapler, Verfügbarkeit           | Ressourcenliste, erreichbar über die zugehörigen Elemente |
| Versuchsvariante                   | Geänderte Kampagnengröße oder zusätzlicher Sonntagsdienst                  | Szenario mit Delta zur gespeicherten Ausgangslage         |

Jeder Bausteintyp beschreibt Felder, Einheit, zulässigen Bereich, Pflichtangaben und Abhängigkeiten einmal. Seitenleiste und Prüfung verwenden dieselbe Definition. Für eine fachliche Größe gilt die spezifischste gültige Angabe im gewählten Szenario, dann die gespeicherte Zuordnung, dann der Standard des Schritts. Die App zeigt den wirksamen Wert samt Herkunft und bietet „Auf Vorgabe zurücksetzen“. Physische Grenzen und Freigaben bleiben bindend. Fehlende Angaben bleiben sichtbar, null ist ein eigener Wert.

## Eine Anlage schrittweise verfeinern

Aus den erfassten Rezeptphasen wie Dosieren, Mischen und Entleeren sollen einzeln ausführbare Schritte werden. Jeder Schritt kann Material verbrauchen, Personen mit passender Qualifikation binden und Meldungen senden oder empfangen. Die Schritte ersetzen die pauschalen Zeiten und Mengen. Eine Gegenprobe mit identischen Summen und ohne Wartezeiten muss dieselbe Gutmenge zur selben Zeit ergeben.

Beim Loswechsel zählt das tatsächlich verfügbare, qualifizierte Team. Auch bei gleichem Harz kann Reinigung anfallen. Fehlt für eine Kombination ein Eintrag, bleibt die Dauer offen. Eine bereits über die Matrix erfasste Reinigung darf im Rezept kein zweites Mal Zeit kosten.

## Unabhängige Empfänger und Fehler im Probenablauf

Die erste Batchsimulation behandelt Y und Z als gemeinsame Empfänger. Eine spätere Variante soll sie trennen. Y darf die Messung bereits während des Transports einplanen. Z erhält parallel eine Kopie ohne Freigabepflicht. Durchgezogene Pfeile verfolgen die Probe. Gestrichelte Pfeile zeigen Nachrichten.

```mermaid
flowchart TD
    A["Probe entnehmen"] --> B["Transport starten"]
    B --> C["Eingang in Labor X"]
    B -.-> Y["Y informieren"]
    B -.-> Z["Z informieren"]
    Y -.-> D["Messung einplanen"]
    C --> E["Probe messen"]
    D -.-> E
    E -.-> F{"Befund an Anlage"}
    F -.->|Gut| G["Freigabe an Produktion"]
    F -.->|Verdacht| H["Los sperren"]
    H -.->|Nachprobe zulässig| A
    H -.->|Grenze erreicht| I["Klärung durch Qualität"]
```

**Gegenprobe zur Zeitvorschau.** Die Startbedingung für die Planung lässt sich bereits in Vorschau 3 prüfen. Bei 10 Minuten Meldezeit, 15 Minuten Transport und 10 Minuten Prüfplanung können die ersten 5 Minuten der Planung noch während des Transports stattfinden. Bei freiem Prüfplatz dauert der Durchgang dann `5 + max(15, 10 + 10) + 30 + 5 = 60` Minuten. Die Zeitvorschau im Reiter „Probe“ ergibt mit der ursprünglichen Startbedingung 65 Minuten.

**Fehlende Meldung.** Nach der Entnahme von 08:00 bis 08:05 Uhr dauert der Transport in diesem Beispiel eine Stunde. Die Probe trifft um 09:05 Uhr im Labor ein. Y bemerkt die fehlende Meldung erst um 09:10 Uhr und benötigt zehn Minuten für die Planung. Die Messung kann frühestens um 09:20 Uhr beginnen. Bei freiem Prüfplatz kostet das 15 Minuten. Ist der Platz ohnehin bis 09:30 Uhr belegt, entsteht durch die späte Meldung keine zusätzliche Wartezeit. Eine ausgebliebene Kopie an Z ändert beide Fälle nicht.

Probe, Prüfauftrag und Befund gehören über Los und Probennummer zusammen. Eine Nachprobe erhält eine eigene Nummer. Bis zum Verdacht darf die Fertigung weiterlaufen. Bei einer Sperre lassen sich betroffene Folgerollen über ihre Herkunft ermitteln.

**Fehler je Fluss.** Zuerst lassen sich einzelne Ausfälle gezielt auslösen. Später erhält jeder Fluss neben Menge, Dauer und benötigten Ressourcen eine Eintrittswahrscheinlichkeit je Vorgang sowie getrennte Verteilungen für Verzögerung, Zeit bis zur Entdeckung und Behebungsdauer. Eine vergessene Meldung muss entdeckt und nachgeholt werden. Eine bloß verspätete Meldung trifft von selbst ein. Für jeden Wert halten wir Einheit, Datenquelle und Stichprobengröße oder die Kennzeichnung als Annahme fest.

## Was die Engine übernimmt

```mermaid
flowchart TD
    W["Werksfassung mit Wegen"] --> V{"Modell gültig?"}
    P["Prozesse und Zulassungen"] --> V
    S["Aufträge, Personal und Startbestände"] --> V
    V -->|Nein| X["Fehler am betroffenen Objekt"]
    V -->|Ja| R["Unveränderliche Eingaben für einen Lauf"]
    R --> E["Ereignisse und Ressourcenbelegung"]
    E --> L["Zeitprotokoll mit Ursachen und Mengen"]
    L --> B["Wiedergabe und Losverfolgung"]
    L --> K["Auswertung und Variantenvergleich"]
```

- **Prüfen.** Vor dem Lauf fehlende Eingänge, nicht erreichbare Übergabepunkte, unzulässige Zuordnungen, unmögliche Mengen und unbegrenzte Nacharbeit markieren. Ein im Betrieb voller Puffer ist dagegen ein beobachtbares Ereignis. Ein dauerhaft blockierter Lauf endet mit einer erklärten Blockade.
- **Festhalten.** Jeder Lauf erhält die verwendeten Fassungen von Werk, Prozess, Regeln und Engine sowie Zeithorizont, Startzustand, Nachfrage und Zufallsstartwerte. Änderungen erzeugen eine neue Variante. Ein alter Lauf bleibt reproduzierbar.
- **Ausführen.** Zuerst eine kleine, von der Oberfläche unabhängige Ereignissimulation für einen Batch. Bei gleichem Zeitpunkt gelten erst Ablauf und Sperren, dann Abschlüsse, Übergaben und Kalenderwechsel, zuletzt neue Zuweisungen. Eine feste Reihenfolge je Kennung löst Gleichstände. Einsatzmittel und Material werden gemeinsam reserviert. Kein Doppelverbrauch bei konkurrierenden Anlagen.
- **Nachverfolgen.** Ein Los behält Ursprung und zulässige Film Line. Gebinde und Rollen tragen eigene Mengen, Lagerorte, Temperaturverlauf, Freigaben und Verweise auf ihre Eltern. Nach einem Schnitt verweisen die neuen Abschnitte auf Ursprungsintervalle. Bei umgekehrter Wickelrichtung wird die Fehlerposition entsprechend gespiegelt. Nacharbeit erhält die Historie und verbraucht echte Kapazität.
- **Erklären.** Je Ereignis Zeit, Objekt, Auftrag, Menge mit Einheit, Zustandswechsel und auslösenden Vorgang speichern. Je Warteintervall eine Hauptursache und weitere gleichzeitige Hindernisse zeigen. Verlustminuten je Anlage nur einmal zählen. Die Wiedergabe liest das Protokoll und beeinflusst den Rechenlauf nicht.

## Varianten paarweise prüfen

| Versuch                        | Einzige Änderung                                                                                                                                     | Beobachtung                                                            |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Analoge gegen digitale Meldung | Meldeweg zu Y mit den jeweils belegten Fehlern und Zeiten.                                                                                           | Fehlende Aufträge, Warten auf die Meldung, Freigabezeit und Gutfläche. |
| JIT gegen Kanban               | Das Bedienpersonal bestellt bei Bedarf oder ein Meldebestand löst Nachschub aus. Material, Losgröße, Stellplätze und Transportmittel bleiben gleich. | Fehlteile, blockierte Abholplätze, mittlerer Bestand und Gutfläche.    |

Beim Nachschub zählen bereits offene Bestellungen mit. Die Zustellung benötigt einen freien Stellplatz, die Entnahme gibt ihn wieder frei. Um die Wirkung der Kapazität zu isolieren, ändern wir erst in einer separaten Gegenprobe die Zahl der Plätze.

Vor Jahresläufen prüfen wir einzelne Abläufe von Hand und gleichen die Ausgangslage mit zurückgehaltenen Schichtdaten ab. Zwei identische Varianten müssen dieselben Ergebnisse liefern. Bei beiden Versuchen vergleichen wir in jedem Monte-Carlo-Laufpaar dieselben Aufträge, Startbestände, Schichtpläne und äußeren Störungen. Die Paare sind voneinander unabhängig. Ein zusätzlicher Prüfschritt darf die Zufallsfolge anderer Vorgänge nicht verschieben.

Je Paar bilden wir die Differenz der freigegebenen Gutfläche in m² pro Jahr. Der Bericht zeigt Anzahl der Paare, mittlere Differenz und die Spanne vom 5. bis 95. Perzentil der Jahresdifferenzen. Diese Spanne beschreibt die Streuung möglicher Jahre im Modell. Unsichere Eingaben prüfen wir separat. Ein lokaler Zeitgewinn kann den Bestand vor dem nächsten Engpass erhöhen, während die Jahresmenge gleich bleibt.

## Übergang vom Spiel

Die ersten Vorschauen arbeiten lokal mit einer kopierbaren Vorlage. Bestehende Spielstände, Rekorde und Zugriffsschutz bleiben getrennt. Für Vergleiche zuerst dieselben kleinen Fälle im Modell und von Hand prüfen. Erst nach fachlicher Abnahme entscheiden wir, welche Spielmechaniken die neue Engine verwenden. Die Wahl eines Diagrammwerkzeugs oder eines Servers für große Versuchsreihen bleibt offen, bis eine vereinbarte Aufgabe dies erfordert.
