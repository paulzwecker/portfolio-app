# Operations und Booking am 12. Dezember 2026

## Phase 1 · Lesender Produktionsabgleich

Web auf #129 (`70c1565`), API auf #127 (`8dcbbef`), Schema `59a2c6e7d840`. Die neue Oberfläche in #130 wurde separat mit Testdaten geprüft. Die unterschiedlichen Versionen erlauben keine Aussage über einen gemeinsamen Rollout.

| Prüfung               | Beobachtung                                                                                                                                                                                                                       |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bestand und Buchungen | 22 unterschiedliche positive Listings im vollständigen Stand vom 2. Dezember, davon 21 Aktien und ein ETF. Aktivitätsexport bis 3. Dezember, letzte Buchung am 29. November. Für jedes Listing liegt mindestens eine Buchung vor. |
| Kurs                  | 22 Marktbeobachtungen vom 11. Dezember. Der Filter auf `DAILY_CLOSE` ergibt vier Schlusskurse vom 11. und 18 vom 10. Dezember. Eine aktuelle Notierung darf keine Schlusskurslücke schließen.                                     |
| Währung               | 18 USD-, eine DKK- und drei EUR-Positionen. EZB für USD/EUR und DKK/EUR bis 10. Dezember. Zusätzliche USD-Beobachtung vom 11. Dezember. Der bewertungsrelevante Kurs folgt weiterhin der Portfolio-API.                           |
| Unternehmensdaten     | 20 Aktien mit geprüften Finanzdaten, 21 mit akzeptiertem Modell, 16 mit Ziel. Bei mehreren Methoden bleibt es bei einer Zeile pro Listing.                                                                                        |
| Europäische Quellen   | Adyen ohne kanonisches Dokument und ohne standardisierte Finanzdaten. Syensqo mit neun Dokumenten und neun Finanzbeobachtungen. Die neun Beobachtungen belegen keine vollständige Zeitreihe.                                      |

Die fünf Syensqo-Entwürfe wurden einzeln über ihren jeweiligen Modell-Stream mit den gespeicherten Thesen abgeglichen. Der Stand gilt für die abgefragte Datenbank.

| Bedingung                           | Veröffentlichung |
| ----------------------------------- | ---------------- |
| Luftfahrt und Polymervolumen        | Offen            |
| Nachholinvestitionen                | Offen            |
| Abgrenzung Performance & Care       | Offen            |
| Operativer Hebel und Marge          | Offen            |
| Working Capital und Cash Conversion | Offen            |

## Auslöser und Wiederanlauf

Alle Zeiten in UTC. Ein konfigurierter Zeitplan allein belegt keinen erfolgreichen Lauf.

| Bereich              | Auslöser und letzter beobachteter Umfang                                                                                                                                                                                                              |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Markt und FX         | Render-Cron werktags 22:40 für Markt und FX. Letzter erkennbarer Holdings-Abruf am 11. Dezember gegen 10:48 bis zum 10. Dezember. Der spätere Dispatch gegen 18:33 war unternehmensbezogen. Abschluss für alle US-Listings nach Handelsschluss offen. |
| SEC                  | Tägliche Jobs für Finanzdaten und Meldungen am 11. Dezember um 17:11 mit Teilerfolg. 20 von 21 zugeordnet. 4.324 bestehende Dokumente, keine neuen. Für Adyen europäische Quelle prüfen.                                                              |
| Europäische Berichte | Manueller Anbieterimport pro Emittent. Letzter belegter Syensqo-Eintrag am 11. Dezember um 15:59. Für Adyen kein erfolgreicher Import nachgewiesen.                                                                                                   |
| Research-Agenten     | Keine Arbeitsereignisse und kein gespeicherter Lauf des Agentenfeeds. Tatsächlicher regelmäßiger Betrieb offen.                                                                                                                                       |

Unter **Operations → Holdings** ein Portfolio wählen und auf eine Datenzelle klicken. Eine datierte Zelle belegt mindestens einen passenden Eintrag. Der Tag meint bei Financials und KPIs das Periodenende, bei Guidance den Ausgabetag, bei Consensus den Snapshot, bei Research die Beobachtung und bei Modellen den fachlichen Stichtag. Erfassung und Zeitplan stehen separat im Detail. Ohne bekannten Termin bleibt der Termin offen. Modellbelege bleiben von der kanonischen Zeitreihe getrennt.

