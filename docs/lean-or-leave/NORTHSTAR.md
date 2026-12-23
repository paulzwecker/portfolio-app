# NORTHSTAR für Lean Lab

**Eine Produktionsplanerin kann ihr Werk selbst nachbauen und abschätzen, wie eine einzelne Prozessänderung die freigegebene Gutmenge pro Jahr beeinflusst.** Sie sieht, wie unsicher die Schätzung ist, welche Ressourcen die Änderung bindet und wo der nächste Engpass entsteht. Sie kann die Wirkung bis zur betroffenen Rolle, einer fehlenden Meldung und den zugrunde liegenden Annahmen verfolgen.

[Roadmap und nächste Rückmeldung](ROADMAP.md) · [Das Werk](BEISPIELWERK.md) · [Architektur](ARCHITEKTUR.md)

**Lean Lab** umfasst das eigenständige Lernspiel Lean or Leave und die englische Anwendung Factory Twin. Die [gemeinsame Einstiegsseite](../../apps/web/src/app/lean-lab/page.tsx) führt in beide Anwendungen. Im digitalen Zwilling können Gäste den freigegebenen Stand gefahrlos verändern. Nur der Eigentümer entscheidet, welche Modellversion der nächste Besucher sieht.

## Wie wir den digitalen Zwilling aufbauen

**Reale Struktur nachbauen → validieren → belastbare Aussagen gewinnen.** Wir beginnen mit einer Entscheidung, einer Produktfamilie und einem überschaubaren Abschnitt des Werks. Für die erste Vorführung verwenden wir verfremdete Daten. Jeder Modellstand soll zeigen, was bereits belegt ist und was wir noch an einer Schicht prüfen müssen.

```mermaid
flowchart TD
    A["V4 · Beispielwerk"] --> B["V5 · Reale Werksstruktur"]
    B --> C["V6 · Ausführbares Produktionsmodell"]
    C --> D["V7 · Abläufe modellieren und gegenprüfen"]
    D --> M["V8 · Factory Twin veröffentlichen"]
    M --> L["Mit Schichtprotokollen kalibrieren"]
    L --> E{"Ausreichende Übereinstimmung?"}
    E -->|Nein| F["Abweichungen untersuchen"]
    F --> D
    E -->|Ja| G["Prozessverbesserungen untersuchen"]
    G --> H["Monte-Carlo-Simulation"]
    H --> I["Optimierung und Business Cases"]
    I --> J["Maßnahme im Werk umsetzen"]
    J --> K["Prognose mit Realität vergleichen"]
    K --> D
```

**Was als Validierung zählt.** Vor der Kalibrierung vereinbaren wir mit Produktion und Planung, welche Abweichungen für Gutfläche, Termintreue, Wartezeiten und Bestände entscheidungsrelevant sind. Eine zweite, zurückgehaltene Periode dient der unabhängigen Prüfung. Stimmt die Gesamtmenge, während im Modell andere Lose warten, untersuchen wir die Ursache. Erst wenn die Gegenprobe trägt, vergleichen wir Maßnahmen. Nach der Umsetzung messen wir die tatsächliche Wirkung erneut.

## Die Entscheidung für V7

