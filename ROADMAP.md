# ROADMAP · Vom Portfolio zum betreuten Investmentprozess

[Produktziel und Entwicklungsstand](NORTHSTAR.md) · [Fachliche Verträge](docs/README.md) · [Frühere Roadmap und vollständiges Arbeitsprotokoll](https://github.com/paulzwecker/portfolio-app/blob/70c156580a0ec9e3a975f338fe010711f25a6c65/ROADMAP.md)

**Stand 21. Dezember 2026 · Phase 1 in #130 gemergt · 2.2–2.7 für Booking Holdings implementiert · 2.8 teilweise belegt · gemeinsame Abnahme auf Desktop und Mobilgeräten offen**

**[Strategie aus 4.1](docs/portfolio-dashboard.md#investment-strategy)** · [PR #145](https://github.com/paulzwecker/portfolio-app/pull/145) und [PR #146](https://github.com/paulzwecker/portfolio-app/pull/146) sind gemergt. Unternehmensthesen und Thesis Breakers teilen sich ein [Investment Paper](docs/investment-thesis.md#investment-papers). Der Modellreview liefert einen Textvorschlag. Die Veröffentlichung einer neuen Paper-Version bleibt eine eigene Entscheidung. Die Portfoliostrategie bleibt im eigenen Tab und als Kontext für den Review erhalten. Die gemeinsame Abnahme für 2.8 bleibt offen.

**Investment Paper und Agents** · [Modellauswahl und Vergleich](docs/agent-routing.md) aus #150 sind auf Render aktiv. Die neue Warteanzeige und längere Zeitlimits sind für die Abnahme vorbereitet. Beim Microsoft-Vergleich bleiben Entwurf, Datenbasis und Reasoning gleich. Neben der inhaltlichen Qualität prüfen wir Antwortzeit, Kosten, Teilfehler und die unveränderte Ausgangsversion. Die Abnahme von 2.8 bleibt offen.

Die wichtigste offene Frage ist, ob der Investor eine neue Unternehmensmeldung bis zur begründeten Portfolioentscheidung in der App bearbeiten kann. Zuerst stellen wir die Datenlage fest. Danach führen wir diesen Ablauf einmal vollständig durch, bevor wir ihn auf alle Positionen ausweiten.

**[Gemeinsame Anmeldung](docs/clerk.md)** · Die Korrektur aus [#166](https://github.com/paulzwecker/portfolio-app/pull/166) ist produktiv. Der Eigentümer hat bestätigt, dass die Bestände nach der Anmeldung wieder sichtbar sind. Andere Konten erhalten keinen Zugang zum privaten Depot.

**App-Navigation** · Der [App Hub](docs/architecture/personal-universe.md#web-routing) verlinkt LF Detail und Lean or Leave. In [Lean or Leave](docs/architecture/personal-universe.md#lean-or-leave) laufen zwei Prepreg-Linien über 21 Schichten. Das Werksetup steuert die Annahmen für Materialfluss, Personal, Labor und Kosten. Die Einführung bleibt öffentlich und das Spiel geschützt. Die gemeinsame Vorschau auf dem Handy prüfen. Die Abnahme von 2.8 bleibt der nächste Portfolio-Schritt.

**LF Detail** · Die [Kamerafahrt mit dem Porsche 911 Turbo S](docs/architecture/personal-universe.md#web-routing) führt von der Fronthaube über den geöffneten Heckdeckel ins Cockpit. Beide Filme enthalten 342 Bilder. Die fünf Haltepunkte haben passende Standbilder. V3.2 hält bei langer Ladezeit das Foto sichtbar und setzt die Animation mit der nächsten Geste an der aktuellen Station fort. Lokale WebKit-Tests mit 3,3 Sekunden Verzögerung bestätigten den Wiedereinstieg bei 390 × 844 und 1320 × 825 Pixeln. Beide 3D-Dateien bleiben privat. Als Nächstes die Übergänge auf einem echten Smartphone prüfen. Der direkte Versand bleibt bis zur Bestätigung des Werkstattkontakts offen.

**Lean or Leave** · Für den Site Builder gelten ein eigener [Northstar](docs/lean-or-leave/NORTHSTAR.md) und eine [Roadmap mit Testaufgaben](docs/lean-or-leave/ROADMAP.md). In der ersten Vorschau prüfen wir Werkskarte, produktabhängige Lieferungen und die Besetzung der Frühschicht.

**[Blattwerk](docs/plants.md)** · Der geschützte Pflegekalender unter `/plants` führt Gießen, Trockendünger und Fotohistorie lokal im Browser. Desktop- und Mobiltests mit simulierten Modellantworten decken Pflege, Fotovergleich und Wiederherstellung ab. Abnahme mit echten Pflanzenfotos und Freigabe stehen aus.

**[Gemeinsamer Paper-Editor](docs/investment-thesis.md#investment-papers)** · Aus Thesis & risks, Valuation → Narrative und dem Annahmenreview lässt sich derselbe Entwurf im Browser-Tab fortsetzen. Eingeklappte Seitenleisten zeigen sichtbare Kapitel und den Agentenstatus. Die Freigabe der Modellannahmen bleibt separat. Desktop und Mobilansicht sind lokal getestet. Die Abnahme mit einem echten Vorschlag steht aus.

**[Besucheransicht](docs/clerk.md#visitor-view)** · [#168](https://github.com/paulzwecker/portfolio-app/pull/168) zeigt öffentlich Namen, Kürzel und gerundete Depotgewichte. Für alle acht Portfolio-Tabs ist eine getrennte Freigabe vorbereitet. Lokal mit Testdaten geprüft sind Navigation, Prozentwerte und Zugriffsschutz. Die erweiterte Veröffentlichung und der Vergleich mit der Eigentümeransicht stehen aus.

## Wie wir den nächsten Schritt wählen

1. Fehler, die Bestände, Bewertungen oder Freigaben verfälschen können, zuerst beheben.
2. Den frühesten offenen Schritt wählen, dessen Voraussetzungen erfüllt sind. Innerhalb eines Schritts hat die größte Lücke im Anlegerablauf Vorrang.
3. Bei einer Blockade den Grund, die benötigte Entscheidung und den nächsten unabhängigen Schritt hier festhalten. Quellenarbeit für Booking kann während einer ausstehenden Betriebsfreigabe beginnen.
4. Eine neue Idee vorziehen, wenn sie einen nachgewiesenen Engpass beseitigt. Zusätzliche Einzelansichten, neue Services und der Ausbau des App Hub warten, solange sie keinen dieser Schritte ermöglichen.

**Arbeitsregel.** Ein Kästchen steht für ein überprüfbares Ergebnis. Bestehende Funktionen zuerst prüfen und wiederverwenden. Für jeden Schritt getrennt festhalten, was implementiert, lokal getestet, an realen Quellen geprüft und im Betrieb bestätigt wurde. Erst bei erfülltem Kriterium abhaken. Nach jedem Arbeitspaket den Einstieg oben und das kurze Protokoll unten aktualisieren.

## 1 · P0 · Verlässliche Ausgangslage

**Ziel:** Für jede Position ist sichtbar, welche Aussage heute belastbar ist.

- [x] **1.1 Bestand aufnehmen.** Aktive Web- und API-Version, Schema und produktive Daten lesend abgleichen. Je Position letzten Bestand, Buchungsstand, Schlusskurs, benötigte FX-Kurse, Berichtsperiode, Modellrevision und Zielstatus erfassen. Für Adyen und Syensqo Berichte sowie die fünf vorgesehenen Syensqo-Bedingungen einzeln nachweisen oder als offen markieren.
- [x] **1.2 Abdeckung sichtbar machen.** Die Bestandsaufnahme in der App pro Unternehmen anzeigen. Je Datenart Quelle, Solltermin, letzten Erfolg, fehlende Zuordnung und nächste Aktion nennen. Einen ausgefallenen Abruf und eine erfolgreiche Prüfung ohne neue Daten unterscheidbar testen.
- [x] **1.3 Betrieb prüfen.** Für Kurse, FX, SEC, europäische Berichte und Agentenaufträge den tatsächlichen Auslöser, Umfang und letzten Lauf ermitteln. Eine Lücke gezielt nachstellen, erneut prüfen und die Wiederherstellung ohne Duplikate belegen.

[Nachweis für 1.1–1.3](docs/operations-booking-check.md) mit lesendem Produktionsabgleich und lokalem Wiederanlauf. Die Freigabe und die Kontrolle im laufenden Betrieb stehen aus.

**Betriebsansicht · 12.12.2026** Die vier Ansichten in [Operations](docs/recurring-operations.md#operations-dashboard) bündeln Zeitpläne, Auslöser und Aufträge. Tabellen und Detailansichten wurden mit Testdaten auf Desktop und Mobilgeräten geprüft. Die Abnahme mit laufenden Diensten steht aus.

**Abnahme:** Alle aktuell gehaltenen Positionen erscheinen genau einmal mit erklärbarem Datenstand. Fehlende Werte bleiben sichtbar. Ein Nutzer kann von einer Warnung zur Ursache gelangen. Der Vergleichsstand umfasst 21 Aktien und einen ETF.

## 2 · P0 · Booking vom Bericht bis zur Entscheidung

**Investment Case · 14.12.2026** [Modellthese im Review](docs/operations-booking-check.md#investment-case) lokal umgesetzt. Modellansicht, Review und Agent teilen sich die geprüfte Argumentation derselben Modellrevision. Private Entwürfe bleiben bis zur inhaltlichen Prüfung getrennt. Die produktive Abnahme von 2.8 steht aus.

**Mobilansicht · 14.12.2026** Die [Portfolio-Übersicht](docs/portfolio-dashboard.md#information-architecture) verlinkt offene Vorschläge über ihre Anzahl. Die Diskussion zeigt die vollständige Begründung. Bestätigte, vollständige Bestände bleiben bis zur Änderung gültig. Die Fristen für Kurse und FX gelten weiter.

**Workspace · 13.12.2026** [Interaktive Modellprüfung](docs/operations-booking-check.md#25--gemeinsame-modellprüfung) lokal umgesetzt. Belegvorschau, Diskussion, Modellbegründung, Chart und schrittweise Änderungen sind gemeinsam prüfbar. Als Nächstes folgt die Designprüfung auf Desktop und Handy.

**PC-Review · 13.12.2026** [Agent Proposals und Kalender](docs/operations-booking-check.md#25--gemeinsame-modellprüfung) lokal umgesetzt. 18 Browserprüfungen auf Desktop und Mobilgeräten, 30 gezielte Backend-Tests und 882 Web-Tests bestanden. Die erste Fassung wurde mit #140 gemergt. Die produktive Abnahme bleibt offen.

**Voraussetzung:** Der Datenstand für Booking ist bekannt. Vor Beginn den offenen [Booking-Entwurf #45](https://github.com/paulzwecker/portfolio-app/pull/45) mit dem aktuellen Hauptzweig abgleichen. Die akzeptierte Revision 2 aus der Bestandsaufnahme vor Verwendung erneut prüfen.

- [x] **2.1 Ausgangslage festhalten.** Für Room Nights eine datierte Erwartung, Definition, Quelle, These und betroffene Modellannahme verknüpfen. Ein reales historisches Quartal mit dem damals verfügbaren Wissen auswählen. Spätere Informationen ausschließen.
- [x] **2.2 Meldung erkennen.** Den Bericht einlesen und einen belegten Prüfauftrag erzeugen. Derselbe Bericht darf bei Wiederholung keinen zweiten Auftrag erzeugen. Eine Korrektur muss als neue Fassung erkennbar sein.
- [x] **2.3 Relevanz prüfen.** Abweichung und mögliche Kalendereffekte erklären. Je einen Fall mit Handlungsbedarf, ohne Änderungsbedarf und mit unzureichenden Belegen testen. Jeder Fall endet mit einer Begründung oder einer sichtbaren offenen Frage.
- [x] **2.4 Vorschau erstellen.** Die [bestehende Modellrevision-API](docs/agent-model-revision-proposals.md) verwenden. In der Inbox Quelle, bisherige und neue Annahme, Szenarien, Fair Value und vergleichbare Rendite zeigen. Vor Freigabe bleibt das akzeptierte Modell unverändert.
- [x] **2.5 Rückfrage bearbeiten.** Der Investor hinterfragt die Saisonalität. Der Agent prüft die Gegenhypothese und antwortet im selben Vorgang. Alte und neue Vorschläge samt Belegen bleiben lesbar.
- [x] **2.6 Entscheidung absichern.** Annahme, Ablehnung, wiederholte Übermittlung und zwischenzeitlich geänderte Ausgangsrevision testen. Nur die gültige Freigabe erzeugt genau eine neue Revision. Konflikte erfordern eine aktualisierte Vorschau.
- [x] **2.7 Portfolio einordnen.** Nach einer Freigabe die [Allokationsprüfung](docs/execution-pace.md) mit aktuellen Daten auslösen. Empfehlung oder konkreten Hinderungsgrund anzeigen. Zielgewicht und Bestand bleiben unverändert.
- [ ] **2.8 Durchlauf belegen.** Auf Desktop und Mobilgeräten den Weg von der Meldung bis zum nächsten Prüftermin nachvollziehen. Historische Wiederholung und echten Betrieb getrennt protokollieren. Für den Betriebsnachweis eine reguläre Entscheidung des Investors verwenden.

**Stand 2.8.** [Lokaler Durchlauf und Produktionsabgleich](docs/operations-booking-check.md#28--durchlauf-bis-zur-wiedervorlage) sind dokumentiert. Der lesende Abgleich am 15. Dezember bestätigt für Booking Q3 eine Rückfrage und die begründete Beibehaltung vom 13. Dezember zur aktiven Revision 2. Den Verlauf auf Desktop und Mobilgeräten vom Bericht bis zum nächsten Prüfanlass nachvollziehen. Für einen neuen Durchlauf einen offenen Fall wählen und die Entscheidung nur einmal erfassen. Keine Modelländerung zu Testzwecken.

**Abnahme:** Der Investor kann ohne Shell, Datenbankeingriff oder manuelle Dateiübergabe prüfen, diskutieren und entscheiden. Vom Ergebnis führt ein nachvollziehbarer Weg zurück zum Bericht. Eine begründete Beibehaltung ist ein gültiger Abschluss.

## 3 · P1 · Laufende Betreuung aller Aktien

**Voraussetzung:** Der Booking-Ablauf aus Phase 2 funktioniert. Jede Erweiterung wird am selben Ablauf gemessen.

- [ ] **3.1 Übertragbarkeit prüfen.** Mit ASML und Adyen abweichende Berichtsperioden, Quellen und KPI-Definitionen testen. Dieselbe Oberfläche und denselben Prüfprozess verwenden.
- [ ] **3.2 Modelllücken schließen.** Für die vier Aktien mit ausschließlich quellenbasierten Szenariomodellen über einen geeigneten Revisionsweg entscheiden. Je Methode Vorschau und Rechenübereinstimmung prüfen. Methodenwechsel separat begründen und freigeben.
- [ ] **3.3 Research vervollständigen.** Pro Aktie These, Gegenargument, widerlegbare Bedingung, Modellbezug und nächsten Prüftermin erfassen. In kleinen Gruppen arbeiten und die Abdeckung nach jeder Gruppe aktualisieren.
- [ ] **3.4 Regelbetrieb nachweisen.** Aufträge, Wiederholungen, Fehler und begründete Abschlüsse im Activity Center sichtbar machen. An zwei aufeinanderfolgenden planmäßigen Läufen und einem Ausfalltest prüfen, dass kein Auftrag unbemerkt verloren geht.
- [ ] **Agent-Builder für den späteren Ausbau.** Unter Operations soll `/agents` einen visuellen Editor für eigene Agenten öffnen. Nutzer verbinden Zeitplan oder Ereignis, Datenquellen, Modellauftrag und Ergebnis. Vor Aktivierung einen Testlauf prüfen. Ausführung und Fehler müssen in der Agents-Tabelle von `/operations` sichtbar sein. Modelländerungen bleiben freigabepflichtig.

**Abnahme:** Jede aktuell gehaltene Einzelaktie hat eine überprüfbare These, ein revidierbares Modell und eine nachgewiesene Überwachung. Den ETF separat auf Preis-, Bestands- und Performanceabdeckung prüfen.

## 4 · P1 · Entscheidungen für das Gesamtportfolio

**15.12.2026** · Anlagehorizont, Renditeziel und sieben fachliche Kriterien sind im Entwurf von PR #142 bearbeitbar. Agentenkontext und Review-Historie verwenden die zugehörige Version. Die Hinweise im Universum und bei der Allokation ändern keine Ränge oder Gewichte. Die produktive Prüfung steht aus.

- [ ] **4.1 Mandat versionieren.** Anlagehorizont, Renditeanforderung, Qualitäts- und Risikoregeln bearbeitbar machen. Ein alter Vorschlag muss mit seiner damaligen Mandatsfassung nachvollziehbar bleiben.
- [ ] **4.2 Zielgewichte klären.** Die fünf ursprünglich offenen Ziele erneut ermitteln und einzeln zur Entscheidung vorlegen. Unentschieden, explizites Nullziel und positives Ziel getrennt behandeln.
- [ ] **4.3 Kapital priorisieren.** Bei neuer Bewertung, neuem Cash oder geänderten Risiken Alternativen, Konzentration und Abwarten prüfen. Nur vergleichbare Renditen verwenden. Fehlende Voraussetzungen je Position erklären.
- [ ] **4.4 Empfehlung hinterfragen.** Ein Gegenargument bis zur aktualisierten Empfehlung verfolgen. Nachweisen, dass weder Rückfrage noch Modellfreigabe eine Buchung oder eine Zieländerung auslöst.

**Abnahme:** Der Investor kann für einen zusätzlichen Geldbetrag die erste Alternative, die verworfenen Optionen und den nächsten Prüfauslöser unter seinem Mandat erklären.

## 5 · P2 · Das Aktienuniversum aktiv betreuen

- [ ] **5.1 Screening einführen.** Unternehmen anhand des Mandats priorisieren. Für jeden ausgewählten Kandidaten den Grund und für zurückgestellte Fälle einen Termin oder Auslöser speichern.
- [ ] **5.2 Erstmodell ermöglichen.** Ein bisher unmodelliertes Unternehmen aus der App aufnehmen. Listing, Währung, Quellen, These und Modellmethode bestätigen. Eine erste Bewertung vorschlagen und separat freigeben. Dubletten verhindern.
- [ ] **5.3 Watchlist betreuen.** Einen Bewertungs- oder Thesenauslöser erkennen, Kandidaten mit gehaltenen Aktien vergleichen und die Entscheidung dokumentieren.
- [ ] **5.4 Lebenszyklus schließen.** Aufnahme, bestätigten Kauf, laufende Prüfung, vollständigen Verkauf und Wiedervorlage durchspielen. Research und frühere Entscheidungen bleiben erhalten.

**Abnahme:** Der gesamte Lebenszyklus eines neuen Unternehmens funktioniert in der App. Die Aufnahme auf die Watchlist verändert keine Bestände.

## Nachweise und Pflege

| Datum      | Nachweis                                                                                                                                                                                                                                                                      | Konsequenz                                                                                                                                                                   |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 12.12.2026 | [Bestandsaufnahme](NORTHSTAR.md#entwicklungsstand) mit einer akzeptierten Agentenrevision und ohne protokollierte Research-Agenten-Arbeitsereignisse                                                                                                                          | Dauerbetrieb bleibt nachzuweisen.                                                                                                                                            |
| 12.12.2026 | [PR #130](https://github.com/paulzwecker/portfolio-app/pull/130) · 1.1 und 1.2 in Arbeit. [Operations](docs/recurring-operations.md#operations-dashboard) mit Laufhistorie, Positionsdaten und Aktualisierung lokal geprüft. Web auf #129, API auf #127, Schema 59a2c6e7d840. | Europäische Daten und fünf Syensqo-Bedingungen erneut abgleichen. Je Position Berichtsperiode und Modellrevision ergänzen. Produktivnachweis und Wiederanlauf aus 1.3 offen. |
| 12.12.2026 | [Abdeckung und Booking](docs/operations-booking-check.md) · 1.1–1.3 und 2.1 geprüft. Historische Inbox mit Quellenvergleich und Korrektursperre.                                                                                                                              | Versionierten Auftrag aus 2.2 absichern, Gegenhypothese prüfen. Produktivabnahme getrennt führen.                                                                            |
| 12.12.2026 | [Booking 2.2–2.4](docs/operations-booking-check.md) · Q3-Beurteilung lesend bestätigt. Entwürfe mit Korrekturstatus, drei Ergebnisarten und Modellvorschau.                                                                                                                   | Produktivabnahme getrennt. Als Nächstes Rückfrage zur Saisonalität im selben Vorgang.                                                                                        |
| 12.12.2026 | [Gemeinsame Modellprüfung 2.5](docs/operations-booking-check.md#25--gemeinsame-modellprüfung) · Rückfragen, Zellverlauf, Entwurf und Vorschlag lokal mit PostgreSQL und im Browser geprüft.                                                                                   | Migration und Live-Agent noch offen. Nächster Schritt 2.6 mit Freigabe und Konfliktprüfung.                                                                                  |
| 12.12.2026 | [Modellentscheidung 2.6](docs/operations-booking-check.md#26--modellentscheidung-absichern) · Parallele Übermittlung, Ablehnung, Vorschau und Konflikte lokal mit PostgreSQL geprüft.                                                                                         | Produktivabnahme offen. Als Nächstes 2.7 mit Allokationsprüfung.                                                                                                             |
| 12.12.2026 | [Allokationsprüfung 2.7](docs/operations-booking-check.md#27--allokation-nach-freigabe) · Rechner, Sperrgründe und unveränderte Bestände lokal geprüft. Historische Wiedervorlage auf Desktop und Mobilgeräten mit Testdaten geprüft.                                         | 2.8 bleibt für den Betriebsnachweis mit einer regulären Entscheidung offen.                                                                                                  |
| 12.12.2026 | [Wiedervorlage 2.8](docs/operations-booking-check.md#28--durchlauf-bis-zur-wiedervorlage) · Beibehaltung vom Bericht bis zum erneuten Öffnen mit lokaler API und PostgreSQL geprüft.                                                                                          | Produktivdaten lesend abgeglichen. Der Betriebsnachweis bleibt offen, bis eine echte Entscheidung und ihr Ergebnis in der App bestätigt sind.                                |
| 13.12.2026 | [Interaktive Modellprüfung 2.5–2.8](docs/operations-booking-check.md#25--gemeinsame-modellprüfung) · Vorschau, Chat, Chart, Undo und Redo mit Testdaten geprüft. 14 Browserprüfungen, 882 Web-Tests und 26 gezielte Backend-Tests.                                            | Entwurf gemeinsam prüfen. Die echte Anlegerentscheidung für 2.8 bleibt offen.                                                                                                |
| 14.12.2026 | [Mobilansicht und Bestandsprüfung](docs/portfolio-dashboard.md#information-architecture) · 12 lokale Browserprüfungen, darunter die Zeitraumwahl mit 320, 360, 390 und 412 Pixeln Breite. 882 Web-Tests bestanden.                                                            | Feedback im offenen PR sammeln. Die produktive Entscheidung für 2.8 bleibt offen.                                                                                            |
| 14.12.2026 | [Investment Case in PR #142](https://github.com/paulzwecker/portfolio-app/pull/142) · 2.5 und 2.6. Vorschau, Revisionsbindung und Gesprächskontext lokal geprüft.                                                                                                             | Inhalte je Modell fachlich prüfen und nach Freigabe veröffentlichen. Anschließend den Review mit einer belegten Gegenposition testen.                                        |
| 15.12.2026 | [Investmentmandat 4.1 in PR #142](docs/portfolio-dashboard.md#investment-strategy) · Desktop, Mobilansicht und isoliertes PostgreSQL mit Fassungswechsel und konkurrierender Änderung geprüft.                                                                                | Migration und Mandat getrennt freigeben. Bei 2.8 die damalige Fassung aus dem Entscheidungsverlauf öffnen.                                                                   |
| 15.12.2026 | [Merge #142](https://github.com/paulzwecker/portfolio-app/pull/142) · 2.8. Rückfrage und Beibehaltung für Booking im Betrieb bestätigt.                                                                                                                                       | Nach Auslieferung den Verlauf auf beiden Geräten prüfen und einen offenen Review gemeinsam durchlaufen.                                                                      |
| 18.12.2026 | [Strategie als Dokument](docs/portfolio-dashboard.md#investment-strategy) · 4.1. Lokaler Test mit PostgreSQL für Versionshistorie und Agentenkontext. Editor, Import, Entwurf und Konflikt auf Desktop und Mobilgeräten mit Testdaten geprüft.                                | API vor Web ausliefern. Bei 2.8 die richtige Fassung im aktuellen Review und im früheren Vorschlag abgleichen.                                                               |
| 18.12.2026 | [Strategie mit Agent bearbeiten](docs/portfolio-dashboard.md#working-with-the-strategy-agent) · 4.1. Auswahl, Wiederherstellung und Veröffentlichung auf Desktop und Mobilgeräten mit Testantworten geprüft. PostgreSQL-Test für parallele Veröffentlichung.                  | Auf PR #145 aufgebaut. Nach dessen Merge auf main abgleichen und CI prüfen. Agent mit freigegebenem Beispiel live abnehmen.                                                  |
| 18.12.2026 | [Research-Dokumente](docs/investment-thesis.md#editing-research-documents) · 4.1 und 2.8. Entwürfe, englische Vorschläge und Versionsvergleich. Lokaler PostgreSQL-Test für Quellen und Modellbindung.                                                                        | Nach Freigabe API und Web ausliefern. Übersetzung, Konflikt und vollständigen Assessment-Ablauf gemeinsam prüfen.                                                            |
| 19.12.2026 | App Hub · [Lean or Leaf](https://github.com/paulzwecker/portfolio-app/pull/152). Simulation mit fiktiven Daten, Zugriffsschutz, Wochenbilanz und lokaler Spielstand auf Desktop und Mobilgeräten lokal getestet.                                                              | In der Vorschau vom Hub ins Werk wechseln und eine Woche auf dem Handy spielen. Produktionsfreigabe offen.                                                                   |
| 19.12.2026 | App Hub · [Lean or Leave](apps/web/e2e/lean-or-leave.spec.ts). Zwei Linien mit Batch-Betrieb, Changeover, Funkentscheidungen und neuem Spielstand. Lokale Tests für Mobile und Desktop.                                                                                       | Vorschau für alte und neue Spieladresse abnehmen. Produktionsfreigabe offen.                                                                                                 |
| 20.12.2026 | App Hub · [Lean or Leave](apps/web/e2e/lean-or-leave.spec.ts). Editierbare Prepreg-Woche mit 21 Schichten, Kühlkette und Losverfolgung. [Modelltests](apps/web/src/app/lean-or-leave/engine.test.ts) für Freigaben, Rüstzeiten, Nacharbeit und Wiederherstellung.             | Auf dem Handy die Sandbox mit geänderter Freezer-Kapazität spielen. Werkswerte abgleichen und Vorschau abnehmen.                                                             |
| 20.12.2026 | App Hub · [Clerk](docs/clerk.md). Eigentümer in der Vorschau bestätigt. Lokal mit Testdepot geprüft, dass fremde Konten, falsche Depot-IDs und mehrdeutige Zuordnungen gesperrt bleiben.                                                                                      | Produktionskonto verifizieren, Live-Konfiguration freigeben und bestehendes Depot nur lesend prüfen.                                                                         |
| 21.12.2026 | App Hub · [Besucheransicht](docs/clerk.md#visitor-view). Acht Tabs mit Prozentwerten. [Zugriffstests](apps/api/tests/test_clerk_session.py) und [Browsertests](apps/web/e2e/production-access.spec.ts) lokal bestanden.                                                       | Freigabe für den erweiterten Umfang prüfen, danach getrennt aktivieren und mit dem privaten Depot abgleichen.                                                                |

Für neue Einträge Schritt, Datum, Link auf PR oder Prüfbericht, Umfang, verbleibende Lücke und nächsten Schritt festhalten. Private Depotdaten und Zugangsdaten bleiben außerhalb des Repos. Lange Prüfprotokolle auslagern. Am Phasenende die Bewertung in der NORTHSTAR mit dem neuen Nachweis abgleichen.

**19.12.2026 · [Blattwerk](docs/plants.md)** · Zwölf Browserprüfungen einschließlich App Hub und Zugriffsschutz bestanden. Die Fotoanalyse muss noch mit echten Aufnahmen geprüft werden.

**20.12.2026 · [Lean or Leave](docs/lean-or-leave/ROADMAP.md)** · Die erste Runde prüft am [Beispielwerk](docs/lean-or-leave/BEISPIELWERK.md), welche Werte an die Anlage und welche an den Arbeitsgang gehören. Rückmeldung zum Entwurf steht aus. Das Spiel bleibt unverändert.

Für operative Änderungen gelten die [bestehenden Freigabegrenzen](AGENTS.md). Die Roadmap erteilt keine Freigabe für Deployments, produktive Datenänderungen oder Anlageentscheidungen.
