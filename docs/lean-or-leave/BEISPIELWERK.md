# Das Werk und die früheren Beispielwerke

[Northstar](NORTHSTAR.md) · [Roadmap](ROADMAP.md) · [Architektur](ARCHITEKTUR.md)

## Das Werk · V7

[The Plant](../../apps/web/src/app/lean-or-leave/site-builder/werk-v7.ts) ist die englische Fassung von „Das Werk“. Sie liefert den Startstand unter `/lean-lab/factory-twin/plant` bis zur ersten [Veröffentlichung](ARCHITEKTUR.md#interaktiver-besucherzugang). Danach öffnet der Gast den zuletzt veröffentlichten Stand. „Reset“ stellt die geladene Kopie wieder her. Neuladen ruft den aktuellen Stand ab. Die folgenden Referenzwerte gelten für die unveränderte Vorlage.

Die Vorlage übernimmt Gelände, Anlagen und Rezepte des [Prepreg-Campus](#prepreg-campus-07). Für H1-A Carbon dürfen nur M1 und M2 die beiden Filmseiten beliefern. Damit bleiben 70 interne Wege. Eine weitere Person ist für M1 qualifiziert. In der Basis kommen keine zusätzlichen Umspulaufträge aus dem Bestand hinzu.

### Ankünfte am Werkstor ausprobieren

Das [Beispiel für drei Lkw](V22-PROZESSMODELLE.md#v224--einlagerung-und-qualitätsprüfung) lässt sich in einem leeren Prozess jedes Werks einsetzen. Es verändert die Vorlage „Das Werk“ nicht. In Minute 10 konkurrieren zwei Fahrzeuge um dieselbe Rampe, ein drittes nutzt eine andere. Im Einzelversuch die Dokumente des ersten Lkw auf „Clarification needed“ setzen und denselben Zeitpunkt erneut betrachten. Jetzt sollte der zweite Lkw bereits an der ersten Rampe sein. Anschließend unter „Resource reservations“ prüfen, ob sie auch während der Ladungsprüfung und des Wartens auf den gemeinsamen Stapler belegt bleibt. Bei „Refuse load“ endet die Reservierung vor der Entladung.

Beim Einfügen legt „Truck arrivals“ drei bearbeitbare Beispielmaterialien im gewählten Werk an. In „Cargo checks“ zum Entladeende springen. Für das Additivlos A-201 müssen zwei Fässer auf EUR-01 und zusammen 390 von 400 kg sichtbar sein. Wird Lkw 1 abgewiesen, entfallen A-201 und R-101 vollständig. Die beiden anderen Fahrzeuge liefern weiterhin fünf Gebinde.

Bei einem neu eingesetzten Beispiel mit Standardbesetzung zeigt „Storage & quality“ am Ende der letzten Einlagerungsfahrt fünf belegte Plätze und 3.490 kg eingelagerten Bestand. Zu diesem Zeitpunkt sind noch 0 kg entnehmbar. Am Ende sind 3.100 kg verfügbar. Beide Fässer bleiben gesperrt und belegen weiter einen Platz. Für den Vergleich beim ersten Lkw die Laborprüfung über „Linked process settings“ auf 120 Minuten verlängern. 105 Minuten nach Beginn seiner ersten Einlagerungsfahrt wartet das Harz R-101 dann noch auf das Ergebnis. Bei schnellem Andocken kann der dritte Lkw zuerst entladen werden. Daher die tatsächliche Startzeit in „Cycle history“ ablesen. Die Rampenbelegung ändert sich dadurch nicht.

[„One-slot receiving“](V22-PROZESSMODELLE.md#v225--einzelne-fahrten-und-wiederholte-tätigkeiten) auf einer eigenen leeren Zeichenfläche einsetzen. In Minute 40 unter „Cycle history“ die zweite Leerpalettenfahrt suchen. „Storage & quality“ zeigt zwei eingelagerte und vier wartende Fässer in Prüfung. In Minute 56 startet die zweite Einlagerung auf dem gerade geräumten Platz. Nach 74 Minuten sind alle sechs Fässer ausgegeben. Mit negativem Laborergebnis wiederholen und prüfen, dass alle sechs Fässer als „Removed“ enden.

Mit [„Receiving to production“](V22-PROZESSMODELLE.md#v226--vom-wareneingang-zum-produktionsbedarf) zwei Lieferungen zusammen prüfen. Unter „Production demand“ in Minute 100 fehlen 400 kg. Die dritte Fahrt endet in Minute 128. Den Bedarf manuell oder mit „Try a smaller order“ auf 800 kg verringern. Die zweite Lieferung prüft das Labor noch bis Minute 123. Das Mischen beginnt trotzdem planmäßig in Minute 100.

Mit [„Competing orders“](V22-PROZESSMODELLE.md#v228--konkurrierende-mischaufträge) denselben Ablauf auf zwei Mischaufträge erweitern. In Minute 123 sind die 800 kg für B im Lager reserviert. Den Bereitstellplatz nutzt A noch bis Minute 140. „Planned mixing start A“ von 140 auf 100 Minuten setzen oder den Entwurf „Try an earlier start“ prüfen. Der Mischer B beginnt 17 Minuten früher.

Mit [„Material preparation“](V22-PROZESSMODELLE.md#v229--materialvorbereitung) die erste Zutat vorwärmen, während das Labor die zweite prüft. In Minute 582 unter „Trace 4 packs“ das dritte Fass der Charge A-401 auf Palette PAL-2 ansehen. Nach Entnahme von 105 kg bleiben im Fass 45 kg. Zusammen mit dem vollen vierten Fass stehen ab Minute 592 wieder 195 kg im Lager. Die Gegenprobe „Delay the second inspection“ verschiebt den Mischbeginn von Minute 587 auf 698.

Mit [„Staged mixing“](V22-PROZESSMODELLE.md#v2210--mischen-in-phasen) die Einwaagen unabhängig freigeben. Am Ende der Wiedergabe „Mixer trial“ öffnen. Eine Person betreut M2 von Minute 592 bis 612, während M1 automatisch mischt. „Attend the entire blend“ einschalten und die Belegung von M2 vergleichen. „Second charge short by 2 kg“ verlängert den Ablauf an M1 um neun Minuten. In beiden Fällen erhält M1 insgesamt 485 kg.

Für die [Abfüllprobe](V22-PROZESSMODELLE.md#v2211--harzabfüllung-und-mischerfreigabe) in einem neuen Beispielwerk M1 und das erste H1-Rezept wählen. Im Reiter „Filling“ auf zeitgesteuerte Abfüllung umstellen und die Fassvariante wählen. In „Simulate → Replay → Lot tracking“ bei A09-1 auf M1 prüfen, dass 200 kg als 160 kg und 40 kg zur Abholung bereitstehen. Die 25 Minuten Reinigung folgen der letzten Abfahrt.

Für die [Sperrprobe](V22-PROZESSMODELLE.md#v2212--palettenabholung-und-harzfreigabe) pro Fass 26 Minuten und je Palette 3 Minuten einstellen. Beim Laborentscheid sind 160 kg unterwegs und 40 kg noch am Mischer. In „Resin quality trial“ den Fall „Simulate a quality hold“ wählen. Die erste Palette fährt ins Gefrierlager. Die zweite bleibt beim Mischer. „Reset quality trial“ stellt die reguläre Prüfung wieder her.

### Produkt und Besetzung wechseln

Das kurze Modell „Übung · Ofen oder Direktweg“ nimmt für H1-A Glas eine vorgewärmte Lieferung an. Dieses Produkt benötigt im Versuch 15 Minuten. Die übrigen Produkte belegen den Ofen acht Stunden. Eine zweite Person verkürzt das Be- und Entladen zusammen um 20 Minuten. Eine dritte ändert die Dauer nicht. Die Übung ist unabhängig vom Auftragsbuch und den Materialdaten der beiden Produktionsmodelle.

### Ein Produkt von der Anlieferung bis zum Versand anlegen

In „Processes“ unter „New product“ das „Prepreg example“ wählen. „Receipt and release“ öffnet die parallelen Prüfungen. „Expand all“ zeigt die Schritte im Zusammenhang. „Simulate“ verfolgt den Weg bis „Hand over to shipping“. Unter „Scenario inputs“ das Startsignal `incoming-hold` setzen, um die Sperre mit Meldung an den Einkauf zu prüfen. Ein Auftrag für die Werkswoche entsteht erst separat in der Planung.

Für die Laboransicht das ursprüngliche Produkt „Comet · H1-A Carbon“ wählen und „Whole process“ auf „Test lab“ umstellen. Die elf Probentransporte und elf Rückmeldungen beziehen sich auf alle freigegebenen Anlagen des Produkts. Der Einzelversuch durchläuft nur die gewählte Kombination. „Fit to view“ zeigt alle Verbindungen.

### Einen Lieferverzug an M2 prüfen

1. Im Modell unter **Processes → Production planning → Configure planning** die gemeinsame Planung einschalten. **People → Planning** bestimmt die Besetzung. Für diese Gegenprobe dauert die Planfreigabe 30 Minuten, die Prüfung einer Änderung 10 Minuten.
2. **Preview** zeigt die Zeiten der Mischer. In **Plan** lässt sich der ursprüngliche Terminplan mit dem Simulationslauf vergleichen. **Simulate → Results → Review planning decisions** zeigt, was die Planung bei ihrer Entscheidung wusste. Über die Losnummer öffnet sich die Wiedergabe.
3. **Keep original slots** und **Review on disruption** mit denselben Aufträgen und Störungen vergleichen. Neben dem Ende des letzten Auftrags auch die zugesagten Termine einzeln prüfen.

Die [reproduzierbare Probe](../../apps/web/src/app/lean-or-leave/site-builder/planner-runtime.test.ts) verwendet zwei einzelne Chargen auf M2 und synthetische Termine. Ab Montag 06:00 Uhr läuft die Planungszeit. Für H1 sind 50 kg Härter um 08:00 Uhr zugesagt. Um 08:00 Uhr ist die Lieferung überfällig. Erst um 11:00 Uhr trifft sie ein. Der Prüfweg gelingt, die Ausgabe ist um 12:05 Uhr abgeschlossen. Im Modell folgen jetzt Vorbereitung, Vorwärmen und Versorgung. Der Zeitpunkt, ab dem andere Zutaten parallel vorgewärmt werden können, ist mit dem Werk noch zu klären.

| Beobachtung                         | Feste Termine       | Prüfung bei Störung |
| ----------------------------------- | ------------------- | ------------------- |
| Geplanter Beginn H1 / H2            | Mo 18:25 / Di 01:50 | Mo 18:25 / Di 01:50 |
| Tatsächlicher Beginn H1 / H2        | Mo 21:25 / Di 04:55 | Di 03:20 / Mo 18:50 |
| Abschluss H1, zugesagt für Mi 18:00 | Mi 13:00            | Mi 23:22            |
| Abschluss H2, zugesagt für Do 04:00 | Do 00:58            | Mi 10:06            |
| Pünktliche Aufträge                 | 2 von 2             | 1 von 2             |

H2 ist um 18:40 Uhr bereit. Zehn Minuten später nutzt die Planung die Lücke. Das letzte Los wird dadurch 96 Minuten früher fertig. H1 kommt 5 Stunden und 22 Minuten zu spät. Die Gegenprobe zeigt, warum eine freie Anlage allein keine ausreichende Begründung für eine Änderung ist. Welche Regel sich im Werk bewährt, hängt unter anderem von Kundenterminen und tatsächlichen Wechselzeiten ab.

### Einen Wareneingang für zwei Produkte ändern

1. Unter „Processes → New product → Blank canvas“ zwei Produkte nacheinander anlegen. Jeweils „Library → Shared processes → Receiving“ einfügen. Für „Put into storage“ unter „This use only“ ein Material und einen passenden Lagerort je Produkt wählen.
2. „Edit shared process“ öffnet die gemeinsame Definition. Die Produktnamen vor dem Speichern kontrollieren. „Release stock“ öffnen, unter „Transitions“ den Ausgang zu „Put into storage“ wählen und mit „Edit transition → Insert block between“ eine Aktivität von 20 Minuten einfügen.
3. „Apply to all“ übernimmt die Änderung für beide. Im Einzelversuch ohne weitere Wartezeiten dauert der normale Pfad jetzt 20 Minuten länger. Bei `incoming-hold` führt der Weg weiterhin in die Quarantäne. Mit „Detach this use“ eine Variante lösen und die nächste Änderung nur bei den verknüpften Verwendungen prüfen.

### Vom Wareneingang zur Charge

1. In „Model → Processes“ nach „Comet · H1-A Carbon“ filtern. „Production planning“ zeigt die Aufträge und ihre Zeitfenster. „Order scheduled“ löst den Bedarf aus. „Order released“ erlaubt die Vorbereitung. In „Product flow“ liegt beides oberhalb von „Resin production“.
2. Unter „Library → Starter processes → Material flow“ einen eigenen Strang einsetzen. Ein einzeln platziertes „Goods receipt“ bleibt ein Wareneingang. Unter „Link inventory“ den Rohstoff „Base resin“ und das Rohstofflager „Raw materials“ auswählen. Die vorgeschlagenen Übergaben prüfen und „Apply suggested connections“ aktivieren. Der Auftrag fordert Harz am Mischer an, Trägerpapier erst an der Filmanlage.
3. Unter „Stock and lead time“ mit 0 kg Anfangsbestand und 2 h Lieferverzug beginnen. Unter „Open purchases → Add open purchase“ als Testdaten „PO-19“, 10.000 kg und 1 h eintragen. Das ist eine fiktive Sammellieferung. Mit „Use for deliveries“ gilt die Zuordnung für alle Aufträge des Werks, die diesen Rohstoff verbrauchen.
4. Unter „Plan → Orders → Delivery plan → Inventory lots“ nach dem Rohstoff filtern. Die Lieferung ist für Montag 07:00 Uhr angekündigt. „Reserved“ zeigt den geplanten Bedarf aller Verbraucher. Erst „Simulation results“ zeigt die tatsächliche Ankunft um 09:00 Uhr, die Prüfung und die Ausgabe. „Issued“ zählt nur die ausgegebenen Mengen. „Released“ setzt eine erfolgreiche Prüfung voraus.
5. Unter „Simulate → Replay → Lot tracking“ die Charge „A01-1“ auswählen. „Material supply“ zeigt die Herkunft der Menge, den Wareneingang und die Ausgabe. Die Details enthalten Prüfungen mit ihrem Ergebnis und die Arbeitsschritte der Bereitstellung.
6. Als Gegenprobe im Block „Inventory“ den Anfangsbestand auf 10.000 kg setzen und die offene Bestellung entfernen. „Update inventory“ drücken. Die Charge kann aus bereits freigegebenem Bestand versorgt werden. Eine stehen gelassene Bestellung käme auch ohne weiteren Bedarf an.

**Zweite Gegenprobe** · Unter „People → Department staffing“ die Frühschicht im Einkauf auf null setzen und im verknüpften Einkaufsweg vor der Bestellung eine Freigabe mit Arbeitszeit einfügen. Bei einer Fehlmenge wartet diese Arbeit auf den Einkauf. Zusätzliche Mischerfahrer lösen den Engpass nicht. Eine bestätigte Bestellung umgeht die neue Freigabe.

**Gruppen ändern** · „Level properties → Group interfaces“ zeigt die Ein- und Ausgänge. Über „Direction“, „Source step“ und „Destination step“ eine Übergabe auswählen und mit „Add connection“ einfügen. „Duplicate group“ erstellt eine eigenständige Kopie. „Linked copy“ teilt die Definition. „Remove this use“ entfernt eine einzelne Verwendung. „Delete group“ zeigt die betroffenen Untergruppen und externen Kanten. Bei aktiven Aufträgen oder Bestandsregeln zuerst die Zuordnung ändern. „Undo“ stellt den Zustand vor dem Eingriff wieder her.

Weitere Varianten lassen sich unter „Plant workflows → Receiving“ einsehen und trennen. „Disconnect“ entfernt die Zuordnung samt offenen Testbestellungen. Der gezeichnete Strang bleibt zum Bearbeiten erhalten. Beim Test eines einzelnen Prozesses werden die hierfür benötigten Lieferungen gemeinsam geprüft. Die Werkswoche rechnet je Lieferlos mit dem gemeinsamen Personal und Labor.

### Verknüpfte Änderungen testen

In der Vercel-Vorschau unter `/lean-lab/factory-twin/plant?view=assistant-preview` öffnet sich eine Kopie des Beispielwerks. Die sieben englischen Beispiele lassen sich vor dem Senden anpassen. Die lokale Vorschau erkennt die vorgegebenen Satzmuster. Sie ruft kein Sprachmodell auf und überträgt keine Werksdaten. Freie Fragen und Bildanalyse gehören zur verbundenen Eigentümeransicht. Ein Neuladen setzt die Kopie zurück.

1. **Add a mixer and crew** wählen, bei Bedarf den Namen, die Kapazität oder die Besetzung ändern und absenden. In **Maximum batch size** direkt `375` eintragen. Das Leeren des Felds sperrt die Übernahme, **Reset** bringt die 350 kg zurück. M4 umbenennen und über den Pfeil zu P073 wechseln. **Shift** auf **Late** setzen. P074 bleibt in der Frühschicht. Beide zeigen den neuen Anlagennamen. Zurück am Mischer über **Discuss** etwa `400 kg` eingeben. Die Schichtänderung bleibt erhalten.
2. Unter **Changes** die Vorschläge prüfen. Zuerst M4 mit **Accept**, anschließend die Besetzung übernehmen. Alternativ alle mit **Accept all** bestätigen. **Undo assistant edit** nimmt jeweils die letzte Übernahme zurück. Die neue Anlage hat noch keine Produktfreigabe. Die vorhandenen Rezeptmengen und der Produktionsplan bleiben unabhängig von der neuen Kapazität.
3. Über **Examples** zu **Connect a material delivery** wechseln. Der Vorschlag umfasst ein neues Rohmaterial in 50-kg-Fässern und einen Anlieferpunkt an M2. Die Lieferzeit direkt im Formular ändern. Auf der Karte den gestrichelten Umriss an eine freie Stelle ziehen oder die Koordinaten eingeben. Unter **Equipment** eine andere Anlage wählen. Der Materialverweis bleibt bestehen. Das Material mit **Decline** verwerfen. Der davon abhängige Punkt kann nun nicht mehr übernommen werden. Beide Vorschläge verwerfen und erneut anfordern, um den vollständigen Ablauf zu prüfen.
4. Eine neue Anlieferstelle erhöht weder den Anfangsbestand noch den Materialverbrauch. Für einen realen Auftrag die Stückliste, die Bestandsregel und den Transport im Prozess prüfen. Bei **Place a freezer** die freie Fläche und bei **Adjust a mixing cycle** die Wirkung auf die Nennzeit prüfen. In **Most likely** 510 Minuten eintragen. Ein Wert oberhalb von 540 Minuten erfordert eine Korrektur des Bereichs.

### Wareneingang mit dem Assistenten testen

1. In der [Vorschau](#verknüpfte-änderungen-testen) **Goods receipt to M2** wählen und den Beispielsatz senden. Der Entwurf ergänzt den Ablauf von Boreal am Mischer M2 um einen Wareneingang mit Laborprüfung für ein Los. Die Anlieferzeit von 60 Minuten, die Zeiten der Abteilungen und die Laborergebnisse sind Beispielannahmen.
2. **Test draft** öffnen. Bei **Check incoming lot** zunächst **Passed** wählen. Mit Startwert 1 beginnt das Mischen bei Minute 710. Der bisherige Ablauf startet bei Minute 565. Die Gesamtdauer steigt von 2.957 auf 3.102 Minuten. Bei **Failed** bleibt das Los nach 130 Minuten in Quarantäne. Die Vorbereitung am Mischer genügt alleine nicht für den Start. **Make resin** zeigt **skipped**.
3. Den Test schließen. **Take sample** auf neun Minuten setzen und unter **Discuss** mit `15 min` die Annahmezeit ändern. Die Probenahme bleibt bei neun Minuten. Zwischen **Original** und **View draft** wechseln. Auf kleinen Bildschirmen mit **Show diagram** und **Show fields** zwischen Diagramm und Formular wechseln.
4. **Accept** übernimmt die Gruppe mit allen Verbindungen in einem Schritt. **Undo assistant edit** nimmt sie wieder zurück. Das Beispiel prüft einen isolierten Prozess. Eine Übernahme ändert weder den Anfangsbestand noch verknüpft sie automatisch einen Wochenauftrag.
5. Als Gegenprobe nach dem Neuladen **Insert a mixer check** senden. **Verify lot identity** beansprucht vor dem Mischstart eine für M2 qualifizierte Produktionskraft. Der Ablauf dauert bei gleicher Ziehung fünf Minuten länger. Mit **Decline** bleibt das Original erhalten.

Im verbundenen Werk zuerst das gewünschte Produkt unter **Processes** öffnen und den freigegebenen Kontext prüfen. Eine mögliche Nachricht lautet „Füge direkt vor Make resin eine fünfminütige Identitätsprüfung für eine am Mischer qualifizierte Produktionskraft ein.“ Das Ergebnis anhand der vorgeschlagenen Verbindung und der Personalzuordnung kontrollieren.

### Wirkt der Wareneingang auf die Werkswoche?

1. In der Assistentenvorschau **Goods receipt to M2** senden und den Vorschlag mit **Accept** übernehmen. Unter **Examples** jetzt **Check simulation readiness** senden. Alternativ unter **Simulate → Experiments** die Frage **Goods receipt** und den Boreal-Prozess an M2 wählen.
2. **Simulation readiness** meldet den fehlenden Bezug zum Auftrag. Über **Add findings to backlog** lassen sich offene Fragen festhalten. Der Vergleich bleibt blockiert, obwohl der Einzelversuch den Mischstart nach Freigabe um 145 Minuten verschiebt.
3. Unter **Link a receiving check** einen passenden Boreal-Auftrag wählen, Prüfgruppe und Freigabe ansehen und erst dann **Apply to order** anklicken. Das ist eine eigene Änderung in Plan. Nur der ausgewählte Auftrag erhält die Prüfung. Sie legt weder ein Einkaufslos an noch reserviert sie vorhandenes Material. Die erneute Prüfung zeigt den Umfang der Zuordnung.
4. Über **Prepare experiment** die Entscheidungen und den Versuchszeitraum wählen. Ohne zusätzliche Entscheidung zeigt die Standardeinstellung die Streuung des bestehenden Modells. Die Planänderung kann separat über die Planhistorie zurückgenommen werden.

### Laborbesetzung vergleichen

1. Im frischen Beispiel **Compare Lab shifts** senden. Der Beispielsatz fordert die Eingangsprüfung ausdrücklich an. Mit **Review experiment** öffnet sich die startklare Versuchskopie. Bestehende Auftragsprüfungen und Bestandsregeln haben Vorrang. Beim eigenen Werk prüft die App immer den aktuellen Plan.
2. Über **Return to current plant** kann man die Kopie verlassen. Ohne verknüpfte Arbeit für die Abteilung Lab bleibt **Run Monte Carlo** gesperrt. Die Vorschau bietet dann auch am Startknopf **Use sample inspections** an. Nur für diesen Versuch erhalten die bisherigen Aufträge eine Eingangsprüfung je Charge. Der Probentransport beansprucht das Lager. Die Laborzeit folgt einer angenommenen Dreiecksverteilung mit 150, 180 und 210 Minuten. Im Laborbeispiel ist die Prüfung auch für geeignete Neuaufträge im Auftragsvorrat vorausgewählt. Bei einem eigenen Werk wählt die Planerin die Regel ausdrücklich aus.
3. Bei Bedarf die wöchentlichen Mehrkosten je zusätzlich besetzter Schichtposition eintragen. Im Beispiel kosten bei 450 Euro pro Woche und Position zwei zusätzliche Schichtpositionen für eine Woche zusammen 900 Euro. Der Satz dient nur zur Illustration und bleibt lokal. Ohne Eingabe ist die Kostenaussage offen.
4. **Until convergence** ist vorausgewählt. Unter **Live convergence** die Eingangs- und Ergebnisgenauigkeit prüfen. Für den kurzen Bedienungstest unten **Fixed trial count** wählen und drei Wiederholungen eintragen. Im festen Modus kann man die Zahl auch über **Discuss experiment** ändern.
5. Mit **Run Monte Carlo** starten. Die Tabelle vergleicht Baseline und Varianten bei gleicher Nachfrage und gepaarten Ziehungen. Weniger Wartezeit garantiert weder mehr freigegebene Fläche noch bessere Liefertreue. Eine Handvoll Durchläufe eignet sich zum Prüfen der Bedienung.
6. Im einwöchigen Beispiel mit Startwert 42 und drei Durchläufen die Variante **+1 Lab · Early + Late** unter **Analysis setting** wählen. Über **Analyze with assistant** die lokale Erklärung anfordern. Im Chat etwa „Wohin hat sich der Engpass verschoben?“ fragen. Für die aktuell gewählte Variante sind auch Nachfragen zur Reihenfolge, Verspätung und Stabilität möglich. Die Antworten nutzen die aufgezeichneten Ergebnisse im geöffneten Tab.
7. **Inspect evidence · Run 2** mit Startwert 43 öffnen. In **Order changes** nach **A22-1** filtern. Die Laborarbeit endet nach 3.415 statt 3.582 Minuten. A23-1 zieht vorbei. M3 startet A22-1 nach 7.503 statt 5.339 Minuten. In beiden Plänen endet die Woche mit 31 gemischten Chargen und 60 % OTIF. Die freigegebene Gesamtfläche sinkt von 55.000 auf 52.000 m². Eine einzelne Charge und die Summe aller Lieferungen können unterschiedliche Effekte zeigen.
8. Die Wiederholung schließen und **Test the campaign rule on M3** öffnen. Zwei Chargen auswählen und mit **Run campaign check** für beide Besetzungen neu rechnen. Bei Startwert 43 erreichen beide 55.000 m². Eine Kampagnenregel kann den Unterschied beeinflussen. Vor einer Entscheidung weitere Stichproben und unabhängige Startwerte prüfen.
9. Unter **Edit settings** für den längeren Test acht Wochen, **Order pool** und zwei **Warm-up weeks** wählen. Die Abdeckung bei **Simulation readiness** prüfen. Mit **Repeat schedule** lässt sich alternativ bis zum Stichtag wöchentlich Nachfrage erzeugen. Bei späteren Lieferzusagen zusätzlich OTIF der fälligen Aufträge ansehen. Unter **Lab work in this experiment** die Eingangskontrolle auf 15 Minuten Vorbereitung, automatische Messung und 15 Minuten Freigabe umstellen. Die Prüfung dauert vor Wartezeiten weiterhin 150 bis 210 Minuten. Personal für Produktionsproben lässt sich separat aktivieren. Diese Werte sind Annahmen.
10. Für den [automatischen Versuch](ARCHITEKTUR.md#automatisch-bis-zur-konvergenz) unter **Run mode** wieder **Until convergence** wählen. Zusatzbesetzung jeweils früh, spät und in beiden Schichten prüfen. Für die Produktionsproben je fünf Minuten Vorbereitung und Freigabe mit einer Person, die Messung automatisch einstellen. Startwert 42, drei Prüfplätze. Die Eingangsanteile sollen höchstens fünf Prozentpunkte vom Soll abweichen. Mit acht Prozentpunkten Toleranz für die vier Ergebnisgrößen ist über alle drei Varianten frühestens nach 1.000 Durchläufen je Variante eine Bestätigung möglich.
11. **Pause & keep results** zeigt einen Zwischenstand. Über **Resume until convergence** mit denselben Kriterien fortfahren. Am Ende die drei Prüfergebnisse und die Auswirkung von zusätzlichem Personal auf Termine und Menge vergleichen.

#### Referenz für den einwöchigen Laborversuch

Engine 12, 25 Aufträge, voll betreute Eingangsprüfung, drei Prüfplätze, unveränderte Produktionsproben, Startwerte 42 bis 1.041. Der Test vergleicht die Ausgangsbesetzung mit einer zusätzlichen Person in Früh- und Spätschicht. Für beide Kampagnengrenzen gibt es jeweils 1.000 Paare mit identischen Startwerten. Die Werte sind Mittelwerte pro Woche.

| Laborbesetzung | Grenze auf M3 | Warten auf Personal | Warten auf Prüfplätze | Freigegebene Fläche |    OTIF |
| -------------- | ------------: | ------------------: | --------------------: | ------------------: | ------: |
| Bisher         |     4 Chargen |        7.075,01 min |            886,15 min |           54.893 m² | 59,22 % |
| Verstärkt      |     4 Chargen |               0 min |          6.800,80 min |         53.279,5 m² | 58,92 % |
| Bisher         |     2 Chargen |        7.075,01 min |            886,15 min |           54.893 m² | 59,22 % |
| Verstärkt      |     2 Chargen |               0 min |          6.800,80 min |         55.017,5 m² | 58,92 % |

Mit der bisherigen Regel ist A23-1 vor A22-1 in 666 von 1.000 Läufen das markierte Beispiel. In 838 Läufen sinkt die freigegebene Fläche. Die kürzere Kampagne verbessert das Mittel bei verstärkter Besetzung um 1.738 m². Gegenüber der Ausgangsbesetzung liegen dann 197 Läufe höher und 243 niedriger. 560 bleiben gleich. Die 124,5 m² mittlerer Mehrmenge allein rechtfertigen daher keine Empfehlung. Das ist ein Befund über die gewählten Modellannahmen und die untersuchten Startwerte.

### Vom Befund zum Backlog

In der [Vorschau](#verknüpfte-änderungen-testen) **Backlog** öffnen, **Boreal · H2-A Carbon · M2 · F2 · T2 · S2** auswählen und **Check process** anklicken. Die Prüfung läuft lokal. Unter **Goods receipt · Base resin B** zeigt die Tabelle, welches Material ohne modellierten Wareneingang bereitgestellt wird. Bereits freigegebener Anfangsbestand kann eine plausible Erklärung sein.

1. Den Eintrag öffnen und **Discuss** wählen. Im Beispiel steht die passende Nachricht schon im Eingabefeld. Vor dem Senden kann man die Annahmezeit ändern.
2. Den Prozessentwurf prüfen. Ohne **Accept** bleibt der ursprüngliche Hinweis offen. **Decline** lässt den bestätigten Ablauf unverändert. **Accept** prüft den gerade übernommenen Prozess erneut.
3. Unter **Backlog** sind nun sechs Einträge offen. **Resolved** enthält den ursprünglichen Hinweis. Mit **Undo assistant edit** wird er wieder aktiv. **Check process** wiederholen, um die Prüfung ohne doppelte Einträge nachzuvollziehen.

| Offener Punkt                              | Einordnung               | Priorität | Was ist zu klären?                                                                                               |
| ------------------------------------------ | ------------------------ | --------- | ---------------------------------------------------------------------------------------------------------------- |
| Stock and purchase coverage                | Modelllücke              | Hoch      | Wie decken vorhandene und bestellte Mengen den Bedarf vor einer weiteren Bestellung?                             |
| Quarantine notice to Planning              | Modelllücke              | Mittel    | Wer informiert die Planung wann über die Sperre?                                                                 |
| Replacement lot after quarantine           | Mögliche neue Komponente | Mittel    | Bleibt der Auftrag gesperrt oder soll eine wiederverwendbare Regel ein Ersatzlos auswählen und freigeben lassen? |
| Sample transport to the lab                | Modelllücke              | Mittel    | Erfolgt die Probenahme direkt im Labor oder fehlen Weg und Transportpersonal?                                    |
| Delivery delay evidence                    | Nachweis                 | Mittel    | Was war der zugesagte Termin und wie häufig war die Lieferung tatsächlich verspätet?                             |
| Outcome probabilities · Check incoming lot | Nachweis                 | Niedrig   | Welche Messdaten oder fachlichen Einschätzungen belegen die Laborwahrscheinlichkeiten?                           |

Über **Missing component** lässt sich der mögliche Entwicklungsbedarf getrennt betrachten. **Edit** ändert zum Beispiel die Priorität und ihre Begründung. **Show in model** führt zum verknüpften Werkselement. Für ein rein aus dem Gespräch erfasstes Anliegen unter **Examples** den Satz **Record a missing component** senden. Das Beispiel schlägt eine Meldung an den Einkauf nach wiederholten Lieferverzögerungen vor. **Export backlog CSV** enthält auch erledigte und verworfene Einträge. Die Datei kann interne Prozessinformationen enthalten.

### Mit dem Assistenten am Mischer arbeiten

Im privaten Werk **Assistant** am unteren Bildschirmrand öffnen. **What goes to OpenAI?** zeigt die auswählbaren Eingaben. **Include plant context** für diese Sitzung aktivieren, um konkrete Änderungen vorzuschlagen. Eine geeignete erste Nachricht lautet

> Prüfe an M2 die maximale Chargenmasse von 300 kg. Für Harz H1 dauert der Mischzyklus einschließlich Dosieren und Abfüllen 7 bis 9 Stunden, meistens 8. Die Reinigung bei einem Wechsel des Harzsystems soll fest zwei Produktionsmitarbeiter erfordern. Welche Produkte sind betroffen?

1. Im unveränderten Beispielwerk beträgt die Obergrenze bereits 300 kg. Die H1-Rezeptmenge bleibt 250 kg. Im Vorschlag für H1 müssen die vier gemeinsam verwendenden Comet-Produkte erkennbar sein. Unter **Changes** die Zeit in Minuten prüfen. Die feste Besetzung von zwei Personen ist eine eigene Regel, auch wenn am Mischer ohnehin zwei arbeiten.
2. **Follow assistant** führt zum ersten geänderten Feld. Mit den Pfeilen durch die Änderungen gehen oder eine Karte auswählen. **Discuss** am H1-Vorschlag öffnen und nachfragen, warum die Reinigung zusätzlich anfällt. Für eine Korrektur „Ändere nur den wahrscheinlichsten Wert auf 490 Minuten“ eingeben. Die vorgeschlagene Reinigungsbesetzung bleibt stehen.
3. **Decline** entfernt einen Vorschlag. **Accept** übernimmt einen Wert, **Accept all** die ganze sichtbare Auswahl. **Undo assistant edit** nimmt die letzte Übernahme zurück. Beim manuellen Ändern eines vorgeschlagenen Werts vor der Übernahme den Konflikthinweis kontrollieren.
4. Zum Gegencheck die ursprüngliche Verteilung 420/480/540 übernehmen. Das H1-Rezept auf M2 hat jetzt [480 Minuten Nennzeit und weitere 25 Minuten Reinigung](ARCHITEKTUR.md#mischzyklen-und-schichtbelegung-ab-engine-11). In Simulate für einen neuen Versuch den Mischzyklus als Eingabe wählen. Ein bereits gestarteter Vergleich verwendet seinen eingefrorenen Modellstand.
5. Als zweiten Test das Bild einer Wertstromkarte anhängen. **Review as VSM** öffnet die Vorschau des [Kartenimports](#mit-der-ki-einen-ablauf-entwerfen). Erst **Generate draft** übergibt die Karte an den VSM-Dienst. Ein normales Absenden im Chat dient der Besprechung und Vorschlägen für vorhandene Felder.

### Mit der KI einen Ablauf entwerfen

1. Im eigenen Werk **Model → Processes → Review VSM → Draft with AI** öffnen. Als ersten Versuch die folgenden fiktiven Prozessnotizen eintragen.

   > Wenn ein Lieferwagen eintrifft, registriert eine Person im Lager die Lieferung. Danach prüft eine Person im Labor die Probe 30 Minuten lang. Laut Prüfprotokoll bestehen 95 % der Lose. Bestandene Lose freigeben, übrige in Quarantäne stellen. Wie lange die Registrierung dauert, muss ich im Lager nachfragen.

2. Optional einen anonymisierten Ausschnitt als PNG, JPEG oder WebP wählen. Die Vorschau zeigt das Bild, das bei **Generate draft** zusammen mit den Notizen an OpenAI geht. Bei einem PDF zuerst den relevanten Ausschnitt als Bild exportieren. Nur für die Weitergabe geeignete Inhalte verwenden.
3. Über **Include plant names** bei Bedarf ein Produkt auswählen. In **Inspect names to send** kontrollieren, welche Bezeichnungen übergeben werden. Für diese Probe genügen die Notizen.
4. **Generate draft** wählen. Die fehlende Dauer muss als Rückfrage offenbleiben. In **Answers and corrections** die Antwort „Das Lager bestätigt 17 Minuten pro Lieferung“ eintragen. Mit **Revise draft** eine überarbeitete Fassung anfordern. Die Herkunft der Zeiten und unter **Connections** auch die Ausgänge für Freigabe und Sperrung prüfen. Quellenhinweise vom Modell mit der Karte abgleichen.
5. Als Ziel **Comet · H1-A Carbon** und gegebenenfalls den konkreten Prozess wählen. Erst nach fachlicher Prüfung bestätigen und **Add group** wählen. In **Test group** die erfolgreiche Prüfung und den Sperrfall erproben. Bei freier Besetzung und ohne weitere Wartezeiten ergeben die beiden Arbeitsschritte 47 Minuten. **Undo** nimmt das Einfügen zurück.
6. Für die Werkswoche die geprüfte Gruppe bewusst mit einem Auftrag oder dem Bestandsablauf verbinden. Vorher prüfen, ob schon ein Wareneingang aktiv ist. Zweimaliges Erfassen derselben Annahme würde Zeit und Personal doppelt belasten.

### Einen Wertstrom im Editor prüfen

1. In „Model → Processes → Review VSM“ bei Bedarf „Paste JSON“ und anschließend „Load example“ wählen. „Incoming quality check“ ist ein fiktiver Testfall mit fünf Minuten Annahme, 30 Minuten Labor und 95 % bestandenen Prüfungen. Die Quellenhinweise beziehen sich auf das Beispiel.
2. Für eine eigene Karte „Copy instructions“ verwenden. In einem für die Daten freigegebenen Chat die Anleitung zusammen mit einem anonymisierten Ausschnitt einfügen. Start, Material, Information, Arbeit, Warten und Freigaberegeln unterscheiden. Bei fehlenden Angaben nachfragen lassen. Beim manuellen Einfügen lädt die App kein Bild hoch. Die Quelle jedes Schritts und jeder Verbindung muss im Entwurf stehen. Die Software kann die Richtigkeit dieser Angaben nicht am Original prüfen.
3. Das Ergebnis in „VSM draft (JSON)“ einfügen. „Review steps“ zeigt Belege und offene Fragen. Fehlt etwa die Prüfzeit, unter „Edit draft“ die bestätigte Dauer samt Herkunft nachtragen. Taktzeit, Durchlaufzeit und Bearbeitungszeit getrennt halten. Für die Auslastung eines bestimmten Prüfstands im Feld `labStation` den eindeutigen Namen aus dem Werk eintragen oder das Betriebsmittel anschließend im Editor zuordnen. Das Team „Lab“ allein reserviert nur Personal.
4. Produkt und gegebenenfalls Variante wählen, bestätigen und „Add group“ drücken. In der neuen Gruppe „Test group“ öffnen. Bei freiem Personal dauert das Beispiel 35 Minuten. 17 statt fünf Minuten Annahme ergeben 47 Minuten. Beide Ausgänge testen und bei Quarantäne die Sperre prüfen. Die Gruppe wird getrennt eingefügt. „Test this process“ kann auch unverbundene Gruppen ausführen.
5. Für die Werkswoche die geprüfte Gruppe samt Freigabeausgang einem Auftrag zuordnen oder die Schritte in den passenden Bestandsablauf einbinden. Denselben Arbeitsschritt nur einmal ausführen. Für einen Vergleich die erste Variante erhalten, in der zweiten genau eine Regel ändern und beide mit denselben Zufallswerten rechnen. Verteilungen aus Zeitreihen oder bestätigten Annahmen an den fachlichen Quellen pflegen. Ein Mittelwert allein bestimmt keine Streuung.

**Der Abgleich mit dem Werk** beginnt mit einzelnen Losen. Welche Bestellung deckte die Fehlmenge? Wann kam die Lieferung an? Wie lange wartete sie auf Labor, Freigabe und Ausgabe? Erst wenn diese Reihenfolge stimmt, über weitere Schichten Wartezeiten, Bestände, Ausschuss und Termintreue vergleichen. Andere Tage zur Gegenprüfung zurückhalten. Den Plan jeweils im damaligen Informationsstand verwenden.

### Eine Stichprobe am Wareneingang prüfen

1. Im [Materialfluss](#vom-wareneingang-zur-charge) vor dem Aktivieren unter „Supplier inspection“ die Option „Add inspection decision“ auswählen. „Inspect every Nth delivery“ auf 5 stellen. Mit „Add supplier“ einen Lieferanten anlegen, „Qualified for this material“ aktivieren und drei frühere Ankünfte eintragen. Das erste Profil gilt für neue Einkäufe und Bestellungen ohne Auswahl. Bei bestätigten Bestellungen lässt sich ein anderes Profil wählen.
2. Bei leerem Bestand zwei bestätigte Lieferungen mit verschiedenen IDs für Stunde 1 und 2 eintragen und „Use for deliveries“ wählen. Unter „Plan → Orders → Delivery plan → Inventory lots“ nach dem Material filtern. Der Plan enthält die Termine und Reservierungen. Erst „Simulation results“ zeigt „Receipt 4 · Outside sample“ und „Receipt 5 · Inspection due“. „Incoming inspection“ aufklappen und die tatsächlich ausgeführten Schritte vergleichen.
3. Die [Gegenprobe](../../apps/web/src/app/lean-or-leave/site-builder/receipt-rule.test.ts) erreicht bei sofortigem Bedarf und freien Ressourcen die Ausgabe nach 30 Minuten ohne Probe und 65 Minuten mit Probe. Ein negatives Ergebnis sperrt das Los. Für einen nicht qualifizierten Lieferanten greift die Prüfung bei jeder Ankunft. Die Zahlen gelten nur für diesen Prüfaufbau.
4. Unter „Library → Data & logic“ „Check material coverage“ einsetzen. In „Material available?“ Eingangsreihenfolge und Einheit prüfen. „Test group“ erlaubt abweichende Werte. Der Vergleich allein löst weder Bestellung noch Buchung aus. Ein ausführbarer Pfad braucht dafür den zugehörigen Bestandsablauf.

### Eine Laborentscheidung selbst zeichnen

1. „Processes → New product → Blank canvas“ öffnen. Aus „Material & testing“ die Blöcke „Goods receipt“ und „Laboratory test“ einfügen. Dann „Decision“ und zwei Aktivitäten hinzufügen. Die Aktivitäten „Release stock“ und „Quarantine lot“ nennen.
2. Vom Rand des Wareneingangs zum Labor ziehen. Den Ergebnisausgang des Labors mit „Decision“ verbinden. Auf dem Telefon erst den Ausgang und dann den Zielblock antippen.
3. „Passed“ mit „Release stock“ und „Failed“ mit „Quarantine lot“ verbinden. „Inconclusive“ zurück auf die Prüfung ziehen. Am Rückpfeil die Höchstzahl der Nachprüfungen prüfen. Die beispielhaften 95, 3 und 2 Prozent im Laborblock ändern. Die Summe muss 100 Prozent ergeben.
4. Den Pfeil vom Labor zur Entscheidung anklicken. Als zusätzliche Arbeit für die Berichtsprüfung „Quality“, drei Minuten und eine Person eintragen. Im Durchlauf ohne Nachprüfung fallen bei Quality drei Personenminuten an, bei einer Nachprüfung sechs.
5. „Simulate → Scenario inputs“ öffnen. Beim ersten Prüfergebnis nacheinander „Failed“ und „Passed“ vorgeben und jeweils den übersprungenen Pfad verfolgen. Bei „Inconclusive“ bleibt der Wareneingang einmalig. Die zweite Laborprüfung zieht ein eigenes Ergebnis.

Für einen schnelleren Einstieg das Bibliotheksbeispiel „Sample release and retest“ auf eine leere Zeichenfläche ziehen. Es enthält zusätzlich eine Probenfahrt und die parallele Bereitstellung des Loses. Den Gruppentitel öffnen und „Test group“ wählen. Das Beispiel lässt sich wie jeder selbst angelegte Ablauf verändern.

Bei frei gezeichneten Sperrausgängen unter „Weekly check“ die Rolle „Always hold the lot“ setzen. Der Name eines eigenen Blocks allein legt seine Wirkung nicht fest. Die Vorlage „Sample release and retest“ kennzeichnet „Quarantine lot“ bereits als Sperre. Treffen Freigabe und Sperre gleichzeitig ein, bleibt das Los gesperrt.

### Zwei Lieferungen an einem Prüfplatz

1. Im leeren Produkt „Sample release and retest“ einfügen. Für eine eindeutige Gegenprobe „Laboratory test“ auf 100 % Passed, 0 % Failed und 0 % Inconclusive setzen. Unter „Test this process“ die Dauer und den Startwert merken.
2. „Try in empty week“ öffnet eine Versuchskopie. Als „Release step“ den Ausgang „Release stock“ wählen und „Schedule delivery“ anklicken. Bei gleicher Besetzung und freiem Labor entspricht die verstrichene Zeit dem Einzelversuch. Der Startwert wird übernommen. Manuelle Ergebnisvorgaben und Startsignale gelten nur im Einzelversuch.
3. Unter „Orders“ die Zahl der „Deliveries“ auf zwei erhöhen. In „Lot tracking“ D01-2 auswählen. Bei einem Prüfplatz wartet es, bis D01-1 den Platz freigibt. Über den Wartegrund zum ersten Los wechseln. Die Prüfung, das Ergebnis und die Personenminuten für die Berichtsprüfung sind je Los sichtbar.
4. Über „Leave experiment“ und bei Änderungen „Discard experiment“ zum eigenen Werk zurückkehren. Die Versuchskopie verändert den Auftragsbestand im Werk nicht. Für einen Versuch mit Sperre ein zweites Produkt mit 100 % Failed anlegen und unter „Orders → Add delivery“ beide Produkte mit demselben Labor einplanen. Den Sperrpfad am ersten Los und die unabhängige Freigabe am zweiten verfolgen.
5. Für einen bestehenden Produktionsauftrag unter „Plan → Orders“ gegebenenfalls „Unlock week“ wählen. Den Auftrag öffnen und „Use process“ wählen. Stufe, Modell, optional eine Gruppe und den erfolgreichen Ausgang wählen. „Apply process“ aktualisiert die Woche. Mit „Add check“ eine weitere Stufe ergänzen. „Restore standard check“ setzt eine ersetzte Prüfung zurück. „Remove check“ entfernt einen zusätzlichen Schritt. Alle anderen Zuordnungen bleiben erhalten.
6. Unter „Week review“ die Auswirkung prüfen. „Compare times“ zeigt beide Zeitpläne je Los. Der [Praxischeck](PRAXISCHECK-V15.1.md) führt vom Ergebnis über die betroffene Rolle zur Schicht.

**Direkt aus dem Einzelversuch.** Im unveränderten Werk das Modell „Sample release and retest“ mit 100 % Failed testen. „Test this process → Apply to order“ öffnen, gegebenenfalls „Unlock week“ wählen und A01 auswählen. Als erfolgreicher Ausgang steht nur „Release stock“ zur Wahl. „Apply process“ öffnet „Week review“. Beide Lose bleiben gesperrt. Die Wochenleistung sinkt auf 60.000 m². Über „Undo“ die Zuordnung wieder aufheben.

**Gemeinsame Lieferung.** Bei zwei Aufträgen mit demselben Wareneingang und denselben betroffenen Materialien unter „Shared delivery ID“ dieselbe Kennung eintragen. Im Folgeauftrag verweist „Checked once“ auf das zuerst geprüfte Los. Bei unterschiedlichen Lieferungen das Feld leer lassen. Ohne Materialbezug ersetzt das Modell alle Eingangsprüfungen der Charge. Mit Materialbezug bleiben die anderen Zutaten bei ihrer Standardprüfung.

### Eine Rolle verfolgen

Unter „Processes“ (`#processes`) stehen zwei vollständige [Beispielabläufe](../../apps/web/src/app/lean-or-leave/site-builder/werk-process.ts) zur Wahl. H2-A Carbon läuft über M2, F2, T2 und S2, H1-A Glas über M1 und Linie 1. Für den ersten Versuch H2-A Carbon auswählen, „Simulate“ anklicken und unter „Use team from“ die Frühschicht beibehalten.

1. **Ofen prüfen.** Unter „Scenario inputs“ die Einstellung „Preheating“ von „Oven required“ auf „Already preheated“ ändern. Bei maximal vier Personen sinkt die Laufzeit im Beispiel von 49 h 25 min auf 41 h 05 min. Unter „View path through the model“ den gewählten Weg prüfen.
2. **Personal prüfen.** Auf „Based on material“ zurückstellen. Bei zwei Personen bleibt die Tapeline stehen, weil drei benötigt werden. Mit drei Personen endet der Lauf nach 50 h 18 min, mit vier nach 49 h 25 min. Die Grenze gilt für gleichzeitig eingesetzte Personen. Dieses Einzelmodell behält dasselbe Qualifikationsprofil über den gesamten Lauf.
3. **Freigabe prüfen.** „Suspect“ wählen und die Entscheidung nach dem Schneiden öffnen. Die Rolle endet gesperrt. Ein kürzerer Lauf bis zur Sperre ist kein zusätzlicher Versand.
4. **Eine Dauer in der Woche prüfen.** „Clear“ wählen und über „Edit model“ und „Manage models“ eine Modellkopie anlegen. Unter „Harz herstellen“ den Zustand „Produktion“ von 430 auf 490 Minuten verlängern. Dieser Schritt dauert damit insgesamt 565 statt 505 Minuten. Zwei Aufträge nutzen den betroffenen Weg. In der Engpassanalyse sinkt die Zahl der pünktlichen Aufträge im gesamten Werk von 21 auf 19 und die Gutfläche von 64.000 auf 63.000 m². Der [Wochenvergleich](ARCHITEKTUR.md#vom-einzelversuch-zum-kalender) übernimmt nur ausgewählte Zeitänderungen.

### Referenzwoche

„Simulation“ und „Baseline“ (`#baseline`) rechnet mit einem [synthetischen Auftragsprogramm](../../apps/web/src/app/lean-or-leave/site-builder/baseline-v7.ts). „Woche erkunden“ öffnet eine Versuchskopie zur Losverfolgung. Der Lauf beginnt Montag um 06 Uhr ohne laufende Lose. Die 25 Aufträge umfassen 32 volle Chargen, mit bis zu vier Losen als Kampagnenziel. Sie sind 96 Stunden nach Produktionsfreigabe fällig, spätestens am folgenden Montag um 06 Uhr. Zwei Fahrzeuge und ein Laborplatz stehen bereit. Die Probenentnahme bindet qualifiziertes Schichtpersonal.

| Versuch bei gleichem Bedarf | Aufträge im Ziel | Freigegebene Slit Tapes | Warten auf Personal |
| --------------------------- | ---------------: | ----------------------: | ------------------: |
| Basis                       |        21 von 25 |               64.000 m² |             165 min |
| Ein Springer je Schicht     |        21 von 25 |               64.000 m² |             165 min |
| Zwei Springer je Schicht    |        21 von 25 |               64.000 m² |               0 min |
| Ein Fahrzeug                |        18 von 25 |               60.000 m² |             145 min |
| Alle Dienste 24/7           |        24 von 25 |               72.000 m² |             165 min |

**OTIF im Werk** ergibt in der Basis 84 %. Alle Lose eines Auftrags müssen rechtzeitig freigegeben sein, bei Direktverkauf an den Versand übergeben. Die Gesamtmenge muss innerhalb von ±10 % liegen. Die Ankunft beim Kunden bleibt offen. Wartezeiten zählen je Tätigkeit, auch wenn sie sich überschneiden. Zwei Springer verkürzen das Warten hier ohne zusätzliche Gutfläche.

**Einen Termin prüfen.** Unter **Simulate → Results** zeigt „Orders to check“ die vier betroffenen Aufträge. A22 wurde 18 Stunden und 48 Minuten zu spät fertig. Die Zeile öffnet die Aufzeichnung für Los A22-1. Über **Back to results** zurückkehren. Die sieben Balken unter „Freezer“ zeigen die höchste physische Belegung pro Produktionstag. Der erste Höchststand ist farbig markiert. Die Karte öffnet die Bestandsansicht mit den einzelnen Lagerbewegungen.

**OEE-Schätzung** je Linie ergibt sich aus der freigegebenen Bahnlänge je Produkt geteilt durch dessen Rezepttempo. Die Summe dieser Idealzeiten wird durch 8.640 geplante Minuten geteilt. Auf F2 zählen beide Filmseiten mit zusammen 68.000 m und 3.727,3 Idealminuten (43,1 %). Auf T2 zählen 34.000 m einmal je Masterrolle mit 3.277,3 Idealminuten (37,9 %). Die Freigabe dient als Näherung für Qualität. Bei 24/7 steigt der Nenner auf 10.080 Minuten.

### Werksplanung über mehrere Wochen

1. **Plan → Planning rules** öffnen. Die aktuelle Planungsmethode ordnet Mischen, Film und Tape aufeinanderfolgenden Planwochen zu. **Apply rules** übernimmt nur die Abstände. Im bisherigen Einwochenplan kollidieren die neuen Startvorgaben mit 21 Kundenterminen. Diese Termine bleiben unverändert. **Show through week 3** erweitert die Ansicht. Die Rollenkühlung in **Flow settings** separat prüfen. **Undo** nimmt eine Änderung zurück.
2. Für einen vollständig vorgegebenen Beispieldatensatz **Load example schedule** wählen. Die temporäre Kopie verwendet eigene Liefertermine, 25 Aufträge mit 32 Chargen, zwei Fahrzeuge und Fahrer, drei Stopps zu je fünf Minuten pro Mutterrolle, tägliche Abholfenster und 120 Plätze ohne Anfangsbestand. Die Regeln bleiben editierbar.
3. In **Freezer** sind am Dienstag um 06:00 Uhr in Woche 2 bereits 46 Plätze belegt, fünf weitere reserviert und 69 frei. Auf **Peak** klicken. Am Freitag um 00:46 Uhr belegen 120 Filme alle Plätze.
4. Über **Show lots at peak** das Los **W1-A01-1** öffnen. Das erste Filmpaar ist 164 Stunden und 2 Minuten vor dem geplanten Tapestart am Montag der dritten Woche um 06:00 Uhr freigegeben. Um 01:57 Uhr sind beide Filme an T2 verfügbar, 4 Stunden und 3 Minuten vor Plan. **Open order A01** führt zum Auftrag. Über **Back to freezer** zurückkehren. Bei ausgewähltem Oberfilm **W1-A01-1-O1** zeigt **Show on map** die Sammelfahrt am Montag um 00:55 Uhr. **Machine plan** übernimmt den Zeitpunkt.
5. Über **Simulate → Results** die Zeile **Outtime** öffnen. Die sechs abgelaufenen Lose verteilen sich auf fünf Fälle bei Filmen und einen bei einer Mutterrolle. Einen Fall antippen, das auslösende Material und seine letzten Wartezeiten in **Dispatch** prüfen und zu den Ergebnissen zurückkehren. Die letzte Wartezeit allein erklärt den Verlust oft nur zum Teil.
6. In **Plan → Flow settings** jeweils nur eine Regel ändern. Bei unveränderten Aufträgen z. B. **Dispatch buffer** zwischen 0, 120 und 240 Minuten variieren und Übergaben, offene Lose und Termintreue zusammen vergleichen. Als weiteren Versuch den Slitter S2 ab Montag 06:00 der dritten Woche für 2.880 Minuten stoppen und den Bestand an Mutterrollen erneut prüfen.
7. Zum Vergleich mit überlappenden Kampagnen die Dauer auf mindestens vier Wochen erhöhen und **Repeat weekly** wählen. **Leave experiment** führt zurück zur Ausgangswoche.

| Drei Wochen, einmaliger Auftragseingang           | Ohne vorgegebene Anlagenstarts | Mit Planungsregeln |
| ------------------------------------------------- | -----------------------------: | -----------------: |
| Tatsächliche Belegung im Mittel, Woche 2          |                    91,2 Plätze |        91,1 Plätze |
| Höchstbestand in Woche 2                          |                     112 Plätze |         120 Plätze |
| Freigegebene Fläche bis Ende Woche 3              |                      65.500 m² |          53.000 m² |
| Tatsächlich übergebene Tape-Fläche                |                      38.000 m² |          28.000 m² |
| Lose mit abgelaufener Outtime                     |                              6 |                  6 |
| Vollständig und termingerecht übergebene Aufträge |                      12 von 25 |           9 von 25 |

Das Beispiel ist ein Belastungstest mit synthetischen Aufträgen. Beide Varianten verwenden dieselben [Transport- und Versandregeln](ARCHITEKTUR.md#outtime-und-disposition-ab-v174). Im Lauf mit Planungsregeln sind nach drei Wochen 18 Lose übergeben, sechs wegen abgelaufener Outtime beendet und acht offen. Mit V17.3 waren es fünf übergebene, 17 abgelaufene und zehn offene Lose. Die 100 Stunden Materialgrenze und 18 Stunden Auftauzeit sind unverändert.

**Woche 1 einordnen.** Im Beispieldatensatz zeigt „Simulate → Compare → Week 1“ zwei rechtzeitige Abschlüsse bei 25 gebuchten Aufträgen (8 %). Bis zum Ende der ersten Woche sind vier Aufträge fällig. Bezogen auf diese vier sind es 50 %.

**Jahreslauf.** Über 52 Wochen mit Auftragsbestand und ohne wöchentliche Wiederholung bleiben 563 Aufträge, 1.081 Lose und 7.308 Sollstarts gleich. Die Zahl der abgelaufenen Lose sinkt von 809 in V17.3 auf 526 in V17.4. 438 Lose sind übergeben und 117 offen. Die Fahrzeuge sind im Modell rund 97 % der besetzten Zeit gebunden. Zur Überprüfung im Werk fehlen insbesondere reale Transportzeiten je Teilstrecke, Beladungen, Kühlbuchungen, Anfangsbestände, Freigaben und Abholfenster. Eine Schätzung des tatsächlichen Ausschusses ist daraus nicht möglich.

**Freie Plätze prüfen.** Unter „Freezer → Storage settings“ alle 120 Plätze als Anfangsbestand setzen und mit „Apply storage“ bestätigen. Es bleiben null Plätze frei. Die Balken für die geplanten Lose erfassen die tatsächlich eingelagerten Mengen dieser Lose. Für die freien Plätze zählen zusätzlich Anfangsbestand und aktuell gültige Reservierungen. Die Höchstwerte können zu unterschiedlichen Zeiten auftreten.

### Materiallogistik kalibrieren

1. **Plan → Load example schedule** öffnet die temporäre Kopie im Freezer. Unter **Flow settings → Cold chain and transport** zunächst beide Zusatzregeln ausgeschaltet lassen. **Simulate → Compare → Year · 52 weeks** verwendet denselben Auftragsbestand wie der Referenzlauf. Die Betriebsregeln lassen sich einzeln vergleichen.
2. **Follow machine availability** hält Material bei einem verspäteten Folgeschritt länger im Freezer. **Staging buffer** steuert die gewünschte Vorbereitungszeit. Startwert ist null Minuten. Bei der Analyse der Kältezeiten auch auf **Frozen · Awaiting** in **Dispatch** achten.
3. **Isolate expired rolls** zusätzlich einschalten. **Results → Outtime** zählt nun auch einzelne Abläufe in fortgesetzten Losen. Unter **Compare** die Fläche aus Teilübergaben, vollständige Abbrüche, betroffene Lose und OTIF gemeinsam lesen.
4. Zum Nachspielen einer Teilübergabe im ursprünglichen Dreiwochenbeispiel unter **Transport leg** den Weg vom Freezer (TK) zur Auftaufläche (RT) wählen. **Travel time** auf 30 Minuten setzen. Dieser Wert dient nur der Gegenprobe. In **Results → Outtime** die Rolle **W1-A01-1-T1.2-S** öffnen. Vier Bündel des Loses fallen aus, zwei mit zusammen 1.000 m² werden übergeben. **Use route time** setzt nur diese Strecke zurück.

| 52 Wochen, 563 Aufträge, 1.081 Lose               | Vollständig | Teilweise | Abgelaufen | Offen | Übergebenes Tape | OTIF-Aufträge |
| ------------------------------------------------- | ----------: | --------: | ---------: | ----: | ---------------: | ------------: |
| Bisherige Einstellungen                           |         438 |         0 |        526 |   117 |       703.000 m² |            49 |
| Nur nach Anlagenzustand auslagern                 |         405 |         0 |        559 |   117 |       629.000 m² |            51 |
| Nur abgelaufene Rollen isolieren                  |         359 |       187 |        392 |   143 |       857.500 m² |            41 |
| Beide Regeln, kein zusätzlicher Vorlauf           |         387 |       180 |        373 |   141 |       895.500 m² |            46 |
| Beide Regeln und 180 Minuten Vorlauf              |         382 |       183 |        369 |   147 |       882.000 m² |            36 |
| Beide Regeln, kein Vorlauf, TK → RT in 30 Minuten |         429 |       163 |        364 |   125 |       939.000 m² |            44 |

Im Lauf mit beiden Regeln bei unveränderten Fahrzeiten sind 555 Lose von mindestens einem Ablauf betroffen. 373 davon brechen vollständig ab. 303.500 m² stammen aus Teilübergaben. Die Ergebnisse sind sensitiv gegenüber den angenommenen Fahrzeiten und der Reihenfolge der Aufträge. Vor einer Übertragung auf das Werk Fahrten, Schichtgrenzen, Entnahmezeitpunkte, Genehmigung von Teilmengen und reale Abholungen abgleichen.

### Versuche prüfen und wiederholen

1. **Model → Materials** öffnen und für „Base resin“ den Vorlauf von zehn auf acht Tage setzen. Nach dem Speichern über **View delivery plan in Orders** direkt zu den Lieferungen dieses Materials springen. In der Standardwoche steht der erste Eingang bei „Day -8“. Über **Back to materials** zur vorherigen Suche zurückkehren. Bei einer separaten Plankopie den Hinweis zum abweichenden Werksstand beachten.
2. **Plan → Load example schedule → Flow settings** öffnen. Unter **Cold chain and transport** die beiden Regeln aus dem [Logistikbeispiel](#materiallogistik-kalibrieren) aktivieren. Den Weg TK → RT auf 30 Minuten setzen. Unter **Results → Outtime** bei W1-A01-1 die Übergabe von 1.000 m² und 2.000 m² ausgeschlossene Planfläche einmal je Los ablesen. Ein Bündel öffnen und zu den gefilterten Treffern zurückkehren.
3. **Use route time** setzt die Fahrzeit zurück. **Compare → Year · 52 weeks** vergleicht bei gleicher Nachfrage 563 Aufträge, ausgehend von 25 Anfangsaufträgen. Im Beispiel steigt die Freigabe mit beiden Regeln von 1.227.000 auf 1.235.500 m². Die Übergabe steigt von 703.000 auf 895.500 m². Zugleich sinkt die Zahl der vollständig und rechtzeitig erfüllten Aufträge von 49 auf 46.
4. Im privaten Editor über **Export experiment** zwischen aktivem Plan und Vergleich wählen. Der Vergleich enthält zusätzlich das Bezugsmodell. Bei **Import experiment file** den gespeicherten Stand aufklappen. „Saved figures match“ bezieht sich auf die dokumentierten Kennzahlen zum Importzeitpunkt. Mit **Results** zurück zum bearbeitbaren Plan wechseln. Eine ältere Datei ohne Ergebnisstand erfordert vor dem Öffnen eine Bestätigung. Änderungen an einer importierten Kopie bleiben im Tab. Zum Aufbewahren erneut exportieren. Eine geänderte Vergleichsbasis über **Compare → Export experiment → Export comparison** mitspeichern.

### Pausen und Ablösung vergleichen

1. **Plan → Load example schedule → Compare → Compare break schedules** rechnet vier Varianten mit den gleichen 25 Aufträgen über drei Wochen. Der Plan bleibt unverändert. **Flow settings → Break strategy** übernimmt eine Strategie für die Plankopie.
2. Unter **Results → Review crew** eine Person wählen. Bei fester Pause hat P001 in der Frühschicht von 09:00 bis 09:30 und von 11:15 bis 11:30 frei. **Show station assignments** führt zur Anlagenbesetzung.
3. **Model → People → Breaks and relief** legt die Regeln für das Werk fest. In der Frühschicht sind Starts von 09:00 bis 10:30 und von 11:15 bis 13:00 vorgesehen. Die Schichten um 14 und 22 Uhr verwenden dieselben Abstände zum Schichtbeginn. Drei Minuten je Anlagenwechsel und fünf Minuten für die eingehende Ablösung sind einstellbare Beispielannahmen. Mit **Apply to all shifts in this model** wird die Regel dauerhaft für das Modell aktiv.
4. Über **Phases → Staffing by phase** die Anwesenheit für einzelne Rezeptphasen festlegen. Im [Prüffall an M1](../../apps/web/src/app/lean-or-leave/site-builder/shift-calendar.test.ts) beginnt eine 20-minütige Phase um 08:50. Bei einer Pause ab 09:00 endet autonomes Mischen um 09:10 und unterbrechbare Reinigung ohne Ersatz um 09:40. Eine qualifizierte zweite Person mit späterer Pause übernimmt nach fünf Minuten und beendet die Arbeit um 09:15. Muss eine Person die gesamte Reinigung ohne Unterbrechung durchführen, liegt sie zwischen 09:30 und 09:50.

Im unveränderten Dreiwochenbeispiel mit Startwert 1 nehmen alle 72 Personen je Schicht beide Pausen. Alle Varianten erfüllen 3.024 von 3.024 Pausen ohne Besetzungskonflikte.

| Pausenbeginn | Personalwartezeit |      CO/C |  Freigabe | Übergeben | OTIF |
| ------------ | ----------------: | --------: | --------: | --------: | ---: |
| Fest         |         3.784 min | 4.369 min | 52.000 m² | 26.000 m² | 9/25 |
| Gestaffelt   |         4.601 min | 4.339 min | 46.000 m² | 31.000 m² | 8/25 |
| Zufällig     |         5.419 min | 4.369 min | 46.500 m² | 24.000 m² | 8/25 |
| Adaptiv      |         3.108 min | 4.369 min | 49.000 m² | 26.000 m² | 9/25 |

Die adaptive Regel spart gegenüber dem festen Beginn 676 Minuten Personalwartezeit. Bei gleichem OTIF werden im festen Fall 3.000 m² mehr freigegeben. Der kurze Horizont schneidet laufende Aufträge ab. Für Entscheidungen im Werk müssen Wege, Anwesenheit und Besetzungen mit realen Schichtprotokollen abgeglichen werden.

Im Jahresvergleich mit 563 Aufträgen aus Anfangsplan und Auftragsvorrat liegen alle vier Varianten bei 52.416 von 52.416 Pausen. Die geringste Wartezeit liefert die adaptive Regel mit 59.000 Minuten. Die meisten vollständigen, pünktlichen Lieferungen erreicht die Staffelung mit 63 von 563. Bei festem Beginn sind es 53, bei zufälligem Beginn 57 und bei adaptivem Beginn 50. OTIF zählt hier alle eingeplanten Aufträge. Die freigegebene Fläche ist bei festem Beginn mit 1.217.000 m² am höchsten, die übergebene Fläche bei adaptivem Beginn mit 686.000 m².

### Wartung und Nachschub an M2

Für die Einzelprüfung im [Referenzwerk](../../apps/web/src/app/lean-or-leave/site-builder/equipment-study.test.ts) nur den ersten Auftrag mit seinen zwei M2-Chargen behalten. Der Wochenbeginn ist Montag 06:00 Uhr. Jede Charge benötigt 7,5 kg Additiv.

1. In **Model → Equipment editor → M2 → Components & maintenance** das Rührwerk über **Schedule maintenance for Agitator** aktivieren. Das Intervall bei 500 h lassen, 499 h seit dem letzten Service und 57 min Wartung eintragen.
2. In **Model → Plant map** den Kanban-Platz **KB2** auswählen. Vier Plätze, zwei belegte Plätze und einen Platz als Meldebestand verwenden. **Simulate Kanban replenishment** aktivieren. Je Platz 7,5 kg und als Fahrzeit 117 min eintragen. Im Prüffall fährt ein Fahrzeug ohne zusätzliche Be- und Entladezeit.
3. Bei einer vorhandenen Plankopie den aktualisierten Modellstand übernehmen. Über **Simulate → Results → Review operations** dem Auftrag und den einzelnen Bewegungen folgen. **Compare → Maintenance and Kanban** zeigt die Summen. Ein Strich kennzeichnet eine im jeweiligen Modell inaktive Regel.

| Einzelne Änderung                                  | Wirkung im Wochenplan                                                                                                           |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Wartungszähler von 0 auf 499 h, Kanban aus         | Wartung um 07:00 fällig. Nach der letzten Abholung ist M2 um 13:30 frei. Der Techniker arbeitet bis 14:27.                      |
| Zwei Plätze belegt, Meldebestand 1, Wartung aus    | Der erste Verbrauch senkt den Bestand von 15 auf 7,5 kg. Eine Fahrt bringt 22,5 kg. Nach dem zweiten Verbrauch bleiben 22,5 kg. |
| Nur den Meldebestand von 1 auf 0 senken            | Erst der zweite Verbrauch löst die Fahrt aus. Es werden 30 kg geliefert.                                                        |
| Mit Meldebestand 1 den Anfangsbestand auf 0 setzen | Das Eröffnungssignal löst eine Fahrt für 30 kg aus. M2 wartet 117 Minuten bis zur Ankunft.                                      |

**Kombinierte Kontrolle.** Mit leerem Platz und 499 Betriebsstunden liefert „Vehicle 1“ um 07:57 Uhr. Die Wartung wird um 08:57 fällig. Die letzte Abholung erfolgt um 15:27. „Technician 1“ belegt M2 bis 16:24. Nach dem zweiten Verbrauch verbleiben 15 kg. Der Auftrag bleibt in dieser Modellrechnung mit 6.000 m² rechtzeitig erfüllt.

### Planungsabstände mit Monte Carlo vergleichen

Wie viel Abstand zwischen Mischer und Filmline ist im Beispiel günstig? Für einen nachrechenbaren Vergleich im unveränderten Werk beginnen. Die Annahmen stammen aus der Simulation. Sie sind keine Messwerte des Betriebs.

1. **Plan → Load example schedule** lädt 25 Kundenaufträge. Über **Simulate → Compare → Monte Carlo** den Zeitraum **Plan · 3 weeks** beibehalten.
2. Unter **What to test** die Option **Mixer → film gap** wählen. **Values to test** auf `0, 1, 3, 7` und die Einheit auf **Days** stellen. Die Basis plant nach Kalenderwochen. Ein Kalenderversatz um eine Woche beginnt frühestens am folgenden Montag, sieben Tage Abstand zählen dagegen 168 Stunden ab geplanter Freigabe. Filmline und Tapeline bleiben um eine Kalenderwoche versetzt.
3. **30** Durchläufe und unter **Uncertainty & seed** den Startwert **42** wählen. Zusätzlicher Lieferverzug bis 24 h, Messdauer im Labor ±25 %, Wechselzeiten ±20 %, Prozessziehungen aktiv. **Run Monte Carlo** starten. Pro Startwert erhält jede Variante dieselben Einflüsse.
4. Unter **OTIF · all orders** den Zielwert für diese Gegenprobe auf **40** setzen. **Compare trade-offs · medians** aufklappen. Durch Auswahl einer Variante, eines anderen Ziels oder einer anderen Kennzahl ändert sich die Auswertung ohne erneute Simulation.

| Abstand Mischer → Film  | OTIF P10 / P50 / P90 | OTIF ab 40 % | Freigegebene Fläche P50 | Abgelaufene Lose P50 |
| ----------------------- | -------------------- | -----------: | ----------------------: | -------------------: |
| Basis · 1 Kalenderwoche | 28 / 36 / 40 %       |     5 von 30 |               53.500 m² |                    6 |
| 0 Stunden               | 36 / 40 / 44 %       |    24 von 30 |               62.000 m² |                    6 |
| 24 Stunden              | 36 / 40 / 44 %       |    22 von 30 |               63.500 m² |                    6 |
| 72 Stunden              | 40 / 44 / 48 %       |    29 von 30 |               58.000 m² |                    8 |
| 168 Stunden             | 12 / 16 / 24 %       |     0 von 30 |               42.000 m² |                   11 |

Im Beispiel erreicht die Variante mit drei Tagen das gewählte Lieferziel am häufigsten. Bei einem Tag ist der Median der freigegebenen Fläche um 5.500 m² höher. Die Mediane können aus unterschiedlichen Läufen stammen. Bei allen fünf Einstellungen liegt die mediane Spitzenauslastung des Freezers bei 120 belegten oder reservierten Plätzen.

Über **Inspect individual runs** die schlechteste, mittlere oder beste Beobachtung und die dazugehörigen Eingaben prüfen. **Export trials CSV** liefert 120 Vergleichspaare, also 30 verschiedene Zufallsfolgen für jeweils vier Alternativen. In den Zeilen einer Wiederholung stehen dieselben Basiswerte. Beim Auswerten der Basis jede Wiederholung nur einmal zählen.

### Personal und Lieferverzug gemeinsam prüfen

Wie wirkt sich eine zusätzliche Person auf die Liefertreue aus, wenn die Verfügbarkeit schwankt und Anlieferungen verspätet eintreffen? Die Werte hier sind frei gewählte Annahmen.

1. Unter **Model → People** für **Early shift absence** die Verteilung öffnen. Für **Absence probability** 5 % eintragen. **Origin** auf **Assumption** lassen, in **Source note** den Text „Übung Frühschicht“ eintragen und **Save distribution** wählen.
2. Unter **Simulate → Compare → Monte Carlo** den Versuch benennen. Für **What to test** die Option **Extra staff per shift** mit den Werten `0, 1` wählen. Über **Add decision** auch **Transport vehicles** mit `1, 2` prüfen. Bei 30 Wiederholungen ergeben sich 120 Vergleichspaare mit 30 gemeinsamen Basisläufen.
3. Über **Browse inputs** nach **Inbound delay** suchen. Mit **Edit** eine Dreiecksverteilung von 0 bis 12 Stunden mit wahrscheinlichstem Wert 2 einstellen. **Apply override** gilt nur in diesem Experiment. Soll die Verspätung für beide Seiten gelten, die Verteilung vor dem Festlegen der Basis an der Quelle einstellen und im Versuch **Model** wählen.
4. Über **Objectives & constraints** zwei Ziele hinzufügen, etwa mindestens 40 % OTIF und höchstens 120 belegte Freezer-Plätze. Je Ziel die gewünschte Häufigkeit festlegen. **Run Monte Carlo** starten. Im Ergebnis eine Kombination auswählen. **All targets in the same trial** zeigt, wie häufig beide Grenzen im selben Lauf eingehalten wurden.
5. Mit **Save experiment** die private Eingabedatei sichern. Über **Open experiment** als eigene Kopie öffnen und erneut berechnen. **Return to active plan** führt zum bisherigen Entwurf zurück. Der CSV-Export enthält die numerischen Ergebnisse. Für die spätere Wiederholung auch die JSON-Datei aufbewahren.

### Reichen die bisherigen Durchläufe?

Für diese Übung zur Trefferquote unter **Run mode** die Option **Fixed trial count** wählen und bei **Check for** auf **Target hit rates** wechseln.

1. Unter **Simulate → Compare → Monte Carlo** für eine Werkswoche die zusätzliche Besetzung `0, 1` und die Fahrzeuge `1, 2` vergleichen. Für die Varianten über **Browse inputs** zwei Annahmen einstellen. Der Personalausfall in der Frühschicht beträgt 5 % je Person. Der Lieferverzug folgt einer Dreiecksverteilung von 0 bis 12 Stunden mit dem wahrscheinlichsten Wert 2.
2. Unter **Objectives & constraints** mindestens 80 % OTIF und höchstens zehn belegte Freezer-Plätze eintragen. Beide Ziele sollen jeweils in mindestens 95 % der Fälle gelten. Mit 30 Durchläufen je Einstellung ab Startwert 42 beginnen. Die Schwellen dienen zur Übung.
3. **Live convergence** auf ±2 Prozentpunkte stellen. Nach dem Start zeigt **All targets together** den Anteil der Durchläufe, in denen beide Ziele zugleich erreicht wurden. Unter **Monitored event** die Einzelziele prüfen. Mit vier Varianten und drei Quoten je Variante umfasst die Prüfung zwölf Quoten. Der Anteil der Treffer kann die Vorgabe übersteigen, obwohl das Band noch darunter reicht.
4. Über **Compare precision across settings** die Varianten vergleichen. Bei unzureichender Präzision im selben Tab unter **Additional trials per setting** zum Beispiel 70 ergänzen und **Add trials** wählen. Dann werden nur die Startwerte 72 bis 141 neu gerechnet. **Use estimate** übernimmt, sofern verfügbar, eine Hochrechnung. Vor dem Start die angezeigte ungefähre Rechenzeit prüfen.
5. Für einen neuen Versuch bei Bedarf **Stop early** aktivieren. Dann ist **Trials per setting** die Obergrenze. **Finish & keep results** beendet den Versuch mit den vollständigen Durchläufen. **Stop** verwirft den laufenden Rechenauftrag. Ein Dateiimport öffnet die Eingaben zur Neuberechnung. Die direkt fortsetzbare Serie lebt im geöffneten Tab.
6. Unter **Statistic** zwischen Trefferquote, Mittelwert und mittlerer Änderung gegenüber der Basis wechseln. Das schattierte Band zeigt die Unsicherheit der Schätzung. Das Histogramm zeigt dagegen, wie stark einzelne Wochen voneinander abweichen. Die Box reicht von P25 bis P75, die äußeren Markierungen reichen bis P5 und P95. **Explore trade-offs** zeigt zwei Kennzahlen derselben Durchläufe gemeinsam.

### Eine schlechte Woche untersuchen

1. Den [Versuch mit vier Varianten](#reichen-die-bisherigen-durchläufe) mit Startwert 42 und mindestens 40 Durchläufen je Variante ausführen. Für einen kurzen Probelauf reichen 40. Für stabilere Schätzungen die Serie verlängern.
2. **View sensitivity** öffnen. Unter **Decision setting** eine zusätzliche Person je Schicht und zwei Fahrzeuge wählen. Die Kennzahl **OTIF · all orders** einstellen, Lieferverzug und Ausfall in der Frühschicht auswählen. **Trials per source** auf 40 setzen und **Run sensitivity** starten. Die 80 zusätzlichen Simulationen verändern die bisherige Versuchsreihe nicht.
3. Der Gesamteffekt schätzt, wie stark die jeweilige Quelle zur Streuung beiträgt. Die RMS-Änderung zeigt die Größenordnung in Prozentpunkten. Den Einfluss auf die Wartezeit des Personals oder die Freezer-Belegung im selben Bericht prüfen. Ein Wechsel der Kennzahl benötigt keine neuen Ziehungen.
4. Über **Replay run** bei einer Quelle den ursprünglichen Lauf mit der größten beobachteten Änderung öffnen. Die daneben angegebene Änderung stammt aus der zusätzlichen Ziehung. Für den schlechtesten Lauf der ursprünglichen Serie **Replay a run → Worst outcome** wählen. Über **Find by seed** lässt sich auch ein Startwert aus dem exportierten CSV eingeben.
5. In **Sampled inputs** die tatsächlich ausgewerteten Verteilungen, ihre Herkunft und die Prozessergebnisse prüfen. In der Zeitleiste das betroffene Los auswählen. Zur längsten Wartezeit springen oder ein Ereignis auf der Karte ansehen. **Variant** und **Baseline** vergleichen denselben Auftrag zur selben Modellzeit. Die längste Wartezeit allein belegt noch keine Ursache für die Verspätung.
6. Mit **Close replay** zum Bericht zurückkehren. Die Wiedergabe ändert weder die Versuchsdaten noch den Wochenplan. Nach erneutem Öffnen einer Versuchsdatei die Simulation zuerst wieder ausführen.

### Herkunft und Laborergebnisse prüfen

1. Im Prozesseditor **Sample release and retest** einfügen und **Laboratory test** öffnen. Über **Categorical** die drei Ausgänge **Passed**, **Failed** und **Inconclusive** auf 90, 8 und 2 Prozent setzen. Als Quelle **Assumption** mit der Notiz „Schulungsbeispiel“ speichern. Die Werte im Baustein ändern sich mit.
2. Unter **Simulate → Orders** den Ablauf über **Use process** mit einem Auftrag verknüpfen und **Release stock** als Freigabe wählen. Unter **Compare** den Stand als Basis setzen und **Monte Carlo** öffnen.
3. Über **Browse inputs** nach „Schulungsbeispiel“ suchen oder den Filter **Origin** auf **Assumption** setzen. Bei **Laboratory test · Outcomes** mit **Edit** testweise alle 100 % auf **Failed** verschieben. Die Änderung gilt nur für die Variante. Der Baustein und die Basis behalten die ursprünglichen Werte.
4. Über **Restore all model defaults** die Versuchsänderungen entfernen. Bei einer geänderten Liste von Ausgängen den alten Override verwerfen und die neue Zuordnung prüfen.

### M2 und F2 getrennt planen

1. Im unveränderten Beispielwerk **Plan → Try M2 → F2** öffnen. Die Versuchskopie enthält einen Auftrag mit zwei Chargen zu je 250 kg. Beide starten am Montag auf M2. Für F2 sind zwölf Filmvorgänge ab Mittwoch 06:00 vorgesehen. Liefertermin ist Freitag 06:00 der ersten Woche. Der Versuch rechnet mit 300 Freezer-Plätzen und ohne Folgeaufträge.
2. Unter **Schedule** die Anlage **F2** wählen. Oben steht die Sollbelegung, darunter der simulierte Verlauf. Unter **Capacity** die Wechselzeiten vergleichen und über die Anlagenzeile zurück zu den Arbeitsgängen springen. Der erste F2-Start verschiebt sich von Dienstag 10:45 auf Mittwoch 06:00. Die zweite Charge startet auf F2 um 12:34, 22 Minuten nach ihrer Sollzeit.
3. Unter **Freezer** am Dienstag um 06:00 die Lose aufklappen. Zwei Kisten mit 500 kg insgesamt sind eingelagert, 298 Plätze sind frei. Die Outtime pausiert. Am Montag um 14:00 ist der erste Platz bereits reserviert, die erste Kiste aber noch unterwegs. Für den Engpasstest 300 Plätze als **Opening stock** eintragen und **Apply storage** drücken. Beide Lose melden fehlenden Platz. Anschließend den Anfangsbestand auf 0 zurücksetzen.
4. Unter **Schedule** ist F2 im Versuch schon ausgewählt. **Move → Order on F2**, **Week → 3** und Mittwoch 06:00 einstellen. In der Vorschau die zwölf Vorgänge und den ersten Start prüfen, dann **Set start** wählen. Über **View → Week 2** in **Freezer** die 500 kg prüfen. Der Liefertermin bleibt in Woche 1. **Leave experiment** führt zum ursprünglichen Auftragsbuch zurück.

| Ergebnis im Beispiel                                | Direkte Folge | F2 am Mittwoch | F2 am Mittwoch in Woche 3 |
| --------------------------------------------------- | ------------: | -------------: | ------------------------: |
| Freigegebene Fläche bis zum jeweiligen Versuchsende |      6.000 m² |       6.000 m² |                  6.000 m² |
| Pünktlich und vollständig                           |           1/1 |            1/1 |                       0/1 |
| Wechsel und Reinigung gesamt                        |       172 min |        172 min |                   172 min |
| Davon F2                                            |       142 min |        142 min |                   142 min |
| Maximal reservierte Freezer-Plätze                  |             1 |              2 |                         2 |
| Reservierungsdauer aller Plätze                     |           2 h |    39 h 02 min |              711 h 02 min |
| Eingelagerte Harzmenge über die Zeit                |        0 kg·h |  9.258,33 kg·h |           177.258,33 kg·h |

Bei direkter Folge ist die sofortige Auslagerung im Beispiel zulässig. Die zwei Stunden Reservierung entstehen vor dem Eintreffen der Kisten. In diesem Auftrag bleiben Reihenfolge und Wechsel gleich. Die spätere Verarbeitung kostet Lagerzeit und bringt keinen Rüstvorteil. Die Werte hängen von Rezepten, Schichtregeln und Anfangsbestand im gewählten Werk ab.

### Kapazitätsbedarf im Folgejahr

Der Plan wiederholt den Basisbedarf 52-mal. Jede Woche kommen auf M2 sechs Lose H2-A Carbon und ein Los H3-A Carbon hinzu. Je Harz zusammengefasst ergeben vier H1-, zehn H2- und sechs H3-Chargen pro Woche jährlich 531.440 Rezeptminuten. Die gerichteten Wechsel einschließlich der Wochenübergänge kosten weitere 24.335 Minuten. Bei 52 × 168 Stunden verfügbarer Zeit braucht M2 **106,0 %** der Kapazität. Es fehlen 526,9 Stunden. M2 hat den höchsten Bedarf relativ zur verfügbaren Zeit.

Ein H2-Los pro Woche auf M1 zu verlagern senkt M2 auf 100,9 %, zwei auf 95,8 %. Die Folgestufen behalten denselben Bedarf. Diese Rechnung prüft die Stunden der Hauptanlagen ohne Warteschlangen, Personal und Störungen. Die Versuche zur Referenzwoche ändern diesen Plan nicht. Der durchgängige [Jahresversuch](#jahresversuch) nutzt einen eigenen Auftragsbestand und Ereigniskalender.

Die [Rechenproben](../../apps/web/src/app/lean-or-leave/site-builder/baseline-v7.test.ts) prüfen diese Modellannahmen. Für betriebliche Aussagen fehlt der [Abgleich mit Schichtprotokollen](ROADMAP.md#abgleich-mit-schichtprotokollen).

## Prepreg-Campus 07

Die bisherige Vorlage lässt sich lokal ohne angeschlossenes Backend unter `/lean-lab/factory-twin/plant#campus` oder in der privaten Projektablage als „Prepreg campus“ im privaten Builder öffnen. Die folgenden Versuche verwenden deren 15 Aufträge mit 32 Chargen.

Das Gelände misst 800 × 500 m. In den fünf Produktionshallen stehen M3, M1 und M2, Linie 1, Linie 2 und die Umspuler U1 und U2. Dazu kommen zwei Trockenlager, ein Freezer mit Auftaufläche, der Versand und ein Labor. Jede der elf Anlagen hat eine Bereitstellfläche, einen Abholplatz und einen Kanban-Platz.

| Harz       | M1           | M2           | M3              | Ziel          |
| ---------- | ------------ | ------------ | --------------- | ------------- |
| H1 Comet   | 200 kg · 7 h | 250 kg · 7 h | 1.000 kg · 13 h | F1 oder F2    |
| H2 Boreal  | 240 kg · 8 h | 275 kg · 8 h | 1.000 kg · 14 h | F1 oder F2    |
| H3 Eclipse | 280 kg · 9 h | 300 kg · 9 h | 1.000 kg · 16 h | F1 oder F2    |
| H4 Titan   | –            | –            | 1.000 kg · 17 h | Direktverkauf |

Die angegebenen Zeiten umfassen Dosieren, Herstellung und Abfüllen. Je Batch kommen auf M1 und M2 25 Minuten und auf M3 45 Minuten für die Routinereinigung hinzu. Pro Loswechsel kommen in der Grundbesetzung beim selben Harz 5 Minuten Rüsten und 5 Minuten Reinigen dazu. H1 → H2 dauert auf M1 und M2 zusätzlich 95 Minuten, auf M3 140, an Filmline, Tapeline und Slitter 65, 80 und 35 Minuten. Die Matrix reduziert diese Zeiten mit einer weiteren qualifizierten Person um rund 25 %. Die Zeiteinträge sind je Anlage änderbar. Die Wochenrechnung verwendet die konfigurierte Besetzung der Anlage.

### Von drei internen Harzen zu zwölf Slit Tapes

Die drei Harze mit je zwei Filmqualitäten ergeben sechs Beschichtungsrezepte pro Filmline. Ober- und Unterfilm sind gleich lang und verwenden unterschiedliche Trägerpapiere. Je Qualität gibt es Carbon und Glas. Für jede der zwölf Varianten kann jeder Mischer beide Linien beliefern. Nach der Filmline gilt ausschließlich F1 → T1 → S1 oder F2 → T2 → S2. So entstehen 72 interne Wege. Alle Geschwindigkeiten sind feste Beispielwerte in m/min.

| Film | kg je 1.000 m und Seite |  F1 |  F2 | Tape Carbon | Tape Glas |
| ---- | ----------------------: | --: | --: | ----------: | --------: |
| H1-A |                      40 |  25 |  24 |          12 |        11 |
| H1-B |                      50 |  22 |  23 |          10 |        12 |
| H2-A |                      48 |  24 |  22 |          11 |        10 |
| H2-B |                      60 |  20 |  21 |           9 |        11 |
| H3-A |                      55 |  23 |  20 |          10 |         9 |
| H3-B |                      65 |  10 |  10 |           8 |         9 |

**Rechenprobe.** M3 füllt 1.000 kg H1 in vier Kisten zu je 250 kg. Ein Paar H1-A braucht 80 kg. Zwölf Paare ergeben 24 Mutterrollen zu 500 m und bei 1 m Nutzbreite maximal 12.000 m². Die restlichen 40 kg reichen für kein weiteres Paar. Bei H4 ergeben sich zwölf volle 80-kg-Fässer und ein Fass mit 40 kg. Je zwei Fässer teilen sich eine Palette. Sieben Paletten gehen nach Freigabe aus dem Freezer in den Versand. Die 1.000 kg zählen getrennt von der Slit-Tape-Fläche.

### Laborversuch zum Vorführen

Unter „Simulation“ zuerst A und dann B wählen. In B nur „Labor 24/7 testen“ drücken. Die Logistik behält ihre Wochenendpause. Alle Varianten verwenden denselben [Auftragsplan](../../apps/web/src/app/lean-or-leave/site-builder/week-defaults.ts) mit 15 Aufträgen, 32 Chargen, 81.000 m² und 3.000 kg Sollmenge. Ein Laborplatz und 18 Auftauplätze stehen zur Verfügung.

| Stand am folgenden Montag um 06:00 | Freigegebene Slit Tapes | Direktverkauf | Vollständig und pünktlich |
| ---------------------------------- | ----------------------: | ------------: | ------------------------: |
| A · Ist-Zustand                    |               52.000 m² |      3.000 kg |                  5 von 15 |
| B · Produktion 24/7                |               52.000 m² |      3.000 kg |                  5 von 15 |
| B mit Labor 24/7                   |               58.000 m² |      3.000 kg |                  6 von 15 |
| C · Werk 24/7                      |               59.000 m² |      3.000 kg |                  6 von 15 |

In dieser Woche bleibt die Freigabemenge bei zusätzlicher Produktion allein gleich. Erst mit Labor am Wochenende kommen 6.000 m² hinzu. Die durchgehende Logistik bringt bei besetztem Labor weitere 1.000 m². Bei geschlossenem Labor bringt die durchgehende Logistik allein keine zusätzliche Gutfläche. Das Ergebnis gilt für diese Aufträge und Startbedingungen.

### Jahresversuch

In „Woche & Jahr“ bei A die Basis merken und den Betrieb auf C stellen. „Jahr · 52 Wochen“ startet zwei durchgehende Läufe. Der Startwert 2607 erzeugt 538 weitere Zusagen. Das Werk beginnt nur einmal ohne laufende Lose. Die Basis bleibt im aktuellen Tab erhalten. Eine gespeicherte Projektvariante bewahrt Plan und Einstellungen. Jeder Vergleich verwendet für beide Alternativen die Ausgangsaufträge und ihre Termine.

**Grenzen.** Der [Modellstand V6](ARCHITEKTUR.md#modellstand-v6) nimmt verfügbare Zukaufteile an. Eine Terminüberschreitung bezieht sich auf Freigabe beziehungsweise Übergabe im Werk. Transport zum Kunden, schwankende Anfahrverluste, Prüfausfälle, Wiederverwendung ausgelagerter Reste und automatischer Kanban-Nachschub bleiben offen. Alle Beispielwerte sind fiktiv. Für betriebliche Aussagen fehlen gemessene Zeiten und ein Vergleich mit historischen Schichten.

## Frühere Referenz · Werk 07

**V4 · Werkswoche und Einzelbatch.** Die [Grundvorlage](../../apps/web/src/app/lean-or-leave/site-builder/example.ts) lässt sich lokal bearbeiten und als JSON sichern. Die [Wochenvorlage](../../apps/web/src/app/lean-or-leave/site-builder/week-routes.ts) ergänzt das Werk um weitere Abholplätze und Fertigungswege. Alle Maße, Bestände, Zeiten und Personen sind illustrative Testwerte. Die [bestehenden Spielwerte](../../apps/web/src/app/lean-or-leave/parameters.ts) bleiben unverändert.

## Produktionswege der Werkswoche

Unter `/lean-or-leave/site-builder#werkwoche` „Werk 07 · Referenzwoche V4“ wählen. Alternativ lässt sich der aktuell bearbeitete Entwurf prüfen. Die Wochenvorlage überschreibt keine Eingaben. Wer in einer älteren Fassung nur einen ausführbaren Weg findet, kann die Lieferpaare und die Materialflüsse unter „Prozesse“ mit den folgenden vier Wegen vergleichen.

| Produkt     | Mischer und Abholplatz | Abfüllung im Rezept oder Materialstamm   | Nach Freezer und Auftaufläche |
| ----------- | ---------------------- | ---------------------------------------- | ----------------------------- |
| Comet · H1  | M3 → AB1               | 500 kg in fünf einzelnen Fässern         | F1 → T1 → S1                  |
| Comet · H1  | M2 → AB2               | 350 kg in fünf Fässern auf drei Paletten | F1 → T1 → S1                  |
| Comet · H1  | M2 → AB2               | 350 kg in fünf Fässern auf drei Paletten | F2 → T2 → S2                  |
| Boreal · H2 | M2 → AB3               | 350 kg in zwei Kisten mit Gussformen     | F2 → T2 → S2                  |

Für Comet fehlt die Lieferfreigabe von M3 nach F2. Für Boreal ist die Kombination M3 → F2 zwar zugelassen, aber in der Wochenvorlage fehlt der passende H2-Abholweg ab M3. Ein Lieferpaar allein genügt also nicht. Jeder der vier Wege nutzt sowohl das gemeinsame Labor als auch die Kühl- und Auftauflächen.

### Rechenprobe für eine Charge

Unter „Aufträge“ nur eine früh freigegebene Charge Comet auf M2 → F2 → T2 → S2 einplanen. Den Liefertermin auf das Ende der Woche setzen. Die folgenden Werte prüfen die nominale Menge bei einer nutzbaren Breite von einem Meter.

1. **Abfüllen.** Von 350 kg gehen je 80 kg in vier Fässer und 30 kg in das fünfte. Je zwei Fässer passen auf eine Palette. Benötigt werden drei Stellplätze.
2. **Film herstellen.** Eine Rolle Oberfilm und eine Rolle Unterfilm benötigen je 40 kg. Vier vollständige Paare verbrauchen 320 kg. Die übrigen 30 kg reichen für kein weiteres Paar.
3. **Imprägnieren.** Ein Paar aus zwei Filmen à 1.000 m ergibt mit Fasern 1.000 m Prepreg. Die beiden Filme bilden die Ober- und Unterseite derselben Bahn. Pro Paar entstehen zwei Mutterrollen zu je 500 m.
4. **Schneiden und freigeben.** Acht freigegebene Schneidaufträge ergeben bei 500 m Länge und 1 m nutzbarer Gesamtbreite je Auftrag **4.000 m²**. Offene Prüfergebnisse zum Wochenende zählen noch nicht zur Gutfläche.

Die nutzbare Breite ist die Summe der verkaufsfähigen Bandbreiten. Einzelfehler, Randbeschnitt und definitive Bandmaße sind spätere Detailprüfungen. Mit denselben Annahmen ergeben 500 kg Comet sechs vollständige Paare und 20 kg Rest. Bei Boreal benötigt ein Paar 96 kg. M2 liefert dann drei vollständige Paare und 62 kg Rest.

### Eine gemeinsame Ressource prüfen

Zwei frühe Aufträge auf M2 und M3 einplanen. In „Werk live“ dieselbe Abholfahrt am Anfang und Ende betrachten. Unter „Losverfolgung“ ein Warteereignis auswählen. „Im Werk anzeigen“ öffnet den Zeitpunkt auf der Karte. Dort prüfen, welche andere Fahrt oder Belegung zur selben Zeit vorliegt. „Verbesserung simulieren“ führt zur Gegenprobe. Für die Gegenprobe bei unverändertem Plan nur die Fahrzeuganzahl ändern. Eine frühere Einlagerung verbessert die Wochenmenge nur dann, wenn dadurch bis zur Wochengrenze mehr Gutfläche freigegeben wird.

Die Frühschicht hat in der Vorlage eine Qualifikationslücke an M3. Ein belegter Abholplatz und fehlendes Personal sind unterschiedliche Ursachen. Prüfen, ob ein zusätzliches qualifiziertes Teammitglied die erste Abholung vorzieht, bevor eine größere Abholfläche als Lösung angenommen wird.

## Wochenendversuch

Als Zeitraum gilt Montag 06:00 Uhr bis zum folgenden Montag 06:00 Uhr. Alle Läufe beginnen ohne laufende Fertigungslose. Für die Gegenproben ändern sich weder Aufträge noch Rezepturen oder Startbestände. Die drei zusätzlichen Schichten liegen zwischen Samstag 22:00 Uhr und Sonntag 22:00 Uhr.

In der [Ausgangsplanung](../../apps/web/src/app/lean-or-leave/site-builder/week-defaults.ts) sind zehn Aufträge mit je zwei Chargen vorgesehen. Ein Fahrzeug hat vier Plätze und benötigt 15 Minuten für die Rückfahrt. Von den drei physischen Laborplätzen ist zunächst einer im Einsatz. Nachgelagerte Prüfungen dauern in der Vorlage 15 Minuten. Die Kampagnengröße am Mischer beträgt zwei Chargen.

**Gegenprobe für den Produktionsplan.** Vor Berücksichtigung von Wartezeiten und des Wochenendes ergibt sich bei 1 m nutzbarer Breite eine nominale Auftragsmenge von **90.000 m²**. Acht Comet-Chargen auf M3 ergeben 8 × 6.000 m². Auf M2 kommen sechs Comet-Chargen mit je 4.000 m² und sechs Boreal-Chargen mit je 3.000 m² dazu. Wie viel davon in der Woche rechtzeitig freigegeben wird, zeigt der jeweilige Versuch.

### Modellwerte der unveränderten Wochenvorlage

| Variante                           | Produktion                              | Labor       | Logistik    | Freigegeben | Aufträge pünktlich |
| ---------------------------------- | --------------------------------------- | ----------- | ----------- | ----------: | -----------------: |
| A · Ausgangslage                   | Nur Mischer im Pausenfenster eingeplant | Pause       | Pause       |   32.000 m² |           1 von 10 |
| B · Produktion 24/7                | Durchgehend                             | Pause       | Pause       |   32.000 m² |           1 von 10 |
| B und Labor                        | Durchgehend                             | Durchgehend | Pause       |   42.000 m² |           1 von 10 |
| B und Logistik                     | Durchgehend                             | Pause       | Durchgehend |   32.000 m² |           1 von 10 |
| C · Alle modellierten Dienste 24/7 | Durchgehend                             | Durchgehend | Durchgehend |   42.000 m² |           1 von 10 |

**Woher kommen die zusätzlichen 10.000 m²?** Variante B lässt das erste Oberfilmrezept des Loses A04-1 am Samstag um 23:40 Uhr enden. In „Losverfolgung“ zeigt das Warteereignis, dass die Prüfung erst am Sonntag ab 22:00 Uhr möglich ist. Bis zum Wochenabschluss erhält diese Charge keine Freigabe für fertige Slit Tapes. Mit geöffnetem Labor in C ist die erste Teilmenge am Sonntag um 08:19 Uhr freigegeben. A04-1 liefert 4.000 m², A05-2 weitere 6.000 m². Die beiden Kontrollläufe trennen die Wirkung des Labordienstes von der Logistik. Die Zahl der pünktlichen Aufträge bleibt dabei gleich.

### Einzelne Änderungen gegenüber A

| Nur diese Annahme ändern                       | Freigegeben | Aufträge pünktlich |
| ---------------------------------------------- | ----------: | -----------------: |
| Zweites Fahrzeug                               |   32.000 m² |           1 von 10 |
| Passende Lose bei der Flächenvergabe vorziehen |   41.500 m² |           5 von 10 |
| 16 statt 8 Auftauplätze                        |   64.000 m² |           5 von 10 |
| Alle Harzlose in Kisten zu 250 kg netto        |   64.000 m² |           5 von 10 |

**Wie viele Auftauplätze braucht die Beispielwoche?** Im Versuch mit 5 bis 24 Plätzen erreicht die unveränderte Auftragsfolge bei 15, 16 und 17 Plätzen jeweils 64.000 m². Bei 18 Plätzen sinkt die freigegebene Fläche auf 62.500 m². Die veränderte Belegung verschiebt die Reihenfolge der Arbeiten. Bis zum Stichtag fehlen 2.000 m² aus A07-2, dafür liefert A08-1 bereits 500 m². Das Ergebnis gilt für den gewählten Produktionsplan mit sofortiger Auslagerung, sobald Platz frei wird. Eine größere Fläche mit gezielt begrenzter Auslagerung wäre eine eigene Gegenprobe.

Der Flächenversuch hat einen Zielkonflikt. Im Standard erhält A01-1 am Dienstag um 15:40 Uhr fünf Plätze zum Auftauen. Dürfen kleinere Lose vorbeiziehen, bekommt es diese erst am Samstag um 12:30 Uhr. Die Wochenmenge steigt, während A01-1 selbst bis zum Stichtag nur 500 statt 6.000 m² beiträgt. Vor einer Empfehlung deshalb die Lieferprioritäten prüfen.

Die gleiche Gutfläche bei größeren Lagerflächen und geänderter Verpackung bedeutet keine wirtschaftliche Gleichwertigkeit. Für Kisten gelten in dieser Gegenprobe weiter dieselben Abfüll- und Auftauzeiten. Den Aufwand für Gießen, Stapeln und Entformen, unterschiedliche Auftauzeiten, Kosten und Sicherheitsanforderungen separat im Werk prüfen.

Diese Woche ist keine Hochrechnung auf ein Jahr. Nach dem Wiederanlauf am Sonntag um 22 Uhr erfasst sie nur acht weitere Stunden. Für die Bewertung eines dauerhaften Rückstaus brauchen wir aufeinanderfolgende Wochen mit übernommenen Beständen.

## Einzelbatch aus Vorschau 3

Die folgenden Rechenproben gelten für den Modus „Einzelbatch“ mit einem freien Fahrzeug, separat bereitgestelltem Weitertransport und verfügbarer Besetzung. Die Zeiten dürfen deshalb von denen einer Werkswoche abweichen.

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

**Produkte und Personal** · Comet mit H1 und Boreal mit H2 haben getrennte Stücklisten und Freigaben. Der Ablauf von Comet erlaubt für Ober- und Unterfilm M3 → F1. Bei Boreal darf M3 F2 beliefern. Die Harzmengen dienen als Rechenbeispiel mit vollständiger Massenausbeute. Bei den Linien zählt die Stückliste je Arbeitsgang. Die Wochenrechnung verfolgt das Harz bis zum fertigen Band. Für externe Zukaufteile fehlt noch eine eigene Verbrauchs- und Lieferbilanz. In jeder Schicht sind 24 synthetische Personen erfasst. Eine gezielte Lücke betrifft F06 und M3.

## Vier Prüfungen im Editor

| Versuch         | Eingabe                                                                                                                                                                                  | Prüfergebnis                                                                                                                                                                                                                               |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Stellfläche     | Auf der Karte AB1 bei M3 öffnen und den ganzen Batch ansetzen. In „Materialien“ anschließend bei Harz H1 die Menge pro Fass von 100 auf 125 kg ändern. In AB1 den Batch erneut ansetzen. | Bei 500 kg brauchen wir erst fünf, danach vier Fässer. Zunächst fehlt ein Platz. Im zweiten Fall reichen die vier freien Plätze aus. Die Rechnung geht von voller Nutzmenge und einem Platz je Fass aus. Die Änderung bucht keinen Zugang. |
| Wechsel         | In „Anlagen“ für M3 zwei und drei Personen vergleichen.                                                                                                                                  | H1 → H2 benötigt mit zwei Personen 20 min Rüsten und 40 min Reinigen. Bei drei Personen stehen 15 und 30 min in der Matrix. Für H2 → H1 fehlt der Dreipersonenwert. Die App schätzt ihn nicht.                                             |
| Maschinenrezept | M1 für Comet wählen und ein Rezept anlegen. Den Anteil von Basisharz A ändern. Dann M3 ansehen.                                                                                          | Bei M1 werden beim Anlegen 202,5 kg aus dem Grundrezept übernommen. M3 bleibt bei 405 kg. Ein eigenes Rezept gilt je Anlage, Produkt und Arbeitsgang.                                                                                      |
| Probe           | Unter „Prozesse“ in Comet „Harz H1 mischen“ und dann „Probe“ wählen. Zuerst nur den Meldeweg wechseln. Dann die Meldezeit von 20 auf 0 min setzen.                                       | Der Kanal allein ändert nichts. Die Zeit bis zum Befund fällt mit der kürzeren Meldezeit von 70 auf 65 min. Die Probe braucht weiterhin 15 min für den Transport. Ein Effekt auf die Produktion ist damit noch nicht belegt.               |

Der Anlieferplatz AN1 hat einen belegten und drei freie Plätze. Der Kanbanplatz von T1 ist im Beispiel den Fasern A zugewiesen. Ein Gebinde ist sein Meldebestand. Im Wochenplan löst der Meldebestand erst nach Aktivierung der Nachschubregel eine Fahrt aus. Materialplätze haben eine eigene Grundfläche. Beim Verschieben einer einzelnen Maschine bleiben sie vor Ort, ihre Zuordnung bleibt bestehen.

Die 16 Materialien der Vorlage umfassen alle Positionen der beiden Stücklisten und die fertigen Slit Tapes. Für Harz H1 und H2 sind 18 h Auftauen, 0 h zusätzliches Aufwärmen und 100 h zulässige Zeit bei Raumtemperatur eingetragen. Beide Vorbereitungszeiten lassen sich unabhängig ändern. Die Werte sind reine Modellparameter. Die Gefahrmerkmale sind im Beispiel leer. Daraus lässt sich keine Aussage zur tatsächlichen Gefährdung ableiten.

## Annahmen für die nächsten Ausbaustufen

Die folgenden Prüffälle beschreiben das fachliche Zielbild über den Umfang der Werkswoche hinaus. In den Produktbeispielen steht Produkt A für Comet und Produkt B für Boreal.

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

## Spätere Vertiefung des Wochenendversuchs

Für eine spätere Studie die drei Wochenkalender um einen eigenen Dienst für Instandhaltung ergänzen. Hierfür auch den Startbestand unterscheiden. Während V4 ohne laufende Lose startet, enthält die folgende Studie bewusst vorproduziertes Material. Alle Studienvarianten starten Montag 06 Uhr mit demselben Bestand, denselben Aufträgen und paarweise identischen Zufallseingaben. Bis zum folgenden Montag 14 Uhr rechnen. Den 7-Tage-Vergleich bis Montag 06 Uhr und die folgenden 8 h getrennt ausweisen.

**Beispielaufträge.** Für A mit H1 sind 20 Mutterrollen bis Donnerstag 14 Uhr und 10 weitere bis Montag 06 Uhr fällig. Für B mit H2 sind 30 Rollen bis Montag 06 Uhr fällig. Für die Vergleichbarkeit gelten hier zunächst dieselben Abmessungen wie für A. Das Beispiel startet je Produkt mit einem freigegebenen gefrorenen Los aus M1 oder M2, einem freigegebenen Filmpaar und einer Mutterrolle. Die übrigen Materialien stehen im Referenzlauf ausreichend zur Verfügung. Beim Versuch zu Lieferproblemen reduzieren wir gezielt einen Bestand. Ist die Nachfrage bereits vor dem Wochenende gedeckt, bleibt das ein gültiges Ergebnis. Ein zusätzlicher Versuch mit höherer Nachfrage bekommt eine eigene Ausgangslage.

**Betriebsregeln zum Start.** Für Mischen und Film getrennte Personalgruppen, für Tape und Slitter eine gemeinsame. Springer decken Pausen nach Qualifikation ab. Für die Besetzungsprobe je Schicht 6 Personen am Mischen, 4 an Film, 14 für Tape, Slitter und Umspulen. Für die spätere Zeitstudie kommen Springer dazu. Eine gemeinsame Instandhaltung und ein Stapler. Früh-, Spät- und Nachtschicht arbeiten mit 100 %, 94 % und 87 % der Nennleistung der Linien. Zum geplanten Stopp unterbrechen die betroffenen Anlagen im Beispiel den Auftrag mit Restzeit. Der tatsächliche Umgang mit laufenden Rollen ist offen.

**Weitere isolierte Gegenproben.** Zuerst 8 gegenüber 16 Mutterrollen je Kampagne an T1. Pro Rollenwechsel 16 min Reinigung, beim Harzwechsel stattdessen 85 min, bei verpasster externer Vorbereitung zusätzlich 30 min. Danach separat Besetzung, zulässigen WIP oder Lagerfläche verändern. Jeweils nur einen Hebel ändern, den neuen Engpass beschreiben und mit einer Gegenprobe prüfen.

**Auswertung.** Gutfläche entspricht der Summe verkaufsfähiger Bandbreite in Metern mal freigegebener Länge je Abschnitt. Termintreue ist der Anteil pünktlich und vollständig gelieferter fälliger Aufträge. Gutfläche je bezahlter Stunde bezieht alle beteiligten Dienste ein. Bei leerem Nenner bleibt der Wert offen. Zusätzlich je Stufe Wartezeit nach Ursache, Spitzenbestand, Überalterung, Fehler je 1.000 geprüfte Meter und Nacharbeit ausweisen. Fehler nach Entstehungs- und Entdeckungsort getrennt auswerten.
