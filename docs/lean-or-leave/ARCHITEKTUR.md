# Werkskarte und Simulation in Lean or Leave

[Northstar](NORTHSTAR.md) · [Lieferfolge und Tests](ROADMAP.md) · [Beispielwerk](BEISPIELWERK.md)

## Im Site Builder verfügbar

Der [Editor](../../apps/web/src/app/lean-or-leave/site-builder/builder.tsx) zeigt Werkskarte, Anlagen, Materialien, Prozesse und Personal aus einem gemeinsamen [Werksmodell](../../apps/web/src/app/lean-or-leave/site-builder/model.ts). Jede Anlage hat eine stabile Kennung. Das [Spiel](../architecture/personal-universe.md#lean-or-leave) rechnet weiter mit acht festen Maschinen. Es liest keine Builder-Daten.

- Die Karte arbeitet in Metern. Die Bildschirmkoordinaten folgen aus dem Kameramittelpunkt und der Vergrößerung. Anschlüsse liegen mit einem prozentualen Versatz auf einer Anlagenseite. Hallen nehmen beim Versetzen vollständig eingeschlossene Objekte mit. Straßen und Wände sind rechteckige Zeichnungselemente. Überschneidungen sind erlaubt. Das Lineal misst die Luftlinie.
- Anlieferungs-, Abhol- und Kanbanplätze sind eigene Kartenobjekte mit Material und Stellplatzkapazität. Die manuelle Prüfung vergleicht Bedarf und freie Plätze. In der Batchsimulation begrenzt der Abholplatz die Größe einer Teilabholung.
- Die Wechselmatrix gilt jeweils für eine Anlage. Ausgangsharz, Zielharz und Personenzahl bestimmen die eingetragenen Minuten für Rüsten und Reinigen. H1 → H2 und H2 → H1 sind getrennte Fälle. Die Werte werden noch nicht in Laufzeiten eingerechnet.
- Bauteile tragen jeweils ein Wartungsintervall in Betriebsstunden. Die Produktionsfolge liegt beim Arbeitsgang des Produkts. Jede Verknüpfung speichert die erlaubten Paare aus Lieferant und Empfänger. Entfernen einer Anlage bereinigt Zuordnungen, Nacharbeit, Lieferpaare und Qualifikationen gemeinsam. Nacharbeit ist eine Freigabeliste. Ein Mischer kann weder Ausgang noch Ziel sein.
- Die [Schichtmatrix](../../apps/web/src/app/lean-or-leave/site-builder/staffing.ts) ordnet Personen anhand individueller Qualifikationen auf freie Maschinenplätze zu. Wenn alle passenden Plätze belegt sind, prüft sie Umverteilungen. Der Vergleich ist eine Momentaufnahme bei gleichzeitiger Vollbesetzung, einschließlich Umspulern. Eine Zeitachse fehlt noch.
- [Lokale Speicherung](../../apps/web/src/app/lean-or-leave/site-builder/storage.ts) nutzt den eigenen Schlüssel `lean-or-leave.builder.v1`. Ein aktiver Entwurf, 50 rückgängig machbare Schritte in der Sitzung und separate JSON-Kopien. Import prüft Referenzen, Geometrie, Zyklen im Hauptfluss und Nacharbeitsregeln. Das Beispiel nutzt Kürzel. Keine Übertragung an einen Server und keine Kontentrennung im lokalen Speicher. Beim Test ausschließlich freigegebene Beispieldaten verwenden.

### Produktfreigaben, Rezepte und Materialstamm

Im Reiter **„Anlagen“** sind die Produktfreigaben je Anlage sichtbar. Für jeden freigegebenen Produktschritt gilt zunächst die Grundrezeptur des Schritts. Sie umfasst die Stückliste mit Material, Menge und Einheit sowie die Abfolge der Phasen mit ihrer Dauer. Ein eigenes Rezept gilt nur für die gewählte Kombination aus Anlage, Produkt und Schritt.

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

Die folgenden Abschnitte beschreiben den Ausbau über den einzelnen Batch hinaus. Frei kombinierbare Abläufe innerhalb einer Anlage, gleichzeitig konkurrierende Aufträge und Monte-Carlo-Vergleiche folgen nach den jeweiligen Einzeltests.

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

Die ersten Vorschauen arbeiten lokal mit einer kopierbaren Vorlage. Bestehende Spielstände, Rekorde und Zugriffsschutz bleiben getrennt. Für Vergleiche zuerst dieselben kleinen Fälle im Modell und von Hand prüfen. Erst nach fachlicher Abnahme entscheiden wir, welche Spielmechaniken die neue Engine verwenden. Die Wahl eines Diagrammwerkzeugs, eines Servers für große Versuchsreihen oder einer Datenbank bleibt offen, bis eine vereinbarte Aufgabe dies erfordert.
