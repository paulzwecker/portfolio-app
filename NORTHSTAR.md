# NORTHSTAR · Portfolio Research

**Ein Investor betreut gemeinsam mit Agents sein Aktienuniversum, seine Finanzmodelle und sein Portfolio.** Die Agents verfolgen, was sich verändert, prüfen die Folgen für die Investmentthese und bereiten Entscheidungen vor. Der Investor legt die Strategie fest, hinterfragt Vorschläge und entscheidet über Modelle und Kapital.

[Zum nächsten Arbeitsschritt](ROADMAP.md) · [Entwicklungsstand](#entwicklungsstand) · [Plattformvision](docs/PRODUCT_VISION.md)

## Was der Investor morgens wissen will

1. **Was hat sich seit meinem letzten Besuch verändert?** Zuerst sehe ich wesentliche Ereignisse für meine Positionen, danach Chancen auf der Watchlist. Geprüfte Ereignisse ohne Handlungsbedarf bleiben nachlesbar.
2. **Was bedeutet das für meine Annahmen?** Von jeder Meldung gelange ich zum Originalbeleg, zur betroffenen These und zum konkreten Modellinput. Ich sehe, was unsicher ist und was meine Einschätzung widerlegen würde.
3. **Wo brauche ich eine Entscheidung?** Ich kann zustimmen, widersprechen oder eine Rückfrage stellen. Danach sehe ich, welche Bewertung gilt, was sie für mein Portfolio bedeutet und wann die nächste Prüfung ansteht.

**Erfolg erkennen wir daran**, dass der Investor nach einer Woche Abwesenheit jede wesentliche Änderung nachvollziehen kann. Er sieht auch, welche Quellen ausgefallen sind. Für den gesamten Ablauf genügen die App und seine fachlichen Entscheidungen.

## Der tägliche Ablauf

```mermaid
flowchart TD
    A["Mandat, Positionen und Watchlist"] --> B["Agents überwachen Quellen"]
    B --> C{"Daten aktuell und vergleichbar?"}
    C -->|Nein| D["Lücke anzeigen und erneut prüfen"]
    D --> B
    C -->|Ja| E["Ereignis mit Erwartungen vergleichen"]
    E --> F{"Folge für die These?"}
    F -->|Keine| G["Begründung und nächsten Termin speichern"]
    F -->|Unklar| H["Gezielt nachrecherchieren"]
    H --> C
    F -->|Wesentlich| I["Annahme in Agent Proposals"]
    I --> J["Investor prüft und entscheidet"]
    J --> K["Auswirkung auf Portfolio prüfen"]
    K --> G
    G --> B
```

Das **Investmentmandat** beschreibt Anlagehorizont, Renditeanforderung, Qualitätskriterien, Konzentrationsgrenzen und Risikopräferenzen. Ein Investor kann etwa 15 % jährliche Rendite anstreben. Dieser Wert gehört zum jeweiligen Mandat. Jeder Vorschlag nennt die verwendete Fassung und erklärt, welche Regel für die Entscheidung relevant war.

Für die Unternehmenssuche hält das Mandat fest, welche Geschäftsmodelle infrage kommen und wann eine Idee vertieft oder zurückgestellt wird. Geschäftsqualität und langfristige Beständigkeit werden getrennt beurteilt. Das erwartete Wachstum je Aktie, die Rendite zum heutigen Kurs und das strategische Gewicht beantworten jeweils eine eigene Frage. Der Investor kann begründete Ausnahmen nachvollziehen.

## Vom Quartalsbericht zur Modellrevision

**Beispiel Booking, hypothetisch.** Die gebuchten Übernachtungen wachsen langsamer als erwartet. Der Agent prüft zuerst Berichtszeitraum, Vergleichsbasis und Saisonalität. Der Investor vermutet einen Kalendereffekt. Die Rückfrage bleibt mit dem Vorschlag verbunden. Der Agent prüft die Gegenhypothese und erklärt, ob sie auch die langfristige Wachstumsannahme betrifft.

```mermaid
flowchart TD
    A["Bericht und vorherige Erwartung"] --> B["Abweichung und Gegenhypothesen prüfen"]
    B --> C["These, Szenario und Modellinput zuordnen"]
    C --> D["Bisherige und vorgeschlagene Werte berechnen"]
    D --> E{"Entscheidung in der Inbox"}
    E -->|Rückfrage| F["Antwort mit Quellen dokumentieren"]
    F --> B
    E -->|Ablehnen| G["Bisherige Revision bleibt gültig"]
    E -->|Annehmen| H{"Ausgangsrevision noch aktuell?"}
    H -->|Nein| D
    H -->|Ja| I["Neue Revision mit Belegen speichern"]
    G --> J["Entscheidung und Prüfgrund festhalten"]
    I --> J
```

Die Vorschau zeigt **alt und neu** für betroffene Annahmen, Bear-, Base- und Bull-Szenarien, gewichteten Fair Value und vergleichbare Renditekennzahlen. Sie trennt veröffentlichte Fakten, Interpretation und Modellannahme. Jede Bedingung hat einen beobachtbaren Auslöser für die nächste Prüfung. Bei veralteter Ausgangslage wird die Vorschau auf der gültigen Revision erneuert und erneut vorgelegt.

## Vom Modell zur Kapitalentscheidung

```mermaid
flowchart TD
    A["Neue Revision, Kurse oder verfügbares Kapital"] --> B["Bestand, Cash, Kurs und FX abgleichen"]
    B --> C{"Zielgewicht und Rendite vergleichbar?"}
    C -->|Nein| D["Fehlende Grundlage benennen"]
    D --> B
    C -->|Ja| E["Mandat, Risiken und Alternativen prüfen"]
    E --> F["Priorisierte Empfehlung mit Gegenargument"]
    F --> G{"Investor entscheidet"}
    G -->|Hinterfragen| E
    G -->|Abwarten| H["Nächsten Auslöser festlegen"]
    G -->|Ziel ändern| I["Ziel separat freigeben"]
    I --> J["Ist-Bestand erst nach bestätigter Buchung ändern"]
```

Eine Modellfreigabe verändert die Bewertung. Zielgewicht, tatsächlicher Bestand und Handelsentscheidung bleiben getrennt. Ein fehlendes Zielgewicht ist offen, ein ausdrücklich gesetztes Nullziel ist eine Entscheidung. Die App erteilt keine automatischen Orders.

## Vom Universum ins Portfolio

```mermaid
flowchart TD
    A["Unternehmen hinzufügen oder entdecken"] --> B["Identität, Listing und Strategie prüfen"]
    B --> C{"Vertiefung sinnvoll?"}
    C -->|Später| D["Grund und Wiedervorlage speichern"]
    D --> B
    C -->|Ja| E["Quellen, These und Erstmodell vorbereiten"]
    E --> F{"Investor prüft Erstmodell"}
    F -->|Überarbeiten| E
    F -->|Freigeben| G["Watchlist und Prüfkriterien"]
    G --> H["Mit bestehenden Positionen vergleichen"]
    H -->|Abwarten| G
    H -->|Kauf bestätigt und gebucht| I["Position laufend betreuen"]
    I --> J{"These verletzt?"}
    J -->|Nein| I
    J -->|Ja| K["Halten, reduzieren oder verkaufen prüfen"]
    K -->|Weiter investiert| I
    K -->|Verkauf vollständig gebucht| G
```

Der Aufwand wächst mit der Relevanz. Im Universum genügt ein begründetes Screening. Auf der Watchlist braucht es beobachtbare Kriterien. Für jede gehaltene Aktie erwarten wir eine belegte These, ein prüfbares Modell und eine sichtbare Überwachung. ETFs werden separat behandelt.

## Wer übernimmt was?

| Aufgabe           | Erwartetes Ergebnis für den Investor                                            |
| ----------------- | ------------------------------------------------------------------------------- |
| Koordination      | Eine priorisierte Inbox mit Zuständigkeit, Frist, Arbeitsstand und Blockaden    |
| Datenpflege       | Vergleichbare Zahlen mit Quelle, Definition, Zeitraum, Währung und Aktualität   |
| Research          | Relevanz, Gegenargumente und überprüfbare Bedingungen der These                 |
| Modellpflege      | Begründeter Vorschlag mit Ausgangsrevision und berechneten Auswirkungen         |
| Portfolioanalyse  | Einordnung von Rendite, Risiko, Gewicht und Alternativen unter demselben Mandat |
| Unternehmenssuche | Begründete Kandidaten mit nächstem Prüfschritt und Wiedervorlage                |

Diese Aufgaben dürfen sich auf die [bestehenden Agentenrollen](docs/research-agent-operations.md) verteilen. Sheets bleibt Modellarbeitsbereich, die API validiert und berechnet, PostgreSQL hält die akzeptierten Revisionen. Der Investor kann die vollständige Prüfung in der App durchführen. Quellen, Modellversionen und Entscheidungsverlauf bleiben über alle Schritte verknüpft.

## Entwicklungsstand

**Bewertung vom 12. Dezember 2026 · Gesamtziel ca. 55–60 %.** Die Werte sind qualitative Einschätzungen aus der Bestandsaufnahme von Repository, Deployments und Produktionsdaten. Sie sind weder Testabdeckung noch ein rechnerischer Mittelwert. Die durchgängige Nutzung im Alltag wiegt besonders schwer. Ein vollständiger produktiver Browserdurchlauf stand noch aus.

| Fähigkeit                                   | Zielerreichung | Wesentliche verbleibende Lücke                                |
| ------------------------------------------- | -------------: | ------------------------------------------------------------- |
| Portfolioverwaltung & Performance           |           90 % | Bestände, Buchungen und Stichtage laufend abgleichen          |
| Finanzmodellierung & Bewertung              |           85 % | Erstmodelle und weitere Modelltypen im Review unterstützen    |
| Unternehmensanalyse & Visualisierung        |           85 % | Vergleichbare Datentiefe über Unternehmen hinweg              |
| Datenbeschaffung & Aktualisierung           |           65 % | Internationale Quellen und verlässliche Aktualitätsprüfung    |
| Research & Investmentthesen                 |           55 % | Überprüfbare Thesen mit Modellinputs verbinden                |
| Portfolioallokation & Handlungsempfehlungen |           60 % | Fehlende Ziele und Betriebsnachweis nach Modellfreigabe       |
| Zusammenarbeit zwischen Nutzer und Agents   |           40 % | Live-Nachweis der gemeinsamen Modellprüfung                   |
| Automatische Modellpflege                   |           30 % | Vom Ereignis bis zur geprüften Modelländerung                 |
| Aktive Betreuung des Aktienuniversums       |           25 % | Kandidaten, Erstmodelle und Wiedervorlagen                    |
| Kontinuierlich arbeitende Agents            |           20 % | Regelbetrieb mit überprüfbaren Ergebnissen und Ausfallanzeige |

| Perspektive                           |     Fortschritt |
| ------------------------------------- | --------------: |
| Technische Infrastruktur              |            85 % |
| Analytische Fähigkeiten               |            80 % |
| Tatsächlich verfügbare Daten          |            65 % |
| Agentengestützte Zusammenarbeit       |            35 % |
| Autonome laufende Betreuung           |            20 % |
| **Gesamterreichung des Produktziels** | **ca. 55–60 %** |

**Messbare Ausgangslage.** 21 von 21 gehaltenen Einzelaktien hatten Modelle und Scores, 17 ein über den Standardvertrag revidierbares Modell, 16 ein Zielgewicht und 7 eine eigene Research-Revision. Es gab eine akzeptierte Agenten-Modellrevision. In den vorgesehenen Tabellen waren keine Research-Agenten-Arbeitsereignisse oder Execution Reviews erfasst. Das begrenzt den Nachweis des Dauerbetriebs.

**12. Dezember 2026 · [Operations und Booking](docs/operations-booking-check.md).** Die Positionsmatrix und der historische Quellenvergleich sind in PR #130 geprüft. Der Produktionsabgleich zeigt zeitliche Lücken bei Schlusskursen und europäischen Berichten. Eine automatische Modellpflege ist damit weiterhin offen.

**12. Dezember 2026 · [Gemeinsame Modellprüfung](docs/operations-booking-check.md#25--gemeinsame-modellprüfung).** Rückfragen, gemeinsame Szenarioentwürfe und die Übergabe an die Modellprüfung sind lokal für Schritt 2.5 getestet. Die produktive Abnahme mit Agent steht aus. Die Schätzwerte oben beziehen sich weiterhin auf die Bestandsaufnahme.

**Fortschreibung.** Nach jedem abgeschlossenen Meilenstein die betroffenen Zeilen mit Datum, neuem Nachweis und verbleibender Lücke aktualisieren. Den früheren Stand über Git nachvollziehbar halten. Für die laufende Priorisierung gilt die [Roadmap](ROADMAP.md). Eine neue Oberfläche allein belegt keinen laufenden Betrieb.

**12. Dezember 2026 · [Modellentscheidung](docs/operations-booking-check.md#26--modellentscheidung-absichern).** Der Investor kann aus dem Workspace eine Änderung prüfen, begründet annehmen oder ablehnen und die gespeicherte Entscheidung erneut öffnen. Nach einer Freigabe zeigt die [Allokationsprüfung](docs/operations-booking-check.md#27--allokation-nach-freigabe) das aktuelle Gewicht, das Ziel und eine rechnerische Empfehlung oder den Hinderungsgrund. Bestand und Ziel bleiben unverändert. Bei einer [begründeten Beibehaltung](docs/operations-booking-check.md#28--durchlauf-bis-zur-wiedervorlage) zeigt die Inbox die Anlegerentscheidung und den nächsten Prüfanlass getrennt vom Research. Der Ablauf ist lokal mit Testdaten geprüft. Der Betriebsnachweis mit einer regulären Entscheidung steht aus.

**15. Dezember 2026 · [Investmentmandat](docs/portfolio-dashboard.md#investment-strategy).** Mit dem Merge von [PR #142](https://github.com/paulzwecker/portfolio-app/pull/142) ist die Strategie in main pro Portfolio versioniert. Die gemeinsame Modellprüfung hält die verwendete Fassung und die Begründung fest. Der Wechsel zwischen zwei Fassungen ist lokal geprüft. Die produktive Abnahme, die Priorisierung von Kandidaten und der Kapitalvergleich stehen aus.

**15. Dezember 2026 · [Gemeinsame Abnahme](ROADMAP.md#2--p0--booking-vom-bericht-bis-zur-entscheidung).** Für Booking sind Rückfrage und begründete Beibehaltung im Betrieb belegt. Die Entscheidung liegt vor der Einführung des Mandats. Ob der Anleger den Bericht, die Begründung und den nächsten Prüfanlass auf Desktop und Mobilgeräten wiederfindet, ist noch offen.

**20. Dezember 2026 · Zusammenarbeit und Modellpflege.** Der Investor hat [Booking 2.8](ROADMAP.md#2--p0--booking-vom-bericht-bis-zur-entscheidung) für die Fortsetzung abgenommen. Die gemeinsame Prüfung hat eine reale Rückfrage mit begründeter Beibehaltung hervorgebracht. Bei [ASML und Adyen](docs/operations-booking-check.md#31--internationale-referenzfälle) sind die Quellen geprüft und der gemeinsame Review lokal belegt. Für die laufende Betreuung fehlen der Nachweis über mehrere Emittenten im Betrieb und der Wiederanlauf nach einem Ausfall.

**23. Dezember 2026 · [Modellpflege](docs/financial-models.md#source-aligned-scenario-revisions).** Der Investor hat den vereinfachten Abschluss ohne Änderung abgenommen. Ein belegtes Basisjahr verankert Y1 beim Speichern des Reviews. Für die vier zuvor nur einsehbaren operativen Szenariomodelle ist die direkte Revision mit Vorschau lokal geprüft. Die nächste Lücke ist der belegte Zusammenhang zwischen These, Gegenargument, Modellannahme und nächster Prüfung je Aktie.
