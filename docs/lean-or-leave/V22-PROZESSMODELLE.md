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
| 9      | Lkw 3 nutzt Rampe B für Trockenware.                                                        | Wird für ihn lokal ebenfalls A gewählt, reiht er sich dort ein.                                                |

Die drei Eingänge liegen außerhalb der Vorlage. Der Bearbeiter kann sie durch andere auslösende Ereignisse ersetzen. Die Zuordnung zur geeigneten Rampe erfolgt je Verwendung. Die erste freie **passende** Rampe aus mehreren Alternativen automatisch auszuwählen und über das Andocken hinaus zu halten, gehört zum nächsten Ressourcenschritt. Hier endet die Belegung mit der Übergabemeldung. Entladen, Buchen und Laborprüfung folgen später.

### Selbst prüfen

1. „Test this process“ öffnen. In „Schedule outlook“ auf Minute 10 gehen. Lkw 1 und 3 sind an verschiedenen Rampen, Lkw 2 wartet. Unter „Scenario inputs“ für den ersten Lkw „Clarification needed“ und für den zweiten „Reject“ auswählen. Die Klärung bindet eine andere Abteilung. Erst nach erfolgter Prüfung ist das jeweilige Ergebnis in der Wiedergabe bekannt.
2. In einer Gruppe „Linked process settings“ öffnen. Unter „This use only“ die Prüfdauer oder die Rampe ändern und erneut testen. „Reset to shared defaults“ entfernt die lokalen Werte. Um die Belegung auf der Werkskarte zu sehen, der Tätigkeit einen vorhandenen Werksort zuweisen. Ein Besuch endet am Modulausgang und erzeugt kein Flottenfahrzeug.
3. Über „Edit shared process → Module interface“ die Parameter, Besuchsart und benannten Eingänge und Ausgänge festlegen. „Apply to all“ zeigt die Reichweite der gemeinsamen Änderung. Im Modell über „Connect source“ bzw. „Connect destination“ die äußeren Schritte anschließen. Eine belegte Schnittstelle lässt sich erst nach dem Lösen der betreffenden Verbindung entfernen.
4. Im Assistenten beispielsweise „Ändere nur für den zweiten Lkw die Dokumentenprüfung auf sieben Minuten“ vorschlagen lassen. Den Wert in der Vorschau korrigieren, „Test draft“ verwenden und den Entwurf übernehmen oder ablehnen. Der lokale Demovorschlag arbeitet ohne externen Modellaufruf. Die gemeinsame Vorlage wird im gemeinsamen Editor geändert.
5. Für die Werkswoche pro unabhängigem Besuch einen eigenen Auftrag anlegen, die jeweilige Gruppe und deren erfolgreichen Ausgang auswählen. Der Freigabezeitpunkt des Auftrags ersetzt hier den äußeren Ankunftsversatz. So bleibt eine Ablehnung auf diesen Auftrag begrenzt.

### Plan, Prognose und tatsächliche Ausführung

Der Einzelversuch setzt den ursprünglichen Plan aus den Mittelpunkten der Zeitspannen, den wahrscheinlichsten Ergebnissen und den verfügbaren Kapazitäten zusammen. In „Step times“ stehen Beginn und Ende je Schritt nebeneinander. Die laufende Prognose berücksichtigt nur bis zur gewählten Minute bekannte Ereignisse. Dauert das Andocken länger als erwartet, verschiebt sich der erwartete Aufruf des nächsten Lkw an derselben Rampe. Ein früheres Ende kann Zeit zurückgewinnen. Die Prognose ändert weder Aufträge noch Reservierungen. Bei begrenzten Wiederholungen und benutzerdefinierten Datenfunktionen ist das Ereignisprotokoll maßgeblich.

Für die spätere Werksplanung sollen sich erwartete Laufzeiten aus Restmenge, aktueller Geschwindigkeit, Wechseln und tatsächlich gewählten Pausen ergeben. Eine Terminverschiebung allein löst keine Umplanung aus. Ein Vorschlag muss gegen die bereits ausgelösten Vorbereitungen geprüft werden. Dazu gehören Materialverfügbarkeit, Prüfstatus, Aufwärmen, Abkühlen und Reinigung. Ein sinnvoller Vergleich misst neben der Termintreue auch die Zahl geänderter Aufträge und bereits geleistete, dann verlorene Vorbereitung.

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

Der Einzelversuch und eine vollständig zugewiesene Gruppe in der Werkswoche können die Übergabe ausführen. Beim isolierten Gruppentest gelten äußere Eingänge als bereit. Eine Wochenzuordnung, die dadurch eine Voraussetzung des Material gate erfinden würde, wird mit einem Hinweis auf die fehlende Quelle abgewiesen. Die bestehende Bestandslogik des Wareneingangs führt die Freigabe weiterhin vor der abschließenden Bestandsbuchung. Die physische Belegung eines Stellplatzes durch schon eingelagerte, noch gesperrte Ware ist eine eigene Integrationsaufgabe.

1. **Ressourcen über mehrere Schritte.** Wie lange bleibt die Rampe für denselben Besuch belegt? In V22.2 sollen Anfordern, Belegen und Freigeben auch über mehrere Tätigkeiten getrennt prüfbar sein. Bei Ablehnung, Störung oder Abbruch dürfen keine Reservierungen liegen bleiben.
2. **Bestand und Status.** Wie bindet man physische Ankunft, Qualitätsentscheidung und erlaubte Entnahme an dasselbe Los? Die Gegenprobe ist ein einziger belegter Platz, der trotz vorhandener Menge noch keine Entnahme erlaubt. Ein späterer Statuswechsel darf die Menge nicht nochmals einbuchen.
3. **Arbeit und Verfügbarkeit.** Wie sieht die Fachkraft, welche Person gerade gebunden ist und welches Ereignis sie freigibt? Die Gegenprobe ist ein fehlendes qualifiziertes Lagerteam bei freiem Produktionspersonal.
4. **Prüfbarkeit.** Für jeden neuen Baustein dieselbe Aufgabe manuell und per Assistenz vormerken. Positive und negative Verzweigungen, Wiederöffnen, Konflikte, Varianten und die Wirkung im verknüpften Wochenplan prüfen. Für stochastische Parameter bleibt der Ursprung der Verteilung nachvollziehbar.
