# V22 · Modulare Prozessmodelle

[Northstar](NORTHSTAR.md) · [Roadmap](ROADMAP.md#v22--menschen-und-prozesse) · [Technische Grenzen](ARCHITEKTUR.md#prozessmodelle-in-v7)

**Konzept zur gemeinsamen Ausarbeitung, 31. Dezember 2026.** Eine Fachkraft beschreibt einen Ablauf oder zeichnet ihn. Der Assistent setzt dieselben Bausteine zusammen, die in der Bibliothek zur Verfügung stehen. Die Fachkraft kann jeden Vorschlag prüfen, von Hand korrigieren, testen und verwerfen. Ein bestätigter Ablauf bleibt ohne Chat verständlich und bearbeitbar.

## Eine Übergabe als erster Test

Ein Material kann bereits am Ziel stehen, während eine Prüfung läuft. Ein anderes Werk kann die Prüfung vor dem Transport verlangen. Welche Reihenfolge gilt, bestimmt der gezeichnete Ablauf. Entscheidend sind drei getrennte Fragen.

- Wo befindet sich das Material und welchen Platz belegt es?
- Was ist über seine Verwendbarkeit bekannt, wer hat das entschieden und für welches Los gilt die Entscheidung?
- Wer darf die nächste Tätigkeit mit welchen Ressourcen beginnen?

**V22.0 setzt die Verknüpfung der Eingänge um.** In „Processes → Component library → Material & testing“ legt „Material gate“ ein Ereignis mit genau einem Materialeingang an. Alle zusätzlich angeschlossenen Informations- und Ablaufwege müssen eintreffen. Das Ereignis verbraucht selbst kein Material. Es prüft, welche Wege tatsächlich ausgeführt wurden. Eine fachliche Entscheidung muss vorher modelliert sein. Wer ausschließlich bei positivem Prüfergebnis fortfahren will, verbindet den positiven Ausgang mit dem Ereignis. Ein unbedingtes Signal „Prüfung beendet“ wäre dafür ungeeignet.

| Gewünschtes Verhalten                        | Modellierung                                                | Gegenprobe                                                                                                |
| -------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Arbeit kann parallel beginnen                | Split oder mehrere ausgehende Wege, dann eigene Tätigkeiten | Bei knapper Besetzung dürfen sich die Tätigkeiten gegenseitig verzögern.                                  |
| Nach alternativen Wegen fortsetzen           | Join wartet auf die aktiven Wege                            | Ein übersprungener Weg verhindert das Fortsetzen nicht.                                                   |
| Material und Bestätigung sind beide zwingend | Material gate mit Materialfluss und Bestätigung             | Eine ausgelassene Bestätigung überspringt das Ereignis. Der Materialweg kann trotzdem abgeschlossen sein. |
| Bei negativer Entscheidung anders verfahren  | Eigener Ausgang der Entscheidung, z. B. Nacharbeit          | Die negative Entscheidung darf das Material nicht über einen zweiten Weg freigeben.                       |

**Beispiel für einen Auftrag an den Assistenten**

> Bereitstellung und Dokumentenprüfung dürfen parallel starten. Die Übergabe benötigt die Ware und eine positive Bestätigung. Bei fehlender Bestätigung darf sie nicht beginnen. Zeige mir den Entwurf und markiere fehlende Angaben.

Die gleiche Regel kann vor einer Anlagenbeschickung oder beim Versand gelten. Im [automatisierten Vergleich](../../apps/web/src/app/lean-or-leave/site-builder/modular-handover.test.ts) arbeiten zwei verschiedene Rollen. Bei 10 und 25 Minuten beginnt die Übergabe in Minute 25. Werden die Zeitwerte vertauscht, bleibt der Start gleich. Bei Ablehnung entfällt die Übergabe. Das sind Testwerte.

## V22.1 · Vom Werkstor zur Entladerampe

**Eine Vorlage, drei Ankünfte.** In „Processes → New product → Blank canvas“ ein Modell anlegen. Unter „Component library → Shared processes“ das Beispiel „Truck arrivals“ einsetzen. Es legt die gemeinsame Vorlage „Gate to dock“ und drei verknüpfte Verwendungen an. Alle Zeiten und Zuordnungen sind hypothetisch.

| Minute | Ablauf bei bestätigten Papieren                                                             | Gegenprobe                                                                                                     |
| ------ | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| 0      | Lkw 1 belegt die Anmeldung mit einer Lagerkraft für drei Minuten.                           | Bei fehlenden Unterlagen klärt der Einkauf zwölf Minuten lang nach. Die Anmeldung ist ab Minute 3 wieder frei. |
| 2      | Lkw 2 wartet eine Minute an der Anmeldung.                                                  | Bei einer Ablehnung endet sein Besuch ohne Rampenbelegung.                                                     |
| 3      | Lkw 1 erhält den Aufruf für Rampe A. Aufruf und Andocken dauern zusammen 10 bis 18 Minuten. | Bei Rückfrage zu Lkw 1 kann Lkw 2 zuerst an A kommen.                                                          |
| 6      | Lkw 2 wartet auf A. Lkw 3 meldet sich an.                                                   | Eine Verzögerung an A sperrt die Anmeldung nicht.                                                              |
| 9      | Lkw 3 nutzt Rampe B für Trockenware.                                                        | Ohne die Alternative B wartet er ebenfalls auf A.                                                              |

Die drei Eingänge liegen außerhalb der Vorlage. Der Bearbeiter kann sie durch andere auslösende Ereignisse ersetzen. Die erste Version der Vorlage endete nach dem Andocken. Für den erweiterten Ablauf „Truck arrivals“ in ein neues leeres Modell einsetzen. Bereits gespeicherte Vorlagen und deren Verwendungen bleiben erhalten.

## V22.2 · Bis zum Ende der Entladung

„Processes → New product → Blank canvas → Component library → Shared processes → Truck arrivals“ fügt drei Verwendungen derselben Vorlage ein. Die beiden ersten Lkw bringen Flüssigware und dürfen im Beispiel ausschließlich an A. Das dritte Fahrzeug bringt verschlossene Trockenware. Es bevorzugt A und darf auf B ausweichen. Diese Zuordnung legt die Fachkraft fest. Automatische Ableitungen aus Material- und Gebindedaten sind noch offen.

| Schritt                     | Belegung und Entscheidung                                                                                                                                                      |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Aufruf und Andocken         | Die erste passende freie Rampe wird reserviert. Noch während des Andockens von Lkw 1 kann Lkw 3 an B beginnen.                                                                 |
| Meldung an die Warenannahme | Nach 10 bis 18 Minuten ist das Fahrzeug angedockt. Die Rampe bleibt belegt.                                                                                                    |
| Plombe und Ladung prüfen    | Eine Lagerkraft prüft vier Minuten. „Discrepancy“ bindet anschließend für zwölf Minuten die Qualitätssicherung. Bei „Refuse load“ endet der Besuch über „Unloading cancelled“. |
| Entladen                    | Alle drei Lkw teilen einen Stapler. Erst wenn auch eine Lagerkraft verfügbar ist, startet die Entladung. Sie dauert 16 bis 24 Minuten.                                         |
| Entladeende                 | Rampe, Stapler und Lagerkraft sind wieder verfügbar. Nur dieser Pfad meldet „Unloading complete“.                                                                              |

**Gegenprobe mit festen Zeiten.** In der gemeinsamen Vorlage die Untergrenzen für Andocken und Entladen auf die Obergrenzen von 18 und 24 Minuten setzen. Bei positiven Antworten beginnt Lkw 1 in Minute 3 an A und entlädt von Minute 25 bis 49. Lkw 3 hält B ab Minute 9 und wartet dort von Minute 31 bis 49 auf den Stapler. In Minute 49 fährt Lkw 2 an A, während Lkw 3 den Stapler erhält. Bei variablen Zeiten verschieben sich diese Zeitpunkte.

**Eigene Abläufe.** An einer Tätigkeit unter „Reserve resource“ eine Ressource wählen. Mit „Add alternative“ weitere zulässige Ressourcen in Wunschreihenfolge eintragen. Unter „Release resource after“ die letzte Tätigkeit oder ein nachgelagertes Ereignis wählen. „This step“ gibt die Ressource sofort am Schrittende frei. Bei einem verknüpften Modul gehört der Freigabeschritt zur gemeinsamen Definition. Die Alternativen können als lokaler Parameter angeboten werden. Im Beispiel für Lkw 3 unter „Linked process settings“ die Alternative B entfernen oder im Assistenten „Try the preferred resource only“ wählen. Vor der Übernahme den Entwurf testen. Jetzt wartet auch das dritte Fahrzeug auf A.

**Wiedergabe.** Unter „Test this process → Schedule outlook → Resource reservations“ die Zeit bewegen. Der Verlauf zeigt die tatsächlich gewählte Ressource, eine Ausweichentscheidung, die bisherige Dauer und den Freigabegrund. Eine spätere Ablehnung ist vorher nicht erkennbar. Für das Beispiel sind Rampen und Stapler lokale Prozessressourcen. Wer einen Standort auf der Karte sehen möchte, weist einen geeigneten vorhandenen Werksort zu. Die Entlademeldung erzeugt noch keinen Bestand und keine Qualitätsfreigabe.

### Selbst prüfen

1. „Test this process“ öffnen. In „Schedule outlook“ auf Minute 10 gehen. Lkw 1 und 3 sind an verschiedenen Rampen, Lkw 2 wartet. Unter „Scenario inputs“ für den ersten Lkw „Clarification needed“ und für den zweiten „Reject“ auswählen. Die Klärung bindet eine andere Abteilung. Erst nach erfolgter Prüfung ist das jeweilige Ergebnis in der Wiedergabe bekannt.
2. In einer Gruppe „Linked process settings“ öffnen. Unter „This use only“ die Prüfdauer oder die Rampe ändern und erneut testen. „Reset to shared defaults“ entfernt die lokalen Werte. Um die Belegung auf der Werkskarte zu sehen, der Tätigkeit einen vorhandenen Werksort zuweisen. Ein Besuch endet am Modulausgang und erzeugt kein Flottenfahrzeug.
3. Über „Edit shared process → Module interface“ die Parameter, Besuchsart und benannten Eingänge und Ausgänge festlegen. „Apply to all“ zeigt die Reichweite der gemeinsamen Änderung. Im Modell über „Connect source“ bzw. „Connect destination“ die äußeren Schritte anschließen. Eine belegte Schnittstelle lässt sich erst nach dem Lösen der betreffenden Verbindung entfernen.
4. Im Assistenten beispielsweise „Ändere nur für den zweiten Lkw die Dokumentenprüfung auf sieben Minuten“ vorschlagen lassen. Den Wert in der Vorschau korrigieren, „Test draft“ verwenden und den Entwurf übernehmen oder ablehnen. Der lokale Demovorschlag arbeitet ohne externen Modellaufruf. Die gemeinsame Vorlage wird im gemeinsamen Editor geändert.
5. Für die Werkswoche pro unabhängigem Besuch einen eigenen Auftrag anlegen, die jeweilige Gruppe und deren erfolgreichen Ausgang auswählen. Der Freigabezeitpunkt des Auftrags ersetzt hier den äußeren Ankunftsversatz. So bleibt eine Ablehnung auf diesen Auftrag begrenzt.

### Plan, Prognose und tatsächliche Ausführung

Der Einzelversuch setzt den ursprünglichen Plan aus den Mittelpunkten der Zeitspannen, den wahrscheinlichsten Ergebnissen und den verfügbaren Kapazitäten zusammen. In „Step times“ stehen Beginn und Ende je Schritt nebeneinander. Die laufende Prognose berücksichtigt nur bis zur gewählten Minute bekannte Ereignisse. Dauert das Andocken länger als erwartet, verschiebt sich der erwartete Aufruf des nächsten Lkw an derselben Rampe. Ein früheres Ende kann Zeit zurückgewinnen. Die Prognose ändert weder Aufträge noch Reservierungen. Bei begrenzten Wiederholungen und benutzerdefinierten Datenfunktionen ist das Ereignisprotokoll maßgeblich.

Für die spätere Werksplanung sollen sich erwartete Laufzeiten aus Restmenge, aktueller Geschwindigkeit, Wechseln und tatsächlich gewählten Pausen ergeben. Eine Terminverschiebung allein löst keine Umplanung aus. Ein Vorschlag muss gegen die bereits ausgelösten Vorbereitungen geprüft werden. Dazu gehören Materialverfügbarkeit, Prüfstatus, Aufwärmen, Abkühlen und Reinigung. Ein sinnvoller Vergleich misst neben der Termintreue auch die Zahl geänderter Aufträge und bereits geleistete, dann verlorene Vorbereitung.

## V22.3 · Lose und Gebinde

Unter „Processes → New product → Blank canvas → Component library → Shared processes“ das Beispiel „Truck arrivals“ neu einsetzen. Es legt drei bearbeitbare Beispielmaterialien an oder verwendet passende vorhandene Beispiele erneut. Bestehende Abläufe werden nicht nachträglich geändert.

| Besuch | Material und Los          | Gebinde und Ladungsträger      | Tatsächlich geprüft                                        |
| ------ | ------------------------- | ------------------------------ | ---------------------------------------------------------- |
| Lkw 1  | Flüssigharz R-101         | IBC-01 und IBC-02              | 2.000 von 2.000 kg                                         |
| Lkw 1  | Additiv A-201             | DRUM-01 und DRUM-02 auf EUR-01 | 390 von 400 kg. Erstes Fass beschädigt, zweites mit 190 kg |
| Lkw 2  | Flüssigharz R-102         | IBC-03                         | 1.000 von 1.000 kg                                         |
| Lkw 3  | Trockener Füllstoff F-301 | Vier Säcke auf EUR-02          | 100 von 100 kg                                             |

Die Werte sind hypothetisch. Die 390 kg schließen das beschädigte Fass ein. Die Zahl beschreibt die eingetroffene Menge. Eine Freigabe zur Verwendung ist damit nicht verbunden.

**Selbst prüfen.** „Test this process → Schedule outlook → Cargo checks“ öffnen und die Wiedergabe durch die Entladung bewegen. Bei der Gegenprobe mit 18 und 24 Minuten aus V22.2 werden die vier Gebinde des ersten Lkw in Minute 31, 37, 43 und 49 geprüft. Die Prognose kann sich mit dem beobachteten Tempo ändern. Erst in Minute 43 ist der Schaden, erst in Minute 49 die Fehlmenge bekannt. Bei „Refuse load“ in der Ladungsprüfung von Lkw 1 verbleiben fünf Gebinde der anderen beiden Lkw.

**Einen Fehler korrigieren.** Die erste Gruppe „Gate to dock“ öffnen und unter „Linked process settings → Unload shipment → Cargo manifest“ DRUM-02 bearbeiten. 200 kg eintragen, „Save unit“ wählen und den Versuch erneut starten. Dasselbe im Assistenten über „Correct a short delivery“ als Entwurf prüfen. Erwartet sind danach 400 von 400 kg und genau ein offener Schaden. Die Änderung betrifft ausschließlich diese Verwendung. Bei einem fehlenden Gebinde als Ist-Menge 0 eintragen. Ein leeres Mengenfeld übernimmt den Sollwert.

**Eigene Abläufe.** An einer zeitbehafteten Tätigkeit lässt sich eine „Cargo manifest“ mit bis zu 64 Gebinden in Bearbeitungsreihenfolge hinterlegen. Material, Einheit und Nenninhalt stammen aus „Materials“. Ein Ladungsträger kann mehrere gleichartige Behälter entsprechend der eingestellten Kapazität tragen. Für die Ladeliste eine eigene Tätigkeit ohne zusätzliches Einzelmaterial oder andere Prüflogik wählen. Eine nachgeschaltete Entscheidung „All cargo units matched“ folgt nur bei vollständig übereinstimmenden Gebinden dem Ja-Weg. Im Beispiel meldet der Nein-Weg die Abweichungen an die Qualitätssicherung. Die Entladung endet auf beiden Wegen.

**Stand von V22.3.** Die Tätigkeit bindet den Stapler und die Lagerkraft durchgehend für die gewählte Gesamtdauer. Die einzelnen Kontrollen teilen diese Zeit gleichmäßig. Ältere gespeicherte Modelle behalten ihren bisherigen Umfang.

## V22.4 · Einlagerung und Qualitätsprüfung

**Die Rampe wird frei, die Ware bleibt gesperrt.** In „Processes → New product → Blank canvas → Shared processes → Truck arrivals“ ein neues Beispiel einsetzen. Jede der drei Verwendungen hat ihre eigene Ladeliste. „Unloading complete“ beendet den Besuch. Ab diesem Zeitpunkt können Lagerteam und Labor parallel arbeiten. „Receipt recorded“ meldet den Abschluss beider Tätigkeiten. Eine abgeschlossene Lieferung kann weiterhin gesperrte Ware enthalten.

**Selbst prüfen.** Unter „Test this process → Schedule outlook → Storage & quality“ unter „Cycle history“ das Ende der letzten Einlagerungsfahrt ablesen und den Regler auf diese Minute stellen. Bei der Standardbesetzung sind alle fünf Plätze belegt. Ein IBC braucht einen Platz, die beiden Fässer teilen sich eine Palette und die vier Säcke eine weitere. Mindestens eine Prüfung läuft noch. Mit der Ende-Taste zum Abschluss wechseln.

| Beobachtung               | Letzte Einlagerung | Nach den Laborergebnissen |
| ------------------------- | -----------------: | ------------------------: |
| Eingelagerte Gebinde      |                  9 |                         9 |
| Belegte Plätze            |            5 von 5 |                   5 von 5 |
| Physisch eingelagert      |           3.490 kg |                  3.490 kg |
| Entnehmbar                |               0 kg |                  3.100 kg |
| Ausstehendes Ergebnis     |           3.490 kg |                      0 kg |
| Gesperrt nach der Prüfung |               0 kg |                    390 kg |

Die 3.100 kg setzen sich aus 3.000 kg Harz und 100 kg Füllstoff zusammen. Bei den beiden Fässern bleiben wegen Schaden und Mengenabweichung 390 kg Additiv gesperrt. Das Ergebnis gilt für die tatsächlich angetroffene Ladung. Ein fehlendes Gebinde belegt keinen Platz. „Scenario inputs → Truck 1 · Inspect incoming material → Rejected“ sperrt auch die beiden IBC des ersten Lkw. Seine Rampe wird trotzdem direkt nach der Entladung frei.

**Eigene Abläufe.** Eine Tätigkeit mit Ladeliste mit weiteren Tätigkeiten verbinden. Unter „Stock action“ die Aktion und unter „Source manifest“ die vorgelagerte Ladeliste wählen. So bleiben gleich benannte Lose unterschiedlicher Ankünfte getrennt.

- **Put away cargo** reserviert gleichzeitig einen geeigneten Platz je Ladungsträger, die benötigte Lagerkraft und das gewählte Gerät. Die physische Einlagerung erfolgt mit Ende der Tätigkeit. Als Ziel stehen Lagerorte der Karte und lokale Kapazitäten zur Verfügung. Am Kartenort gelten die dort hinterlegten Bedingungen und die Abmessungen. Die lokale Ressource bildet reine Kapazität ab.
- **Check quality** setzt den Status beim tatsächlichen Arbeitsbeginn auf „Testing“. Das Laborergebnis gilt je Ladeliste. Ein beschädigtes, fehlendes oder abweichendes Gebinde verhindert die Freigabe seines Trägers. Ein vorzeitig positives Ergebnis erlaubt keine Entnahme vom noch fahrenden Stapler.
- **Issue released stock** wartet auf eingelagerten, freigegebenen Bestand. Die Auswahl kann auf ein Material der Ladeliste begrenzt werden. Beim Start sind die gewählten Träger für die Ausgabe reserviert. Erst am Ende werden die Plätze frei.
- **Remove blocked stock** lagert gesperrte Träger ausdrücklich aus. Ein negatives Prüfergebnis allein verändert weder die physische Menge noch die Belegung.

**Parameter und Assistenz.** Das Beispiel aus V22.4 verwendet fünf lokale Plätze, einen zweiten Stapler, acht Minuten für die gemeinsame Einlagerung je Lkw und 90 Minuten für die Laborprüfung. Seit V22.5 arbeiten neu eingefügte Beispiele mit vier Minuten je Ladungsträger. Das sind veränderbare Annahmen. Im ersten Besuch unter „Linked process settings → Inspect incoming material“ 120 Minuten einsetzen oder denselben Wert in der Vorschau des Assistenten prüfen. In „Cycle history“ den Start der ersten Einlagerungsfahrt von Lkw 1 ablesen. 105 Minuten später liegen beide IBC in beiden Varianten im Lager. Nur die kürzere Variante gibt sie bereits frei. „Reset to shared defaults“ entfernt eine lokale Änderung.

**Werkswoche.** Eine Verwendung je eigenständigem Lieferauftrag wählen, „Receipt recorded“ als Abschluss verwenden. Aufträge teilen die Kapazitäten. Der Ablauf führt identifizierte Ladungsträger in seinem Durchlauf. Das bestehende Bestandskonto für Einkauf und automatische Rezeptversorgung bleibt getrennt. Eine gemeinsame Buchung auf demselben Lagerort wird in der Wochenzuordnung verhindert.

## V22.5 · Einzelne Fahrten und wiederholte Tätigkeiten

**Beispiel mit Platzmangel.** „Processes → New product → Blank canvas → Shared processes → One-slot receiving“ einsetzen und „Test this process“ öffnen. Ein Lkw bringt sechs Fässer zu je 200 kg auf drei Paletten. Ein Stapler teilt sich Entladung, Einlagerung, Leerpaletten und Auslagerung. In „Schedule outlook“ die Bereiche „Cycle history“ und „Storage & quality“ aufklappen. Die folgenden Zeiten gelten für das unveränderte Beispiel mit Standardbesetzung und positiver Prüfung.

| Minute | Stapler und Labor                                                         | Physischer Zustand                                                  |
| ------ | ------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| 33     | Entladung fertig. Erste Fahrt und Laborprüfung beginnen.                  | Der Lkw fährt ab. Ein Platz ist reserviert.                         |
| 37     | Erste Fahrt abgeschlossen. Zwei Leerpalettenfahrten folgen bis Minute 43. | 400 kg eingelagert, 800 kg am Wareneingang, 0 kg entnehmbar.        |
| 43–51  | Stapler frei. Die zweite Palette wartet auf Platz.                        | Der belegte Platz bleibt bis zum Ende der ersten Abholung gesperrt. |
| 51–56  | Freigabe und erste Abholung.                                              | Die erste Palette ist für die Entnahme reserviert.                  |
| 56–65  | Zweite Einlagerung und Abholung.                                          | 19 Minuten Wartezeit vor der zweiten Einlagerung.                   |
| 65–74  | Dritte Einlagerung und Abholung.                                          | Alle 1.200 kg einmal ausgegeben. Der Stellplatz ist frei.           |

**Gegenprobe.** „Scenario inputs → Truck 1 · Inspect incoming material → Rejected“ wählen. Nun holt „Collect rejected pallets“ alle drei Paletten ab. „Rejected lot removed“ setzt eine Sperre für den Wochenauftrag. Auch nach dem physischen Abschluss gibt es keine Freigabe zur Produktion. Das Labor prüft in dieser Variante ein Los als Ganzes. Für die spätere Einlagerung der übrigen Paletten bleibt dessen Urteil erhalten. Die Zeiten sind hypothetisch.

**Eigene Modelle.** Eine Tätigkeit mit positiver Dauer kann unter „Cycles per activity“ zwei bis 64 Durchläufe ausführen. Für „Put away cargo“, „Issue released stock“ und „Remove blocked stock“ begrenzt „Carriers per trip“ die Ladung je Fahrt auf einen bis 64 Träger. Die Anzahl der Fahrten folgt aus Istladung, Freigabe und freien Plätzen. Bei einem freien Platz und einer Obergrenze von zwei Trägern fährt der Stapler mit einem. Gebinde auf derselben Palette bleiben zusammen. Ohne Einstellung gelten der einmalige Durchlauf bzw. die gemeinsame Bewegung wie bisher. In einer verknüpften Verwendung übernimmt ein leeres Feld den gemeinsamen Wert. Eine lokale 1 bei Durchläufen oder 0 bei Trägern hebt dort die Wiederholung auf.

Die Dauer gilt je Durchlauf. Vor jedem Start konkurriert die Tätigkeit erneut um Personal und Gerät. Nachfolgeschritte werden nach der letzten Fahrt freigegeben. Bei knappem Lagerplatz muss die Abholung deshalb unabhängig vom Abschluss der ganzen Einlagerung starten können. Im Beispiel löst das Laborergebnis die Abholung aus. Ein Schichtwechsel kann die Arbeit unterbrechen. Er erzeugt keine neue Palette und keine zusätzliche Fahrt.

**Vergleich mit Assistenz.** Im neu eingefügten Beispiel „Truck arrivals“ beim ersten Lkw unter „Linked process settings → Store received carriers“ zwei Träger je Fahrt einstellen. Den Ausgangszustand wiederherstellen und mit „Try larger trips“ denselben Entwurf prüfen. Drei Träger benötigen zwei statt drei Fahrten. Die erste transportiert 2.000 kg, die zweite 390 kg. Das spart vier Minuten Staplerzeit. Die gemeinsame Definition und die anderen beiden Lkw bleiben unverändert. Eine unveränderte Laborzeit kann weiterhin den Abschluss bestimmen.

## V22.6 · Vom Wareneingang zum Produktionsbedarf

Unter „Processes → New product → Blank canvas → Shared processes“ das Beispiel „Receiving to production“ einsetzen. In „Test this process → Schedule outlook“ die Bereiche „Production demand“, „Cycle history“ und „Storage & quality“ aufklappen. Die beiden Lkw verwenden denselben Ablauf „Inbound supply“. Beide bringen je zwei Paletten mit je zwei Fässern à 200 kg desselben Materials. Das Beispiel nutzt hypothetische Zeiten und eine vorgegebene Planung.

| Minute  | Vorgang                                                       | Wirkung                                                                                                           |
| ------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 0 und 6 | Zwei Ankünfte, eine Rampe                                     | Die Entladung läuft von 17 bis 33 und von 47 bis 63.                                                              |
| 33–41   | Der Stapler lagert die erste Lieferung ein.                   | Beide Plätze sind belegt. Die Laborprüfung läuft bis Minute 78.                                                   |
| 60      | Der Auftrag fordert 1.200 kg an.                              | Die Freigabe fehlt. Der Stapler kann andere Arbeit übernehmen.                                                    |
| 63–78   | Die zweite Lieferung wartet 15 Minuten auf den Prüfplatz.     | Der erste Lkw ist bereits abgefahren.                                                                             |
| 78–96   | Der Stapler wechselt zwischen Bereitstellung und Einlagerung. | Die ersten beiden Paletten erreichen den Mischer in Minute 83 und 92. Neue Paletten belegen die geräumten Plätze. |
| 100     | Geplanter Mischbeginn                                         | 800 kg bereit, 400 kg fehlen.                                                                                     |
| 123–128 | Zweite Freigabe, dritte Fahrt zum Mischer                     | Mischen beginnt 28 Minuten später als geplant und endet in Minute 158. 400 kg bleiben im Lager verfügbar.         |

**Vergleiche.** Im Schritt „Supply mixing order“ die „Minimum quantity (kg)“ auf 800 stellen. Die Bereitstellung endet in Minute 92. Der Mischer wartet auf den geplanten Start in Minute 100. In der Demo-Assistenz dieselbe Änderung vom Ausgangswert aus über „Try a smaller order → Test draft“ vergleichen. Bei 1.200 kg Bedarf unter „Scenario inputs“ die erste Prüfung auf „Rejected“ setzen. Nach dem Abtransport der Sperrware fehlen 400 kg. Die Produktion beginnt nicht. Bei einer verspäteten zweiten Ankunft in Minute 120 und zwei positiven Prüfungen beginnt das Mischen in Minute 203. Diese Versuche ändern keinen Termin automatisch.

**Eigene Prozesse.** In einer Tätigkeit „Stock action → Supply production demand“ wählen. „Demand material“ referenziert den Katalog. Die Mindestmenge gilt in dessen Einheit. „Carriers per trip“ begrenzt die Fahrt auf einen bis 64 Träger. Die Tätigkeit wählt innerhalb ihres Durchlaufs zuerst Träger, die schon am längsten eingelagert und freigegeben sind. Ein Träger bleibt ganz. Übermengen werden am Ziel ausgewiesen. Eine beschädigte Einheit sperrt die zugehörige Palette. Jede Fahrt reserviert ihre Ladung exklusiv und gibt die Lagerplätze bei Abschluss frei. Eigene Freigabe- oder Sperrschritte für den Auftrag bleiben möglich.

**Werkswoche.** Für eine Produktionsroute die Ladelisten beider Verwendungen auf das gewünschte Rezeptmaterial und dessen Gebinde umstellen. Den Abruf auf dieselbe Material-ID und die gesamte Rezeptmenge für einen Batch setzen. Unter „Receiving“ die Gruppe „Receiving to production“ mit dem Ausgang „Mix batch“ auswählen. Der Demonstrationsmischer bleibt außerhalb dieser Gruppe. Den Produktionsschritt übernimmt der Mischer der Route. Bei 405 kg Bedarf und Paletten à 300 kg kommen zwei ganze Paletten an. Die restlichen 195 kg am Mischer werden keinem weiteren Auftrag gutgeschrieben.

Ein solcher Auftrag hat einen Batch, je Zutat einen Abruf und keine gemeinsame Liefernummer. Die Werkswoche plant für die abgedeckten Mischzutaten keinen zusätzlichen Einkauf ein. Eine parallele Bestandsführung derselben Zutat wird abgewiesen. Für weitere Zutaten und spätere Arbeitsgänge gelten die bisherigen Regeln. Der Abschluss der Übergabe kann vor dem Ende weiterer Prüfungen liegen. Eine ausdrücklich modellierte Auftragssperre hat Vorrang. Ein abgewiesener Lkw im Beispiel liefert nichts und sperrt keine anderen Lieferungen.

[Automatisierte Gegenproben](../../apps/web/src/app/lean-or-leave/site-builder/receiving-demand.test.ts) prüfen u. a. verzögerten Abtransport, beschädigte Ware, fehlende Liefermengen, Wiederöffnen, Rezeptabgleich und die tatsächliche Übergabe an die Werkswoche.

## V22.7 · Abdeckung von Editor und Assistenz

Der [Bausteinvergleich](../../apps/web/src/app/lean-or-leave/site-builder/assistant-blocks.test.ts) erzeugt für die 42 festen Einzelbausteine je einen Ablauf von Hand und mit einem strukturierten Vorschlag. Er verändert den Vorschlag, prüft die Ablehnung einer ungültigen Gruppenzuordnung, setzt den Entwurf zurück und vergleicht die Ereignisse nach Annahme und erneutem Öffnen. Die elf Datenabfragen und „Compare“ lassen sich über die Assistenz anlegen und ändern. Leseoperationen verändern keinen Bestand. Ein Vergleich verwendet eine Abfrage und einen Grenzwert oder zwei kompatible Abfragen.

Der [Vergleich der Werksabläufe](../../apps/web/src/app/lean-or-leave/site-builder/assistant-workflows.test.ts) prüft 32 Einstellungen für Wareneingang, Vorwärmen, Creelen, Bereitstellung und Nacharbeit einschließlich der gemeinsamen Aktivierung. Änderungen gelten werksweit. Für eine Bedienprobe „Preheating“ öffnen und im Demo-Assistenten „Adjust Preheating“ auswählen. Die vorgeschlagene Beladezeit lässt sich vor der Übernahme im Formular ändern. „Undo assistant edit“ stellt den bisherigen Stand wieder her.

Beide Testreihen gehören zum Webtestlauf. Bei neuen Bibliotheksbausteinen oder Einstellungen den Vergleich erweitern. Zusätzlich nach mehreren fachlichen Ausbaustufen die Bedienwege, Fehlerfälle und Auswirkungen in der Werkswoche zusammen prüfen. Die automatisierten Vorschläge sind vorgegeben. Die Qualität freier Modellantworten und die Bedienbarkeit für eine Fachkraft müssen im Werk geprüft werden.

## V22.8 · Konkurrierende Mischaufträge

„Processes → New product → Blank canvas → Shared processes → Competing orders“ einfügen. Zwei Aufträge fordern je 800 kg an. Zwei Lkw liefern je zwei Paletten mit jeweils 400 kg. Die Lieferungen nutzen eine Rampe, ein Prüfgerät und einen Stapler. Auf „Mixer staging“ passen zwei Paletten. Sämtliche Angaben sind hypothetisch.

| Minute    | Beobachtung unter „Test this process → Schedule outlook → Production demand“                                  |
| --------- | ------------------------------------------------------------------------------------------------------------- |
| 60 und 95 | A und B melden ihren Bedarf. Erst die Freigabe und die Einlagerung erlauben eine Reservierung.                |
| 78        | Die erste Palette fährt zu A. Die zweite bleibt exklusiv für A im Lager reserviert.                           |
| 92        | Beide Paletten für A belegen den Bereitstellplatz. Die Lagerplätze sind wieder frei.                          |
| 123       | B hat 800 kg im Lager reserviert. Der Bereitstellplatz ist voll. Der Stapler bleibt für andere Arbeiten frei. |
| 140       | A beginnt zu mischen. Die erste Fahrt für B startet in derselben Minute.                                      |
| 150       | Die zweite Palette erreicht B. Der Mischer B startet.                                                         |

**Gegenprobe.** Bei „Planned mixing start A“ die Dauer von 140 auf 100 Minuten ändern. Alternativ in der Demo „Try an earlier start → Test draft“ wählen. A beginnt in Minute 100. B kann direkt nach der Freigabe in Minute 123 abholen und startet in Minute 133. Die 17 Minuten Unterschied erklären sich vollständig durch die Belegung des Bereitstellplatzes. Beide Lieferungen und Prüfzeiten bleiben gleich.

**Eigenen Ablauf einrichten.** Unter „Supply production demand“ Material, Mindestmenge, Träger je Fahrt und optional „Delivery point“ wählen. Eine lokale Kapazität oder ein passender Anlieferpunkt der Karte ist möglich. Bei Regalen und Bodenstellplätzen die Grundzuordnung „Delivery“ verwenden. Abweichend zugeordnete Unterbereiche zählen nicht zu dieser Kapazität. Ein direkter Materialweg führt zum übernehmenden Schritt. Mit „Direct delivery“ bleibt das bisherige Verhalten erhalten. Bei einem zu kleinen Platz kann die letzte Palette dauerhaft warten, wenn der Empfänger die vollständige Menge benötigt.

**Werkswoche.** Für beide Aufträge je einen Batch anlegen. Ladelisten, Gebinde, Material und Abrufmengen auf die Rezepturen abstimmen. In „Receiving“ dieselbe Gruppe „Competing orders“, dieselbe „Shared delivery ID“ und denselben Seed wählen. Je Auftrag einen eigenen Ausgang zuordnen, etwa „Mix batch A“ und „Mix batch B“. Der Wochenplan prüft die vollständige und eindeutige Zuordnung. Der zuerst freigegebene Auftrag aktiviert die gemeinsame Anlieferung. Jede Entnahme wartet zusätzlich auf ihren eigenen Auftrag. Bei gleicher Priorität zählt der Zeitpunkt, zu dem sowohl die Auftragsfreigabe als auch der Abruf vorliegen. Eine parallele Benachrichtigung kann die Materialübergabe nicht ersetzen. Ein erfüllter Abruf darf weiterlaufen, wenn der andere noch zu wenig Material hat. Eine ausdrücklich modellierte gemeinsame Sperre gilt für beide. Der echte Produktionsweg übernimmt an der Gruppengrenze, sobald die Vorbereitung auch die übrigen Zutaten erhält. Die Startvorgaben der zwei Demonstrationsmischer außerhalb der Gruppe werden in der Werkswoche durch den Produktionsplan ersetzt.

**Grenze.** Ein Abruf bewegt ganze Ladungsträger. Die Werksprobe mit 405 kg Rezeptmenge stellt pro Auftrag zwei Paletten à 300 kg bereit. Die 195 kg Überschuss bleiben als Differenz sichtbar. Für Einwaage, Rückgabe und erneute Vergabe die Schritte aus V22.9 ergänzen. Eine gemeinsame Lieferkennung bezeichnet über den gesamten Simulationszeitraum genau einen Zugang. Für eine neue Lieferung eine neue Kennung vergeben.

## V22.9 · Materialvorbereitung

Unter „Processes → New product → Blank canvas → Shared processes“ das Beispiel „Material preparation“ einsetzen. In „Test this process → Schedule outlook“ den Abschnitt „Material preparation“ öffnen. Der Zeitregler zeigt, was bis zur gewählten Minute passiert ist. Alle Mengen, Zeiten, Geräte und Zuständigkeiten im Beispiel sind Annahmen.

| Minute  | Vorgang                                                                                       | Wirkung                                                                                                                                        |
| ------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| 78–92   | Die Lagerkraft bringt zwei freigegebene Paletten mit je zwei Fässern Harz A zur Vorbereitung. | 600 kg sind bereitgestellt, 405 kg angefordert.                                                                                                |
| 92–572  | A belegt den Ofen acht Stunden.                                                               | Die Lagerkraft bleibt für andere Aufgaben verfügbar. Die Prüfung von B läuft noch bis Minute 123.                                              |
| 128     | Die 80 kg Füllstoff B treffen ein.                                                            | Beide Zutaten sind freigegeben. A bleibt bis Minute 572 im Ofen.                                                                               |
| 572–582 | Die Lagerkraft wiegt A ein.                                                                   | Zwei Fässer liefern je 150 kg und ein drittes 105 kg.                                                                                          |
| 582–587 | Die Waage verarbeitet B. Parallel beginnt die Rückfahrt.                                      | Beide Einwaagen sind abgeschlossen. Der Beispielmischer startet in Minute 587.                                                                 |
| 592     | Die zweite Palette erreicht das Lager.                                                        | 45 kg im dritten Fass und das volle vierte Fass mit 150 kg belegen zusammen einen Platz. Ein weiterer Auftrag kann diese 195 kg jetzt abrufen. |

**Mengen nachverfolgen.** Unter „Weigh ingredient A → Trace 4 packs“ sind Lieferung, Charge, Palette, Gebinde, Einwaage und Rest je Gebinde sichtbar. „Storage & quality“ zeigt den aktuellen Bestand. „Production demand“ und „Cycle history“ behalten die Mengen der bereits ausgeführten Fahrten. Bei einer erneuten Abholung zählt nur der verbliebene Inhalt.

**Gegenproben.** Am zweiten Lkw die lokale Prüfzeit von 45 auf 600 Minuten setzen. In der Demo führt „Delay the second inspection → Test draft“ zur gleichen Änderung. Der Ofen endet unverändert in Minute 572. Die Waage wartet bis Minute 683 auf B, der Mischer beginnt in Minute 698. Unter „Scenario inputs“ stattdessen die zweite Prüfung auf „Rejected“ setzen. A kann vorwärmen, beide Einwaagen und das Mischen bleiben gesperrt. Die 600 kg A bleiben der Vorbereitung zugeordnet.

**Eigenen Ablauf einrichten.** Die Materialkante eines Abrufs führt zur Tätigkeit „Preheat supplied material“ oder bei einer Zutat ohne Vorwärmung direkt zu „Weigh recipe quantity“. Eine thermisch vorbereitete Zutat gelangt vom Ofen über eine Materialkante zur Waage. Die Tätigkeiten stehen unter „Stock action“. Ofenressource und Dauer in Minuten prüfen. Die Materialvorgabe liefert beim Einrichten einen Vorschlag. Die im Prozess eingestellte Dauer gilt für die Simulation. Eine weitere Kontrollkante an der ersten Waage stellt im Beispiel sicher, dass auch B vorliegen muss. Soll erst nach der Freigabe beider Zutaten geheizt werden, die Freigabe zusätzlich an den Ofen anschließen.

Die Waage übernimmt die Bedarfsmenge des Abrufs. Sie bucht erst bei erfolgreichem Abschluss. Die gewogene Menge geht in Richtung Produktion. Eine zweite Materialkante führt zur Tätigkeit „Return remaining material“. Unter „Return destination“ ein passendes Lager auswählen. Ohne Rückgabe bleiben Restmengen an der Vorbereitung gebunden. Ohne Rest entfällt die Fahrt. Ein voller Zielort verzögert die Rückgabe. Während der Rückfahrt ist der Lagerplatz reserviert. Bei Abbruch der Fahrt wird der Platz frei, die Restmenge bleibt in der Vorbereitung.

**Werkswoche.** Die gesamte Gruppe „Material preparation“ als „Receiving“ mit dem Ausgang „Mix batch“ zuordnen. Material, Mengen und Einheiten an das Mischrezept anpassen. Die [Werksprobe](../../apps/web/src/app/lean-or-leave/site-builder/week-preparation.test.ts) verwendet ein 500-kg-Rezept. Neben A und B kommen 15 kg einer dritten Zutat aus dem regulären Einkauf. Der Produktionsweg wartet auch auf diese Zutat. Die explizite Vorwärmung ersetzt die automatische für denselben Rohstoff. Der im Prozess gewählte Ofen und der pauschale Ofenpool der Werksdienste haben getrennte Kapazitäten. Für konkurrierende Chargen am selben Ofen dieselbe Prozessressource wählen.

**Geltungsbereich.** Die Rückgabe ist in derselben physischen Anlieferung wieder verwendbar, auch über getrennte Aufträge mit gemeinsamer Lieferkennung. Die Simulation führt für voneinander unabhängige Anlieferungsmodelle getrennte Gebindebestände. Das Beispiel nimmt an, dass die Freigabe nach dem Öffnen und Vorwärmen gültig bleibt. Erneute Prüfpflichten, Abkühlfristen und Haltbarkeit angebrochener Gebinde müssen vor der Anwendung im Werk geklärt werden.

## V22.10 · Mischen in Phasen

In „Processes → New product → Blank canvas“ das Beispiel „Staged mixing“ unter „Shared processes“ einfügen. „Test this process → Schedule outlook“ öffnen, „Replay minute“ ganz nach rechts schieben und „Mixer trial · Two mixers, one operator“ aufklappen. Der Versuch übernimmt die abgeschlossenen Einwaagen. In jeder Schicht steht eine für beide Mischer qualifizierte Person zur Verfügung. Die Einstellungen gelten nur für diesen Versuch.

| Minute  | Mischer M1            | Personal und Material                                                             |
| ------- | --------------------- | --------------------------------------------------------------------------------- |
| 128–133 | Noch frei             | Die Waage verarbeitet B unabhängig von A. Die 80 kg warten auf die zweite Zugabe. |
| 572–582 | Noch frei             | Nach acht Stunden im Ofen werden 405 kg A eingewogen.                             |
| 582–592 | Erste Zugabe          | Die Person gibt A zu. Die Lagerkraft bringt parallel 195 kg zurück.               |
| 592–632 | Automatisches Mischen | Dieselbe Person kann von Minute 592 bis 612 an M2 arbeiten.                       |
| 632–637 | Zweite Zugabe         | B gelangt in den weiterhin von derselben Charge belegten Mischer.                 |
| 637–642 | Mengenkontrolle       | Bei vollständiger Zugabe endet die Charge mit 485 kg.                             |

**Drei Gegenproben.** Jeweils vom Ausgangszustand beginnen.

- „Attend the entire blend“ aktivieren. Jetzt bindet M1 die Person auch beim Mischen. M2 kann in Minute 592 keine Arbeit aufnehmen.
- „Second charge short by 2 kg“ aktivieren. Zunächst werden 78 kg zugegeben. Die Kontrolle stellt die Differenz fest. Von Minute 642 bis 646 werden die verbliebenen 2 kg nachdosiert. Die Nachprüfung endet in Minute 651. Insgesamt bleiben es 485 kg.
- Im Prozesseditor beim zweiten Lkw unter „Inbound supply → Linked process settings → Inspect incoming material“ die Prüfdauer von 45 auf 600 Minuten verlängern. Alternativ vor dem Test im lokalen Assistenten „Delay the second inspection → Send message → Test draft“ wählen und in beiden Spalten „Mixer trial“ öffnen. M1 startet weiterhin in Minute 582. B ist erst in Minute 688 eingewogen. M1 wartet ab Minute 632 für 56 Minuten ohne Bediener und endet in Minute 698.

**Eigenes Rezept.** Im „Equipment editor“ einen Mischer wählen. Unter „New recipe“ die Stückliste anlegen. In „Procedure“ über „Phase template“ nacheinander eine Zugabe für A, „Automatic mixing“, eine Zugabe für B und die Kontrolle für B ergänzen. In einem vorhandenen Rezept lassen sich Phasen über „Link ingredients“ zuordnen. Jede Zugabe verweist auf genau eine Stücklistenzeile. Die Kontrolle muss hinter der zugehörigen Zugabe stehen. Beide Schritte brauchen Personal. Unter „Shortfall“ die zurückgehaltene Teilmenge in der Einheit der Zutat und unter „Top-up time“ die Dauer in Minuten einstellen. Null Fehlmenge überspringt die Korrektur. Eine bewusste Änderung der Chargengröße skaliert die Fehlmenge anteilig.

**Werkswoche.** Die Gruppe „Staged mixing“ als „Receiving“ zuordnen und „Release A to mixer“ als Ausgang der ersten Zugabe wählen. Für jede vorbereitete Zutat müssen Materialkennung, Menge und Einheit zum Rezept passen. Jede Waage führt über eine eigene direkte Materialkante zu einem separaten Endereignis. Eine Rückfahrt darf parallel abzweigen. Die [Werksprobe](../../apps/web/src/app/lean-or-leave/site-builder/week-preparation.test.ts) verwendet zusätzlich 15 kg einer regulär beschafften Zutat, die zum Start vorliegen muss. Fehlt B am Wochenende noch, bleibt die Charge auf M1 offen. Bei einer gemeinsamen Übergabe wie in „Material preparation“ wartet der Start weiterhin auf alle Einwaagen.

**Grenzen.** Der [Editorversuch](../../apps/web/e2e/plant-staged-mixing.spec.ts) bietet passende gespeicherte kg-Rezepte an und nimmt weitere Zutaten als verfügbar an. In der Werkswoche gelten der tatsächliche Schichtplan und die Qualifikationen des Modells. Die gestaffelte Freigabe ist für eine einzelne Charge mit getrennten Übergaben vorgesehen. Die Fehlmenge ist eine Annahme. Der Versuch korrigiert einmal aus der vorhandenen Einwaage und nimmt eine erfolgreiche Nachprüfung an. Viskosität und andere Stoffeigenschaften werden dabei nicht gemessen.

## V22.11 · Harzabfüllung und Mischerfreigabe

**Gebinde und Zeiten einrichten.** Im Beispielwerk „Equipment editor → M1 → Recipes & BOM → Filling“ öffnen und „Enable timed filling“ wählen. „Material default“ folgt dem Standard des erzeugten Harzes. Eine konkrete Variante unter „Filling pack“ bleibt auch nach einer Umsortierung an ihren eindeutigen Namen gebunden. Über „Edit material“ lassen sich Inhalt je Gebinde und Gebinde je Stellplatz für alle Verwendungen ändern. Zum Löschen oder Umbenennen einer gewählten Variante zuerst die betroffenen Rezepte umstellen.

Im Rezept „Minutes per container“ auf 4 und „Minutes per slot“ auf 3 stellen. Bei 200 kg H1 braucht die 250-kg-Kiste 7 Minuten. „Drum“ benötigt drei Fässer auf zwei Paletten und damit 18 Minuten. Das letzte Fass enthält 40 kg. Den Fassinhalt im Materialstamm auf 100 kg ändern. Jetzt genügen zwei Fässer auf einer Palette und die Dauer sinkt auf 11 Minuten. Die Minutenwerte am Mischer bleiben erhalten.

**Mit Assistenz.** In einer frischen Vorschau „Copy example plant → Create copy“ wählen. Bei M1 den lokalen Vorschlag „Time the filling“ testen. Im Entwurf die Zeit pro Fass von 4 auf 5 Minuten ändern und übernehmen. Im Reiter „Filling“ stehen nun 21 Minuten. „Undo assistant edit“ stellt die vorherige Einstellung wieder her.

**Nachverfolgen.** Unter „Simulate → Replay → Lot tracking“ die Charge A09-1 auf M1 öffnen. „Filling and release“ zeigt die letzte Abholung und den Zeitpunkt, an dem M1 wieder verfügbar ist. Die Zeile eines begonnenen Ladungsträgers springt zur Abfüllung. Die Einzelchargenprobe vergleicht die zulässigen Gebinde unter vereinfachten Bedingungen. In der Werkswoche konkurrieren die Aufträge um die konfigurierten Personen, Stellplätze und Fahrzeuge.

### Gegenprobe mit zwei Chargen auf M3

Die [aktuelle Werksprobe](#v2212--palettenabholung-und-harzfreigabe) verwendet ab V22.12 dieselben Gebinde mit früherer Abfahrt. Unter V22.11 wartete das Fahrzeug auf die komplette Abholgruppe. Bei acht freien Plätzen begann die nächste Charge im Fassversuch drei Stunden nach dem Mischende, im Kistenversuch nach einer Stunde und 14 Minuten. Diese Ergebnisse gehören zum damaligen Ablauf.

**Modellgrenzen.** Ein Teilgebinde benötigt die volle Bearbeitungszeit. Pro Ladungsträger fällt einmal die Platzvorbereitung an. Für die Abfüllung gilt die Besetzung der Phase „Fill containers“, „Fill“ oder „Abfüllen“, sonst die Mannschaft des Mischers. Der berechnete Wert ersetzt die frühere Pauschale. Ohne Aktivierung bleibt das bisherige Rezept erhalten. Alte pauschale Gebindeversuche in der Werkswoche ändern ausschließlich Rezepte ohne zeitgesteuerte Abfüllung.

Die Probe und das Raumtemperaturbudget starten am Mischende. Die Abholung kann parallel zur Laborprüfung laufen. Die letzte Abfahrt gibt die Reinigung frei. Ohne hinterlegte Schlussreinigung ist der Mischer zu diesem Zeitpunkt frei. Bei Ablauf der zulässigen Zeit oder einer Sperre mit Harz im Mischer wird keine Abholung oder Entsorgung erfunden. Ohne modellierte Klärung bleibt er gesperrt.

## V22.12 · Palettenabholung und Harzfreigabe

**Direkt ausprobieren.** In einer frischen Kopie des Beispielwerks „Equipment editor → M1 → Recipes & BOM → Filling → Enable timed filling“ wählen. Das H1-Rezept auf „Drum“ stellen. „Minutes per container“ auf 26 und „Minutes per slot“ auf 3 setzen. Mit diesen bewusst gewählten Testzeiten fällt die Laborentscheidung in die laufende Abfüllung.

1. Unter „Simulate → Replay → Lot tracking“ die Charge „A09-1 · M1 · Drum“ wählen. Zum Zeitpunkt der Freigabe sind 160 kg unterwegs und 40 kg noch am Mischer. Die Karte zeigt die Fahrt mit der ID der Palette.
2. „Resin quality trial“ öffnen und „Simulate a quality hold“ auswählen. Die Einstellung gilt für alle zeitgesteuerten Chargen von A09. A10 bleibt unverändert. Die bereits abgeholte Palette kommt gesperrt ins Gefrierlager. Die zweite Palette wird nicht mehr abgeholt.
3. Unter „Mixer and pickup“ für die 40 kg „Scrap after clearance“ wählen und 20 Minuten eintragen. Nach der Klärung folgen 25 Minuten Reinigung. Unter „Transport and freezer“ die 160 kg unabhängig gesperrt lassen oder nach Eintreffen der letzten Palette mit eigener Klärungsdauer verwerfen. Ein verworfenes Gebinde zählt weder als Gutmenge noch als abgelaufene Outtime.
4. Mit „Reset quality trial“ zur normalen Prüfung zurückkehren. „Extra feedback time“ auf 240 Minuten setzen. Jetzt treffen beide Paletten vor der Freigabe ein und bleiben bis dahin im Gefrierlager. Die zusätzliche Wartezeit belegt keinen Prüfplatz.

**Freigabe und Sperre.** Eine positive Rückmeldung allein startet keine Filmproduktion. Alle Paletten müssen eingelagert sein und die weitere Bereitstellung durchlaufen. Eine Sperre im verknüpften Prozess lässt sich im Versuch nicht überstimmen. Ohne Entscheidung zur Entsorgung bleiben die Bestände in Quarantäne. Die Einstellung im Auftrag ist eine Simulationsannahme. Die Entsorgungszeiten enthalten keine eigene Einsatzplanung.

### Was die erste Abfahrt verändert

Die [Werksprobe](../../apps/web/src/app/lean-or-leave/site-builder/week-filling.test.ts) verwendet zwei Chargen H4 zu je 1.000 kg auf M3. Der Versuch rechnet mit vier Minuten je Gebinde, zwei Minuten je Ladungsträger, fünf Minuten Übergabevorbereitung und 45 Minuten Reinigung. Das Fahrzeug hat vier Plätze. Eine Fahrt dauert 75 Minuten hin und 15 Minuten zurück. Alle Werte sind Modellannahmen.

| Gebinde                  | Erste Abfahrt nach Mischende | Reine Abfüllung | Nächster Mischstart bei 1 Platz | Bei 8 Plätzen |
| ------------------------ | ---------------------------: | --------------: | ------------------------------: | ------------: |
| 13 Fässer auf 7 Paletten |                       15 min |          66 min |                            10 h |           4 h |
| 4 Kisten zu 250 kg       |                       11 min |          24 min |                      5 h 26 min |    2 h 26 min |

Bei acht freien Plätzen holt das Fahrzeug zuerst eine, dann vier und zuletzt zwei Paletten. Das letzte Fass enthält 40 kg. Die erste Palette ist 30 Minuten früher unterwegs als beim Warten auf vier Paletten. Die dritte Fahrt verzögert den nächsten Mischstart um eine Stunde. Mit einem zweiten Fahrzeug sinkt die Zeit vom Mischende zum nächsten Mischstart im Fassversuch auf zwei Stunden und 40 Minuten.

### Sperre an vier Orten

Für diese [Gegenprobe](../../apps/web/src/app/lean-or-leave/site-builder/resin-quarantine.test.ts) beträgt die Zeit je Fass 32 Minuten, je Palette zwei Minuten. Die Rückmeldung verzögert sich um 220 Minuten. Bei der Sperre in Minute 1.260 sind 360 kg am Mischer, 160 kg abholbereit, 160 kg auf der Fahrt und 320 kg im Gefrierlager. Nach Ankunft der dritten Palette stehen dort 480 kg gesperrt. Am Mischer und Abholplatz verbleiben zusammen 520 kg. Diese Werte betreffen denselben Bestand zu zwei unterschiedlichen Zeitpunkten.

## V22.13 · Vom Werkstor bis zur Harzfreigabe

Der [Abdeckungstest aus V22.7](#v227--abdeckung-von-editor-und-assistenz) läuft weiter. Die [Erweiterung](../../apps/web/src/app/lean-or-leave/site-builder/assistant-process-parity.test.ts) nimmt die sechs Prozessbeispiele aus der Bibliothek, sämtliche zehn lokalen Modulparameter und die acht Bestandsaktionen hinzu. Die Prüfung umfasst die Übernahme eines Vorschlags, Korrekturen und die erneute Ausführung des gespeicherten Ablaufs. Bei einem abgelehnten Wareneingang muss auch ein eventuell noch offener Materialbedarf übereinstimmen.

### Beide Bedienwege ausprobieren

- **Schritt ändern.** Im Beispiel „Staged mixing“ die zweite „Inbound supply“ öffnen. Unter „Linked process settings“ die Dauer von „Inspect incoming material“ auf 600 Minuten setzen. Alternativ im Assistenten „Delay the second inspection“ wählen. „Test draft“ zeigt den Unterschied vor der Übernahme. Unter „Discuss“ lässt sich die vorgeschlagene Zeit mit „Lieber 560 min“ korrigieren. Die erste Lieferung behält ihre eigene Einstellung.
- **Bestand bearbeiten.** Einen direkt bearbeitbaren Schritt wie Vorwärmen, Einwaage oder Rückgabe markieren. Die Dauer lässt sich im Editor oder über einen Zeitvorschlag im Assistenten ändern. Ein verknüpfter Schritt folgt den freigegebenen Parametern der betreffenden Verwendung.
- **Auftrag verknüpfen.** Unter „Orders“ einen passenden Auftrag öffnen, „Use process“ und die Stufe „Receiving“ wählen. Prozess, Gruppe, Freigabeschritt und Startwert eintragen. Im geöffneten Formular kann der Assistent zum Beispiel „Setze Prozessstartwert auf 17“ vorbereiten. Alternativ das Feld markieren und „Use field“ wählen. Erst „Apply process“ bindet die Auswahl an den Auftrag. Eine andere Zuordnung macht einen offenen Feldvorschlag ungültig.
- **Sperre prüfen.** Bei zeitgesteuerter Abfüllung im Auftrag „Resin quality trial“ öffnen. „After resin inspection“ auf „Simulate a quality hold“ und „Extra feedback time“ auf 20 Minuten stellen oder die Befehle „Wähle Qualitätssperre für Harzprüfung“ und „Setze zusätzliche Rückmeldezeit auf 20 min“ einzeln bestätigen. In „Lot tracking“ die vier Mengen prüfen. „Reset quality trial“ entfernt die Annahmen.

### Gegenprobe mit zwei Lieferungen

Die [Werksprobe](../../apps/web/src/app/lean-or-leave/site-builder/week-resin-chain.test.ts) verwendet ein eigenes Testwerk mit einem Auftrag über 500 kg. Die Werte sind Simulationsannahmen. Alle Zeiten gelten in Minuten ab Auftragsfreigabe.

| Übergabe                            | Erwartetes Ergebnis                                                                                                                                                                                                                                                                                                              |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wareneingang und Einwaage           | 600 kg A und 80 kg B treffen ein. 405 kg A und 80 kg B gehen in den Ansatz, 195 kg A zurück ins Lager. Aus dem Standardablauf kommen 15 kg C hinzu.                                                                                                                                                                              |
| Mischer                             | A ist nach 578 Minuten bereit. Im Werk folgen 60 Minuten Fahrt und zweimal zwei Minuten Umschlag. Der Mischer wartet von Minute 692 bis 788 auf B. Nach 78 kg folgen Kontrolle, 2 kg Nachdosierung und Nachprüfung. Einzelprobe und Werk beenden das Mischen in Minute 807.                                                      |
| Abfüllung und Transport             | Sieben Fässer zu höchstens 80 kg stehen auf vier Paletten. Die ersten 320 kg fahren in Minute 839 ab. Die letzten 180 kg sind in Minute 855 verpackt und fahren in Minute 918 ab. Nach der Reinigung ist der Mischer ab Minute 943 frei.                                                                                         |
| Verzögerte Freigabe                 | Mit 220 Minuten zusätzlicher Rückmeldezeit stehen alle 500 kg ab Minute 980 im Gefrierlager. Erst die Freigabe in Minute 1.097 erlaubt die Entnahme. 480 kg werden verarbeitet, 20 kg bleiben übrig.                                                                                                                             |
| Sperre ohne zusätzliche Verzögerung | In Minute 877 sind 320 kg unterwegs und 180 kg abholbereit. Die erste Fahrt endet im Gefrierlager. Die zweite entfällt.                                                                                                                                                                                                          |
| Ausfall und Wochenwechsel           | Ein 60-minütiger Stopp ab Minute 825 erhöht die Zahl der Fahrten von zwei auf drei. In einem getrennten Versuch mit Freigabe des Auftrags 1.000 Minuten vor Wochenende erfasst die erste Woche 20 Minuten Laborwartezeit im Gefrierlager. Im verlängerten Lauf endet die Wartezeit 97 Minuten nach Wochenwechsel mit der Sperre. |

Der [Vergleich von Gebinden und Rezepten](../../apps/web/src/app/lean-or-leave/site-builder/assistant-resin-chain.test.ts) prüft nach erneutem Einlesen die vollständigen Wochenläufe beider Wege. Die [Browserprobe](../../apps/web/e2e/plant-resin-parity.spec.ts) ergänzt die Bedienung und prüft das gespeicherte Ergebnis nach erneutem Öffnen. Automatisierte Modellantworten testen die Verarbeitung der Vorschläge. Für eine Bewertung frei formulierter Anfragen bleibt eine Bedienprobe mit verbundenem Modell erforderlich.

## V22.14 · Harz für die Filmanlage

Die Wochenansicht zeigt, wie viel Zeit zwischen Freigabe und erster Harzentnahme verstreicht. Der Auftrag behält seine Charge und die zugeordnete Film Line. Eine gesperrte Charge wird auch bei freier Anlage nicht ausgelagert. Eine freigegebene Charge kann noch auf die letzte Einlagerung, die Mindestkühlzeit, einen Auftauplatz oder das Fahrzeug warten.

### Einen Auftrag prüfen

1. **Auftrag wählen.** Unter „Orders“ einen Filmauftrag aufklappen und „Film supply trial“ öffnen. Bei zeitgesteuerter Abfüllung ist die Verfolgung der Paletten bereits aktiv. Bei anderen Rezepten „Use pallet supply“ einschalten. Die Einstellung gilt für die Chargen des Auftrags. Sie lässt Gebinde, Rezept und Materialstamm unverändert.
2. **Termin und Störung trennen.** Wenn alle Filmvorgänge einer Charge gebucht sind, rechnet die Planung vom ersten Filmtermin zurück. „Earlier withdrawal“ zieht den Bedarf für die Rechnung vor. „Pickup delay“ verzögert die Abholung nach dem Abruf. In dieser Wartezeit bleibt das Harz gekühlt. Die Verzögerung reserviert weder Fahrzeug noch Auftauplatz. Beide Eingaben sind ganze Minuten von 0 bis 10.080.
3. **Mit Assistenz ändern.** Bei geöffnetem Formular etwa „Setze frühere Auslagerung auf 60 min“ und „Setze Abholverzögerung auf 180 min“ einzeln prüfen und bestätigen. Alternativ ein Feld markieren und „Use field“ wählen. „Aktiviere die palettenweise Bereitstellung“ schaltet sie bei klassischen Rezepten ein. Eine gesperrte Woche bleibt schreibgeschützt.
4. **Nachverfolgen.** Unter „Simulate → Replay → Lot tracking“ die Charge auswählen. „Film supply“ stellt Buchung, geplanten und tatsächlichen Abruf, Laborfreigabe, Ende der Mindestkühlzeit, vollständige Ankunft und Filmstart gegenüber. Je Palette stehen dort Menge, Reservierung, Abfahrt aus dem Gefrierlager, Ankunft, Auftauende, gegebenenfalls Aufwärmende, Weiterfahrt, Ankunft und verbleibende Zeit. Die Restzeit gilt für den Filmstart oder, falls dieser ausbleibt, für den Abbruch bzw. das Ende der Woche. „Reset film supply trial“ stellt die Vorgabe des Rezepts wieder her.

### Vier Paletten über zwei Auftauplätze

Die [Browserprobe](../../apps/web/e2e/plant-film-supply.spec.ts) ergänzt das [Testwerk](../../apps/web/src/app/lean-or-leave/site-builder/week-resin-chain.fixture.ts) um zwei Auftauplätze und 13 Minuten Fahrzeit zur Linie F1. Die Charge von 500 kg verteilt sich auf 160, 160, 160 und 20 kg. Ein Fahrzeug fasst zwei Paletten. Jede Palette braucht 18 Stunden zum Auftauen und hat anfangs 100 Stunden Outtime. Alle Zeiten in der Tabelle sind Minuten ab Montag 06:00 Uhr. Für den Vergleich sind alle Filmvorgänge ab Minute 4.000 zugelassen.

| Annahme                                            | Abruf | Erste 320 kg an F1 | Letzte 180 kg an F1 | Filmstart |
| -------------------------------------------------- | ----: | -----------------: | ------------------: | --------: |
| Standard                                           | 1.618 |              2.779 |               3.955 |     4.000 |
| 60 Minuten früher                                  | 1.558 |              2.719 |               3.895 |     4.000 |
| 60 Minuten früher und 180 Minuten Abholverzögerung | 1.558 |              2.899 |               4.075 |     4.075 |

Die Laborfreigabe erfolgt in Minute 877, die letzte Einlagerung in Minute 980. Im dritten Lauf verlassen die ersten beiden Paletten den Freezer in Minute 1.740. Sie geben ihre Auftauplätze bei der Abholung in Minute 2.884 für die nächsten beiden frei. Bei Filmstart bleiben ihnen 59 Stunden 31 Minuten. Den beiden späteren Paletten bleiben 77 Stunden 48 Minuten. Für die Charge zählt die kürzeste Frist. Die Produktion entnimmt 480 kg, 20 kg bleiben übrig.

Die [Fachtests](../../apps/web/src/app/lean-or-leave/site-builder/week-film-supply.test.ts) prüfen zusätzlich zwei konkurrierende Aufträge, eine Sperre bei belegtem Auftauplatz, den Wochenwechsel, einen Anlagenstillstand und den Ablauf während der Fahrt oder an der Linie. Bei nur einem Auftauplatz und vier Durchgängen zu je 18 Stunden kann noch nach dem Filmstart eine Rolle wegen Zeitüberschreitung ausfallen. Die Wartezeit im Freezer belastet die Outtime einer Palette erst wieder ab ihrer tatsächlichen Auslagerung.

**Modellgrenze.** Die Linie wartet auf alle Paletten derselben Charge. Die Fläche an der Linie selbst hat im Modell keine weitere Kapazitätsgrenze. V22.14 verbuchte das gesamte Harz beim Start. Seit V22.15 zählt die tatsächliche Beschichtungszeit. Die [Architektur](ARCHITEKTUR.md) beschreibt die Abgrenzung zur Einzelprobe und zur gemeinsamen Auslagerung.

## V22.15 · Harzverbrauch beim Beschichten

Welches Fass ist angebrochen, wenn die Linie stehen bleibt? In „Lot tracking“ lässt sich jetzt der Verbrauch vor und nach dem Stillstand getrennt prüfen. Das [Testwerk](../../apps/web/src/app/lean-or-leave/site-builder/week-resin-chain.fixture.ts) verwendet wieder die Charge mit 500 kg und Fässern zu 80 kg. Für diese Gegenprobe gelten die normalen Auftauplätze und Fahrzeiten des Testwerks. Es gibt keinen festen Filmtermin.

### Die erste Rolle an F1 prüfen

1. **Auftrag einstellen.** Unter „Orders“ beim Auftrag A „Film production trial“ öffnen. Für „Extra staging time“ 28 Minuten und für „Container change“ 7 Minuten eintragen. Im Chat bei geöffnetem Formular einzeln „Setze zusätzliche Bereitstellungszeit auf 28 min“ und „Setze Gebindewechsel auf 7 min“ vorschlagen lassen. Jede Änderung prüfen und annehmen. „Reset film trial“ löscht nur diese beiden Annahmen.
2. **Ohne Störung vergleichen.** Unter „Simulate → Replay → Lot tracking“ die Charge A-1 wählen. „Film production“ zeigt den ersten gestarteten Lauf. „Inputs and resin draws“ nennt 1.000 m Trägerpapier und einen Kern. Das Rezept im Testwerk fordert keine Verpackungsfolie an. Die [Stücklistenprobe im Beispielwerk](../../apps/web/src/app/lean-or-leave/site-builder/week-film-inputs.test.ts) prüft zusätzlich die Folie und das unterschiedliche Papier für Ober- und Unterfilm.
3. **Stopp eintragen.** Unter „Plan → Flow settings“ bei „Technical stop“ F1 auswählen. Den Beginn auf Dienstag 20:00 Uhr legen und die Dauer auf 20 Minuten setzen. Mit Assistenz nacheinander „Wähle F1 bei Technischer Stopp“, „Wähle Tue bei Stoppbeginn Tag“, „Wähle 20:00 bei Stoppbeginn Uhrzeit“ und „Setze Stillstandsdauer auf 20 min“ bestätigen.
4. **Entnahmen prüfen.** Projekt erneut öffnen und zu „Lot tracking“ zurückkehren. Die Einträge zur Entnahme oder Unterbrechung springen zur Linie im Zeitverlauf. Im Feld „Film run“ zwischen Oberfilm A-1-O1, Unterfilm A-1-U1 und dem nächsten Oberfilm A-1-O2 wechseln. „No outage“ im Plan entfernt den Stopp.

| Erste Rolle am Dienstag                      | Ohne Stopp             | Mit Stopp                                     |
| -------------------------------------------- | ---------------------- | --------------------------------------------- |
| Beginn Rüsten                                | 19:30 Uhr              | 19:30 Uhr                                     |
| Harzentnahme                                 | 19:45–20:15 Uhr, 40 kg | 19:45–20:00 Uhr und 20:20–20:35 Uhr, je 20 kg |
| Ende nach zehn Minuten Reinigung             | 20:25 Uhr              | 20:45 Uhr                                     |
| Rest im ersten Fass                          | 40 kg                  | 40 kg                                         |
| Verbleibende Outtime der Charge bei Laufende | 76 h 23 min            | 76 h 03 min                                   |

Während des Stopps bleiben 60 kg im Fass. Der Unterfilm verbraucht die verbleibenden 40 kg nach Abschluss des ersten Oberfilms. Erst vor der nächsten Entnahme wechselt die Linie in sieben Minuten zum zweiten Fass derselben Palette. Zwölf Läufe verbrauchen zusammen 480 kg. Die letzten 20 kg auf der vierten Palette bleiben übrig. Dauert der Stopp über die Frist der Charge hinaus, bleiben die ersten 20 kg verbucht und die Rolle fehlt im Ausstoß.

**Grenzen der Probe.** Die beiden Zeitvorgaben sind Versuchsannahmen je Auftrag. Die zusätzliche Bereitstellung kann für mehrere Läufe parallel erfolgen. Eine eigene Mannschaft für diesen Weg ist noch nicht modelliert. Ohne Einzelrollenverfolgung erzeugt ein Rezept mit mehreren Rollen einen gemeinsamen Ausgang je Lauf. Die [Browserprobe](../../apps/web/e2e/plant-film-production.spec.ts) vergleicht Eingaben und Simulation nach erneutem Öffnen. [Verbrauchstests](../../apps/web/src/app/lean-or-leave/site-builder/week-coating.test.ts) und [Gebindeprüfungen](../../apps/web/src/app/lean-or-leave/site-builder/week-coating-invariants.test.ts) decken auch vorzeitigen Ablauf, Teilgebinde und unterbrochene Wechsel ab.

## V22.16 · Filmrollen einzeln übergeben

**Wann darf die erste Rolle weiter?** Nach Wickelende wird eine Probe je Film entnommen. Während die Probe zum Labor geht, kann eine verfügbare, qualifizierte Person den Film verpacken und kennzeichnen. Die Linie kann nach der Reinigung den nächsten Film beginnen. Die fertige Rolle darf vor der endgültigen Auswertung in den Freezer oder zur Tapeline fahren. Zum Einsatz braucht die Tapeline beide Rollen vor Ort und beide Freigaben.

**Versuch einrichten.** Unter „Simulate → Orders“ einen Filmauftrag bearbeiten und in „Film production trial“ die Option „Track individual film rolls“ einschalten. Das Beispielwerk verwendet die Tray-Kiste „Crate of moulds“ mit 250 kg. Gebinde im Materialstamm und Auswahl im Mischerrezept prüfen. Ein Fass sperrt diese Option. Für den Direktverkauf bleiben Fässer verfügbar.

1. Unter „Top and bottom film“ die Meter je Film vorgeben. Ober- und Unterfilm müssen jeweils zwischen 1.000 und 2.500 m liegen und die Rezeptgrenzen einhalten.
2. Unter „Film metres per day“ 12.000 oder 24.000 eingeben. Die Tagesleistung einer Linie zählt Ober- und Unterfilm zusammen. Der Wert 0 übernimmt Geschwindigkeit und Harzbedarf aus dem Rezept. Ein positiver Wert ersetzt beides für diesen Auftrag.
3. Zum Nachspielen „Wrap roll“ auf fünf und „Label roll“ auf zwei Minuten setzen. Für „Direct transfer window“ 60 Minuten wählen. Liegt der erwartete Bedarf mehr als eine Stunde nach der frühestmöglichen Ankunft, geht der Film zunächst in den Freezer. Die Rückfahrt berücksichtigt Auftauen, Bereitstellung und Transport.
4. Unter „Replay → Lot tracking“ den Filmlauf auswählen und „Roll handover“ prüfen. Alternativ die Eingaben mit „Aktiviere Einzelrollen verfolgen“, „Setze Filmmeter pro Tag auf 24000“ und „Setze Filmlänge auf 1500 m“ einzeln vorschlagen lassen. Jede Änderung bestätigen. Zum Zurücksetzen die Einzelrollenoption abwählen.

**Drei Kisten pro Tag als Richtwert.** Die Rechnung gilt für 24 Stunden einschließlich Rüsten und regulärer Reinigung. Der Verbrauch folgt den tatsächlich beschichteten Metern. Zusätzliche Wechsel, Stopps und Personalmangel können den Ausstoß senken. Die Richtwerte sind Versuchsannahmen und bleiben außerhalb der Stammdaten.

| Beispiel mit 250 kg je Kiste      | Langsames Produkt | Schnelles Produkt |
| --------------------------------- | ----------------: | ----------------: |
| Filmmeter je Tag                  |            12.000 |            24.000 |
| Harz je 1.000 m                   |           62,5 kg |          31,25 kg |
| Zyklus je 1.000 m                 |           120 min |            60 min |
| Rollen zu 1.000 m aus drei Kisten |                12 |                24 |
| Vollständige Filmpaare daraus     |                 6 |                12 |

Bei 2.500 m pro Rolle braucht ein langsames Filmpaar 312,5 kg Harz. Eine einzelne Charge von 250 kg reicht dafür nicht. Die 1.000-kg-Charge von M3 ergibt drei langsame oder sechs schnelle Paare. In beiden Fällen bleiben 62,5 kg übrig. Ab V22.17 können Ober- und Unterfilm aus zwei passenden Chargen kommen. Jede einzelne Rolle bleibt einer Charge zugeordnet.

**Gegenprobe mit verlängerter Laborzeit.** Im [Simulationstest](../../apps/web/src/app/lean-or-leave/site-builder/week-film-rolls.test.ts) läuft A01 auf F2 mit einer Charge, ohne Mengenziel, 1.000 m und 12.000 m pro Tag. Für den Oberfilm dauert die Messung 150 Minuten, für den Unterfilm 120 Minuten. Die Zeiten sind für diesen Versuch gesetzt.

| Dienstag            | Beobachtung                                          |
| ------------------- | ---------------------------------------------------- |
| 12:40 Uhr           | Oberfilm O1 fertig gewickelt. Die Linie reinigt.     |
| 12:45 Uhr           | Probe entnommen. Die Linie beginnt den Unterfilm U1. |
| 12:50 und 12:52 Uhr | O1 verpackt, dann gekennzeichnet und abgeholt.       |
| 13:52 Uhr           | O1 an der Tapeline, Freigabe ausstehend.             |
| 15:45 Uhr           | O1 nach 113 Minuten Wartezeit freigegeben.           |
| 16:04 Uhr           | U1 an der Tapeline, eigene Freigabe ausstehend.      |
| 17:45 Uhr           | U1 freigegeben. Die Tapeline startet.                |

Bei einer Buchung der Tapeline für Donnerstag um 03:10 Uhr kommt O1 am Dienstag um 13:52 Uhr in den Freezer. Das Labor erteilt die Freigabe während der Kühlung. Am Mittwoch um 07:10 Uhr beginnt die Auslagerung. Nach Auftauen und Transport erreicht die Rolle den gebuchten Termin. Ein gesonderter Versuch sperrt O1 nach Ankunft. Dann erzeugt nur das zweite Paar Tape.

Die [Browserprobe](../../apps/web/e2e/plant-film-rolls.spec.ts) vergleicht Editor und Assistenz mit vier Rollen zu 1.500 m. Die [Transporttests](../../apps/web/src/app/lean-or-leave/site-builder/week-roll-routing.test.ts) prüfen auch belegte Stellplätze, Verzögerungen und Sperren. Die Prognose verwendet den bekannten Plan und die aktuelle Warteschlange. Künftige Laborergebnisse und tatsächliche Wartezeiten auf Fahrzeuge bleiben offen.

## V22.17 · Filmkampagnen und Tapeline

**Wann lohnt es sich, das Papier zu wechseln?** Ein früher Unterfilm macht das erste Paar schneller verfügbar. Mehrere Oberfilme hintereinander sparen Wechsel, solange das Papier auf der Anlage reicht. Bei der adaptiven Folge prüft die Filmanlage vor jeder Zuteilung neu, wie viel Zeit bis zum nächsten Bedarf der Tapeline bleibt.

### Bedienung

1. „Simulate → Orders“ öffnen und einen Filmauftrag aufrufen. Unter „Film production trial“ zuerst „Track individual film rolls“ und dann „Plan film campaigns“ aktivieren. Vorhandene Wochen behalten ohne diese Auswahl ihr bisheriges Verhalten.
2. Unter „Film sequence“ die Fahrweise wählen. „Alternate“ wechselt nach jedem Film. „Fixed sets“ gruppiert je Seite bis zu „Films per set“ Filme. „Adaptive sets“ kann das Maximum bei knappem Vorsprung reduzieren. „Minimum tape lead“ gibt den gewünschten zeitlichen Puffer vor. Konkrete Buchungen, verfügbare Materialien und Ressourcen gehen vor.
3. „Allow different resin batches“ zum Paaren kompatibler Chargen wählen. Bei mehreren Aufträgen müssen beide den Tausch erlauben. Für „Tape roll change“ die Minuten zwischen zwei Taperollen desselben Paars eingeben. Wechsel des Eingangsfilms und der Faser werden weiterhin an der Anlage gepflegt.
4. Unter „Replay → Lot tracking → Film run“ den Film wählen. „Film campaign“ zeigt die echte Startreihenfolge und die Entscheidung je Rolle. „Tape production“ zeigt beide Quellen, Creel-Bereitschaft, Ist-Verbrauch, Wickelzeiten, Laborfreigaben und verbleibende Meter. Über die Rollenkennung zur Herkunft springen.

Mit der Assistenz funktionieren beispielsweise „Aktiviere Filmkampagnen planen“, „Wähle Adaptive Sätze bei Filmreihenfolge“, „Setze Filme pro Satz auf 4“, „Setze Mindestvorsprung zur Tapeline auf 45 min“, „Aktiviere Unterschiedliche Harzchargen erlauben“ und „Setze Taperollenwechsel auf 5 min“. Jede vorgeschlagene Änderung einzeln prüfen und bestätigen.

### Drei Fahrweisen bei gleichem Bedarf

Die [Werksprobe](../../apps/web/src/app/lean-or-leave/site-builder/week-campaign.test.ts) verwendet A01 mit einer 250-kg-Charge, acht Filmen zu 1.000 m, 24.000 m pro Tag und einer Sollzeit für das erste Paar am Dienstag um 17 Uhr. Die folgenden drei Termine liegen je 80 Minuten auseinander. Für den Vergleich gelten 6.000 m je Papierrolle, fünf Minuten Verpacken, zwei Minuten Kennzeichnen, 360 Minuten Direktfenster, fünf Minuten Taperollenwechsel und 45 Minuten Mindestvorsprung. Das sind Versuchsannahmen.

| Fahrweise               | Tatsächliche Folge                                | Papierwechsel | Erstes Paar verwendbar | Erster Tapestart |
| ----------------------- | ------------------------------------------------- | ------------: | ---------------------- | ---------------- |
| Abwechselnd             | Viermal je ein Ober- und Unterfilm                |             7 | 14:04 Uhr              | 17:00 Uhr        |
| Feste Vierersätze       | Vier Oberfilme, vier Unterfilme                   |             1 | 17:04 Uhr              | 17:04 Uhr        |
| Adaptiv, höchstens vier | Drei Oberfilme, drei Unterfilme, ein letztes Paar |             3 | 16:04 Uhr              | 17:00 Uhr        |

Alle drei Läufe ergeben 4.000 m Tape. Bei sofortigem Bedarf beginnt die adaptive Folge mit einem einzelnen Paar, bei großem Vorsprung mit einem Vierersatz. Bei einem 180-minütigen Stillstand im ersten Oberfilm wechselt die Linie nach Wiederanlauf früher auf den Unterfilm. Der Puffer ist ein Planungsziel. Laborverzögerungen, Personalengpässe und kurzfristige Störungen können ihn aufbrauchen.

**Papierlänge gegenprüfen.** Mit den 1.000 m Trägerpapier im unveränderten Beispielwerk ist nach jedem dieser Filme die Rolle leer. Auch die feste Vierergruppe hat sieben physische Wechsel, davon nur einen Sortenwechsel. „Paper switches“ zählt den Wechsel der Papiersorte. „Paper roll changes“ zählt zusätzlich die verbrauchten Rollen, die durch gleichartiges Papier ersetzt werden. Die Wechselmatrix bestimmt die Zusatzzeit.

### Von zwei Harzchargen zur fertigen Taperolle

Für ein langsames Produkt mit 12.000 m pro Tag braucht ein 2.500-m-Film 156,25 kg. Zwei 250-kg-Chargen können je eine Seite liefern. Aus dem Paar entstehen fünf Taperollen zu 500 m. In jeder Harzcharge bleiben 93,75 kg. Beide Seiten müssen zum selben Harzsystem gehören, der freigegebenen Filmspezifikation entsprechen und an derselben Tapeline eingetroffen und freigegeben sein. Der Harzverbrauch bleibt bei der jeweiligen Quellcharge. Die Tapemenge zählt nur einmal.

Die erste Taperolle kann schon zur Prüfung, während die nächste läuft. Ein 31-minütiger Stopp unterbricht alle drei Materialentnahmen und verschiebt das erste Wickelende im Test um 31 Minuten. Die Restmeter bleiben bis zur Wiederaufnahme erhalten. Verfällt ein Film, stoppt der betroffene Tapelauf auch dann, wenn die andere Charge den Tapeauftrag führt. Die bereits gewickelten Rollen haben eigene Fristen.

Bei 1.200 m Eingangsfilm und zwei Taperollen zu 500 m bleiben je Seite 200 m übrig. Ab der Mindestrestmenge aus dem Materialstamm wird ein Stellplatz reserviert und die Rückfahrt zum Freezer angefordert. Erst der physische Eingang stoppt die Outtime. Kleinere Reste zählen als Ausschuss.

[Browserprobe](../../apps/web/e2e/plant-film-campaign.spec.ts) · [Chargenpaarung und Ablauf](../../apps/web/src/app/lean-or-leave/site-builder/week-pairing.test.ts) · [Rollenwechsel und Personal](../../apps/web/src/app/lean-or-leave/site-builder/tape-progress.test.ts) · [Planung und Materialbedarf](../../apps/web/src/app/lean-or-leave/site-builder/campaign-planning.test.ts)

## V22.18 · Restrollen im Folgeauftrag

### Bedienung

1. In „Model → Materials“ den Ober- oder Unterfilm öffnen. Unter „Handling & delivery“ die Mindestrestmenge („Minimum remainder“) und gegebenenfalls die Einheit einstellen. Genau an der Grenze bleibt der Rest nutzbar. Die Regel gilt erneut, sobald eine angebrochene Rolle zurückkommt.
2. Beim **Folgeauftrag** in „Simulate → Orders → Film production trial“ die Einzelrollen und Filmkampagnen aktivieren. „Use returned film“ einschalten. Das Beispielwerk zeigt die Grenze pro Seite und den Bedarf für eine Taperolle aus der Stückliste. Die Ausgangscharge braucht lediglich die Kampagne, damit sie ihre Reste zurückgibt.
3. „Prefer remnants“ priorisiert den geeigneten Bestand mit der kürzesten verbleibenden Outtime. „Save time“ verlangt zusätzlich einen Zeitgewinn. „Remnant change“ gibt die Zusatzminuten je Restrolle vor. Für einen vollständigen Ersatz fallen sie zu Beginn an. Für eine Teilmenge fallen sie beim Übergang auf den frischen Film an. Der Wechsel der Taperolle hat eine eigene Dauer.
4. Über „Replay → Lot tracking → Film run“ bei der Ausgangsrolle unter „Remaining film“ zur Verwendung springen. „Film reuse“ im Folgeauftrag zeigt die Entscheidung, Quelle, Reservierung, Abholung, Ankunft und verbrauchten Meter. Über „Source film“ zurück zur Herkunft wechseln. Die Materialherkunft jeder Taperolle zeigt die konkret eingesetzten Filmstücke.

Mit Assistenz im Materialformular das Feld auswählen, „Form assistant“ öffnen und beispielsweise „Setze die Mindestrestmenge auf 700 m“ eingeben. Im offenen Folgeauftrag funktionieren „Aktiviere Restfilm verwenden“, „Wähle Zeit sparen bei Restfilmstrategie“, „Wähle Restrollen bevorzugen bei Restfilmstrategie“ und „Setze Restrollenwechsel auf 7 min“. Jeden Vorschlag vor der Übernahme prüfen. Ändert sich inzwischen die Einheit, ist ein neuer Vorschlag erforderlich.

### Gegenprobe mit zwei Aufträgen

Die [Werksprobe](../../apps/web/src/app/lean-or-leave/site-builder/week-reuse.test.ts) verwendet 1.600 m Ober- und Unterfilm in A01. Nach 900 m Tape gehen je 700 m zurück. B01 ist für 1.000 m neue Filme ausgelegt. Die Versuchswerte sind 18 Stunden Auftauen, sieben Minuten je zusätzlichem Filmwechsel und fünf Minuten zwischen Taperollen. Die aktive Stückliste braucht im Beispiel je Seite einen Meter Film je Meter Tape.

| Bedarf B01                               | Entscheidung                        | Harz für neue Filme in B01 | Ergebnis je Seite                                                    |
| ---------------------------------------- | ----------------------------------- | -------------------------: | -------------------------------------------------------------------- |
| 600 m, neue Filme                        | Ohne Wiederverwendung               |                    62,5 kg | 700 m bleiben im Freezer, 400 m kommen dazu                          |
| 600 m, beide Reste                       | Vollständiger Ersatz                |                       0 kg | 100 m gehen zurück, sofern die Grenze höchstens 100 m beträgt        |
| 600 m, Grenze oben 700 m und unten 701 m | Oberfilm aus Rest, Unterfilm frisch |                   31,25 kg | Die 100 m oben und 400 m unten liegen unter ihrer jeweiligen Grenze  |
| Zweimal 500 m, beide Reste               | Wechsel nach der ersten Taperolle   |                    62,5 kg | Zwei getrennte Rollen mit 200 m und 500 m bei einer Grenze von 100 m |

**Zeitvergleich.** Bei 600 m und sofortigem Bedarf lässt „Save time“ die Reste im Freezer. Bei einer Tapebuchung in Minute 6.500 ist genug Vorlauf zum Auftauen und beide Filme werden ersetzt. Steigt die zusätzliche Wechselzeit je Rolle auf 300 Minuten, bleibt der Bestand wieder liegen. Die Prognose kann sich durch eine belegte Anlage, Fahrzeuge oder Personal verschieben.

**Ohne Vorabprüfung.** Die Wahl erfolgt nach Bereitstellung und Freigabe des Harzes für die Filmproduktion. Bereits hergestelltes Harz bleibt in der Mengenbilanz. Eine entfallene Beschichtung spart den zugehörigen Verbrauch und die Probe. Der ursprüngliche Mischauftrag und die Beschaffungsplanung bleiben bestehen. Die Simulation erlaubt je Seite eines Laufs eine Restrolle und bei Bedarf einen frischen Film. Ein Wechsel erfolgt nur zwischen vollständigen Taperollen. Ob das Werk einen Filmwechsel während einer laufenden Taperolle erlaubt, ist noch offen.

[Browserprobe](../../apps/web/e2e/plant-film-reuse.spec.ts) · [Kühlkette](../../apps/web/src/app/lean-or-leave/site-builder/week-retrieval.test.ts) · [Herkunft im Replay](../../apps/web/src/app/lean-or-leave/site-builder/film-reuse-panel.test.ts)

## V22.19 · Bestandsprüfung vor dem Mischen

In „Simulate → Orders“ den Folgeauftrag B01 öffnen. In „Film production trial“ die Einzelrollen, die Filmkampagne und „Use returned film“ einschalten. **Check before mixing** aktivieren. Mit Assistenz genügt im offenen Formular „Aktiviere Restrollen vor dem Mischen prüfen“. Den Vorschlag prüfen und mit „Accept“ bestätigen. Mit dem Schalter lässt sich derselbe Versuch wieder auf die Prüfung nach der Harzfreigabe zurückstellen.

Die Entscheidung fällt bei Auftragsfreigabe, frühestens nach der Freigabe durch die Planung. Dafür wartet auch die Vorbereitung auf diesen Zeitpunkt. Bei fehlender Deckung kann der spätere Ofenstart den Mischauftrag verschieben. Ein manuell gebuchter Mischtermin bleibt bestehen. Bereits freigegebene Arbeit wird bei einer späteren Rückgabe weiter ausgeführt.

### Gegenprobe im Beispielwerk

A01 gibt nach 900 m Tape je 700 m Ober- und Unterfilm zurück. B01 braucht je 600 m. Das Rezept für den frischen Film sieht je 1.000 m vor. Die Mindestrestmenge kommt aus dem Materialeditor.

| Bestand bei der Prüfung                                    | Mischauftrag B01                           | Beschichtung B01                                                               |
| ---------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------ |
| Beide Rollen freigegeben und kalt, „Prefer remnants“       | Entfällt, 250 kg weniger Harz herzustellen | Beide Filme entfallen, 2.000 m weniger Papier                                  |
| Oberfilm mindestens 700 m, Unterfilm mindestens 701 m      | 250 kg herstellen                          | Unterfilm neu beschichten, 31,25 kg Harz entnehmen                             |
| Beide Rollen noch unterwegs, Rückgabe vor der Filmfreigabe | 250 kg herstellen                          | Bei der Filmfreigabe erneut prüfen, beide Beschichtungen können noch entfallen |
| Zwei Paare erforderlich, nur ein Paar eingelagert          | 250 kg herstellen                          | Bei der Vorabprüfung bleibt das vorhandene Paar für andere Aufträge verfügbar  |

„Save time“ vergleicht die eingesparte Misch- und Beschichtungszeit mit zusätzlichem Warten und dem Wechselaufwand. Es handelt sich um eine Prognose. Auch bei kompletter Deckung bleiben Auftauen, Fahrt, Rollenwechsel, Fasern, Tapeline, Slitter und deren Prüfungen im Kalender. Bei einer Rückgabe von je 100 m entscheidet erneut der Materialstamm.

Unter **Replay → Lot tracking** zeigt „Mixing avoided“ die Entscheidung mit Zeitpunkt, Harz, Papier und Anzahl der reservierten Rollen. „Released requirements“ listet die freigegebenen Bedarfsmengen. „Mixing retained“ erklärt, warum die Charge bleibt. Im Vergleich zeigt „Paper changes and material remnants“ die bei der Vorabprüfung vermiedenen Mengen über den gesamten Zeitraum. Bereits bestellte Lieferungen bleiben bestehen. Ohne dynamische Materialbedarfsplanung bleiben die Reservierungen der Folgeaufträge unverändert.

**Bedienung der Werksübersicht.** Sonne oder Mond in der Kopfleiste wechseln die Darstellung für die App. Ohne eigene Auswahl gilt die Systemeinstellung. „Model → Processes → Plant overview“ passt sich der Höhe des Assistenten an. Auf breiten Bildschirmen scrollen Ablauf und Details getrennt, auf schmalen gemeinsam.

[Werksprobe](../../apps/web/src/app/lean-or-leave/site-builder/week-before-mix.test.ts) · [Planer und Maschinenbelegung](../../apps/web/src/app/lean-or-leave/site-builder/planner-reuse.test.ts) · [Bedienvergleich](../../apps/web/e2e/plant-before-mix.spec.ts) · [Darstellung](../../apps/web/e2e/plant-overview-theme.spec.ts)

## V22.20 · Dynamische Materialbedarfsplanung

Unter **Plan → Schedule → Flow settings → Warehouse transport** den Schalter **Reallocate released materials** einschalten. Alternativ bei geöffneten Einstellungen „Aktiviere dynamische Materialbedarfsplanung“ anfordern und den Vorschlag mit „Accept“ bestätigen. Der Schalter gilt für den gesamten Plan. Ohne Auswahl bleibt das bisherige Verhalten erhalten. Eine Kopie des Plans erlaubt den direkten Vergleich.

Wenn Restrollen eine ganze Harzcharge ersetzen, gibt der Lauf deren noch ungenutzte Rohstoffe und die Einsatzmaterialien der entfallenen Beschichtungen frei. Bei späterer Entscheidung über einen Film bleibt die bereits hergestellte Harzcharge im Verbrauch. Eine teilweise ersetzte Seite, die weiterhin eine frische Beschichtung benötigt, behält die Reservierungen dieser Beschichtung.

### Wie der Einkauf reagiert

- Die Planung verteilt nur tatsächlich verfügbares Material derselben Materialnummer. Ein verknüpfter Wareneingang muss seine Freigabe erreicht haben. Bei Verfall bis zum Bedarfszeitpunkt scheidet der Bestand aus.
- Der früheste noch offene Bedarf hat Vorrang. Bei gleichem Termin gilt die Reihenfolge im Plan. Bereits zur Vorbereitung oder Kommissionierung aufgerufene Vorgänge behalten ihre Zuteilung. Die Prüfung umfasst auch die nächste Woche eines mehrwöchigen Laufs.
- Die Restmenge aller Nutzer derselben Anforderung bestimmt die nötigen ganzen Gebinde. Ein angebrochenes Gebinde spart nicht automatisch einen Stellplatz. Bleibt ein bestelltes Gebinde nötig, kann ein neu frei gewordener Anteil nach Wareneingang und Freigabe dem nächsten Auftrag dienen.
- Bestätigte Bestellungen bleiben unverändert. Ohne zusätzliche Einkaufszeiten ist für automatisch erzeugte Anforderungen der geplante Eingangszeitpunkt die Grenze. Dann kann die Bestellprüfung bereits laufen. Eine verspätete Lieferung verlängert diese Frist nicht. Die Simulation versendet keine Bestellung.

### Vier Aufträge im Vergleich

Die [Werksprobe](../../apps/web/src/app/lean-or-leave/site-builder/week-dynamic.fixture.ts) ergänzt A01 und B01 aus V22.19 um C01 und D01. Für die drei betrachteten Materialien ist ein Tag Vorlauf hinterlegt. Bei der Entscheidung für B01 ist dessen Basisharz bereits eingetroffen.

| Material        | Was der Lauf ändert                                                                 | Vermiedene Bestellung |
| --------------- | ----------------------------------------------------------------------------------- | --------------------- |
| Basisharz       | C01 erhält die 125 kg von B01. D01 behält seine eigenen 125 kg.                     | 1 × 125 kg            |
| Oberfilmpapier  | Für D01 reichen die frei gewordenen 600 m aus zwei Beständen zur Deckung der Lücke. | 1 × 1.000 m           |
| Unterfilmpapier | Zwei vorhandene Zugänge decken die noch offenen Anteile von C01 und D01.            | 1 × 1.000 m           |

Alle vier Aufträge liefern zusammen 2.700 m². Die 250 kg vermiedene Mischmenge sind das gesamte Harzrezept. Die 125 kg weniger Einkauf betreffen eine einzelne Zutat. Die übrigen Zutaten bleiben je nach Gebinde und Bestellzeitpunkt im Bestand.

Unter **Plan → Orders → Delivery plan** zeigt „Inventory lots“ den Sollplan. Ein Material wählen und in „Simulation results“ die ursprüngliche Zuordnung mit der neuen vergleichen. Bei „Base resin“ bleiben drei von vier Zugängen. Aus „Demand“ lässt sich der einzelne B01-Bedarf von 125 kg bis auf 0 kg verfolgen. **Simulate → Results → Material reallocation** führt Freigabe, Umbuchung und Mengenänderung mit Uhrzeit und Losnummer auf. Die ursprüngliche Studie und ihre Lieferzusagen bleiben erhalten.

[Bedienvergleich](../../apps/web/e2e/plant-dynamic-materials.spec.ts) · [Werkswoche und Mehrwochenlauf](../../apps/web/src/app/lean-or-leave/site-builder/week-dynamic.test.ts) · [Bestandsprüfung](../../apps/web/src/app/lean-or-leave/site-builder/inventory-ledger.test.ts) · [Lager und Bestellfreigabe](../../apps/web/src/app/lean-or-leave/site-builder/inventory-runtime.test.ts)

## V22.21 · Bestellanforderung und Lieferantenbindung

Der Einkauf prüft eine Anforderung. Die Freigabe erlaubt die Bestellung bis zur geprüften Menge. Erst mit der Bindung an den Lieferanten steht die Menge fest. Der Wareneingang und die Freigabe für den Verbrauch folgen separat. Die Simulation verschickt keine Bestellungen.

### Zeiten am eingekauften Material einstellen

Unter **Model → Materials → Base resin → Edit → Handling & delivery** bleiben die drei Vorläufe getrennt.

| Feld                       | Beispiel | Wirkung                                                                                                                     |
| -------------------------- | -------: | --------------------------------------------------------------------------------------------------------------------------- |
| Delivery lead time (days)  |    1 Tag | Der Wareneingang soll einen Tag vor dem Bedarf liegen. Kurze Haltbarkeit kann diesen Puffer begrenzen.                      |
| Supplier lead time (h)     |     16 h | So lange vor der geplanten Ankunft muss die Bestellung verbindlich sein.                                                    |
| Purchase review window (h) |      4 h | So lange vor der geplanten Bindung startet die Prüfung im Einkauf. Die tatsächliche Bearbeitungszeit kommt aus dem Prozess. |

Die Stundenfelder erlauben ganze Werte von 0 bis 8.760 für Roh- und Verbrauchsmaterial. Sind beide leer oder null, gilt die bisherige Logik. Alternativ in „Materials“ mit „Include plant context“ anfordern „Setze für Base resin die Lieferantenbindung auf 16 Stunden und das Prüffenster auf 4 Stunden“. Beide Werte im Vorschlag kontrollieren und mit „Accept“ übernehmen. Beim Assistenten im einzelnen Formular anschließend „Save“ wählen.

Mit verknüpftem Einkauf entscheiden Prozess, Ressourcen und Freigabe über den tatsächlichen Zeitpunkt. Ohne eigenen Prüfschritt erfolgt die Freigabe bei Anforderung. Ein aktiver Planer muss zuvor den Plan freigeben. Eine verspätete Einkaufsfreigabe verschiebt die Bindung und die Ankunft um die Überschreitung des Prüffensters. Eine zusätzliche Lieferverzögerung zählt einmal. Ein abgelehnter Einkauf erzeugt keinen Wareneingang. Bestätigte Lieferungen behalten ihre Zusage. Im einzelnen Prozesstest entspricht Minute null dem Start der Anforderung.

### Was eine Minute ausmacht

In der [Werksprobe](../../apps/web/src/app/lean-or-leave/site-builder/purchase-timing.test.ts) mit A01, B01 und C01 ist „Reallocate released materials“ aktiv. C01 braucht am Donnerstag um 17:20 Uhr Basisharz. Der Zugang ist für Mittwoch um 17:20 Uhr geplant. Die Anforderung startet Dienstag um 21:20 Uhr. Bei rechtzeitiger Freigabe wird die Bestellung Mittwoch um 01:20 Uhr verbindlich.

| B01 gibt 125 kg frei | Wirkung auf C01                                                   | Zugänge Basisharz | Freier Bestand nach Freigabe |
| -------------------- | ----------------------------------------------------------------- | ----------------: | ---------------------------: |
| Mi 01:19 Uhr         | C01 übernimmt die Menge von B01. Die offene Anforderung entfällt. |                 2 |                         0 kg |
| Mi 01:20 Uhr         | Die gleichzeitige Bindung hat Vorrang.                            |                 3 |                       125 kg |
| Mi 01:21 Uhr         | C01 behält seine Bestellung. Die Menge aus B01 bleibt frei.       |                 3 |                       125 kg |

Alle drei Läufe liefern 2.100 m². Eine noch laufende Prüfung lässt auch nach dem Solltermin eine Kürzung zu. Bei Abbruch zählt die bereits geleistete Arbeit. Auch bei ausgeschalteter Umverteilung bleibt der freie Bestand sichtbar. Die Stundenwerte sind Annahmen für die Gegenprobe.

Unter **Plan → Orders → Delivery plan** das Material wählen und in „Inventory lots“ die geplanten Termine mit „Simulation results“ vergleichen. **Simulate → Results → Purchase timeline** zeigt die Zeitpunkte je Los auch vor Wochenbeginn. Stornierte Anforderungen bleiben nachvollziehbar. Überschuss zählt erst nach Wareneingang und Freigabe. Der Mehrwochenvergleich zählt die betroffenen Lieferungen, damit unterschiedliche Einheiten getrennt bleiben.

[Bedienvergleich](../../apps/web/e2e/plant-purchasing-time.spec.ts) · [Einzelprozess](../../apps/web/src/app/lean-or-leave/site-builder/purchase-trial.test.ts) · [Verknüpfter Einkauf und Wareneingang](../../apps/web/src/app/lean-or-leave/site-builder/inventory-runtime.test.ts)

## V22.22 · Warum wartet der Mischer?

**Ergebnis der Abdeckungsprüfung.** Die Prozessbausteine reichen aus, um bei identischer Materialwartezeit zwischen einem späten Einkauf, einer längeren Entladung und einer längeren Laborprüfung zu unterscheiden. Die Aussage gilt für die verknüpfte Materialversorgung im Testwerk. Eine lange Aktivität allein belegt noch keine vermeidbare Verzögerung.

### Dieselbe Charge viermal rechnen

Die [Teststudie](../../apps/web/src/app/lean-or-leave/site-builder/material-wait.fixture.ts) verwendet einen Auftrag A01 auf M2, eine Reservierung über 125 kg Basisharz und eine Werkswoche ab Montag 06:00 Uhr. Der Einkauf fordert um 07:00 Uhr an. Das Prüffenster und die anschließende Lieferzeit dauern je eine Stunde. Die Charge ruft das Material um 09:00 Uhr ab. In der Referenz dauern die drei geprüften Tätigkeiten je 60 Minuten. Jede Variante verlängert nur eine davon auf 180 Minuten.

| Variante | Betroffener Schritt                 | Wareneingang | Verfügbar | Wartezeit ab Abruf | Start M2 |
| -------- | ----------------------------------- | ------------ | --------- | -----------------: | -------- |
| Referenz | Keiner                              | Mo 09:00     | Mo 11:20  |            140 min | Mo 22:30 |
| Einkauf  | Purchase approval · 07:00 bis 10:00 | Mo 11:00     | Mo 13:20  |            260 min | Di 00:30 |
| Lager    | Unload truck · 09:05 bis 12:05      | Mo 09:00     | Mo 13:20  |            260 min | Di 00:30 |
| Labor    | Laboratory test · 10:10 bis 13:10   | Mo 09:00     | Mo 13:20  |            260 min | Di 00:30 |

Alle Läufe liefern 3.000 m². Die 260 Minuten bezeichnen die Wartezeit der Charge bis zur Verfügbarkeit des Materials. Ausgabe und Kommissionierung dauern weitere 15 Minuten, die anschließende Vorbereitung 655 Minuten. Der Mischer kann während der vorgelagerten Arbeit für andere Aufträge zur Verfügung stehen. Erst der Vergleich mit der Referenz zeigt den um **120 Minuten** späteren Mischstart.

### Den Befund überprüfen

Die isolierte Werksvorschau öffnet über **Import plant** auch eine Testwoche mit Auftrag und Einstellungen. Dafür eine einzelne JSON-Datei der aktuellen Engine ohne Ergebnisprotokoll oder Vergleich wählen. „Test week included“ prüfen und „Import as new plant“ wählen. Diese Kopie bleibt im Tab. Der normale Werksexport enthält weiterhin nur das Werk. Gespeicherte Auswertungen und ältere Dateien öffnet der private Arbeitsbereich weiterhin über „Import experiment file“.

1. Im Werk eine Materialversorgung mit Einkauf und Wareneingang verknüpfen und die Woche berechnen. Die oben genannten Werte gehören zur Teststudie. Ein vorhandener Entwurf behält seine eigenen Zeiten.
2. Unter **Plan → Orders → Delivery plan → Inventory lots** das Material wählen und „Simulation results“ öffnen. Auch **Simulate → Results** und die Losverfolgung unter „Replay“ zeigen „Material waits“.
3. Charge, Materiallos, Zeitfenster und Zuständigkeit abgleichen. „Check first“ nennt die längsten beobachteten Schritte auf dem zeitbestimmenden Pfad oder die Überschreitung eines bekannten Termins. Bei Gleichstand erscheinen mehrere Hinweise. Überlappende Intervalle dürfen nicht addiert werden.
4. Über „Open step“ in einem bearbeitbaren Werk den zugehörigen Prozessblock öffnen. Für die Gegenprobe in einer Kopie die feste „Duration (min)“ auf 60 zurücksetzen. Eine zeitgesteuerte Verbindung ist über den Übergang im Prozess zu bearbeiten. Gespeicherte Ergebnisstände bleiben schreibgeschützt.
5. Alternativ „Ask assistant“ wählen oder „Warum wartet der Mischer auf Material?“ eingeben. Die Antwort bezieht sich auf den ausgewählten Lauf und Filter. Im geöffneten Prozess mit Werkskontext etwa `Setze die Dauer von „Unload truck“ von 180 auf 60 Minuten` anfordern. Den Entwurf kontrollieren, mit „Accept“ bestätigen und den unveränderten Auftrag neu berechnen. Für die beiden anderen Varianten den passenden Schrittnamen einsetzen.

Die Probe mit zwei Zugängen zählt von Minute 180 bis 320 genau 140 Minuten, obwohl bereits bei Minute 240 eine Teilmenge freigegeben wird. Eine Quarantäne beendet den Versuch nach 130 Minuten Wartezeit ohne Ausgabe. Bei unbesetztem Einkauf endet die Beobachtung am Wochenende mit offenem Bedarf. Eine zeitgesteuerte Übergabe zwischen zwei Schritten kann selbst die längste Verzögerung sein.

[Prozess, Plan und Ergebnis](../../apps/web/src/app/lean-or-leave/site-builder/material-wait.test.ts) · [Anzeige](../../apps/web/src/app/lean-or-leave/site-builder/material-wait-view.test.ts) · [Assistent](../../apps/web/src/app/lean-or-leave/site-builder/assistant-material-wait.test.ts) · [Bedienvergleich](../../apps/web/e2e/plant-material-wait.spec.ts)

## V22.23 · Filmversorgung und Ausschuss

Die Tapeline braucht für den nächsten Lauf einen passenden Oberfilm und Unterfilm in ausreichender Länge. Beide müssen am Verbrauchsort vorliegen und vom Labor freigegeben sein. Die Harzchargen dürfen bei passendem Harzsystem verschieden sein. Unter „Tape supply“ zählt ein Satz erst, wenn beide Seiten bereitstehen. Die Zahl gilt für den gewählten Auftrag an dieser Linie zum Bedarfszeitpunkt. Ein verwendeter Satz entfällt beim nächsten Abruf. Für den Start müssen zusätzlich die Fasern bereitstehen.

### Versorgung prüfen

1. Die Testwoche über „Import plant“ und „Import as new plant“ in der Werksvorschau öffnen. **Plan → Orders → Compare simulated week → Tape supply** zeigt Filmseiten, Creeler und den gemeinsamen Start. Bei mehreren Läufen den betreffenden Vorgang wählen.
2. Unter **Processes → Creeling** die externe Bereitstellung einstellen. „Delay per creel“ belegt nach dem Laden die gewählte Station für die eingestellten Minuten. Bei „Delayed station“ bedeutet 0 alle Stationen. Eine gemeinsam genutzte Lieferung erfährt die Verzögerung nur einmal. Die Transportzeit folgt separat.
3. Im Assistenten etwa `Setze die Verzögerung an Creeler 1 auf 90 Minuten` anfordern, die beiden Werte prüfen und gemeinsam annehmen. Den Lauf neu berechnen. „Explain supply“ oder `Warum wartet die Tapeline?` erläutert den ausgewählten Vorgang.

Der Auftrag A01 auf T2 ist am Donnerstag um 00:40 Uhr gebucht. Am Mittwoch um 22:10 Uhr beginnt der eigenständige Abruf. Nach 45 Minuten Beladen und 60 Minuten Transport treffen die Fasern um 23:55 Uhr ein. Die Buchung lässt 45 Minuten Reserve.

| Eingriff in die Testwoche             | Terminbestimmender Eingang | Start T2 | Verschiebung |
| ------------------------------------- | -------------------------- | -------- | -----------: |
| Referenz                              | Fasern Mi 23:55            | Do 00:40 |        0 min |
| Nur Oberfilm später                   | Oberfilm Do 02:05          | Do 02:05 |       85 min |
| Nur Unterfilm später                  | Unterfilm Do 02:05         | Do 02:05 |       85 min |
| Creeler +45 min                       | Fasern Do 00:40            | Do 00:40 |        0 min |
| Creeler +46 min                       | Fasern Do 00:41            | Do 00:41 |        1 min |
| Unterfilm später und Creeler +160 min | Fasern Do 02:35            | Do 02:35 |      115 min |

Im letzten Fall fehlen nach Eintreffen des Unterfilms noch 30 Minuten bis zur Faserlieferung. Bei 130 Minuten Verzögerung am Creeler kommen beide Eingänge gleichzeitig um 02:05 Uhr. Die Auswertung nennt dann beide. Eine Sperre oder eine ausstehende Lieferung am Horizont lässt den Start offen.

### Gutmenge und Verbrauch abstimmen

Unter **Equipment → Recipes & BOM → Production scrap** gelten „Startup scrap“ für das Anfahren und „Changeover scrap“ für das unbrauchbare Ende des Laufs. Bestehende Rezepte starten mit null. Für den Assistenten den sichtbaren Rezept- oder Produktnamen und die Anlage angeben, etwa `Setze für Rezept „<Rezeptname>“ auf T1 den Anfahrausschuss auf 20 m und den Endausschuss auf 10 m.` Die Werte im Vorschlag kontrollieren und mit „Accept“ bestätigen.

In der siebten Testwoche gelten folgende frei gewählte Beispielwerte.

| Stufe                  | Anfahren | Ende | Wirkung                                                                                                           |
| ---------------------- | -------: | ---: | ----------------------------------------------------------------------------------------------------------------- |
| Mischer M2             |     2 kg | 3 kg | Von 250 kg gelangen 245 kg zur Abfüllung.                                                                         |
| Film je Seite          |     20 m | 10 m | Für 1.200 m Gutfilm werden je 1.230 m beschichtet. Beide Seiten benötigen zusammen 153,75 kg Harz.                |
| Tape je Lauf           |     20 m | 30 m | Zwei Rollen à 500 m benötigen zusammen je 1.050 m Oberfilm, Unterfilm und Faserbahn. Je Film bleiben 150 m übrig. |
| Slitter je Masterrolle |      5 m |  5 m | Bei einem Meter Breite entstehen zweimal 490 m², insgesamt 980 m².                                                |

Die Ausschussenden fallen pro durchgängigem Lauf einmal an. Eine weitere geschnittene Rolle im selben Lauf erzeugt keinen zusätzlichen Anfahrverlust. Ein Kern bleibt ein Stück je Rolle. Die Mindestrestmenge aus dem Materialstamm entscheidet separat über die weitere Verwendung. Ausschuss, unverbrauchter Bestand und vom Labor abgewiesene Rollen bleiben unterscheidbar. Die Beispielwerte sind keine Vorgabe für das Werk.

[Mengen- und Zeitgrenzen](../../apps/web/src/app/lean-or-leave/site-builder/tape-supply.test.ts) · [Creeler und Warteschlangen](../../apps/web/src/app/lean-or-leave/site-builder/support.test.ts) · [Rezeptprüfung](../../apps/web/src/app/lean-or-leave/site-builder/recipe-scrap.test.ts)

## Was gehört wohin?

Die folgende Aufteilung ist der Vorschlag für die nächsten Ausbaustufen. Die bestehenden Editor- und Laufzeitgrenzen sind in der [Architektur](ARCHITEKTUR.md) beschrieben.

| Ort                   | Dort gepflegte Regel                                                        | Verwendung im Prozess                                                                       |
| --------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Plant map             | Orte, Wege, Übergabepunkte, Stellplätze                                     | Herkunft und Ziel einer Bewegung, zulässige Belegung                                        |
| Materials             | Gebinde, Einheit, Lageranforderungen, Prüfanlass                            | Materialbezug, Mengen und notwendige Prüfung                                                |
| Equipment             | Rezept, Stückliste, Anlagenfreigabe, Phasen, Wechselzeiten                  | Ausführung auf der ausgewählten Anlage. Abweichungen für Versuche ausdrücklich kennzeichnen |
| People                | Schichten, Qualifikationen, verfügbare Personen und Geräte                  | Rolle, benötigte Qualifikation, tatsächliche Dauer der Bindung je Tätigkeit                 |
| Processes und Library | Reihenfolge, Entscheidungen, Ein- und Ausgänge, Meldungen, Wiederverwendung | Gemeinsame Definition mit lokalen Zuordnungen je Verwendung                                 |
| Plan                  | Aufträge, Termine, zugewiesene Abläufe und bekannte Informationen           | Wann ein Durchlauf angefordert wird und welchen Ausgang der Auftrag braucht                 |
| Simulate              | Ereignisse, Wartezeiten, Ressourcenbelegung und Ergebnis je Durchlauf       | Ursache der Wartezeit bis zur Regel im Modell zurückverfolgen                               |

**Gemeinsame Definition, getrennte Ausführung.** Eine Änderung der gemeinsamen Schritte zeigt vor der Bestätigung alle betroffenen Verwendungen. Material, Ziel oder eine andere ausdrücklich freigegebene Zuordnung können je Verwendung verschieden sein. Zwei Aufträge nutzen dieselbe Definition und teilen sich bei Bedarf ein reales Gerät. Jeder Auftrag behält sein eigenes Ergebnis. Einmal bestätigte Stammdaten werden referenziert. Unbekannte Zuordnungen bleiben sichtbar offen.

**Aufgabe des Assistenten.** Zuerst passende vorhandene Bausteine, Gruppen und Werkselemente finden. Bei mehreren passenden Objekten, unklarem Freigabeweg oder unklarer Reichweite gezielt nachfragen. In der Vorschau zeigen, welche Schritte, Verbindungen und anderen Verwendungen betroffen sind. Neue oder geänderte Modelle durch dieselben fachlichen Prüfungen schicken wie manuelle Eingaben. Fehlende Funktionen als Lücke ausweisen. Keine zweite Prozessdefinition in Chattext oder separatem Simulationscode führen.

## Abgrenzung und offene Entscheidungen

Der Einzelversuch und eine vollständig zugewiesene Gruppe in der Werkswoche können die Übergabe ausführen. Beim isolierten Gruppentest gelten äußere Eingänge als bereit. Eine Wochenzuordnung, die dadurch eine Voraussetzung des Material gate erfinden würde, wird mit einem Hinweis auf die fehlende Quelle abgewiesen. Die physische Belegung und die entnehmbare Menge sind im einzelnen Lieferablauf getrennt. Die Übergabe an einen eigenständigen Folgeauftrag erfordert eine eindeutige Herkunft.

1. **Restmengen.** Welche Bedingungen gelten nach dem Öffnen und Vorwärmen für die Freigabe angebrochener Gebinde?
2. **Bestandsübergabe.** Wie sollen Restmengen zwischen eigenständigen Lieferprozessen und der werksweiten Bestandsführung übergeben werden?
3. **Arbeit und Verfügbarkeit.** Wie sieht die Fachkraft, welche Person gerade gebunden ist und welches Ereignis sie freigibt? Die Gegenprobe ist ein fehlendes qualifiziertes Lagerteam bei freiem Produktionspersonal.
4. **Prüfbarkeit.** Für jeden neuen Baustein dieselbe Aufgabe manuell und per Assistenz vormerken. Positive und negative Verzweigungen, Wiederöffnen, Konflikte, Varianten und die Wirkung im verknüpften Wochenplan prüfen. Für stochastische Parameter bleibt der Ursprung der Verteilung nachvollziehbar.