Die Prüfung unter `tests/test_operations_coverage.py` entfernt einen Beleg aus dem Ausgangsszenario, ergänzt ihn, liest zweimal und prüft dann eine Korrektur. Der PostgreSQL-Test `test_missing_issuer_recovers_without_duplicating_either_filing` simuliert zusätzlich eine ausbleibende Antwort im echten SEC-Import. Er fordert nach Wiederholung genau ein Dokument pro Emittent. Kein Fehler wurde in Produktion ausgelöst.

## Phase 2 · Booking Holdings

Der [Entwurf #45](https://github.com/paulzwecker/portfolio-app/pull/45) beschreibt einen historischen Vergleich. Der heutige Hauptzweig besitzt bereits Earnings-Inbox, Modellprüfung und Vorschlags-API. Der historische Vergleich nutzt die vorhandene Inbox ohne parallelen Publikationsweg.

1. Am 4. August 2026 nennt der [Q2-Ausblick](https://www.sec.gov/Archives/edgar/data/1075531/000107553126000036/q2-26bkngearningsrelease.htm) weltweit 3 bis 5 % Wachstum der für Q3 gebuchten Übernachtungen gegenüber dem Vorjahresquartal. Das ist die damalige Managementerwartung. Bei stabilen Preisen und stabiler Vermittlungsquote kann dauerhaft höheres Buchungsvolumen das Umsatzwachstum im Basisszenario stützen.
2. Am 3. November nennt die [Q3-Mitteilung](https://www.sec.gov/Archives/edgar/data/1075531/000107553126000044/q3-26bkngearningsrelease.htm) unter „Units Sold“ 345 Millionen und 6,7 % Wachstum. Die Abweichung zur Obergrenze beträgt +1,7 Prozentpunkte. Für die Rate zählt die veröffentlichte Angabe, da die absoluten Werte gerundet sind.
3. Der [10-Q](https://www.sec.gov/Archives/edgar/data/1075531/000107553126000045/0001075531-26-000045-index.html) zum 30. September verankert die Prüfung. Öffnen über **Operations → Holdings → BKNG → Review earnings**. Die drei SEC-Referenzen sind in Produktion vorhanden. Der Vergleich nutzt manuell übertragene Quellenwerte und prüft die gespeicherten Metadaten. Eine verknüpfte Korrektur sperrt die alte Berechnung.
4. Eine Verschiebung zwischen Buchungs- und Reisetag, Stornierungen oder Feiertage können Quartale unterschiedlich treffen. Der Q4-Ausblick von 1 bis 3 % spricht gegen eine automatische Fortschreibung. Nächste Frage an den Agenten ist, ob der Volumeneffekt nach Kalenderbereinigung und unter Berücksichtigung von Preisen und Vermittlungsquote anhält.

Die akzeptierte DCF-Revision 2 vom 25. November ist jünger als der Bericht. Ihre Annahme für das Umsatzwachstum im ersten Basisjahr ist kein vor dem Bericht eingefrorener Erwartungswert. Die historische Ansicht erzeugt keine rückdatierte Entscheidung. Als Nächstes eine versionierte Prüfung an die aktuelle Modellbasis binden, Doppelverarbeitung und Korrekturen absichern und erst bei belastbarer Umsatzüberleitung eine Vorschau erstellen.

## Schritte 2.2–2.4 · Beleg, Relevanz und Modellvorschau

Der lesende Abgleich am 12. Dezember ergab für Booking bereits eine veröffentlichte Q3-Beurteilung zur Umsatzannahme von Revision 2. Das Ergebnis war `INSUFFICIENT_EVIDENCE`. Die hinterlegte Wiedervorlage verlangt den Jahresabschluss und eine Überleitung zum bereinigten Umsatz. In der Inbox verbindet der Link „Open assessment“ die historische Ansicht mit genau diesem Research-Eintrag. Entscheidend sind Emittent, Listing, Periode, Kennzahl und Quelle. Die Oberfläche kennzeichnet eine inzwischen geänderte Modellbasis.

### Welche Entscheidung folgt aus dem Bericht?

```mermaid
flowchart TD
    A["SEC-Meldung prüfen"] --> B{"Bereits geprüft?"}
    B -->|Ja| C["Bestehenden Vorgang behalten"]
    B -->|Nein| D{"Korrektur für dieselbe Periode?"}
    D -->|Ja| E["Frühere Fassung sperren"]
    E --> F["Beleg und Modellbasis prüfen"]
    D -->|Nein| F
    F --> G{"Aussage zum Jahreswert"}
    G -->|Offen| H["Fehlenden Beleg benennen"]
    G -->|Bestätigt| I["Beibehaltung begründen"]
    G -->|Geändert| J["Szenarien vergleichen"]
    J --> K["Research zur Freigabe vorlegen"]
    H --> K
    I --> K
    K --> L{"Neue Annahme?"}
    L -->|Ja| M["Separater Modellvorschlag"]
    L -->|Nein| N["Research dokumentiert"]
```

**Meldung.** „Check for new releases“ nutzt den bestehenden SEC-Abruf und den konfigurierten Agenten. Ein gespeicherter Entwurf gehört zu Listing, SEC-Zugangsnummer und akzeptierter Basisrevision. Eine Wiederholung auf gleicher Basis erzeugt keinen weiteren Entwurf. Die Zuordnung von 8-K/A erfolgt über die vom Agenten gelieferte Berichtsperiode, das Listing und die Basisrevision. Bei gleichem Meldetag entscheidet die Zugangsnummer. Bereits veröffentlichte Beurteilungen bleiben erhalten. Eine spätere Korrektur widerruft keine bereits getroffene Modellentscheidung.

**Relevanz.** Der Agent soll Buchungsdatum, Reisedatum, Stornierungen, Feiertage, Zimmerpreise und Vermittlungsquote gegeneinander prüfen. Bei Booking reicht ein Zitat über Zimmernächte allein für eine Änderung des jährlichen Umsatzwachstums nicht aus. Ein zusätzlicher Wortlautcheck verlangt Umsatz und Jahresbezug im belegten Ausschnitt. Die wirtschaftliche Vergleichbarkeit bleibt Gegenstand der Prüfung durch den Investor.

**Vorschau.** „Preview“ lädt den gespeicherten Entwurf serverseitig. Bei `CHANGE` rechnet die vorhandene Revisions-API das akzeptierte Modell und die Variante mit derselben Kursbeobachtung. Nur die betroffene Base-Annahme im ersten Jahr wird ersetzt. Bear, Base, Bull und gewichteter Fair Value stehen nebeneinander mit der bisherigen Bewertung. Für den Renditevergleich müssen Methodik, frischer Kurs und beide Ergebnisse vorliegen. Eine geänderte Vorschau verlangt erneute Prüfung. Erst die Veröffentlichung der Beurteilung erstellt gegebenenfalls einen [Modellvorschlag](agent-model-revision-proposals.md). Dessen Annahme ist ein eigener Vorgang.

**Produktabnahme nach Release.** In der fokussierten Booking-Inbox „Current DCF“ wählen, eine eigene Jahreswachstumsrate eingeben und „Calculate“ drücken. Die Eingabe ist eine ungespeicherte Sensitivität. Sie erzeugt keinen Vorschlag. Nach einer Eingabeänderung verschwindet das alte Ergebnis. Bei einem korrigierten historischen Beleg bleibt die historische Vergleichskarte gesperrt.

**Testgrenzen.** Die drei Ergebnisarten, Korrekturen und der Wiederholungsfall verwenden synthetische Daten in `test_earnings_release_drafts.py` und `portfolio-data.spec.ts`. Die Produktionsabfrage war lesend. Es wurde keine neue echte Meldung durch den Agenten veröffentlicht. Die Prüfhistorie für Rückfragen und überarbeitete Vorschläge folgt in 2.5.

## 2.5 · Gemeinsame Modellprüfung

Unter **Research → Agent Proposals** öffnen **Review** und **Resume** denselben Workspace wie die Hinweise in **Portfolio → Overview**, **Company → Overview** und **Company → Valuation**. Die Liste zeigt offene Beurteilungen mit Quelle für unterstützte DCF-Positionen auf der aktuellen Revision. Ein gesperrter historischer Booking-Vergleich erscheint dort erst nach Klärung. Bestehende Direktlinks zur Earnings-Inbox für Veröffentlichung und Nachprüfung bleiben erhalten.

**Change Feed** zeigt je Beurteilung die einzelnen Gesprächsschritte, Änderungen je Szenario und Modelljahr sowie den gespeicherten Entscheidungsstand. Die Gesprächshistorie gehört zum Portfolio. Bereits mit dem Bericht veröffentlichte Modellvorschläge werden anhand der gehaltenen Listings zugeordnet. **Candidate Pipeline** speichert die manuelle Reihenfolge im jeweiligen Browser. Drag-and-drop und Pfeiltasten ändern weder Research Rank noch Lebenszyklus.

**Calendar** umfasst im Portfolio die positiven Positionen des letzten vollständigen Bestands und im Universe alle Unternehmen. Im Monatsraster oder in der mobilen Terminliste zeigen Maus, Tastatur oder Antippen die Details. Kommende Termine stammen aus bestätigten Daten und gespeicherten Erwartungen. Das erste Basisjahr ist Modellkontext. Ein vor Veröffentlichung gespeicherter Stand heißt „Pre-release“, ein heutiger Stand „Current model“. Gemeldete Werte brauchen dieselbe Quelle, Firma und Periode. Fehlende Angaben bleiben offen. Ein Quartalswert wird nicht als Jahresabweichung ausgewiesen.

```mermaid
flowchart TD
    A["Bericht und Modellrevision"] --> B["Annahmen auswählen"]
    B --> C{"Was möchtest du tun?"}
    C -->|Nachfragen| D["Gegenhypothese und Quellenzitat"]
    C -->|Selbst ändern| E["Entwurf neu berechnen"]
    C -->|Agent beauftragen| F["Auswahl und Werte prüfen"]
    F --> E
    D --> G["Verlauf und Bewertung"]
    E --> G
    G -->|Weitere Frage oder Wiederherstellung| B
    G -->|Review| H{"Geänderte Annahmen?"}
    H -->|Nein| I["Beibehaltung dokumentieren"]
    H -->|Ja| J["Vorschlag erstellen"]
    J --> K["Separate Modellfreigabe"]
```

- **Added** sortiert nach dem Erfassungszeitpunkt der Beurteilung in UTC. Ein Klick auf eine Zeile öffnet die vollständige Vorschau mit Modellannahme, Berichtsauszug und ursprünglichem Vorschlag. Ein zweiter Klick schließt sie. Spätere Änderungen stehen unter **Working draft**.
- Die Trennlinie zwischen Chat und Modell lässt sich ziehen oder mit den Pfeiltasten bewegen. Auf kleinen Bildschirmen wechseln **Discussion**, **Assumptions**, **Thesis** und **Impact** zwischen den Ansichten. **Reasoning** zeigt die Investmentthese, die Begründungen des akzeptierten Modells und der drei Szenarien sowie die für diese Revision hinterlegten Bedingungen.
- Ein Klick auf eine Kennzahl wechselt den Chart. Bis zu vier Geschäftsjahre aus vergleichbaren Jahresabschlüssen ergänzen Umsatzwachstum, operative Marge und Investitionsquote. Widersprüchliche Daten bleiben offen. Der gestrichelte Verlauf zeigt die akzeptierten Annahmen, die durchgezogene Linie den Entwurf. Die Historie zeigt den heutigen Datenstand.
- **Ask agent** lässt alle Zellen unverändert. **Challenge seasonality** stellt die Frage nach Verschiebungen zwischen Quartalen. Der Agent kann auf Anfrage die Kennzahl und das Szenario im Chart wechseln. Er erhält die aktuelle Ansicht, die Modellbegründungen, die verfügbaren Jahresquoten, den gespeicherten Auszug, die Beurteilung, gegebenenfalls den historischen Vergleich, die aktuelle Tabelle, die Auswahl und höchstens zwölf vorherige Schritte derselben Modellrevision. Er hat keinen externen Datenabruf. Bei fehlenden Vergleichsquartalen soll er die Lücke benennen.
- **Adjust selected** erlaubt dem Agenten Änderungen an bis zu 15 ausgewählten Zellen. Die API prüft das wörtliche Zitat gegen den Auszug und validiert die vollständige DCF-Eingabe. Manuelle Eingaben erfolgen in Prozent. **Save** berechnet den Entwurf auf derselben Kursbasis wie das akzeptierte Modell. Ohne vergleichbaren Kurs bleibt die Rendite offen.
- **History** zeigt die gespeicherten Stände und ihre damaligen Bewertungen. **Cell history** filtert auf markierte oder veränderte Zellen. **Undo** und **Redo** wechseln jeweils um eine manuelle oder vom Agenten vorgenommene Änderung. Fragen bleiben im Gespräch. Jeder Schritt erzeugt eine neue Version. Nach einer neuen Änderung sind frühere Stände über **History** erreichbar. Nach einem Modellwechsel bleiben alte Stände lesbar. Die Bearbeitung beginnt erneut mit den akzeptierten Werten.
- **Review changes** übernimmt die letzte Begründung zur Prüfung. Gegenargument, Widerlegungskriterium und nächster Prüfschritt sind editierbar. **Create proposal** verknüpft den festgeschriebenen Stand mit der Research-Revision und öffnet den Weg in den bestehenden Freigabeprozess. **Confirm review** führt bei unveränderten Annahmen zur Kurzbestätigung. Chatnachrichten erteilen keine Freigabe.

### Investment Case

1. Unter **Company → Valuation → Narrative → Investment case** stehen die These, ihre Begründung, mögliche Widerlegungen und die Quellen der einzelnen Abschnitte. Fehlende Freigaben bleiben sichtbar. Eine Importnotiz reicht als These nicht aus.
2. Unter **Agent Proposals → Review** öffnet **Reasoning** am Desktop dieselbe Argumentation neben dem Chat. Auf dem Handy führt **Thesis** dorthin. Die Revisionsnotizen, Szenarien und geprüften Bedingungen bleiben auch ohne freigegebene These zugänglich.
3. **Discuss** übernimmt den Abschnitt und die ausgewählte Metrik als editierbare Frage in den leeren Chatentwurf. Erst das Absenden startet die Diskussion. Prüfen, welche Aussage des Berichts die These stützt oder schwächt und was dies für die gewählte Annahme bedeutet. Frühere Einschätzungen im Workbook können von heute akzeptierten Werten abweichen. Ein Wechsel der Modell- oder Thesenrevision verlangt ein erneutes Laden.
4. Zum Prüfen eines privaten Entwurfs im passenden Modell **Narrative → Review agent proposal → Choose a proposal file → Preview proposal** verwenden. Jede Aussage braucht eine Quelle mit Fundstelle. Kontextquellen allein belegen keine Prognose. Quelle, zeitliche Einordnung und Gegenargument fachlich prüfen. **Accept investment case** gibt die Argumentation auch für den Review-Agenten frei. Die Modellzahlen und der Vorschlagsstatus bleiben unverändert.

Der authentifizierte Review schreibt eine vollständige Fassung als `InvestmentThesisContractV1` in den Stream `model-brief:<model_id>:<revision_id>`. Eine neue Fassung nennt den direkten Vorgänger. Zurückgezogene Thesen und frühere Modellrevisionen liefern keine aktuelle Argumentation. Einzelne Bedingungen mit Zellbezug bleiben in den bestehenden `model-narrative:`-Streams. Private Quelldateien und Entwürfe gehören nicht ins Repository.

### Betrieb und Nachweis

Die beiden Reviewer-Endpunkte liegen unter `/v1/portfolios/{portfolio_id}/earnings-inbox/workspaces/{assessment_id}`. Die Modellrevision und die fortlaufende Gesprächsversion schützen vor parallelem Überschreiben. Der Agent verwendet die bestehende serverseitige Earnings-Konfiguration. Fehlt diese, bleiben manuelle Bearbeitung und Verlauf verfügbar.

Für die Produktion ist die additive Migration von `59a2c6e7d840` auf `72f08a4d39cb` separat freizugeben. Das bestehende Migrationswerkzeug kennt dafür `--release workspace`. Vor der Freigabe müssen Ziel, Sicherung und Inventar feststehen. Danach die leere neue Tabelle `model_review_turns`, unveränderte Bestandszahlen und den Schemaabgleich prüfen. Ein Downgrade mit gespeichertem Verlauf wird abgebrochen.

Die lokalen PostgreSQL-Tests verwenden synthetische Belege und simulierte Agentenantworten. Die Browserprüfung deckt die Earnings-Ansicht mit Testdaten auf Desktop und Mobilgeräten ab. Die Prüfung mit Live-Agent und der produktive Entscheidungsdurchlauf stehen aus.

## 2.6 · Modellentscheidung absichern

Unter **Research → Agent Proposals → Review** führt **Create proposal** zu einem prüfbaren Vorschlag. **Open decision** lädt genau diesen Vorschlag. **Preview changes** zeigt die geänderten Annahmen, die drei Szenarien, den gewichteten Wert je Aktie und die Enterprise IRR. Ein fehlender Vergleichskurs bleibt erkennbar. Die Entscheidung erfordert eine Begründung und eine gesonderte Bestätigung.

```mermaid
flowchart TD
    A["Vorschlag öffnen"] --> B{"Entscheidung"}
    B -->|Ablehnen| C["Begründung und Bestätigung"]
    C --> D["Ablehnung dokumentiert"]
    B -->|Änderung prüfen| E["Vorschau berechnen"]
    E --> F{"Basis und Belege gültig?"}
    F -->|Nein| G["Aktuellen Vorgang prüfen"]
    G --> H["Neuen Vorschlag erstellen"]
    H --> A
    F -->|Ja| I["Begründung und Freigabe"]
    I --> J{"Erneute Prüfung"}
    J -->|Bewertung geändert| E
    J -->|Konflikt| G
    J -->|Identisch| K["Eine neue Modellrevision"]
    K --> L["Beleg im Verlauf"]
    D --> L
```

Der Server prüft unter einer Modellsperre, ob Revision, Workspace-Entwurf und Quelle noch gültig sind. Eine Rückfrage ohne Änderung entwertet den Vorschlag nicht. Nach einer Änderung oder einer dokumentierten Beibehaltung kann eine alte Freigabe keine neue Revision erzeugen. Bereits entschiedene Vorschläge behalten ihre Begründung und den Bezug zur ursprünglichen Vorschau.

**Lokaler Nachweis mit synthetischen Booking-Daten.** Zwei parallele HTTP-Anfragen an dieselbe Entscheidung erhielten bei identischer Übermittlung denselben Beleg. Eine Annahme erzeugte genau eine verknüpfte Revision, eine Ablehnung keine. Die Tests decken auch die Gegenentscheidung, einen anderen Entscheidungstext, fehlende oder falsche Vorschau, konkurrierende Revision, geänderten Entwurf, Beibehaltung und zurückgezogene Belege ab. Desktop und Mobilgerät prüften Annahme, Ablehnung und Konflikt mit simulierten Antworten. Ein zusätzlicher mobiler Durchlauf verwendete die React-Oberfläche mit direkter Weiterleitung an die lokale FastAPI und PostgreSQL einschließlich erneutem Öffnen des Belegs. Der produktive Next.js-Proxy, Live-Agent und eine reale Anlageentscheidung waren nicht Teil dieses Durchlaufs.

## 2.7 · Allokation nach Freigabe

Der Beleg einer angenommenen Workspace-Änderung zeigt unter **Allocation check** die heutige Einordnung im ursprünglichen Portfolio. **Check again** prüft erneut, auch nach einem Ladefehler über **Retry allocation**. Die Entscheidung bleibt gespeichert. **Open execution** führt zur Portfolioansicht mit dem separat datierten Agentenlauf.

```mermaid
flowchart TD
    A["Modellentscheidung"] -->|Ablehnung oder Konflikt| B["Keine Allokationsprüfung"]
    A -->|Freigabe| C["Beleg öffnen"]
    C --> D{"Revision noch aktiv?"}
    D -->|Nein| E["Auf aktuelle Prüfung verweisen"]
    D -->|Ja| F{"Bestand, Ziel, Schlusskurse, FX und Modell vergleichbar?"}
    F -->|Nein| G["Hinderungsgrund zeigen"]
    F -->|Ja| H["Gewichte, Abstand und Tempo zeigen"]
    G -->|Erneut prüfen| C
```

**Lokaler Nachweis am 12. Dezember 2026.** PostgreSQL-Tests mit synthetischen Daten prüfen die Freigabe, fehlendes Ziel, ausstehende FX-Bestätigung, gültige Berechnung, abweichendes Listing und überholte Revision. Erneutes Lesen erzeugt keinen Agentenlauf und ändert weder Ziel noch Bestand. Desktop und Mobilgerät zeigen mit simulierten Antworten nach einer Aktualisierung ohne bestätigten Schlusskurs keine alte Empfehlung mehr.

## 2.8 · Durchlauf bis zur Wiedervorlage

**Historische Wiederholung mit Testdaten.** Auf Desktop und Mobilgerät führt der Q3-Vergleich über **Open assessment** zur gespeicherten Beurteilung, zum 10-Q und zur Wiedervorlage für den Jahresabschluss samt Umsatzüberleitung. Der Test prüft die Verknüpfung, die Anzeige eines synthetischen Termins und die Sperre des alten Vergleichs bei einer Korrektur. Der Testtermin ist keine produktive Frist.

### Beibehaltung nachvollziehen

**Discuss assumptions → Confirm review** öffnet bei unveränderten Annahmen die Kurzbestätigung. Begründung und **Next check** prüfen, bei Bedarf ergänzen und mit **Confirm & save** abschließen. **Edit full assessment** öffnet den ausführlichen Editor. Zurück bei der Meldung zeigt **Investor decision** die Modellrevision, Gesprächsversion, den Zeitpunkt, die Begründung und den Prüfanlass. Der ursprüngliche Research-Befund bleibt erhalten.

Rückfragen und die Zuordnung des Geschäftsjahrs lassen den Abschluss bestehen. Ein neuer Änderungsentwurf, eine andere Modellrevision oder ein gesperrter historischer Vergleich beendet seine Gültigkeit. Er bleibt im Verlauf nachlesbar.

### Prüfprotokoll vom 12. Dezember 2026

| Prüfung                  | Beobachtung                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Lokaler Durchlauf        | In Chromium bei 1440 × 1000 und 390 × 844 über **Operations → Holdings → Review earnings** in den Q3-Vergleich gewechselt. Am Desktop eine Rückfrage zur Saisonalität gestellt und die Beibehaltung mit eigenem Prüfanlass gespeichert. Nach Neuladen und im zweiten Browserkontext dieselbe Version, Wiedervorlage und Verknüpfung zum Bericht geprüft.     |
| Testgrenzen              | Lokales Next.js mit API-Proxy, FastAPI und isoliertem PostgreSQL. Synthetisches Portfolio, Testbericht, historische Vergleichswerte und simulierte Agentenantwort. Die mobilen Tests nutzen einen emulierten Bildschirm.                                                                                                                                     |
| Produktiver Leseabgleich | Web und API auf dem Stand von #136. Für die drei SEC-Belege liegt jeweils ein gültiger Eintrag ohne zugeordnete Korrektur vor. Die veröffentlichte Q3-Beurteilung gehört zum aktiven Listing und zur Modellrevision 2. Ihr Prüfanlass ist der Jahresabschluss mit Umsatzüberleitung. Zum Prüfzeitpunkt enthält der Workspace dazu keine Anlegerentscheidung. |

**Abnahme am 20.12.2026.** Die reguläre Rückfrage und die begründete Beibehaltung der Booking-Revision 2 vom 13. Dezember sind belegt. Der Investor hat 2.8 nach Nutzung der Editoren für den Übergang in Phase 3 abgenommen. Der Nachweis auf zwei Bildschirmgrößen stammt aus der lokalen Wiederholung. Für diese Abnahme wurde keine weitere Anlageentscheidung gespeichert.

## 3.1 · Internationale Referenzfälle

### Abschluss und Prognosejahr

1. Bei Adyen den geprüften Bericht öffnen. Ohne Änderung die Kurzbestätigung prüfen. Für einen Änderungsvorschlag bleiben Gegenargument, Widerlegungskriterium und bei aktiver Strategie der Bezug zur Strategie erforderlich.
2. Bei **Year 1 → Matched** das Basisjahr des Modells im verlinkten Jahresbericht prüfen. Der Review speichert die Zuordnung mit der Entscheidung. Eine andere Zuordnung vor dem Speichern über **Year 1** belegen. Ohne Treffer unter **Link fiscal year** Jahresende und Fundstelle ergänzen. Ein Vorschlag aus dem Ausblick muss geprüft werden. Die Umsatzdefinition nur bei nachgewiesener Übereinstimmung bestätigen.
3. Nach erneutem Öffnen die Zuordnung im Tabellenkopf und im Verlauf kontrollieren. Die frühere Bestätigung bleibt auch bei späterer Zuordnung sichtbar. Für den [Soll-Ist-Vergleich](earnings-expectations.md#confirm-a-review-and-identify-y1) zählen die zeitlich zulässigen Jahreswerte derselben Umsatzdefinition und Währung. Y2 und spätere Jahre bleiben relativ.

Der [Integrationstest](../apps/api/tests/test_review_year.py) verwendet ein abweichendes Geschäftsjahr und synthetische Ergebnisse. Eine Freigabe am echten Modell bleibt eine Entscheidung des Investors.

### Quellen und Abnahme

**Quellenabgleich am 20.12.2026.** Für beide Amsterdamer Listings ist eine veröffentlichte Q3-Beurteilung zur aktuellen Modellrevision vorhanden. Beide empfehlen, die Annahme beizubehalten. Eine Empfehlung und eine gespeicherte Anlegerentscheidung haben in der Inbox getrennte Kennzeichnungen.

| Fall                                                                                                               | Was der Review klären soll                                                                                                | Abgleich mit den gespeicherten Quellen                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [ASML · Q3 2026](https://www.sec.gov/Archives/edgar/data/937966/000162828026065813/pressreleasefinancialresul.htm) | Wie viel erklären Systeme und die installierte Basis jeweils vom Umsatz? Welche Aussage ist für das volle Jahr tragfähig? | Quartal bis 27. September, Meldung vom 14. Oktober. Fünf Kennzahlen mit Istwert und Erwartung, darunter Gesamtumsatz und Umsatz mit der installierten Basis. Neunmonatszahlen mit demselben Stichtag bleiben außen vor. Die US-Quelle gehört zum Emittenten, die Bewertung zur Aktie in Amsterdam in EUR. |
| [Adyen · Q3 2026](https://www.adyen.com/press-and-media/adyen-publishes-q3-2026-business-update-6r9vz0)            | Was erklärt den Zusammenhang zwischen Zahlungsvolumen und Nettoerlös? Welche Wachstumsangaben sind währungsbereinigt?     | Quartal bis 30. September. Zahlungsvolumen in Milliarden EUR und Nettoerlös in Millionen EUR haben eigene Quellen. Der Emittent nennt den 28. Oktober. Im Beleg der Beurteilung fehlt das Veröffentlichungsdatum. Für den Konsens ist keine Erfassung vor der Meldung nachgewiesen.                       |

**Gemeinsamer Ablauf.** Über **Research → Agent Proposals → Review** oder **Earnings Inbox → Discuss assumptions** zur Diskussion wechseln. Unter **Period evidence** lassen sich Quelle, Basis, Einheit, Bezugsdatum und Abrufdatum je Wert prüfen. Modellrevision, Geschäftsjahr, Periode, Stichtag, Kennzahl und Maßeinheit müssen zusammenpassen. Die Ansicht zeigt maximal 24 Einzelbelege in vollständigen Gruppen und nennt ausgelassene Gruppen. Für die Berechnung einer Überraschung bleibt der gesonderte, vor Veröffentlichung gespeicherte Erwartungsstand erforderlich.

Der Abruf neuer US-Meldungen bleibt auf den bestehenden Kreis begrenzt. Bereits veröffentlichte Beurteilungen aus der Ergebnisprüfung können unabhängig davon im DCF-Workspace geprüft werden. Nach einem Revisionswechsel bleibt der Verlauf lesbar. Eine neue Modellentscheidung braucht eine passende Beurteilung.

**Lokaler Nachweis.** Der [PostgreSQL-Test](../apps/api/tests/test_international_reviews.py) führt ASML bis zur Vorschau einer Modelländerung und Adyen für Q3 und H1 bis zur gespeicherten Beibehaltung samt Wiedervorlage. Er trennt H1 von Q2 sowie EUR von USD und verwendet fiktive Zahlen und simulierte Agentenantworten. Die [Browserprüfung](../apps/web/e2e/portfolio-data.spec.ts) öffnet beide internationalen Fälle über die Earnings Inbox. Sie prüft zusätzlich die Verknüpfung von Agent Proposals mit dem Workspace am bestehenden Testfall für Booking. Die Leseprobe der produktiven Quellen lief separat, ohne Datenänderung.

**Betriebsabnahme nach Freigabe.** Beide Fälle in Agent Proposals öffnen, den Auszug im Original aufrufen, die Perioden und Einheiten prüfen und den Bezug zur jährlichen Basisannahme mit dem Agent diskutieren. In der Inbox denselben Beleg wiederfinden. Erst bei einer regulären Entscheidung die Wirkung oder die Beibehaltung mit Prüfanlass im Change Feed kontrollieren. Fehlende Zeitangaben bleiben offen, bis ein passender datierter Beleg vorliegt.