**Wann bringt eine zusätzliche Person eine Rolle früher zum Versand und wann steigt damit auch die Gutfläche der Woche?** Im [Beispielwerk](BEISPIELWERK.md#das-werk--v7) zeigt der Detailablauf, bei welcher Besetzung die Tapeline starten kann. In der separaten Referenzwoche beseitigen zwei Springer je Schicht die simulierte Wartezeit auf Personal. Die freigegebene Fläche bleibt gleich. Dieser Unterschied ist ein Anlass, die nächste Warteursache am Los zu prüfen.

Die Werkskarte bleibt auf jeder Detailstufe der räumliche Bezug. Im Prozesseditor bündelt die Planerin Tätigkeiten frei, etwa zu „Harzherstellung › Vorbereitung › Temperieren“. Ein gemeinsamer Ablauf entscheidet nach Material, Produkt oder verfügbarer Besetzung über den nächsten Schritt. Eine zusätzliche Ebene soll den Ausschnitt verständlicher machen und das Rechenergebnis unverändert lassen.

## Von der Kundenzusage zum belastbaren Wochenplan

Eine langfristige Zusage bindet uns an Produkt, Kundenmenge, Toleranz und Termin. Erst der Wochenplan legt die konkrete Herstellung fest. Die Planung soll erkennen, welchen Auftrag sie mit welcher Wahrscheinlichkeit bedienen kann, welche Entscheidung das Risiko treibt und was eine Alternative an Gutmenge, Bestand und gebundenen Schichten kostet.

```mermaid
flowchart TD
    A["Vergebene Kundenaufträge"] --> D["Wochenplan vorschlagen"]
    B["Bestände, Outtime, Qualifikationen und Kapazitäten"] --> D
    C["Unsicherheit bei Ankunft, Prüfung und Dauer"] --> D
    D --> E["Ausbringung, OTIF und OEE vergleichen"]
    E --> F{"Planung gibt frei?"}
    F -->|Überarbeiten| D
    F -->|Ja| G["Woche fixieren"]
    G --> H["Fertigen und Ist-Daten erfassen"]
    H --> I["Abweichungen und Restbestände prüfen"]
    I --> B
    I --> C
```

**Feste Woche, offene Folgeplanung.** Eine neue Zusage oder eine Störung verändert die freigegebene Woche nie automatisch. Wir erklären Verzögerungen und fehlende Kapazitäten. Nur die Planung kann die Woche bewusst wieder öffnen. Für Folgewochen soll der Vorschlag verfügbare Anlagen, Restrollen, Liefertermine, Schichten, Labor und Risiken berücksichtigen. V6.5 nutzt dafür zunächst reproduzierbare Beispielaufträge und eine einfache Mengenregel. Der risikobasierte Vorschlag ist ein Ziel nach der Kalibrierung.

**Gemeinsame Entscheidungen über mehrere Stufen.** Aus der Kundenlänge ergeben sich mögliche Tape- und Filmlängen. Perspektivisch vergleichen wir dazu Spulenlängen, Papiergebinde und Füllmengen der Harzkisten. Wir minimieren entsorgte Reste, unnötige Bewegungen und Rüstzeiten unter den Bedingungen für Outtime, Materialqualität, Linienbindung und Liefertermine. Ein früheres Ende einer Kampagne kann günstiger sein als die vollständige Verarbeitung einer Charge.

**Hauptprozess und Unterstützung.** Das Creelen findet außerhalb der Tapeline statt. Als eigener Arbeitsplatz belegt es Zeit und Menschen vor dem Faserwechsel. Ebenso zählen Wareneingang, Ofen, Lager, Labor und Umspulen zu den unterstützenden Abläufen. Für Nacharbeit betrachten wir den gesamten Auftrag bis zur Wiedereinlagerung. Ein qualifizierter Umspuler kann nur dann eine andere Anlage unterstützen, wenn seine Schicht nicht reserviert ist. Die nächste Vertiefung misst die Verteilung der typischerweise drei bis sechs Aufträge pro Tag und deren Folgen für andere Anlagen.

## Die Entscheidung für V4

**Wie viel zusätzliche Slit-Tape-Fläche gibt das Werk in einer Woche frei, wenn es die drei bisher ruhenden Schichten am Wochenende besetzt?** Wir beginnen mit der Produktion. Danach prüfen wir getrennt, welchen Beitrag Labor und Logistik leisten. Entscheidend ist, ob rechtzeitig mehr verkaufsfähiges Material verfügbar ist. Ein schnellerer Harztransport kann zum Beispiel lediglich die Warteschlange auf der Auftaufläche vergrößern.

Für die [Abnahme der Werkswoche](ROADMAP.md#werkswoche-in-v4) muss eine Planerin im selben Auftragsprogramm vier Dinge selbst prüfen können.

1. **Los verfolgen.** Welche Ladeeinheiten und Filme gehören zu einer freigegebenen Rolle? Welche andere Charge brauchte zur gleichen Zeit das Fahrzeug oder einen Prüfplatz?
2. **Verlust erklären.** Zu einer Wartezeit auf der Karte springen und am betroffenen Los die vorherige Übergabe prüfen. Eine hohe Auslastung allein belegt keinen Engpass.
3. **Plan ändern.** Reihenfolge oder Kampagnengröße verändern und prüfen, ob kürzere Wechsel auch die Termintreue verbessern.
4. **Gegenprobe rechnen.** Eine einzelne Ressource oder einen Dienst verändern und die Wirkung auf die Gutfläche prüfen. Auch ein unverändertes Ergebnis ist aussagekräftig, wenn der Vergleich denselben Bedarf und denselben Zeitraum hat.

Das Wochenmodell ist ein deterministischer Versuch mit Beispielwerten. Vor einer Jahresprognose brauchen wir einen Abgleich mit realen Schichten, wiederholte Läufe mit belegten Fehlerverteilungen und eine getrennte Bewertung der zusätzlichen Kosten.

## Vom einzelnen Vorgang zur Werksentscheidung

1. **Eine Probe verfolgen.** Die Probe ist im Labor, der Prüfauftrag fehlt. Wann hätte die Messung mit einer rechtzeitigen Meldung beginnen können? Wir prüfen den Ablauf zuerst von Hand und mit festen Zeiten.
2. **Je eine Änderung testen.** In einem Versuch ersetzt eine digitale Meldung die manuelle Nachricht. In einem zweiten löst Kanban den Nachschub anstelle einer Bestellung durch das Bedienpersonal aus. Verkürzt sich die Wartezeit? Steigt dadurch die jährliche Gutfläche oder wächst nur der Bestand vor dem nächsten Engpass?
3. **Das ganze Werk betrachten.** Lohnen sich drei zusätzliche Schichten zwischen Samstag 22 Uhr und Sonntag 22 Uhr? In der Ausgangslage dürfen die Mischer weiterlaufen. Was ändert sich, wenn zuerst die Produktion und anschließend auch Labor, Logistik und Instandhaltung durchgehend besetzt sind?

Für jede Frage gilt dieselbe Reihenfolge. Wir beginnen mit dem einfachsten prüfbaren Modell. Erst wenn sich eine Entscheidung damit nicht erklären lässt, ergänzen wir gezielt einen internen Arbeitsschritt, eine Ressource oder eine Fehlerverteilung.

## Der Weg von der Werkskarte zur Entscheidung

```mermaid
flowchart TD
    A["Beispielwerk kopieren"] --> B["Anlagen und Wege platzieren"]
    B --> C["Material- und Informationsflüsse verbinden"]
    C --> D{"Werk ausführbar?"}
    D -->|Nein| E["Betroffenes Element öffnen und korrigieren"]
    E --> D
    D -->|Ja| F["Ausgangslage speichern und Variante bilden"]
    F --> G["Gleiche Nachfrage und Startbestände simulieren"]
    G --> H["Gutmenge und Liefertermine vergleichen"]
    H --> I["Warteursache bis zum Los prüfen"]
    I --> J{"Erklärung belastbar?"}
    J -->|Offen| F
    J -->|Ja| K["Entscheidung und Grenzen festhalten"]
```

## Woran wir Erfolg erkennen

| Aufgabe                  | Beobachtbarer Nachweis                                                                                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Werk selbst einrichten   | Eine Person ohne Codezugriff platziert einen weiteren Mischer, ändert seine Maße und Kapazität, ordnet ihn einem Arbeitsgang zu und öffnet das Werk erneut.              |
| Rezept zuordnen          | Die Planerin ändert eine Menge nur für M3, prüft die unveränderte Grundrezeptur auf M1 und findet dasselbe Material an einem Anlieferungsplatz.                          |
| Einen Fluss verfolgen    | Die Planerin wechselt von der Film Line zur Logistik, erkennt die Bestellung als Nachricht und findet die zugehörige Materiallieferung in Gegenrichtung.                 |
| Einen Prozess erklären   | Die Planerin findet alle drei Eingänge der Tape Line, die Zulassungen für Produkt A und den Weg einer gesperrten Rolle über einen Umspuler zur Nachprüfung.              |
| Eine Variante isolieren  | Ein Vergleich zeigt jede geänderte Annahme mit Einheit und Herkunft. Die gespeicherte Ausgangslage bleibt unverändert.                                                   |
| Einen Engpass belegen    | Aus einer verpassten Lieferung lassen sich Wartezeit, aktive Sperre und betroffene Ressource öffnen. Eine gezielte Gegenprobe zeigt die Wirkung auf den Gesamtdurchsatz. |
| Die Simulation einordnen | Der Bericht unterscheidet Beispielwerte, manuelle Eingaben und überprüfte Werksdaten. Er zeigt auch ergebnislose Versuche, abgebrochene Läufe und Unsicherheiten.        |

**Leitkennzahl** ist die freigegebene Gutfläche verkaufsfähiger Slit Tapes in m² je Vergleichszeitraum, aufgeschlüsselt nach Produkt. Jedes freigegebene Teilstück zählt einmal. Eine nachgearbeitete Rolle zählt erst nach endgültiger Freigabe. Gemeinsame Grenzen sind Termintreue, bezahlte Stunden, Ausschuss, Bestände in Arbeit und abgelaufene Outlife. Mehr Maschinenlaufzeit allein belegt keinen Nutzen.

**Produkttest** ist eine vollständig selbst durchgeführte Entscheidung. Wir protokollieren je Rückmeldung, welche Aufgabe ohne Hilfe gelang, wo Unterstützung nötig war und ob die Erklärung der Ursache fachlich überzeugt hat.

## Entwicklungsstand am 22. Dezember 2026

| Fähigkeit                      | Nachweis                                                                                                                                                                                                                             | Offene Lücke                                                                                                                      |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| Prepreg-Spiel                  | [Spiel und Szenariowerte](../architecture/personal-universe.md#lean-or-leave), [Modelltests](../../apps/web/src/app/lean-or-leave/engine.test.ts)                                                                                    | Acht feste Maschinen. Nacharbeit bindet bisher Prüfzeit. Die freie Werksstruktur fehlt.                                           |
| Werkskarte und Prozessmodell   | [Site Builder](../../apps/web/src/app/lean-or-leave/site-builder/builder.tsx) · [Testaufgaben](ROADMAP.md)                                                                                                                           | Die Produktionskarte zeigt die Belegung im Zeitverlauf. Befahrbare Wege und Fahrtzeiten aus der Hallengeometrie fehlen.           |
| Anlagen und Rezepte            | Ein Rezept je Anlage und freigegebenem Zwischenprodukt kann mehrere Endprodukte versorgen. Abweichungen sind ausdrücklich abtrennbar.                                                                                                |
| Materialstamm                  | „Materialien“ erfasst Menge und Einheit je Gebinde, Lagerbedingungen, Gefahrmerkmale, Auftauzeit, Aufwärmzeit und optionale Outtime in Stunden. Stücklisten und Plätze teilen sich die Material-ID.                                  | Freitext ohne ID bleibt möglich. Die Daten dienen ausschließlich der Modellierung.                                                |
| Wertstrom je Produkt           | „Prozesse“ zeigt Material- und Informationsflüsse je Kartenobjekt oder Rolle. Eigene Verbindungen sind bearbeitbar.                                                                                                                  | Die Werkswoche prüft die Materialwege bis zum Slitter. Frei definierte Meldungen und Kanban-Regeln lösen noch keine Aufträge aus. |
| Laborprobe                     | [Zeitvorschau im Reiter „Probe“](ARCHITEKTUR.md) mit parallelem Transport und Meldeweg. Bei zugewiesenem Labor erscheinen die Flüsse automatisch im Wertstrom.                                                                       | Die Reihenfolge der Probenschritte ist vorgegeben. Zufällige Fehler fehlen noch.                                                  |
| Einzelbatch und Abfüllung      | [Vorschau 3](ROADMAP.md#testfahrt-für-die-dritte-vorschau) vergleicht Platzbedarf, Abholfahrten und Filmstart mit Fässern auf Paletten und Kisten voller Gussformen bei gleichen Bedingungen.                                        | Der Einzelbatch endet am ersten Filmauftrag. Gemeinsame Kapazitäten und Gutfläche prüft die Werkswoche.                           |
| Mehrere Lose und Materialfluss | [Wochenmodell](../../apps/web/src/app/lean-or-leave/site-builder/week-model.ts) und [Produktionswege](../../apps/web/src/app/lean-or-leave/site-builder/week-routes.ts) verbinden Harzlose, Ladeeinheiten, Filmpaare und Slit Tapes. | Die Materialgenealogie deckt den modellierten Harzweg ab. Zukaufteile haben noch keine eigene Lieferhistorie.                     |
| Planung und Wiedergabe         | [Aufträge](../../apps/web/src/app/lean-or-leave/site-builder/week-planner.tsx) und [Werkskarte](../../apps/web/src/app/lean-or-leave/site-builder/week-map.tsx) zeigen Auftrag, Schicht und Belegung im selben Lauf.                 | Wartung, individuelle Pausen und die Tourenplanung bleiben offen.                                                                 |
| Vergleich und Werksvalidierung | [Wochenendversuch](BEISPIELWERK.md#wochenendversuch) mit demselben Auftragsplan und verschiedenen Dienstzeiten.                                                                                                                      | Persönliche Abnahme, reale Vergleichswochen und Streuung der Ergebnisse stehen aus.                                               |
| V6.1 bis V6.5                  | [Stufenrezepte, Wechselmatrix, fixierbare Woche, unterstützende Prozesse und 52-Wochen-Vergleich](ROADMAP.md#v61-bis-v65) mit synthetischen Eingangsdaten.                                                                           |
| V7 · Prozess und Engpass       | [Ausführbare Funktionsblöcke und Zustandsautomaten](ARCHITEKTUR.md#prozessmodelle-in-v7) sowie [Referenzwoche und Folgejahresbedarf](BEISPIELWERK.md#referenzwoche).                                                                 | [Abgleich mit Schichtprotokollen](ROADMAP.md#abgleich-mit-schichtprotokollen) für mehrere Lose steht aus.                         |

**Wie modular ist das Modell?** Das Detailmodell führt frei verbundene Bausteine für einen Durchlauf aus. Der Wochenkalender koordiniert viele Lose entlang der Prepreg-Folge mit zwei Filmen und berücksichtigt auf Wunsch auch die Besetzung bei der Probenentnahme. Das Kapazitätsbudget für das Folgejahr prüft die gebuchten Anlagenstunden. Alle drei Auswertungen beantworten unterschiedliche Fragen. Eine verkürzte Tätigkeit im Einzelversuch begründet für sich allein keine höhere Jahresmenge.

Das Prepreg-Werk ist das erste Beispiel. Kampagne, Sandbox und Challenge bleiben als Spiel nutzbar. Neue Anlagentypen folgen konkreten Anwendungsfällen. Die Anbindung von MES oder ERP, automatische Optimierung und ein laufend synchronisierter digitaler Zwilling sind spätere Entscheidungen. Bis zum fachlichen Abgleich sind Ergebnisse Modellversuche.

Nach jedem abgenommenen Abschnitt aktualisieren wir hier nur die betroffenen Nachweise und Lücken. Die [Roadmap](ROADMAP.md) enthält den nächsten Test und die eingegangene Rückmeldung.
