# ROADMAP für Lean Lab

[Produktziel](NORTHSTAR.md) · [Wo stehen wir heute?](MEILENSTEINE.md) · [Das Werk](BEISPIELWERK.md) · [Architektur](ARCHITEKTUR.md) · [Vorhandenes Spiel](../architecture/personal-universe.md#lean-or-leave)

## Prioritäten für Factory Twin

**2. Januar 2027 · [V22.23 im Entwicklungszweig](MEILENSTEINE.md#v2223--filmversorgung-und-ausschuss).** [V21.9](https://github.com/paulzwecker/portfolio-app/pull/199) ist gemergt. Das [Arbeitskonzept für V22](V22-PROZESSMODELLE.md) beschreibt den gemeinsamen Modellaufbau in Editor und Chat. Werksbeispiele dienen zur Gegenprobe. Die Abfolge wird je Verwendung modelliert.

Eine Fachkraft baut ein eigenes Harz- und Prepregwerk auf. Wir beginnen in einem leeren privaten Werk und erweitern dieselbe Produktfamilie über alle Meilensteine. Das Beispielwerk bleibt als Vergleich erhalten. Wir nutzen Bausteine überall dort erneut, wo die fachlichen Regeln gleich sind. Die Wiederverwendung testen wir zuerst innerhalb des Werks, etwa an einem zweiten Mischer mit eigener Kapazität und gleichem Grundrezept.

**Zwei Wege für jede Aufgabe.** Zuerst muss die Aufgabe ohne KI-Dienst auffindbar, ausführbar und korrigierbar sein. Dann liefert der Assistent aus der Beschreibung oder Wertstromkarte einen prüfbaren Entwurf. Die Fachkraft ergänzt fehlende Daten, ändert einen Vorschlag von Hand und arbeitet bei einem Ausfall direkt weiter. Bei gleichen bestätigten Eingaben müssen beide Wege dieselben Verknüpfungen, Prüfhinweise und fachlichen Ergebnisse liefern. Nach jedem Meilenstein [Stand vergleichen und Reihenfolge begründen](MEILENSTEINE.md).

**Abnahme bei jedem Zwischenschritt.** Den [Bedienweg](NORTHSTAR.md#ein-werk-für-model-plan-und-simulate) an allen betroffenen Komponenten prüfen. Am leeren, bearbeiteten und erneut geöffneten Stand müssen Hauptaktion, Rückmeldung, Korrektur und Speicherstatus verständlich sein. Auf schmalen und breiten Bildschirmen mit und ohne Assistenz prüfen. Hürden beheben und den Test wiederholen. Die Rückmeldung einer Fachkraft getrennt vom automatisierten Durchlauf festhalten.

### V21 · Karte, Anlagen und Materialien

| Schritt                                  | Praxistest ohne KI                                                                                                                                                                                                                              | Beitrag des Assistenten                                                                                                                                    |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **V21.1 · Eigenes Werk**                 | In Factory Twin ein privates Werk leer starten, Halle, Lager, Mischer und Übergabepunkte platzieren, speichern und wieder öffnen. Bestehende Entwürfe und die öffentliche Kopie bleiben unverändert. Beispielaufträge entstehen nur auf Wunsch. | Aus einer Skizze dieselben Objekte vorschlagen. Unbekannten Maßstab erfragen und die korrigierte Position übernehmen.                                      |
| **V21.2 · Stammdaten**                   | Zwei Rohstoffe und das erzeugte Harz anlegen. Gebinde, Lagerbedingungen, Einheiten und Materialplätze zuordnen. Kapazität und Freigabe am Mischer pflegen.                                                                                      | Vorhandene Objekte wiedererkennen, widersprüchliche Einheiten und unbelegte Werte vor der Übernahme markieren.                                             |
| **V21.2.1 · Regale und Bedienung**       | Raum und Regale im Gebäude platzieren. Die Platzsumme, geerbte Eigenschaften, Ausnahmen und Materialreservierungen nach erneutem Öffnen prüfen.                                                                                                 | Passende Hilfe für die aktuelle Auswahl anbieten. Von der Karte zum fehlenden Rezept der richtigen Anlage springen.                                        |
| **V21.2.2 · Übergabepunkte**             | Zwei Bereitstellungsebenen, zwei Kanbanplätze für verschiedene Materialien und einen Bodenplatz zur Abholung zuordnen. Nach dem Wiederöffnen nur eine Ausnahme zurücksetzen.                                                                    | Anlieferung und Abholung als Buffer vorschlagen. Bei einer offenen Zuordnung die betroffene Fläche im Regal anzeigen.                                      |
| **V21.2.3 · Gemeinsame Nutzung**         | Tore in Raumwänden einzeichnen. Eine Ebene auswählen, Plätze abziehen und ergänzen und die Auswahl gemeinsam ändern. Zwei Anlagen aus einem Kanban versorgen.                                                                                   | Tor und gemeinsame Abholung für die markierten Plätze vorschlagen. Vor Annahme die Auswahl wechseln und das ursprüngliche Ziel prüfen.                     |
| **V21.3 · Rezept und Verwendungen**      | Ein Mischrezept mit Ein- und Ausgang anlegen. Dasselbe Material in Lager und Stückliste finden. Gebindegröße einmal ändern, Platzbedarf prüfen, Änderung zurücknehmen und Stand erneut öffnen.                                                  | Aus dem Rezeptblatt eine Stückliste zur Prüfung anbieten. Eine fehlende Zuordnung im normalen Editor korrigieren und alle betroffenen Verwendungen zeigen. |
| **V21.4 · Schichtteams und Geräte**      | Lager- und Laborstellen in Profile überführen. Einen Stapler aus der Wartung nehmen, die offene Besetzung finden und ein Prüfgerät einem Labor zuordnen. Schicht wechseln und Zuordnung nach dem Wiederöffnen prüfen.                           | Die Hilfe beim Wechsel zwischen Team und Bestand prüfen. Die Fachkraft übernimmt im Plan die verfügbaren Kapazitäten und prüft die Fahrerzahl getrennt.    |
| **V21.5 · Gemeinsame Datenquellen**      | Verfügbarkeit, Gebinde oder Regal ändern. Quellen im Plan und in der Simulation prüfen. Einen Wert gezielt abkoppeln, speichern und erneut verbinden.                                                                                           | Bei derselben Änderung die betroffene Schicht öffnen und die wirksame Kapazität mit dem Plan abgleichen.                                                   |
| **V21.6 · Schichtänderungen per Chat**   | Stapler reaktivieren und eine qualifizierte Person für die Frühschicht hinzufügen. Team, Flotte und verknüpfte Kapazität nach dem Wiederöffnen vergleichen.                                                                                     | Vorschläge für Fahrzeug und Profil in „People“ korrigieren. Manuelle Konflikte erkennen und die Übernahme als Ganzes rückgängig machen.                    |
| **V21.7 · Vom Rezept zur Schicht**       | Zwei Mischer mit demselben Gebinde prüfen. Personalbedarf je Phase wählen, eine Person in Einarbeitung einteilen und die persönliche Abwesenheitsregel auf den Teamwert zurücksetzen.                                                           | Profil und Prüfereignisse im Vorschlag kontrollieren. Die Stückzahl in „Filling“ nach einer Änderung am Material überprüfen.                               |
| **V21.8 · Rotierende Teams und Wartung** | Feste Schichten und rotierende Teams im selben Werk einteilen. Zusatzschicht einschalten, persönliche Abwesenheit auf null setzen und an einem Bauteil das letzte Wartungsdatum pflegen.                                                        | Team und Wartungsbedarf gemeinsam vorschlagen, die Einteilung manuell ändern, erneut öffnen und vergleichen. Einen veralteten Vorschlag sperren.           |
| **V21.9 · Abdeckung des Assistenten**    | Vom leeren Werk aus Objekte anlegen, auslesen, ändern und löschen. Eine Phase manuell korrigieren und eine neue Schicht mit ihrem Team prüfen.                                                                                                  | Mehrdeutiges Ziel klären, abhängige Änderungen nach Teilfreigabe erneut prüfen und nach konkurrierender Änderung anhalten.                                 |

**[Abnahme vor V22](MEILENSTEINE.md#v218--abnahme-vor-v22).** Im nächsten Praxistest modelliert eine Fachkraft dieselbe Schicht von Hand und mit dem verbundenen Assistenten. Vor der ersten Prozessprobe die vier bestätigten Datenstände und den Hilfebedarf vergleichen.

### V22 · Menschen und Prozesse

**V22.0 · [Modulare Prozessmodelle](V22-PROZESSMODELLE.md).** Ein Ereignis kann auf einen Materialeingang und alle verbundenen Bestätigungen warten. Die Fachkraft legt die Regel in der Bibliothek oder mit dem Assistenten an und prüft sie vor der Übernahme. Zwei Verwendungen derselben Gruppe müssen eine geänderte Dauer übernehmen und dürfen unterschiedliche Prüfergebnisse haben.

**V22.1 · [Vom Werkstor zur Entladerampe](V22-PROZESSMODELLE.md#v221--vom-werkstor-zur-entladerampe).** Die Fachkraft legt je Modul die lokal veränderbaren Parameter und benannten Ein- und Ausgänge fest. Drei Lkw teilen eine Anmeldung und zwei Rampen. Der Einzelversuch zeigt Plan, Prognose und Ist-Zeit. Editor und Assistent können gezielt eine Verwendung ändern.

**V22.2 · [Bis zum Ende der Entladung](V22-PROZESSMODELLE.md#v222--bis-zum-ende-der-entladung).** Im Prozessversuch und in der Werkswoche die erste verfügbare, ausdrücklich zugelassene Ressource wählen. Die Rampe bleibt bei Rückfrage oder Warten auf den Stapler belegt. Entladeende, endgültige Ablehnung und Abbruch geben sie frei. Die Fachkraft kann die Alternativen pro Verwendung im Editor und über den Assistenten ändern.

**V22.3 · [Lose und Gebinde](V22-PROZESSMODELLE.md#v223--lose-und-gebinde).** Eine Ladeliste je Verwendung enthält Materialbezüge, Lose, Gebinde und Ladungsträger. Die Zeitachse zeigt die tatsächlich geprüften Mengen und Abweichungen. Zwei IBC, ein beschädigtes und ein zu leichtes Fass sind der erste Testfall. Abweisung und Abbruch erzeugen keine fiktiven Zugänge.

**V22.4 · [Einlagerung und Qualitätsprüfung](V22-PROZESSMODELLE.md#v224--einlagerung-und-qualitätsprüfung).** Neun Gebinde belegen während der Prüfung fünf Plätze. Nach den Ergebnissen bleiben 3.490 kg eingelagert. 3.100 kg sind entnehmbar. Der Vergleich mit einem einzigen Platz zeigt, dass die zweite Lieferung erst nach der physischen Entnahme oder Auslagerung einlagern kann. Editor und Assistent verwenden dieselben Aktionen.

**V22.5 · [Einzelne Fahrten und wiederholte Tätigkeiten](V22-PROZESSMODELLE.md#v225--einzelne-fahrten-und-wiederholte-tätigkeiten).** Bei einer freien Position passen drei Paletten nacheinander durch das Lager. Die Prüfung läuft parallel. Personal und Stapler werden je Fahrt neu angefordert. Die Wiedergabe unterscheidet Arbeitszeit, Warten und abgebrochene Durchläufe.

**V22.6 · [Vom Wareneingang zum Produktionsbedarf](V22-PROZESSMODELLE.md#v226--vom-wareneingang-zum-produktionsbedarf).** Zwei Lkw teilen sich Rampe, Stapler, Prüfung und zwei Plätze. Die dritte Palette erreicht den Mischer 28 Minuten nach dem geplanten Start. Die Gegenprobe mit geringerem Bedarf startet pünktlich. Die Werkswoche kann die Versorgung eines einzelnen Batches mit den Rezeptmengen abgleichen und Doppelbuchungen vermeiden.

**V22.7 · [Abdeckung von Editor und Assistenz](V22-PROZESSMODELLE.md#v227--abdeckung-von-editor-und-assistenz).** Dauerhafte Vergleiche für 42 Einzelbausteine und 32 Einstellungen der fünf Werksabläufe. Ungültige Referenzen, doppelte Eingänge und Änderungen an bereits vorgeschlagenen Zielen als Konflikte erkennen. Die Vergleiche mit jedem neuen Baustein erweitern.

**V22.8 · [Konkurrierende Mischaufträge](V22-PROZESSMODELLE.md#v228--konkurrierende-mischaufträge).** Zwei Aufträge nutzen eine gemeinsame Lieferung und reservieren einzelne Träger. Der Platz wird erst bei tatsächlicher Übernahme frei. Eine vorgezogene Übernahme durch A verkürzt die Wartezeit von B um 17 Minuten.

**V22.9 · [Materialvorbereitung](V22-PROZESSMODELLE.md#v229--materialvorbereitung).** Die erste Zutat heizt acht Stunden, während das Labor die zweite prüft. Bei später Freigabe wartet die Waage. Von 600 kg werden 405 kg eingewogen. 45 kg im geöffneten Fass und 150 kg im vollen Fass sind erst mit der Rückkehr ins Lager wieder verfügbar. Die Gegenprobe mit zwei Aufträgen weist nach, dass beide zusammen 810 kg aus 900 kg freigegebener Ware entnehmen und 90 kg übrig bleiben.

**V22.10 · [Mischen in Phasen](V22-PROZESSMODELLE.md#v2210--mischen-in-phasen).** M1 startet mit A. Eine einzige qualifizierte Person kann während der automatischen Mischphase M2 bedienen. Verspätetes B blockiert M1 ab der zweiten Zugabe. Die Mengenkontrolle löst bei einer Fehlmenge eine Nachdosierung aus der Einwaage und eine erneute Prüfung aus.

**V22.11 · [Harzabfüllung und Mischerfreigabe](V22-PROZESSMODELLE.md#v2211--harzabfüllung-und-mischerfreigabe).** Das Harz im Materialstamm liefert zulässige Gebinde, Inhalt und Belegung pro Stellplatz. Das Mischerrezept bestimmt die Abfüllzeit je Gebinde und die Vorbereitung je Ladungsträger. Die Werkswoche trennt Mischende, Füllende, letzte Abholung und Anlagenfreigabe nach Reinigung.

**V22.12 · [Palettenabholung und Harzfreigabe](V22-PROZESSMODELLE.md#v2212--palettenabholung-und-harzfreigabe).** Die erste fertige Palette kann sofort abfahren. Bei einer Sperre vor der letzten Abholung bleiben Restmenge am Mischer und bereits abgeholter Bestand getrennt nachvollziehbar. Beide lassen sich unabhängig gesperrt halten oder im Versuch nach einer Klärungszeit verwerfen.

**V22.13 · [Vom Werkstor bis zur Harzfreigabe](V22-PROZESSMODELLE.md#v2213--vom-werkstor-bis-zur-harzfreigabe).** Derselbe Auftrag durchläuft Modellierung, Speicherung und Ausführung auf beiden Bedienwegen. Der Vergleich umfasst die sechs Prozessbeispiele, zehn Modulparameter, acht Bestandsaktionen und die gemeinsame Werksprobe mit zwei Lieferungen. Verzögerte Entscheidungen zeigen die Wartezeit auch bei einer Sperre und am Ende der Woche.

**V22.14 · [Harz für die Filmanlage](V22-PROZESSMODELLE.md#v2214--harz-für-die-filmanlage).** Die Wochenplanung trennt Filmtermin, Abruf und Ankunft der letzten Harzpalette. Die Gegenprobe mit zwei Auftauplätzen erfasst eine verspätete Abholung, die Restzeit je Palette und eine Qualitätssperre. Der Editor und die Assistenz greifen auf dieselben Auftragswerte zu.

**V22.15 · [Harzverbrauch beim Beschichten](V22-PROZESSMODELLE.md#v2215--harzverbrauch-beim-beschichten).** Bereitstellung, Rüsten, Beschichten und Reinigen lassen sich je Filmlauf prüfen. Bei einem Stopp ruht die Entnahme. Die verbleibende Zeit bis zum Ablauf der Charge sinkt weiter. Das Beispiel prüft Verbrauch, Fasswechsel, Restmenge und Fertigstellung über Editor und Assistenz.

**V22.16 · [Filmrollen einzeln übergeben](V22-PROZESSMODELLE.md#v2216--filmrollen-einzeln-übergeben).** Aus Tray-Kisten entstehen nacheinander einzelne Ober- und Unterfilme. Während die nächste Rolle läuft, können Probenverarbeitung und Transport der ersten Rolle parallel stattfinden. Der erwartete Bedarf der Tapeline entscheidet über die Kühlung. Nur eingetroffene, freigegebene Paare gelangen in die Produktion.

**V22.17 · [Filmkampagnen und Tapeline](V22-PROZESSMODELLE.md#v2217--filmkampagnen-und-tapeline).** Bei geringem Vorsprung kann die Filmanlage früher auf Unterfilm wechseln. Die Tapeline nimmt freigegebene, passende Filme desselben Harzsystems auch aus verschiedenen Chargen an. Verbrauch und Wickelende folgen der tatsächlichen Laufzeit. Verwertbare Restrollen benötigen Transport und Stellplätze.

**V22.18 · [Restrollen im Folgeauftrag](V22-PROZESSMODELLE.md#v2218--restrollen-im-folgeauftrag).** Ein Auftrag kann bei der Filmfreigabe geeignete Restrollen aus dem Freezer anfordern. Die kürzere nutzbare Restfrist hat Vorrang. Die Zeitregel berücksichtigt Auftauen, Fahrt und zusätzliche Wechsel. Bei zwei Taperollen à 500 m kann ein Rest von 700 m die erste versorgen. Die Mindestrestmenge im Materialeditor entscheidet auch über die verbleibenden 200 m.

**V22.19 · [Bestandsprüfung vor dem Mischen](V22-PROZESSMODELLE.md#v2219--bestandsprüfung-vor-dem-mischen).** Die Simulation prüft bei der Auftragsfreigabe alle Filmseiten der Charge gemeinsam. Bei zwei verfügbaren Restrollen von 700 m entfallen für 600 m Tape eine Harzcharge von 250 kg und 2.000 m Beschichtungspapier. Bei einer Grenze von 701 m für den Unterfilm bleibt die Charge bestehen. Der Sollplan und bestehende Bestellungen bleiben sichtbar.

**V22.20 · [Dynamische Materialbedarfsplanung](V22-PROZESSMODELLE.md#v2220--dynamische-materialbedarfsplanung).** C01 übernimmt die in B01 frei gewordenen 125 kg Basisharz. D01 behält seinen eigenen Zugang. Die Bestellanforderungen für Basisharz, Ober- und Unterfilmpapier sinken zusammen um drei Gebinde. Bestätigte Zugänge bleiben erhalten.

**V22.21 · [Bestellanforderung und Lieferantenbindung](V22-PROZESSMODELLE.md#v2221--bestellanforderung-und-lieferantenbindung).** Bei gleicher geplanter Ankunft entfällt die Anforderung für C01 bis eine Minute vor der Bindung. Ab der Bindung bleiben 125 kg Basisharz aus B01 frei. Die Beispielzeiten bleiben mit dem Einkauf abzugleichen.

**V22.22 · [Warum wartet der Mischer?](V22-PROZESSMODELLE.md#v2222--warum-wartet-der-mischer)** Dieselbe Charge wartet jeweils 260 Minuten auf Material. Bei gleichem Ergebnis lassen sich Einkauf, Entladung und Labor als unterschiedliche Ursachen erkennen. Nach der einzelnen Korrektur dauert die Wartezeit wieder 140 Minuten. Die vorhandenen Bausteine reichen für diesen Vergleich aus.

**V22.23 · [Filmversorgung und Ausschuss](V22-PROZESSMODELLE.md#v2223--filmversorgung-und-ausschuss)** T2 kann 45 Minuten Verzögerung am Creeler abfangen. Bei 46 Minuten verschiebt sich der Start um eine Minute. Zwei überlappende Engpässe von 85 und 115 Minuten verzögern den Start um 115 Minuten. Ein kompletter Satz muss auch für die beiden Ausschussenden reichen.

**Nächste Gegenprobe.** Für dieselbe Gutmenge einen durchgängigen Lauf mit einer kurzen Unterbrechung und einem vollständigen Wiederanfahren vergleichen. Mit Schichtprotokollen klären, nach welchen Stopps erneut Anfahrverluste entstehen. Aktuell gilt die Rezeptmenge je Lauf. Ein Stillstand allein löst keinen weiteren Ausschuss aus.

**Weitere Gegenproben.** Ein bereits eingelagertes, noch nicht freigegebenes Gebinde belegt genau einen Platz. Fehlende Lagerqualifikation verzögert eine Bereitstellung trotz freier Produktionskräfte. Die Fachkraft erkennt am betroffenen Schritt, auf welche Ressource oder Entscheidung er wartet. Die konkrete Abfolge des Beispielwerks ist kein Standard für neue Modelle.

### V23 · Planung, Abteilungen und Kapazitäten

Einen Kundenauftrag mit Mengen und Terminen über Einkauf, Planung, Lager, Produktion, Labor und Versand verfolgen. Am selben Los Kampagnen von Mischer, Film Line, Tape Line und Slitter getrennt planen. Personal, Anlagen, Material, Transporte und Kühlplätze auf Doppelbelegung prüfen. Eine verspätete Lieferung wirkt erst ab der bekannten Meldung auf die Umplanung. Ursprungsplan, laufende Prognose und tatsächliche Zeiten bleiben vergleichbar. Die Prognose reagiert auf Geschwindigkeit, Wechsel und Pausen. Umplanung berücksichtigt gebundene Vorbereitung, Materialfreigabe, Temperatur und Reinigung. Der Assistent erklärt Konflikte und schlägt eine Alternative vor, die auch von Hand planbar ist.

### V24 · Simulation und Entscheidungen

Den [Abgleich mit Schichtprotokollen](#abgleich-mit-schichtprotokollen) ab V21 vorbereiten. Quellen und Zeitstempel früh sichern. Vor einer Empfehlung fürs Werk eine zurückgehaltene Periode prüfen. Leitfrage für die erste Studie ist, ob größere Mischkampagnen bei späterer Filmproduktion mehr Gutfläche ermöglichen, ohne Liefertreue oder Kühlreserven zu gefährden. Gleiche Nachfrage und Anfangsbestände verwenden. Eine Terminabweichung bis zum Los erklären, die vermutete Ursache durch eine Gegenprobe prüfen und den Versuch wieder öffnen. Der Assistent verknüpft seine Erklärung mit denselben Ereignissen und Annahmen wie die manuelle Auswertung.

**Geplante Methoden für Experimente**

- **Abhängige Eingänge.** Zuerst gemeinsame Ursachen modellieren. Zwei Aufträge auf demselben verspäteten Lkw teilen ein Ankunftsereignis. Für verbleibende statistische Abhängigkeiten Bezugsgröße (etwa Charge oder Schicht), Quelle, Korrelationsmaß und Zielmatrix hinterlegen. Aus einer symmetrischen, positiv definiten Korrelationsmatrix mit Einsen auf der Diagonale per [Cholesky-Zerlegung](https://numpy.org/doc/stable/reference/generated/numpy.linalg.cholesky.html) korrelierte Normalvariablen erzeugen. Für unterschiedliche Randverteilungen eine [Gauß-Copula](https://www.mathworks.com/help/stats/simulating-dependent-random-variables-using-copulas.html) erproben. Ungültige Matrizen melden. Nach der Transformation Randverteilungen, tatsächlich erreichte Korrelationen und gemeinsame Extremfälle prüfen. Bei abhängigen Eingängen die [Jansen-Indizes für unabhängige Quellen](ARCHITEKTUR.md#einfluss-einzelner-zufallsquellen) sperren und den Grund erläutern.
- **Schneller zur gleichen Genauigkeit.** [Latin Hypercube Sampling](https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.qmc.LatinHypercube.html) und [randomisiertes Quasi-Monte-Carlo](https://docs.scipy.org/doc/scipy/reference/stats.qmc.html) mit [Sobol-Folgen](https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.qmc.Sobol.html) gegen Standard-Monte-Carlo testen. Für denselben Versuch Laufzeit, Zahl der Läufe und Schätzfehler für mittlere Gutfläche, Termintreue und das 5. Perzentil der Gutfläche gegen eine unabhängige Referenz vergleichen. Die [Konvergenzprüfung](ARCHITEKTUR.md#automatisch-bis-zur-konvergenz) je Verfahren mit unabhängigen Wiederholungen und passenden Prüfpunkten absichern. Eine gleichmäßige Eingangsabdeckung allein genügt nicht zum Stoppen. Varianten bleiben gepaart und nach Pause, Export und erneutem Rechnen reproduzierbar.

**Danach** folgen Optimierung und [wirtschaftliche Projektbewertung](NORTHSTAR.md#projekte-wirtschaftlich-bewerten), sobald die fachliche Validierung und die Kostendaten die jeweilige Entscheidung tragen.

## Vom Prozess zum Werksplan

**Rückblick auf V14 bis V20.** [Model, Plan und Simulate](NORTHSTAR.md#ein-werk-für-model-plan-und-simulate) nutzen dasselbe Werk. V14 verknüpft den Wareneingang zweier Produkte im Einzelversuch. V15 bringt die Lieferungen und Freigaben in den gemeinsamen Wochenkalender. V15.1 verbindet mehrere Prüfungen und macht ihre Auswirkungen je Los und Schicht nachvollziehbar. V16 macht die Anlagenbelegung und den Freezer-Bestand über mehrere Wochen nachvollziehbar. V17 verknüpft versetzte Kampagnen, Lagerlogistik und Abholung. V17.1 bündelt die Bedienung in drei Bereichen und erhält den Versuch beim Wechsel. V17.2 sichert Freigaben, Losverfolgung und private Planungsstände ab. V17.3 ergänzt wiederverwendbare Planungsregeln und Materialtermine. V17.4 verfolgt die Outtime je Materialeinheit und stimmt Kühlung, Transport und Versand aufeinander ab. V17.5 ergänzt Fahrzeiten je Teilstrecke, anlagenabhängige Auslagerung und Teilübergaben. V17.6 erhält den Arbeitskontext, trennt Mengen und dokumentiert den Rechenstand von Versuchen. V18 berücksichtigt Wege, Pausen und Ablösungen in der Besetzung. V18.1 koppelt Wartung an Betriebsstunden und Kanban-Nachschub an den Verbrauch. V18.2 zieht Monte-Carlo-Vergleiche mit Beispieldaten vor. V18.3 und V18.4 verbinden Verteilungen aus dem Werk mit speicherbaren Experimenten. V18.5 ergänzt die laufende Konvergenzanalyse und die parallele Berechnung. V18.6 untersucht die Streuung einzelner Kennzahlen und spielt die zugehörigen Werkswochen ab. V19 verbindet die Materialbeschaffung mit den Aufträgen der Werkswoche. V19.1 und V19.2 machen Gruppen, Aufträge und Freigaben nachvollziehbar. V19.3 und V19.4 ergänzen ausführbare Vergleiche, Lieferantenstichproben und die Prüfung eines Wertstroms. V19.5 und V19.6 ergänzen die Freigabe durch die Planung und eine überprüfbare Reaktion auf bekannte Störungen. V20.1 unterstützt die Erstellung eines prüfbaren Ablaufs aus Bild und Notizen. V20.2 und V20.3 bringen Chat und Änderungsvorschau in alle Werkbereiche. V20.4 erweitert die gemeinsame Modellierung auf verknüpfte Werksobjekte. V20.5 ergänzt den Vergleich eines Prozessentwurfs mit dem aktuellen Ablauf. V20.6 führt ein privates Backlog für fehlende Komponenten, Modelllücken und Nachweise. V20.7 bis V20.11 verbinden die Prüfung der Versuchsfrage, den Variantenvergleich und die Ergebnisanalyse mit einem automatischen Stopp bei Konvergenz.

### V14 · Verknüpfte Prozessgruppen

**In der PR umgesetzt.** [Testweg im Werk](BEISPIELWERK.md#einen-wareneingang-für-zwei-produkte-ändern) · [Modelltests](../../apps/web/src/app/lean-or-leave/site-builder/shared-process.test.ts) · [Browserprüfung](../../apps/web/e2e/plant-shared.spec.ts) · [Leerfahrt](../../apps/web/e2e/plant-empty-trip.spec.ts). Die stufenübergreifende Wirkung auf das Auftragsbuch zeigt der [Praxischeck](PRAXISCHECK-V15.1.md).

1. **Einmal ändern.** Den Wareneingang aus der Bibliothek in zwei Produkte einfügen. Material und Lagerziel je Verwendung wählen. Vor einer zentralen Änderung die betroffenen Produkte anzeigen. Für den Test einen 20-minütigen Freigabeschritt ergänzen. Beide Produkte übernehmen ihn. Eine abgekoppelte Variante und der veröffentlichte Stand bleiben unverändert. Bestehende Kopien nur nach Prüfung zuordnen.
2. **Im Kontext lesen.** Nur den Wareneingang aufklappen, darin eine Prüfung öffnen und den Rest des Werks kompakt lassen. Ein- und ausgehende Materialwege und Signale bleiben erkennbar. Auf- und Zuklappen verändert weder Zeiten noch Verbindungen.
3. **Leerfahrt erkennen.** In der bisherigen Wiedergabe das Paket bei der Ankunft absetzen. Die bisher fest angesetzte Rückfahrt als leeres Fahrzeug kennzeichnen. Diese Darstellung erhält zunächst die Zeitrechnung der Referenzwoche.

### V14.1 bis V14.3 · Vom leeren Diagramm zum Versuch

**In der PR umgesetzt.** [Laborfall zum Nachbauen](BEISPIELWERK.md#eine-laborentscheidung-selbst-zeichnen)

- **V14.1** hält die Bibliothek auf allen Ebenen verfügbar, erhält die Gruppenrahmen und macht Ressourcen im Diagramm auffindbar. [Bedienung prüfen](../../apps/web/e2e/plant-workspace.spec.ts).
- **V14.2** ergänzt passende Anschlussmöglichkeiten, beschriftete Entscheidungsausgänge, direkte Pfeilbearbeitung und [Gruppentests](../../apps/web/src/app/lean-or-leave/site-builder/group-trial.test.ts).
- **V14.3** führt eigene Prüfergebnisse, Messwertvergleiche, begrenzte Nachprüfungen und Arbeit auf Übergaben aus. [Browserfall](../../apps/web/e2e/plant-results.spec.ts) und [Simulationsfälle](../../apps/web/src/app/lean-or-leave/site-builder/process-results.test.ts) prüfen die Pfade und ihren Personalaufwand.

**Versuchsreihen.** In [V18.2](#v182--monte-carlo-mit-beispieldaten) nutzen eingebundene Prüfungen die Wahrscheinlichkeiten und Zeitspannen des Prozessmodells. Varianten erhalten dieselben Startwerte. Freigabezeit, Personalstunden und Liefertreue sind als Verteilungen verfügbar.

### V15 · Dieselben Regeln im Einzelversuch und in der Woche

**Auf PR #192 umgesetzt.** [Zwei Lieferungen an einem Prüfplatz](BEISPIELWERK.md#zwei-lieferungen-an-einem-prüfplatz) · [Grenzen und Zuordnung](ARCHITEKTUR.md#modellierte-lieferungen-und-prüfungen) · [Kalendertests](../../apps/web/src/app/lean-or-leave/site-builder/week-process.test.ts) · [Browserprüfung](../../apps/web/e2e/plant-week-process.spec.ts)

Im kontrollierten Test stimmen Einzelversuch und leere Woche überein. Bei einem Prüfplatz und zwei gleichzeitigen Prüfungen à 20 Minuten wird das erste Los in Minute 20 gesperrt. Das zweite erhält in Minute 40 die Freigabe. Die unabhängige Entscheidung und eine bewusst gemeinsam genutzte Lieferung sind getrennte Fälle. Im 52-Wochen-Versuch wartet der zweite Auftrag am Montag 15 Minuten auf den noch belegten Prüfplatz.

**Gegenprobe im gemischten Auftragsbuch.** Ein zusätzlicher Donnerstagsauftrag verschob den Mischerstart der Montagslieferung von Minute 580 auf 4.770. Seit Standardaufträge den Ofen erst ab ihrem Vorbereitungsvorlauf reservieren, bleibt es bei Minute 580. Dieselbe Gegenprobe deckt einen Wochenwechsel während der Prüfung ab.

In V15 ersetzte eine einzelne Zuordnung am Produktionsauftrag die Eingangsprüfung oder die Harzprüfung. Eigene Lieferaufträge zählen für die Termintreue. Die Referenzwoche ohne Zuordnung bleibt unverändert. Geprüft sind auch Gruppenwechsel, Nachprüfung, Schichtübergabe, Beschäftigungszeit am Stichtag, Materialbezug, Speicherung und Desktop- und Mobilansicht. Die fachliche Abnahme am realen Werk bleibt offen.

### V15.1 · Vom Auftrag zur Schicht

**Auf PR #192 umgesetzt.** [Versuch und Schichtbeobachtungen](PRAXISCHECK-V15.1.md) · [Prüfungen im Browser](../../apps/web/e2e/plant-checks.spec.ts) · [Wochenvergleich im Browser](../../apps/web/e2e/plant-insights.spec.ts)

- **A · Mehrere Prüfungen.** Ein Auftrag erlaubt einen eigenen Ablauf je passender Stufe. Die Reihenfolge folgt der Route. Der [Test über alle neun Stufen](../../apps/web/src/app/lean-or-leave/site-builder/week-multistage.test.ts) erfasst bei einer Charge 18 Ausführungen einschließlich aller Rollen und Bündel.
- **B · Rückverfolgung.** „Week review“ vergleicht dieselben Aufträge mit Standardprüfungen. A17-1 liefert die zusätzlichen 2.000 m². A22 hält zusätzlich seinen Termin. Beide Ergebnisse lassen sich bis zur betroffenen Rolle bzw. Charge zurückverfolgen.
- **C · Referenzfälle.** Die [Gegenproben](../../apps/web/src/app/lean-or-leave/site-builder/week-reference-cases.test.ts) prüfen u. a. gleichwertige Standard- und Eigenmodelle, gemeinsame Materiallose und die begrenzende Qualifikation. Die zehn Abnahmekriterien stehen im [Praxischeck](PRAXISCHECK-V15.1.md#zehn-gegenproben).
- **D · Schichtprüfung.** „Shift log“ zeigt Besetzung, Wartezeiten und Übergänge. Auf der regulären Labor- und Lagerroute fehlt die namentliche Zuordnung für mehrere Tätigkeiten. Die Schichtbeobachtung im realen Werk steht aus.

### V16 · Belegung je Anlage und entkoppelte Kampagnen

**In der PR umgesetzt.** [M2/F2 nachspielen](BEISPIELWERK.md#m2-und-f2-getrennt-planen) · [Berechnungsregeln](ARCHITEKTUR.md#anlagenplanung-und-kühlkette-in-v16) · [Simulationstests](../../apps/web/src/app/lean-or-leave/site-builder/production-plan.test.ts) · [Browserprüfung](../../apps/web/e2e/plant-planning.spec.ts).

- **Planung.** „Planning“ und „Simulation“ teilen sich die Aufträge der ersten Woche. Das Gantt zeigt Sollzeiten, simulierte Arbeit, Wechsel und Überschneidungen. Arbeitsgänge, Lose oder ganze Aufträge lassen sich je Anlage verschieben. Eine Versuchskopie schützt die fixierte Woche.
- **Kapazität.** Für eine Woche oder den gesamten Zeitraum bis 52 Wochen führen gebuchte, verfügbare und fehlende Stunden je Anlage zu den Arbeitsgängen. Der Vergleich hält Auftragseingang und Anfangsbestand konstant. Er zeigt auch Wechselzeiten, Gutmenge und OTIF.
- **Getrennte Kampagnen.** Der zweichargige M2/F2-Versuch belegt am Dienstag 2 von 300 Plätzen. Bei Verarbeitung in Woche 3 bleiben 500 kg über den Wochenwechsel zugeordnet. „Cold chain“ trennt Anfangsbestand, reservierte Zugänge und eingelagerte Gebinde. Platzmangel und Fristüberschreitungen sind am Los sichtbar. Die 300 Plätze sind eine Versuchsannahme. Die Referenzwoche behält ihre bisherigen Werte.

### V17 · Lagerlogistik, Wiedergabe und Dashboard

**In der PR umgesetzt.** [Beispielplanung](BEISPIELWERK.md#werksplanung-über-mehrere-wochen) · [Berechnungsregeln](ARCHITEKTUR.md#lagerung-und-versand-in-v17) · [Bestand und Abholung](../../apps/web/src/app/lean-or-leave/site-builder/week-flow.test.ts) · [Fahrzeugdisposition](../../apps/web/src/app/lean-or-leave/site-builder/week-logistics.test.ts) · [Wiedergabe im Browser](../../apps/web/e2e/plant-dispatch.spec.ts).

- **Planung und Bestand.** Seit V17.3 ist die Wochenfolge als Werksregel editierbar. „Cold chain“ zeigt Harz, Ober- und Unterfilme, Mutterrollen und Fertigware im Tagesverlauf sowie den Vorsprung vor der Tape Line. „Flow settings“ erlaubt einen technischen Stopp und mehrere Fehlerschnitte je Rolle.
- **Logistik.** Gemeinsame Fahrzeuge und Fahrer übernehmen Materialfahrten vom Lager bis zum Versand. Nach A → B folgt bei Bedarf eine Leerfahrt B → C vor der nächsten Lieferung C → D. Aufnahme, Fahrt und Absetzen belegen Fahrer und Fahrzeug. Für Prozessblöcke und Laborproben gelten weiterhin deren eigene Ressourcen.
- **Auswertung.** In „Dispatch“ eine verspätete Lieferung auswählen und die aufgezeichneten Tätigkeiten, Meldungen, Wartezeiten und Transporte verfolgen. Karte und Anlagenplan übernehmen Los und Zeitpunkt. Die Beurteilung anhand echter Schichtprotokolle und ein Nutzertest der Ansicht stehen aus.

### V17.1 · Model, Plan und Simulate

**Auf PR #192 umgesetzt.** Die Werkskarte bleibt der Einstieg. „Plan“ öffnet den Anlagenplan und führt zum gemeinsamen Auftragsbuch mit Lieferplanung. „Simulate“ führt von den Ergebnissen zu Wiedergabe und Vergleich. Bisherige Direktlinks bleiben gültig.

- **Arbeitsstand.** [Bereichswechsel und Undo](../../apps/web/e2e/plant-continuity.spec.ts) prüfen einen F2-Termin unabhängig von P001s Qualifikation sowie Woche 4 und einen S2-Stopp im Sechswochenversuch. [Modellbearbeitung](../../apps/web/e2e/plant-model-links.spec.ts) prüft den Rückweg zum Prozess und die Produktauswahl.
- **Vergleiche.** Im unveränderten Beispielwerk ergeben Referenz und aktiver Lauf jeweils 64.000 m² und 21 von 25 termingerechten Aufträgen. [Schichtvarianten](../../apps/web/src/app/lean-or-leave/site-builder/comparison-inputs.ts) erhalten die Logistikeinstellungen. Der Kontrolllauf ohne vorgegebene Starts bleibt separat.
- **Vom Bestand zum Los.** Der [Browsertest](../../apps/web/e2e/plant-freezer.spec.ts) verfolgt aus Woche 2 den Film W1-A01-1-O1 bis zur Fahrt in Woche 3 und wieder zum Höchststand. [Beispiel und Zeiten](BEISPIELWERK.md#werksplanung-über-mehrere-wochen).
- **Bedienung.** „Find on map“ führt direkt zur Anlage. Vor dem Verschieben zeigt der [Terminversuch](../../apps/web/e2e/plant-planning.spec.ts) für F2 zwölf betroffene Vorgänge. In „Compare“ führt „View comparison“ zum gewählten Zeitraum zurück.
- **Vom Ergebnis zur Ursache.** [Tests für Desktop und Smartphone](../../apps/web/e2e/plant-polish.spec.ts) prüfen den Weg von A22 zu A22-1, den Rücksprung zur gewählten Woche und ein gesperrtes Los ohne Aktivität. Das [Tagesdiagramm](../../apps/web/src/app/lean-or-leave/site-builder/result-links.test.ts) verwendet die höchste tatsächliche Belegung je Produktionstag ab 06:00 Uhr. „Replay“ hält die Wiedergabesteuerung auf dem ersten Bildschirm.

**Noch offen.** Mit Anwendern ohne Einweisung dieselben drei Aufgaben in V17 und V17.1 vergleichen. F2 verschieben und zurücknehmen, den Freezer-Höchststand erklären und die verspätete Ankunft beider Filme von W1-A01-1 untersuchen. Je Aufgabe Erfolg, Fehlwege und Hilfestellungen festhalten.

### V17.2 · Bedienfehler verhindern und Änderungen nachvollziehen

**Auf PR #192 umgesetzt.** Die folgenden Gegenproben verwenden das Beispielwerk. Ein Aufgabentest mit neuen Anwendern steht noch aus.

- **Labor und Auftrag.** [Aus dem Prozess zu A01](../../apps/web/e2e/plant-week-process.spec.ts). Bei 100 % negativen Prüfungen sind beide Lose gesperrt. Die Wochenleistung fällt von 64.000 auf 60.000 m². Ein als Sperre markierter Ausgang kann keine Freigabe erteilen.
- **Anlagen und Rezepte.** [Vor dem Entzug einer Freigabe](../../apps/web/e2e/plant-equipment.spec.ts) sieht man an M1 vier betroffene Aufträge. Direktes Wiederherstellen bringt das Rezept mit 200 kg und alle 71 Routen zurück. Begonnene Rezepte bleiben pro Anlage im Tab.
- **Los und Termin.** [Beide Wege aus F2](../../apps/web/e2e/plant-dispatch.spec.ts) verfolgen W1-A02-1. Auch ohne Ereignis in der gewählten Woche bleibt das Los ausgewählt. [Dicht liegende Vorgänge](../../apps/web/e2e/plant-planning.spec.ts) lassen sich am Touchscreen über eine Liste auswählen.
- **Plan und Versuch.** [Ein Wechsel zu People](../../apps/web/e2e/plant-continuity.spec.ts) erhält die ausgewählte Schicht. Nach Übernahme einer geänderten Qualifikation lässt sich die Terminverschiebung weiterhin zurücknehmen. Änderungen am Versuch sind vor Verwerfen geschützt. [Private Entwürfe](../../apps/web/src/app/lean-or-leave/site-builder/twin-api.test.ts) enthalten Zeitraum, Woche, Bedarf und bei Bedarf die angeheftete Vergleichsbasis.
- **Kennzahlen.** [Woche 1 im Beispielplan](BEISPIELWERK.md#werksplanung-über-mehrere-wochen) zeigt die 25 Aufträge und die vier bis dahin fälligen separat. Die freie Freezer-Kapazität berücksichtigt auch Anfangsbestand und Reservierungen.

### V17.3 · Modulare Werksplanung

**Auf PR #192 umgesetzt.** [Planungsregeln](ARCHITEKTUR.md#planungsregeln-ab-v173) steuern die Übergänge und den Auftragsabstand je Anlage. Werksstandard, Produktabweichungen und manuelle Fixierungen liegen getrennt vor. Die neue Regelvorschau ersetzt „Three-week campaign“. Für die [Beispielführung](BEISPIELWERK.md#werksplanung-über-mehrere-wochen) gibt es getrennte Beispieldaten.

- [Plan, Beschaffung und Simulation](../../apps/web/src/app/lean-or-leave/site-builder/planning-integration.test.ts) prüfen 216 abgeleitete Starts bei unveränderten Kundenzusagen, Materialtermine je Arbeitsgang, den Eingang von Fasern und 48 zusätzliche Kundenaufträge in sechs Wochen.
- [Bedienung](../../apps/web/e2e/plant-rules.spec.ts) prüft Vorschau, Konflikte, Produktabweichung, manuelle Fixierung, Rücknahme und Restpuffer auf Desktop und Mobilgeräten. Die Einstellungen für Transport, Rollenkühlung, Schnitte und Abholung bleiben separat.
- **Offen.** Reale Anfangslose, Wartung und Betriebsdaten vor einer Bewertung von Planungsalternativen einbeziehen. Die reproduzierbaren Wiederholungen und die Vergleichsbasis sind Vorarbeiten für V20.

### V17.4 · Outtime und Kühlkette

**Auf PR #192 umgesetzt.** [Zeitkonten und Transportregeln](ARCHITEKTUR.md#outtime-und-disposition-ab-v174) gelten vom Mischende bis zur Übergabe. Das Beispiel lässt sich mit und ohne Sammelfahrten, Priorisierung, Schutz vor Schließzeiten und erneuter Abholplanung rechnen. Die [Ergebnisansicht](../../apps/web/e2e/plant-outtime.spec.ts) führt vom abgelaufenen Los zur betroffenen Einheit und zurück.

- [Regressionstests](../../apps/web/src/app/lean-or-leave/site-builder/week-outtime.test.ts) prüfen die Vererbung auch ohne Lagerlogistik. [Versandtests](../../apps/web/src/app/lean-or-leave/site-builder/week-shipping.test.ts) trennen vollständig gekühlte von bereits begonnenen oder ungekühlten Ladungen.
- [Vergleich](BEISPIELWERK.md#werksplanung-über-mehrere-wochen) mit identischen Aufträgen und unveränderten Materialgrenzen. Im Jahreslauf sinken die abgelaufenen Lose von 809 auf 526 und die offenen von 186 auf 117. Die tatsächliche Tape-Übergabe steigt von 28.000 auf 703.000 m².
- **Offen.** Fahrten, Übergaben, Alter der Anfangsbestände und Umgang mit einzelnen abgelaufenen Rollen mit dem Werk abgleichen. Erst danach lassen sich Kapazitäts- und Pufferempfehlungen zuverlässig ableiten.

### V17.5 · Materiallogistik kalibrieren

**Auf PR #192 umgesetzt.** Die [Einstellungen](ARCHITEKTUR.md#materiallogistik-ab-v175) für gerichtete Transportwege, Auslagerung nach Anlagenzustand und den Umgang mit abgelaufenen Rollen sind unabhängig wählbar. Im bisherigen Beispiel und bei bestehenden Studien bleiben sie ohne Eingabe unverändert.

- [26 Teilstrecken im Beispielwerk](../../apps/web/src/app/lean-or-leave/site-builder/week-travel.test.ts) lassen sich einzeln anpassen. [Die Auslagerung](../../apps/web/src/app/lean-or-leave/site-builder/week-pull.test.ts) reagiert auf die Warteschlange und bekannte Ausfälle. Ein Test mit zwölf Stunden Stillstand an T2 prüft den Zeitpunkt der Entnahme beider Filme.
- [Teilübergaben](../../apps/web/src/app/lean-or-leave/site-builder/week-isolation.test.ts) zählen zur übergebenen Fläche. Ein unvollständiges Los bleibt aus dem OTIF-Zähler ausgeschlossen. Die [Bedienprüfung](../../apps/web/e2e/plant-calibration.spec.ts) folgt einer bestimmten Rolle aus mehreren zeitgleichen Verlusten zurück zum Ergebnis.
- [Jahresvergleich](BEISPIELWERK.md#materiallogistik-kalibrieren) bei gleichem Bedarf. Mit anlagenabhängiger Auslagerung und Rollenisolierung steigen die Übergaben auf 895.500 m². Die vollständig und fristgerecht belieferten Aufträge sinken von 49 auf 46. Für die Wahl der Betriebsregeln fehlen Messdaten und die Freigabe zur Lieferung von Teilmengen.

### V17.6 · Bedienung und reproduzierbare Studien

**Auf PR #192 umgesetzt.** [Prüfwege](BEISPIELWERK.md#versuche-prüfen-und-wiederholen) · [Studienformat](ARCHITEKTUR.md#versuchseinstellungen-und-studien).

- [Material und Rückwege](../../apps/web/e2e/plant-context.spec.ts) behalten Material-ID, Filter und Tastaturfokus. Die Materialfluss-Einstellungen bleiben während der Neuberechnung bedienbar.
- [Teilübergaben](../../apps/web/e2e/plant-calibration.spec.ts) erscheinen einmal je Los. Freigegebenes Tape, übergebene Fläche und durch Rollenisolierung ausgeschlossene Planfläche werden separat ausgewiesen. Der Vergleich kennzeichnet Horizont und Auftragsbasis.
- [Wirksame Einstellungen](../../apps/web/e2e/plant-setting-scope.spec.ts) machen die aktive Fahrzeugflotte und die Grenzen von Materialsignalen und Wartungsintervallen sichtbar. Die Simulation und die Vorgaben für die Nacharbeit bleiben unverändert.
- [Versionsprüfung](../../apps/web/e2e/plant-study.spec.ts) und [Gegenproben](../../apps/web/src/app/lean-or-leave/site-builder/study-results.test.ts) trennen archivierte Kennzahlen von der Neuberechnung. Das Modell für Pausen bleibt V18 vorbehalten.

### V18 · Pausen und Ablösung

**In der PR umgesetzt.** [Pausen im Beispielwerk vergleichen](BEISPIELWERK.md#pausen-und-ablösung-vergleichen) · [Gegenprobe am Mischer](../../apps/web/src/app/lean-or-leave/site-builder/shift-calendar.test.ts) · [Besetzung](../../apps/web/src/app/lean-or-leave/site-builder/shift-coverage.test.ts) · [Prozess und Nacharbeit](../../apps/web/src/app/lean-or-leave/site-builder/shift-services.test.ts).

- [Regeln im Werk](../../apps/web/e2e/plant-shift-policy.spec.ts) definieren die zwei verbindlichen Startfenster, Dauer, Wegezeit, Übergabe und Unterbrechbarkeit. Ein Plan kann die Pausenstrategie separat wählen. Bestehende Modelle behalten ihre Rechnung bis zur Aktivierung.
- [Vier Varianten](../../apps/web/e2e/plant-break-compare.spec.ts) verwenden die gleiche Nachfrage, Belegschaft und Störungen. Die Tabelle zeigt Pausen, Konflikte, Personalwartezeit, Wege, Übergaben, CO/C, Freigabe, übergebene Fläche und OTIF. Bei fehlender Abdeckung erscheint ein Hinweis.
- [Schichtprotokoll](../../apps/web/e2e/plant-crew-log.spec.ts) verbindet die Ergebnisse mit Personen und Anlagen. In der Gegenprobe arbeitet der Mischer während der Pause autonom weiter. Manuelle Reinigung wartet auf Rückkehr oder qualifizierte Ablösung. Bei durchgehender Mindestbesetzung verschiebt der Kalender den Start bis zu einem ausreichend großen Zeitfenster.

### V18.1 · Wartung und Materialsignale

**Umgesetzt.** [Prüffall an M2 und KB2](BEISPIELWERK.md#wartung-und-nachschub-an-m2) · [Komponenten](../../apps/web/e2e/plant-maintenance.spec.ts) · [Kanban](../../apps/web/e2e/plant-kanban.spec.ts) · [Berechnung und Import](../../apps/web/e2e/plant-study.spec.ts).

- Der [Wartungsauftrag](../../apps/web/src/app/lean-or-leave/site-builder/maintenance-runtime.test.ts) entsteht am Intervall der Komponente. Der Kalender reserviert Anlage und Techniker nach Ende der laufenden Operation. Am Mischer wartet er auf die letzte Abholung.
- [Nachschub](../../apps/web/src/app/lean-or-leave/site-builder/kanban-runtime.test.ts) nutzt dieselben Fahrzeuge wie andere Transporte. Die Simulation trennt Signal, wartende Anforderung, Fahrt, Teilanlieferung und tatsächlichen Verbrauch. Ein leeres Fach darf die Produktion erst nach ausreichender Lieferung freigeben.
- Unter **Results → Review operations** die Ereignisse nach Anlage verfolgen. Der [Vergleich](../../apps/web/src/app/lean-or-leave/site-builder/equipment-study.test.ts) stellt Aufwand, Stillstand, Bestandssignale und Fehlzeiten den Ergebnissen des Plans gegenüber. Die Regeln bleiben je Komponente und Platz einzeln aktivierbar.

### V18.2 · Monte Carlo mit Beispieldaten

Die Bedienung und Berechnung der Versuchsreihen kommen vor dem Abgleich mit Schichtdaten. **Simulate → Compare → Monte Carlo** arbeitet mit der aktuellen Vergleichsbasis, denselben Kundenaufträgen und dem gewählten Zeitraum. Alle Einstellungen gelten nur im Tab.

- [Planungsabstände](BEISPIELWERK.md#planungsabstände-mit-monte-carlo-vergleichen) je Übergang oder den Abstand zwischen Aufträgen mit bis zu sechs Werten prüfen. Alternativ die aktive Variante mit der Ausgangslage vergleichen.
- [Eingaben](../../apps/web/src/app/lean-or-leave/site-builder/monte-carlo-inputs.test.ts) und [Terminierung](../../apps/web/src/app/lean-or-leave/site-builder/monte-carlo-engine.test.ts) trennen Planzeiten, Ausführung und Kundennachfrage. Für das Beispiel sind die Streuungen frei gewählte Annahmen.
- [Bedienung](../../apps/web/e2e/plant-monte-carlo.spec.ts) und [Auswertung](../../apps/web/src/app/lean-or-leave/site-builder/monte-carlo-stats.test.ts) verbinden Zielerreichung, Verteilungen, paarweise Differenzen, Einzelläufe und CSV-Export. Ein Wechsel der Kennzahl oder des Ziels braucht keine Neuberechnung.

### V18.3 · Verteilungen am Fachwert

Im [Editor](../../apps/web/src/app/lean-or-leave/site-builder/distribution-editor.tsx) neben dem jeweiligen Wert stehen geeignete Verteilungen, eine Vorschau, die Herkunft und eine Quellennotiz. Das [Modell](../../apps/web/src/app/lean-or-leave/site-builder/distribution-catalog.ts) bestimmt, ob ein Ereignis eine Zeit, Geschwindigkeit, Anzahl oder Wahrscheinlichkeit braucht. Zwölf Verteilungsarten decken unter anderem [benannte Laborergebnisse](BEISPIELWERK.md#herkunft-und-laborergebnisse-prüfen), empirische Ausfallquoten je Schicht und Wartungsintervalle ab. Der Einzelversuch behält seine Planwerte. [Tests der Ereignisse](../../apps/web/src/app/lean-or-leave/site-builder/event-draws.test.ts) prüfen, wann sich der Zufallswert ändern darf.

### V18.4 · Experiment Builder

In [Simulate → Compare → Monte Carlo](BEISPIELWERK.md#personal-und-lieferverzug-gemeinsam-prüfen) lassen sich bis zu drei Entscheidungen und 36 Kombinationen mit wiederholten Ziehungen vergleichen. Der [Builder](../../apps/web/e2e/plant-experiment.spec.ts) trennt Werkseingaben, feste Werte und einmalige Versuchsannahmen. Die gemeinsame Trefferquote ergänzt die Zielprüfung pro Kennzahl. Private Experimente lassen sich separat als Datei öffnen. Der Fortschritt wird auch innerhalb einer Wiederholung je Kombination aktualisiert. Der [Herkunftstest](../../apps/web/e2e/plant-provenance.spec.ts) prüft den Wechsel der Teamgröße und die unveränderte Quelle nach einem Override.

### V18.5 · Konvergenz und Ergebnisverteilungen

Die [Live-Analyse](BEISPIELWERK.md#reichen-die-bisherigen-durchläufe) zeigt Trefferquoten und ihre Unsicherheit für jede Variante sowie Mittelwerte und gepaarte Änderungen. Pro Variante sind bis zu 100.000 Durchläufe möglich, insgesamt 200.000 Paare. Der [Worker-Pool](../../apps/web/src/app/lean-or-leave/site-builder/monte-carlo-pool.ts) nutzt bis zu vier Worker und übergibt vollständige Durchläufe in der Reihenfolge der Startwerte. [Browsertests](../../apps/web/e2e/plant-convergence.spec.ts) prüfen frühes Beenden, den automatischen Stopp und die Fortsetzung mit den nächsten Startwerten. Histogramm, Boxplot, Zielkurve und Streudiagramm ergänzen den Variantenvergleich.

### V18.6 · Sensitivität und Wiedergabe

- [Sensitivität](ARCHITEKTUR.md#einfluss-einzelner-zufallsquellen) für eine feste Variante berechnen. Die [Tests](../../apps/web/src/app/lean-or-leave/site-builder/sensitivity.test.ts) prüfen Interaktionen, fehlende Werte, die Unsicherheit der Schätzung und den Abgleich mit unabhängigen Simulationen.
- [Einen Lauf öffnen](BEISPIELWERK.md#eine-schlechte-woche-untersuchen), seine Ziehungen prüfen und denselben Auftrag in Basis und Variante verfolgen. Der [Browsertest](../../apps/web/e2e/plant-replay.spec.ts) prüft den Sprung zum Einzellauf, die Wiedergabe mehrerer Wochen und den unveränderten Export auf Desktop und Mobilgeräten.
- Im Praxisabgleich dieselben Kennzahlen und die dokumentierten Verteilungsquellen mit Beobachtungen aus dem Werk abgleichen.

### V19 · Materialfluss und Werksabläufe

- „Processes → Product flow → Library → Plant workflows“ enthält die fünf Standardabläufe. „Receiving“ zeigt die aktiven Materialzuordnungen. Die Bearbeitung nutzt dieselben Werksdaten wie die Simulation.
- Der [Materialfluss](BEISPIELWERK.md#vom-wareneingang-zur-charge) ist eine eigene Vorlage. „Goods receipt“ bleibt ein einzelner Schritt. Der [Lieferplan](ARCHITEKTUR.md#bedarf-und-anlieferung) weist Mengen, Reservierungen und Ankunft je Los aus. Über die Chargennummer lässt sich die Ausgabe bis zur Fertigung verfolgen.
- [Browserfälle](../../apps/web/e2e/plant-inventory.spec.ts) prüfen den Einstieg, getrennte Produkt- und Werksdaten und die verspätete Lieferung. [Simulationsfälle](../../apps/web/src/app/lean-or-leave/site-builder/inventory-runtime.test.ts) prüfen geteilte Lieferungen, Schichtgrenzen und Sperren. Die [Versuchsreihe](../../apps/web/src/app/lean-or-leave/site-builder/inventory-experiment.test.ts) überprüft die Wiederholung der einzelnen Ziehungen.

### V19.1 und V19.2 · Vom Auftrag zur Freigabe

- **V19.1** · [Gruppen](../../apps/web/src/app/lean-or-leave/site-builder/group-actions.ts) zeigen betroffene Verwendungen, Inhalte und Verbindungen vor dem Löschen. Die [Browserprüfung](../../apps/web/e2e/plant-group-actions.spec.ts) entfernt eine einzelne Verwendung, stellt verschachtelte Gruppen wieder her und verknüpft einen Eingang von Hand.
- **V19.2** · Die [Werksübersicht](../../apps/web/src/app/lean-or-leave/site-builder/plant-process.ts) berechnet die Bedarfsdeckung vor dem Produktfilter. Die [Gegenproben](../../apps/web/src/app/lean-or-leave/site-builder/plant-process.test.ts) ändern Auftragsstart, Maschinendaten und Lieferverzug. Stunden im Einkauf und Labor haben ein [eigenes Schichtbudget](../../apps/web/src/app/lean-or-leave/site-builder/department-staff.ts).
- **Praxistest** · Eine zweistündige Einkaufsfreigabe verschiebt die Ausgabe beim Neukauf in beiden Laufarten um 120 Minuten. Eine bestätigte Bestellung durchläuft diesen Schritt kein zweites Mal. Ausgänge mit vertauschter Bestandslogik und gesperrte Lieferungen verhindern eine falsche Ausgabe.
- **Offen** · Als Nächstes weitere Entscheidungen zwischen miteinander verknüpften Abläufen an realen Fällen prüfen. Die Werkswoche nutzt Rezepte, Planungsregeln, verknüpfte Bestandsabläufe und ausgewählte Auftragsprüfungen. Eine frei gezeichnete Variante hat bis zur Zuordnung nur im Einzelversuch Wirkung.

### V19.3 und V19.4 · Vom Wertstrom zur ausführbaren Regel

- **V19.3** · [Datenbausteine](../../apps/web/src/app/lean-or-leave/site-builder/process-data.ts) lesen Mengen, Lieferanteneigenschaften, Zeitpunkte und freie Teams. Vergleiche entscheiden anhand eines Grenzwertes oder zweier kompatibler Eingänge. Im Gruppenversuch lassen sich Eingaben einzeln variieren. Die Werksdaten bleiben dabei unverändert.
- **V19.4** · Der [Einkaufsablauf](../../apps/web/src/app/lean-or-leave/site-builder/purchase-workflow.ts) verarbeitet auch parallele Freigaben, Entscheidungen, Sperren und begrenzte Wiederholungen. Im [Wareneingang](../../apps/web/src/app/lean-or-leave/site-builder/receipt-rule.test.ts) entscheiden die aktuellen Lieferantendaten und der gezeichnete Pfad über den Prüfaufwand. Übernahmen und Materialbewegungen bleiben an die Bestandsbuchungen gebunden.
- **Erster VSM-Versuch** · [Review VSM](BEISPIELWERK.md#einen-wertstrom-im-editor-prüfen) prüft den Entwurf für einen einzelnen Ablauf. Ein Sprachmodell kann die Karte mit der kopierten Anleitung im Chat auswerten. Vor der Übernahme sind Quellen, Fragen und Zielprodukt zu prüfen. Die Ausführung erfolgt mit den üblichen Prozessbausteinen.
- **Praxisabgleich** · Die synthetische Probe vergleicht lückenlose Prüfung, Stichprobe und Sperre. Für die Validierung an einem realen Werk fehlen noch ein bestätigter Ausschnitt, die ursprüngliche Planung und tatsächliche Ankunfts-, Prüf- und Freigabezeitpunkte.

### V19.5 und V19.6 · Produktionsplanung und Umplanung

- **V19.5** · Unter [Production planning](../../apps/web/src/app/lean-or-leave/site-builder/planner-setup.tsx) gibt die Planung den gemeinsamen Auftragsbestand frei. [Voraussichtliche Starts](../../apps/web/src/app/lean-or-leave/site-builder/planning-rules.ts) berücksichtigen die bekannten Zusagen, Materialbereitstellung, Schichten, Wechsel, Prioritäten und festen Termine.
- **V19.6** · [Umplanung](../../apps/web/src/app/lean-or-leave/site-builder/planner-runtime.ts) reagiert auf gemeldete Ereignisse. Eine Fachkraft prüft die Änderung erneut vor der Freigabe. Das [Protokoll](../../apps/web/src/app/lean-or-leave/site-builder/planner-log.tsx) trennt den ersten Plan, die Entscheidung und den tatsächlichen Start.
- **Praxisabgleich** · Im [M2-Versuch](BEISPIELWERK.md#einen-lieferverzug-an-m2-prüfen) senkt das Vorziehen des zweiten Auftrags die Termintreue. Die Regel füllt freie Zeit auf demselben Mischer. Ein globaler Optimierer, Wechsel auf eine andere Route und zusätzliche Bestellungen bei einer Sperre liegen außerhalb dieses Schritts.

### V20.1 · Vom Kartenausschnitt zum geprüften Ablauf

- **Vorschlag** · Im privaten [VSM-Dialog](../../apps/web/src/app/lean-or-leave/site-builder/vsm-dialog.tsx) einen Prozess beschreiben oder einen anonymisierten Bildausschnitt auswählen. Optional die Namen vorhandener Materialien, Orte, Anlagen und Prozesse vor der Weitergabe prüfen. Der [Dienst](../../apps/api/src/portfolio_api/lean_vsm.py) liefert ausschließlich einen Entwurf.
- **Rückfragen** · Unbekannte Zeiten, Zuordnungen und Regeln anhand der Originalquelle beantworten. Änderungen und Herkunft je Schritt und Verbindung vor der Übernahme prüfen. Ein zusätzlicher Modellaufruf erfolgt erst auf Anforderung.
- **Erprobung** · Die [Browserprüfung](../../apps/web/e2e/plant-vsm-ai.spec.ts) verwendet vorgegebene Modellantworten für einen Wareneingang. Nach der Korrektur dauert die Annahme 17 Minuten, das Labor 30. Der Test der bestätigten Gruppe läuft allein mit dem Prozessmodell. Testdaten, Zugriffsgrenzen und Fehlerfälle stehen in den [API-Tests](../../apps/api/tests/test_lean_vsm.py).
- **Grenzen** · Die erste Fassung erzeugt eine getrennte Gruppe. Die Auswahl der Anschlussstellen und der Abgleich mit parallelen Tätigkeiten und realen Laufzeiten bleiben beim Prozessverantwortlichen.

### V20.2 und V20.3 · Assistent und Änderungsprüfung

- **V20.2** · Im eigenen Werk begleitet der [Assistent](../../apps/web/src/app/lean-or-leave/site-builder/assistant-drawer.tsx) die Arbeit in Model, Plan und Simulate. Nutzer können Texte und Bilder besprechen, die Weitergabe aktueller Felder prüfen und einen Kartenausschnitt an V20.1 übergeben.
- **V20.3** · Die [Prüfung](../../apps/web/src/app/lean-or-leave/site-builder/assistant-review.ts) zeigt betroffene Produkte und markiert Werte direkt am Eingabeort. Eine Rückfrage kann gezielt einen Vorschlag revidieren. Bei einer zwischenzeitlichen Änderung schützt der Konflikthinweis den manuellen Stand. Eine gemeinsame Übernahme erzeugt einen Eintrag in der Werkshistorie.
- **Praxischeck** · [M2 prüfen](BEISPIELWERK.md#mit-dem-assistenten-am-mischer-arbeiten) und [Browserfälle](../../apps/web/e2e/plant-assistant.spec.ts). Die Tests verwenden kontrollierte Modellantworten. Eine reale Karte und die fachliche Qualität des Modells erfordern eine eigene Erprobung.

### V20.4 · Verknüpfte Werksobjekte

- Anlagen und Orte auf der Werkskarte, Materialstämme und Produktionspersonal lassen sich gemeinsam anlegen und bearbeiten. Eine Sammelübernahme verwendet die normalen Editorfunktionen und lässt sich mit einem Schritt zurücknehmen.
- Die markierten Formulare sind direkt bearbeitbar. Geänderte Namen, Schichten, Qualifikationen, Materialdaten und Rezeptzeiten bleiben mit der Übersicht und **Discuss** synchron. Die [Platzierung auf der Karte](../../apps/web/e2e/plant-assistant-placement.spec.ts) lässt sich vor der Bestätigung korrigieren.
- Der [Praxistest](BEISPIELWERK.md#verknüpfte-änderungen-testen) verbindet M4 und seine Schichtbesetzung sowie ein Fassmaterial und die Materialanlieferung an M2. Die [Browserfälle](../../apps/web/e2e/plant-assistant-objects.spec.ts) trennen die lokale Bedienvorschau von der Eigentümersitzung mit kontrollierten Modellantworten.

### V20.5 · Prozesse gemeinsam bearbeiten

- Der [Prozesseditor](../../apps/web/src/app/lean-or-leave/site-builder/assistant-process-preview.tsx) zeigt den ausführbaren Entwurf im bestehenden Diagramm. Gruppen, Schritte und Verbindungen lassen sich vor der Übernahme einzeln prüfen, korrigieren und besprechen. Der gesamte Ablauf wird zusammen übernommen oder verworfen.
- [Wareneingang und Identitätsprüfung](BEISPIELWERK.md#wareneingang-mit-dem-assistenten-testen) zeigen an M2, wie sich Freigabe und Sperre auf den Produktionsstart auswirken. Auch eine einzelne Korrektur an einem bereits für die Werkswoche verknüpften Wareneingang wird dort nach Übernahme wirksam.

### V20.6 · Modellprüfung und Komponentenbacklog

- **[Backlog](../../apps/web/src/app/lean-or-leave/site-builder/assistant-backlog-panel.tsx)** hält pro privatem Werksentwurf fest, welcher Baustein oder Nachweis fehlt, wozu er dient und welche Priorität er aus welchem Grund bekommt. Die Tabelle lässt sich bearbeiten, mit dem Assistenten besprechen, filtern und als CSV exportieren. Der Assistent kann Einträge aus einem Gespräch anlegen.
- **[Check process](../../apps/web/src/app/lean-or-leave/site-builder/assistant-checks.ts)** prüft lokal den bestätigten Produktablauf, seine Materialversorgung, Prüfschritte, Meldewege und Personalvoraussetzungen. [Beim Wareneingang für M2](BEISPIELWERK.md#vom-befund-zum-backlog) bleiben nach Übernahme sechs offene Punkte. Nur einer davon ist ein Kandidat für einen neuen wiederverwendbaren Baustein.

### V20.7 und V20.8 · Simulationen vorbereiten und ausführen

- **V20.7** · Unter **Simulate → Experiments** prüft die [Simulation readiness](../../apps/web/src/app/lean-or-leave/site-builder/simulation-readiness.ts) die Anbindung an die aktuelle Nachfrage. Ein passender Auftrag kann nach Bestätigung eine Eingangsprüfung erhalten. Für körperlichen Bestand und Einkauf ist weiter eine Bestandsregel nötig. Offene Punkte lassen sich im privaten Backlog sammeln.
- **V20.8** · Der Chat kann einen Versuch mit einer Entscheidung und mehreren Werten vorbereiten. Im gemeinsamen Formular lassen sich weitere Entscheidungen kombinieren und Annahmen anpassen. Mit **Run Monte Carlo** startet der Nutzer den Vergleich im Browser. [Laborbesetzung vergleichen](BEISPIELWERK.md#laborbesetzung-vergleichen) zeigt die zusätzliche Fachkraft je Schicht, die Wartezeit und die optionalen Mehrkosten. Die Demonstration ergänzt die Eingangsprüfung nur in einer Versuchskopie.

### V20.9 und V20.10 · Versuche erklären und vergleichen

- **V20.9** · Die [Auswertung](ARCHITEKTUR.md#auswertung-gepaarter-läufe) trennt Wartezeiten auf Personen und Prüfplätze. Ein Betrieb kann die Veränderungen bei Durchsatz, Terminüberschreitung und Auftragsfolge an einem konkreten Los nachverfolgen. Der Assistent erklärt die gewählte Variante lokal. Die Gegenprobe ändert nach Bestätigung dieselbe Kampagnenregel auf beiden Seiten.
- **V20.10** · [Engine 12](ARCHITEKTUR.md#labor-und-messfenster-ab-engine-12) erlaubt getrennte Arbeitsschritte für Laborpersonal und Prüfgerät. Mehrwochenversuche machen die Prüfregel für neue Aufträge, den letzten Auftragseingang und die Anlaufphase sichtbar. Die [Stabilitätsprüfung](ARCHITEKTUR.md#stabilität-der-verteilung) beobachtet den Verlauf der Ergebnisse einschließlich der gepaarten Differenzen.
- **Praxischeck** · [Laborbesetzung vergleichen](BEISPIELWERK.md#laborbesetzung-vergleichen) und [automatisierte Gegenprobe](../../apps/web/src/app/lean-or-leave/site-builder/trial-diagnostics.test.ts). Der Startwert 43 liefert für A22-1 ein früheres Laborergebnis und einen späteren Mischstart. Die [Mehrwochenprüfung](../../apps/web/src/app/lean-or-leave/site-builder/horizon-integrity.test.ts) verfolgt neue Aufträge, Messfenster, Versuchsexport und Wiederholung.
- **Offen** · Modellannahmen und Reihenfolgen mit realen Schichtprotokollen abgleichen. Eine freigegebene Werkskalkulation ist Voraussetzung für die [Projektbewertung](NORTHSTAR.md#projekte-wirtschaftlich-bewerten).

### V20.11 · Automatisch bis zur Konvergenz

Für neue Versuche genügen die [Genauigkeitskriterien](ARCHITEKTUR.md#automatisch-bis-zur-konvergenz). Während des Laufs sieht man, ob alle Varianten dieselben Startwerte durchlaufen haben, welche Eingangsverteilungen noch Lücken zeigen und welche Ergebnisse stabil sind. Die [Laborübung](BEISPIELWERK.md#laborbesetzung-vergleichen) verbindet die automatische Messung mit Personalzeiten für Eingangs- und Produktionsproben.

Die [Eingangstests](../../apps/web/src/app/lean-or-leave/site-builder/input-coverage.test.ts) prüfen unter anderem Ergebniszweige und gemeinsam ausgeführte Messungen. Der [Browsertest](../../apps/web/e2e/plant-convergence.spec.ts) vergleicht die exportierten Paare vor und nach einer Pause. Offen bleibt der Vergleich der angenommenen Verteilungen und ihrer Abhängigkeiten mit Schichtprotokollen.

### Offene Nachweise aus V19 und V20

Bei einer freigegebenen Wertstromkarte für den [Wareneingang](BEISPIELWERK.md#mit-der-ki-einen-ablauf-entwerfen) prüfen, welche Schritte, Übergaben und Verzweigungen der erste Vorschlag richtig erfasst. Fehlende Angaben, falsche Zuordnungen und ungestützte Annahmen getrennt erfassen. Anschließend die Zuordnung zu bestehenden gemeinsamen Gruppen und deren Verwendungen untersuchen.

Für die [Versuchsreihen](ARCHITEKTUR.md#gepaarte-monte-carlo-läufe) fehlen belegte Verteilungen und Abhängigkeiten über mehrere Lose. Der Laborfall bleibt ein Regressionstest. Für andere Fragestellungen kann ein ausdrücklich gewähltes Beispielprofil zusätzliche Laborkräfte und Prüfplätze vorsehen. Der bestätigte Werksstand bleibt davon unberührt.

## V13 · Ein Prozess pro Zeichenfläche

**24. Dezember 2026** · [Processes](ARCHITEKTUR.md#vom-produkt-zum-einzelversuch) verbindet Produktwahl, Bibliothek, Arbeitsgänge und Stationsfokus. Die [Browsertests](../../apps/web/e2e/plant-canvas.spec.ts) prüfen die 22 Übergaben des Labors, das Verbinden und Verschieben von Bausteinen und die Sperre eines Wareneingangs. Die [Vorlagentests](../../apps/web/src/app/lean-or-leave/site-builder/product-starter.test.ts) prüfen Versand, Quarantäne und das erneute Laden einer Kopie.

**Rückmeldung.** Die gemeinsame Zeichenfläche soll verknüpfte Gruppen einzeln aufklappen können. In der Auftragsübersicht fehlen die Sollzeiten je Anlage. Die Leerfahrt wirkt wie ein Materialrückfluss. Der nächste [Test mit dem Wareneingang](#v14--verknüpfte-prozessgruppen) prüft, ob sich eine gemeinsame Regel an einer Stelle pflegen lässt.

## V12 · Prozesse aufbauen und testen

**24. Dezember 2026** · [Processes](ARCHITEKTUR.md#vom-produkt-zum-einzelversuch) führt vom Produkt zum Arbeitsgang und zum optionalen Detailmodell. Der Einzelversuch mit Team, Parallelbesetzung, ausgeführtem Pfad und Engpassanalyse liegt unter Simulation.

Die [Prozesstests](../../apps/web/e2e/site-builder-v7.spec.ts) verfolgen den Wechsel von der Analyse zum Baustein und wieder zurück. Der [Produkttest](../../apps/web/e2e/plant-process.spec.ts) prüft den gemeinsamen Kontext der Ansichten. Als Nächstes mit einer neuen Produktvariante prüfen, wie gut sich Freigaben, Übergaben und Prüfschritte finden lassen.

## V11 · Das Werk bearbeiten

**23. Dezember 2026** · [Factory Twin](ARCHITEKTUR.md#arbeit-am-werk) trennt räumliche Angaben, Anlagen und Produktabläufe. Die Schichtmatrix unterstützt feste Einsätze, der Materialstamm Stellplatzmengen, Liefertermine und Prüfanlässe. Beide Tabellen verwenden die Filter aus Portfolio Research. Die Anlage erhält eigene Rezepte und eine Vorschau für die Übernahme von einer zweiten Anlage.

Die Browsertests prüfen [Schichten](../../apps/web/e2e/plant-people.spec.ts), [Material](../../apps/web/e2e/plant-materials.spec.ts), [Rezeptübernahme](../../apps/web/e2e/plant-equipment.spec.ts) und [wiederverwendete Nachrichten](../../apps/web/e2e/plant-process.spec.ts). Als Nächstes den Bedarfstermin je Arbeitsgang mit echten Wareneingängen, geteilten Lagerplätzen und Laborzeiten abgleichen.

## V10.1 · Engpässe erkennen

**23. Dezember 2026** · [Factory Twin](ARCHITEKTUR.md#interaktive-beispiele-in-factory-twin) zeigt vier Hallen und den Materialfluss zwischen ihnen. Bei den Startwerten begrenzt die Tapeline den Durchsatz. Steigt der Median der Wechselzeit von 13 auf 30 Minuten, begrenzt die Filmline den Durchsatz. Die berechnete mittlere Wartezeit der Tapeline steigt von rund einer auf 112 Minuten je Tag.

Die [Simulationstests](../../apps/web/src/app/lean-lab/factory-twin/film-model.test.ts) prüfen den Wechsel des Engpasses, den Startbestand und die Creel-Wechsel. Die [Jahresplanung](../../apps/web/src/app/lean-lab/factory-twin/annual-model.test.ts) prüft Verlagerung, kürzere Rüst- und Reinigungszeiten und deren Kombination. Der nächste Abgleich mit freigegebenen Schichtprotokollen betrifft Geschwindigkeiten, Wechselzeiten und Bestände.

## V9 · Interaktive Einführung

**23. Dezember 2026** · [Factory Twin](ARCHITEKTUR.md#interaktive-beispiele-in-factory-twin) erklärt fünf Entscheidungen am Modell. Der Stapler fährt zwischen zwei Hallen, die Animation lässt sich pausieren. Die App folgt dem gespeicherten Hell- oder Dunkelmodus. Beim Öffnen über die Einführung erklärt ein Dialog die sechs Arbeitsbereiche. Bestehende Werke und die bewusste Veröffentlichung bleiben erhalten.

Die [Filmline-Tests](../../apps/web/src/app/lean-lab/factory-twin/film-model.test.ts) prüfen Verteilung, Rollenpaare, Zeitgrenzen und Wartezeiten. Der [Mischertest](../../apps/web/src/app/lean-lab/factory-twin/mixer-schedule.test.ts) zeigt, warum die dritte Person den Mischstart beim Ofenrezept nicht vorzieht. Die [Browsertests](../../apps/web/e2e/lean-lab.spec.ts) decken die fünf Experimente und den Einstieg auf Desktop und Mobilgeräten ab. Als Nächstes Wechselzeiten und Bestände mit freigegebenen Schichtprotokollen vergleichen.

## V8 · Factory Twin

**23. Dezember 2026** · Lean Lab trennt Spiel und Simulation. Factory Twin zeigt zuerst die Wirkung einer Entscheidung. Danach erklären Werkskarte, Anlagen, Personal und Prozessmodell, welche Annahmen das Ergebnis bestimmen. Ein zusätzlicher Operator verkürzt im Beispiel keine Wartezeit. Zwei zusätzliche Operatoren je Schicht sparen 165 Minuten Wartezeit, bei unverändert 21 von 25 termingerechten Aufträgen.

Die [Veröffentlichung](ARCHITEKTUR.md#interaktiver-besucherzugang) behält ein gemeinsames Werk und trennt private Bearbeitung und öffentliche Nutzung. Der lokale Test gegen PostgreSQL prüft konkurrierende Erststände, veraltete Revisionen, getrennte Eigentümer und den Schutz der veröffentlichten Kopie. Bestehende Projekte bleiben im Archiv. Die deutschen Vorlagen aus V5 bis V7 ließen sich lokal mit allen Produktionswegen laden. Das V7-Beispiel reproduzierte 21 von 25 Aufträgen, 64.000 m² und die OEE-Werte beider Linien. Die folgenden Versionsabschnitte beschreiben frühere Bedienwege.

Als Nächstes den Modellstand an einem anonymisierten Auftrag mit Schichtprotokollen prüfen. Statistische Unsicherheitsrechnung und automatische Optimierung bleiben Entwicklungsziele.

## V7 · Das Werk

**22. Dezember 2026 · Lokaler Modellstand.** Die [Besuchervorlage](BEISPIELWERK.md#das-werk--v7) verbindet Werkskarte, Prozesseditor und zwei nachprüfbare Fragen. Wann hilft eine zusätzliche Person im Ablauf einer Rolle? Ändert sich bei denselben Aufträgen auch die Gutfläche der Woche?

1. **Eine Rolle untersuchen.** Auf der Karte M2 wählen und einen verknüpften Baustein öffnen. Unter „Modelle“ eine Kopie anlegen. Den Ofenpfad und die Besetzung einzeln ändern. In der Engpassanalyse die Warteursache öffnen und zum Baustein zurückspringen. Eine reine Umgruppierung muss den Lauf unverändert lassen.
2. **Die Werkswoche gegenprüfen.** Unter „Basisfall V7“ die Basis mit einem und zwei Springern vergleichen. Über „Woche erkunden“ die Wartezeit am Los prüfen. Wann verschwindet das Warten, obwohl die Gutfläche gleich bleibt?
3. **Den Folgejahresbedarf prüfen.** Ein und dann zwei H2-Lose je Woche von M2 auf M1 verlagern. Den ersten rechnerisch ausreichenden Stand und die freie Kapazität der übrigen Anlagen prüfen. Die tatsächliche Einplanbarkeit bleibt offen.

[Prozessläufe](../../apps/web/src/app/lean-or-leave/site-builder/process-v7.test.ts), [Proben im Schichtwechsel](../../apps/web/src/app/lean-or-leave/site-builder/process-v7-week.test.ts) und [Basisfall](../../apps/web/src/app/lean-or-leave/site-builder/baseline-v7.test.ts) prüfen die Regeln mit Beispieldaten. Die fachliche Abnahme und der Vergleich mit Betriebsdaten stehen aus.

### Abgleich mit Schichtprotokollen

Als Nächstes einen freigegebenen, anonymisierten Auftrag bis zur letzten Rolle nachstellen. Identische Los- und Rollenkennungen über die Stationen hinweg erhalten. Die Protokolle bleiben außerhalb des Besucherbeispiels.

| Prüfziel             | Benötigte Aufzeichnungen                                                                                                                                         |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Engpass und Personal | Startbestand, Materialbereitstellung, Beginn und Ende je Tätigkeit, Schichtstärke, Qualifikation, tatsächliche Besetzung, Wechsel und Wartegrund.                |
| Freigabeverzug       | Probenentnahme, Versand und Eingang von Probe und Meldung, Messbeginn, Befund, Sperre und Freigabe mit Zeitstempeln.                                             |
| OTIF und OEE         | Zugesagte Menge, Toleranz und Termin, Übergabe oder Kundenankunft, geplante Betriebszeit, produktspezifisches Referenztempo, Stillstand, Gutmenge und Ausschuss. |
| Kapazität            | Eigener Auftragsstand für das Folgejahr, freigegebene Alternativwege, Chargengrößen, Wechselreihenfolge und nutzbare Anlagenstunden nach Wartung.                |

Vorab die Messpunkte und tolerierbaren Abweichungen vereinbaren. In einer ersten Woche die früheste unerklärte Abweichung suchen. Die angepassten Regeln anschließend an einer zurückgehaltenen Woche ohne Nachjustieren prüfen. Neben den Summen müssen die betroffenen Lose und Warteursachen stimmen.

## V6.1 bis V6.5

**22. Dezember 2026 · Ziel der Testfahrt.** Lässt sich eine Änderung am Werk mit derselben Nachfrage vergleichen und bis zum betroffenen Los erklären? Der [Prepreg-Campus](BEISPIELWERK.md#prepreg-campus-07) verwendet V6. Bestehende Werke bleiben im bisherigen Modell. Bei einer neuen Variante kann die Umstellung bewusst gewählt werden.

| Schritt                        | Was jetzt möglich ist                                                                                                                                  | Aufgabe zum Prüfen                                                                                                                                                                     |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V6.1 · Rezept und Material     | [Gemeinsam genutzte Rezepte](../../apps/web/src/app/lean-or-leave/site-builder/recipe-upgrade.ts), variable Stücklisten und materialbezogene Prüfpläne | H1 auf M1 ändern und das gleiche Rezept für Glas und Carbon prüfen. Auf M2 bleibt die eigene Batchgröße bestehen. Im Prozess eine abweichende Prüfzeit setzen und wieder zurücknehmen. |
| V6.2 · Wechsel                 | Gerichtete Matrix je Anlage, Tätigkeit und Besetzung                                                                                                   | H1 → H2 mit H2 → H1 vergleichen. Personal umstellen und Papierwechsel zwischen Ober- und Unterfilm in der Losverfolgung prüfen.                                                        |
| V6.3 · Planung                 | Langfristige Zusagen ohne Maschinenbindung, Kampagnen und fixierbare Woche                                                                             | Auftrag vorziehen, Längen und Restmengen prüfen, Woche fixieren. Die Zusage darf im Jahr nur einmal zählen.                                                                            |
| V6.4 · Unterstützende Prozesse | Wareneingang, Ofen, Creelen, Bereitstellung und Nacharbeit                                                                                             | Einen Ofenplatz sperren oder den Umspulbedarf verändern. Wartezeit, Schichtbelegung und freien Personaleinsatz vergleichen.                                                            |
| V6.5 · Wirkung                 | Durchgehender Ereigniskalender und [Szenarienvergleich](../../apps/web/src/app/lean-or-leave/site-builder/horizon.ts) über eine oder 52 Wochen         | Unter „Simulation → Woche & Jahr“ die Basis merken. Nur eine Einstellung ändern. Gutfläche, Direktverkauf, OTIF, Slitter-OEE und offene Lose gemeinsam lesen.                          |

**Nach der Validierung des Modells** vergleichen wir Prozessalternativen samt Resteverwendung und Nacharbeit. Die Unsicherheitsrechnung verwendet gepaarte Zufallsfolgen für Messzeiten, Fehler, Lieferverzüge und Unsicherheit. Die spätere Optimierung schlägt aus dem langfristigen Auftragsbestand verfügbarkeits- und risikogerechte Wochenpläne vor und optimiert Längen und Füllmengen. Der Mensch gibt den Vorschlag frei. Die [Planungslogik im Northstar](NORTHSTAR.md#von-der-kundenzusage-zum-belastbaren-wochenplan) bleibt dafür maßgeblich.

## Frühere Schritte

**22. Dezember 2026 · V5 · Werksaufnahme und Projektstände.** Wir wollen im Gespräch am selben Modell zeigen, wo die Datenlage noch offen ist und wie sich eine einzelne Änderung auswirkt. Der [Weg zum validierten Zwilling](NORTHSTAR.md#wie-wir-den-digitalen-zwilling-aufbauen) führt anschließend über ausführbare Abläufe und den Vergleich mit realen Schichten.

## Interaktives Beispielwerk · 22. Dezember 2026

[Prepreg-Campus 07](BEISPIELWERK.md#prepreg-campus-07) zeigt zehn Gebäude, elf Anlagen und 33 zugeordnete Materialplätze. Die Besucherversion startet ohne Anmeldung. [Modelltests](../../apps/web/src/app/lean-or-leave/site-builder/campus.test.ts) prüfen jeden internen Weg. Der [Wochenvergleich](../../apps/web/src/app/lean-or-leave/site-builder/campus-week.test.ts) trennt geschnittene und freigegebene Fläche sowie den Direktverkauf. Auf Desktop und Mobilgeräten bleiben Änderungen im Besuchertab und der private Entwurf unverändert.

Für die nächste Prüfung im Werk einen anonymisierten Auftrag vom Mischende bis zur Freigabe der letzten Rolle verfolgen. Zeitpunkte für Bereitstellung, Labor und Freigabe mit dem Modell vergleichen. Bei Abweichungen die erste unerklärte Wartezeit untersuchen.

## Erste Vorführung in V5

1. **Ein Werk anlegen.** „Werke & Varianten“ öffnen. Mit „Prepreg-Campus mit Beispielwoche“ beginnen oder den bisherigen Browserentwurf übernehmen. Nur freigegebene, verfremdete Werte eintragen. Das Werk auf einem zweiten Gerät als Eigentümer öffnen.
2. **Die Struktur aufnehmen.** Einen Grundriss lokal hinterlegen, die Bildbreite in Metern einstellen und einen bekannten Abstand nachmessen. Eine Anlagengruppe samt Materialplätzen kopieren und die Zuordnungen prüfen.
3. **Lücken finden.** In „Werksaufnahme“ die Tabellen für Anlagen und Materialien prüfen. CSV oder XLSX in der Vorschau kontrollieren. Für einzelne Felder Herkunft und Status festhalten. Einer fehlenden Freigabe über die Modellprüfung nachgehen.
4. **Eine Hypothese prüfen.** Eine benannte Version „Ausgangslage“ sichern. Eine Variante „Mehr Auftauplätze“ anlegen. Unter „Simulation“ in „Mein Werk“ nur die Anzahl der Plätze ändern. Variante erneut öffnen und am betroffenen Los erklären, warum sich die Gutfläche ändert oder gleich bleibt.
5. **Ergebnisse zeigen.** Vorschau unter „Teilen“ ansehen, die simulierten Kennzahlen bei Bedarf zuschalten und den Link in einem abgemeldeten Browser prüfen. Danach den Link widerrufen und erneut öffnen. Keine Rohdaten versenden.

**Rückmeldung aus V5.** Einen abgegrenzten Materialweg mit den Beteiligten nachgehen. Welche tatsächlich beobachtete Wartezeit kann das Modell noch nicht erklären? Eine fehlende Regel ergänzen und dasselbe Los erneut prüfen. Dokumentationsgrad, technische Ausführbarkeit und fachliche Validierung bleiben getrennt.

**Stand 21. Dezember 2026 · V4.** Die Werkswoche verbindet Material und Ressourcen, Werkskarte, Auftragsplanung und Experimente. Der [Einzelbatch](../../apps/web/src/app/lean-or-leave/site-builder/batch-engine.ts) bleibt für kleine Rechenproben erhalten. Das Spiel hat weiterhin einen eigenen Zustand.

## Werkswoche in V4

Unter „Simulation“ die „Werkswoche“ oder direkt `/lean-or-leave/site-builder#werkwoche` öffnen. Für den Vergleich die [Wochenvorlage von Werk 07](BEISPIELWERK.md#produktionswege-der-werkswoche) verwenden. Der eigene Werksentwurf bleibt erhalten. Die folgenden Aufgaben prüfen die fachliche Abnahme der vier umgesetzten Meilensteine. Tests, Veröffentlichung und persönliche Abnahme werden getrennt erfasst.

| Meilenstein                    | Test im Werk                                                                                                                                                                                    | Woran wir die Wirkung erkennen                                                                                                                                        |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V4.1 · Material und Ressourcen | In „Losverfolgung“ ein Los von M2 wählen. Eine Ladeeinheit bis zur Auftaufläche und eine fertige Rolle zurück zu beiden Filmen verfolgen. Eine weitere Charge mit demselben Fahrzeug einplanen. | Die Identität bleibt erhalten. Die Ladeeinheiten belegen Plätze. Beide Lose können dieselbe Ressource nur im Rahmen ihrer Kapazität belegen.                          |
| V4.2 · Virtuelles Werk         | In „Werk live“ zu einer Abholung springen, die Wiedergabe pausieren und die Station wechseln. Am Samstag eine Schicht vor- und zurückspringen.                                                  | Uhrzeit, Los und Team erklären den angezeigten Zustand. Derselbe Zeitpunkt im Lauf liefert wieder dieselbe Belegung.                                                  |
| V4.3 · Produktionsplan         | Unter „Aufträge“ Comet und Boreal auf M2 mit gleicher Priorität und Startfreigabe einplanen. Mit der Reihenfolge H1 → H2 → H1 die Kampagnengröße ändern.                                        | Auftragsbalken und Zeiten zeigen, ob sich ein Harzwechsel erübrigt und welcher Auftrag daraufhin früher oder später fertig wird.                                      |
| V4.4 · Experimente             | Mit unverändertem Auftragsplan im [Wochenendversuch](BEISPIELWERK.md#wochenendversuch) zuerst nur die Produktion öffnen. Danach Labor und Logistik getrennt zuschalten.                         | Die Planerin vergleicht Gutfläche und Termintreue. Sie kann ein betroffenes Los und eine Wartezeit nennen oder erklären, warum die zusätzliche Schicht nichts ändert. |

**Wiederholbarkeit prüfen.** Die [Wochenstudie](ARCHITEKTUR.md#versuchseinstellungen-und-studien) als JSON sichern. Die Zahl der Auftauplätze verdoppeln und danach die gespeicherte Studie wieder öffnen. Platzanzahl, Gutfläche, Termintreue und Freigabezeit einer bestimmten Rolle müssen wieder dem Ausgangslauf entsprechen.

**Nächste Rückmeldung.** Welche Freigaben müssen im Werk vor dem nächsten Arbeitsschritt vorliegen? Welche Schicht übergibt eine laufende Rolle, welche beendet sie vor dem Stillstand? Danach einen anonymisierten Schichtverlauf mit Zeitpunkten für Losende, Abholung, Prüfung und Freigabe nachstellen. Erst nach dieser Prüfung Schichtleistung, Materialausfälle und Nacharbeit detaillieren.

## Testfahrt für die dritte Vorschau

Im Site Builder unter „Simulation“ den „Einzelbatch“ wählen oder direkt `/lean-or-leave/site-builder#simulation` öffnen. Im Beispielwerk 07 „Comet · H1“ und „Oberfilm“ wählen. „Werkstandard“ setzt den Versuch zurück. Der Wechsel zu einem anderen Arbeitsgang oder Bereich beendet den Versuch. Änderungen am Rezept bleiben dagegen am jeweiligen Mischer gespeichert.

- [ ] **Vier oder fünf Plätze.** Den Filmstart am Dienstag um 10:15 Uhr mit „5 Plätze“ um 09:00 Uhr vergleichen. Mit „Ganzes Los“ prüfen, warum ein Platz fehlt. Im Protokoll die letzte Abfahrt, die Wartezeit von M3 und die Outtime nachvollziehen.
- [ ] **Abfüllung.** Vom Werkstandard aus „Fässer“ und „Gussformen“ durchspielen. 500 kg ergeben sieben Fässer auf vier Paletten oder zwei Kisten. In „Versuchsparameter“ das Abholfahrzeug auf zwei Plätze begrenzen. „Abfüllungen vergleichen“ zeigt die Folgen bei sonst gleichen Annahmen.
- [ ] **Rezept.** Unter „Anlagen“ für M3 ein Rezept anlegen, drei Fässer je Palette eintragen und neu laden. In der Simulation und beim Kapazitätstest an AB1 werden drei Plätze benötigt. Der Materialstamm bleibt gleich.
- [ ] **Labor.** „Labor +21 h“ wählen. Das Harz wartet 55 Minuten auf die Freigabe. Danach auf Gussformen umstellen. Die Abholung wird schneller, der Filmstart bleibt um 11:10 Uhr. Den Befund auf „Los sperren“ setzen und im Zeitverlauf den ersten Stopp prüfen.

**Nächste Rückmeldung.** Wann ist der Batch tatsächlich zur Abholung bereit? Darf das erste Fass vor Abschluss der Reinigung gehen? Gibt es getrennte Fahrzeug- und Flächenlimits und darf die Film Line vor der Freigabe starten? Die [Rechenprobe](BEISPIELWERK.md) macht die Auswirkungen der vorläufigen Regeln nachvollziehbar.

## Testfahrt für die zweite Vorschau

Im vorhandenen Entwurf bleiben bisherige Eingaben und freie Materialnamen erhalten. Für die neuen Beispiele zuerst den eigenen Stand exportieren und dann im Projektmenü „Beispiel zurücksetzen“ wählen. Die [vier Prüfungen in Werk 07](BEISPIELWERK.md#vier-prüfungen-im-editor) führen durch Gebinde, Wechsel, Rezepte und den Weg einer Laborprobe.

- [ ] **Anlagen.** Einen Mischer anlegen, für Comet freigeben, ein eigenes Rezept hinterlegen und H1 → H2 für zwei Besetzungen erfassen. Auf der Werkskarte die Position und die übernommenen Daten prüfen.
- [ ] **Materialien und Plätze.** Material anlegen, Gebinde, Lagerbedingungen, Gefahrenmerkmale und Zeiten eintragen. Im Anlagenrezept und an einem Kanbanplatz auswählen. Prüfen, ob ein anderer Gebindeinhalt den Platzbedarf wie erwartet ändert.
- [ ] **Wertstrom je Produkt.** In „Prozesse“ den „Wertstrom“ öffnen. Bei F1 die Harzanforderung an die Logistik und die Anlieferung aus der Auftaufläche vergleichen. Für die Anlieferung die Bereitstellung von JIT auf Kanban umstellen. Den Informationsfluss an die Logistik separat anpassen. Im anderen Produkt müssen die Übergaben unverändert bleiben.
- [ ] **Laborprobe.** Im Laborbeispiel die parallelen Wege und die Wirkung der Meldezeit prüfen. Entscheiden, ob in der Praxis sowohl Y als auch Z vor der Einplanung informiert sein müssen und ob ein ausstehender Befund die Fertigung sperrt.

## Wie viel Modularität brauchen wir jetzt?

Die Einzelbatch- und Wochenmodelle teilen die Stammdaten und die Prüfung der Harzroute. Die Werkswoche verbindet zwei Filmaufträge mit einer Tape Line und einem Slitter. Sie kann damit eine konkrete Produktionsentscheidung prüfen. Für Produkte mit anderen Zwischenstufen brauchen wir künftig explizite Rezeptausgänge mit Material-ID, Menge, Einheit und Ausbeute. Die [Architektur](ARCHITEKTUR.md#werkswoche) beschreibt, welche Zuordnungen heute aus dem Arbeitsplan abgeleitet werden.

Zunächst den größten Unterschied zwischen Modell und Werk an einem konkreten Los untersuchen. Für eine frühe Weiterproduktion trotz offener Prüfung brauchen wir zum Beispiel eine vorläufige Freigabe und eine Regel, welche Folgerollen ein späterer Sperrvermerk betrifft. Allgemeine Fehlerverteilungen und Hochrechnungen folgen nach dem Abgleich mit realen Daten.

## Erste Testfahrt

Über „Site Builder“ auf der Einführung oder direkt über `/lean-or-leave/site-builder` öffnen. Das Beispiel ist fiktiv. Änderungen werden im aktuellen Browser gespeichert. Im Menü „Projekt“ vor einem Versuch die eigene Fassung exportieren. Dort lässt sich das Beispiel wiederherstellen, ein Werk neu anlegen oder eine Kopie importieren.

| Bereich    | Test                                                                                                                                                                | Erwartung                                                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Gelände    | „Gesamtwerk“ öffnen. Zum Produktionsbereich wechseln, die Halle versetzen und die Trennwand drehen.                                                                 | 800 × 500 m. Eine reine Verschiebung der Halle nimmt eingeschlossene Anlagen, Wände und Wege mit. Die Außenstraßen bleiben liegen. |
| M3         | Nutzmenge von 500 auf 600 kg erhöhen. Anschließend die Breite von 11 auf 14 m ändern. Einen Abholanschluss versetzen und das Wartungsintervall des Antriebs ändern. | Nur die Breite ändert die Stellfläche. Anschlüsse folgen der Anlage. Rückgängig und Wiederholen arbeiten pro Änderung.             |
| Produkte   | „Harz H1 mischen“ in Comet öffnen. Stückliste und Phasen ansehen. Bei den Lieferwegen M3 → F2 mit Boreal vergleichen.                                               | Die Freigabe fehlt bei Comet und besteht bei Boreal. Eine Änderung betrifft nur die gewählte Verbindung dieses Produkts.           |
| Nacharbeit | Für den Oberfilm U2 ergänzen. Danach beim Mischer nach derselben Einstellung suchen.                                                                                | Nacharbeit ist nach Film, Tape, Schneiden und Umspulen frei konfigurierbar. Beim Mischen ist sie ausgeschlossen.                   |
| Schicht    | In „Personal“ F06 suchen und für M3 freigeben. Dann die Person der Nachtschicht zuordnen.                                                                           | Erst 23, dann 24 besetzte Plätze in der Frühschicht. Bei der Versetzung fehlt wieder eine Person. Niemand zählt zweimal.           |
| Kopie      | Exportieren, leeres Werk anlegen und die Datei wieder importieren.                                                                                                  | Stücklisten, Positionen, Zuordnungen und persönliche Änderungen bleiben erhalten. Der Spielstand ist unverändert.                  |

**Rückmeldung für diese Runde** · Lässt sich eine echte Fertigung mit Maschinen, Übergabeplätzen und erlaubten Lieferpaaren verständlich beschreiben? Welche Regel wäre als Erstes für einen echten Harzbatch nötig?

## So arbeiten wir

1. **Vor jeder Runde** eine offene Frage, eine kleine Änderung und einen beobachtbaren Erfolg auswählen. Was erst später geprüft wird, bleibt explizit offen.
2. **Pro Runde** eine isolierte Vorschau mit zurücksetzbaren Beispieldaten, einem kurzen Testweg und den bekannten Grenzen liefern. Änderungen am bestehenden Spiel separat absichern.
3. **Gemeinsam testen.** Festhalten, was funktioniert, was irritiert und was fehlt. Übernehmen, korrigieren und erneut zeigen oder begründet zurückstellen. Vor der nächsten Runde die Rückmeldung und die Entscheidung dokumentieren. Eine ausstehende Rückmeldung bleibt offen.
4. **Stand pflegen.** Oben den nächsten Test und unten den Nachweis eintragen. Erst nach fachlicher Abnahme das Kästchen setzen. Automatisierte Tests, persönliche Abnahme und Veröffentlichung sind getrennte Schritte. Die [Freigaberegeln](../../AGENTS.md) bleiben bestehen.
5. **Nach jedem erreichten Meilenstein** den Bericht [Wo stehen wir heute?](MEILENSTEINE.md) fortschreiben und dem Nutzer vorlegen. Den nächsten Test und die aus dem Bericht abgeleitete Priorität oben aktualisieren. Auch begründen, wenn die Reihenfolge bestehen bleibt.

## 1. Karte und Eigenschaften

- [ ] **1.1 Einen Mischer platzieren.** Im Beispielwerk M3 auswählen, Breite von 11 auf 14 m und Nutzmenge von 500 auf 600 kg ändern. Einen vierten Mischer aus der Palette hinzufügen. Nur die Breite verändert den Grundriss. Ungültige Eingaben erklären, letzte Änderung zurücknehmen und die Vorlage zurücksetzen. Am Handy antippen und platzieren. **Feedback:** Sind Auswahl, Raster und Feldgruppen verständlich? Die Vorschau enthält bereits lokale Speicherung. Die Vorschau 3 übernimmt die Nutzmenge in die Grundrezeptur. Ein eigenes Rezept behält seine festgelegten Mengen.
- [ ] **1.2 Eine eigene Kopie behalten.** Eine bearbeitete Karte lokal speichern, neu laden und als JSON für einen zweiten Versuch sichern. M3 in der Kopie verschieben. Das Original und der Spielstand müssen gleich bleiben. **Feedback:** Ist erkennbar, welche Fassung du gerade bearbeitest?
- [ ] **1.3 Lager und Wege testen.** Freezer, Auftaufläche, Regal und Übergabepunkte platzieren. Luftlinien messen und die Anschlüsse prüfen. Die Wochenkarte zeigt die Belegung der modellierten Flächen. Befahrbare Wege um Hindernisse sind offen. **Feedback:** Lässt sich die tatsächliche Abholstelle darstellen?

## 2. Prozess und erster Materialdurchlauf

- [ ] **2.1 Prozess zeichnen.** „Harz mischen“ mit M3 verbinden, den Freezer einfügen und zwischen Prozess und Standort wechseln. Anlagenqualifikation und Lieferpaare prüfen. Die Werkswoche berücksichtigt Freezer und Auftaufläche. Weitere Lagerarten und der Nachschub für Zukaufteile bleiben offen. **Feedback:** Ist klar, ob eine Änderung für die Anlage oder für Produkt A gilt?
- [ ] **2.2 Einen Batch verfolgen.** Die erste ausführbare Kette umfasst M3, Transport, Freezer, Auftauen und F1. Die Zeiten aus der [Rechenprobe](BEISPIELWERK.md) nachstellen. Dieselbe Eingabe erzeugt dasselbe Protokoll. **Feedback:** Ist die Wartezeit bis zur ersten Entnahme nachvollziehbar?
- [ ] **2.3 Eine Gutrolle herstellen.** Oberfilm, Unterfilm und Fasern zusammenführen, Mutterrolle teilen und Freigabe prüfen. Den Unterfilmweg entfernen und wiederherstellen. Ohne Verbindung steht der Weg in der Planung nicht zur Wahl. Mit Verbindung muss die Tape Line auf beide Filme warten. Eine verspätete Faserlieferung bleibt eine eigene spätere Prüfung. **Feedback:** Kannst du den fehlenden Eingang direkt finden?

## 3. Abweichungen und gemeinsame Ressourcen

- [ ] **3.1 Einen Fehler verfolgen.** Zwei Vollbreitenausschnitte und eine Langsamfahrzone prüfen. Entstehung, Entdeckung und Zeitverlust je Anlage zuordnen. **Feedback:** Stimmen Fehlerzählung, Abschnittslängen und Verlustzeiten?
- [ ] **3.2 Eine Rolle nacharbeiten.** Zwei Aufträge auf einen freigegebenen Umspuler schicken. Belegung, Personal, Rückführung, Nachprüfung und endgültige Sperre testen. **Feedback:** Passt der Weg zur tatsächlichen Nacharbeit?
- [ ] **3.3 Material bereitstellen.** Wareneingang, Freigabe, Transportauftrag, Kanban-Nachschub, 4-Grad-Raum und begrenzte Stellplätze verbinden. Eine verspätete Probe, danach einen fehlenden Stapler provozieren. **Feedback:** Sind beide Warteursachen unterscheidbar?
- [ ] **3.4 Schichtübergabe spielen.** Den Wochenkalender je Dienst und die Qualifikationen prüfen. Eigene Kalender je Anlage, Pausen und die geteilte Instandhaltung ergänzen. Samstag um 22 Uhr einen laufenden Auftrag beobachten. **Feedback:** Welche Arbeit wird beendet, unterbrochen oder übergeben?
- [ ] **3.5 Eine Fertigungskampagne ändern.** Nach der Chargenplanung am Mischer an einer Folgeanlage 8 und 16 Rollen vergleichen. Reinigung je Rolle, Harzwechsel und externe Vorbereitung getrennt zählen. **Feedback:** Ist der Zielkonflikt zwischen Wechselzeit, Bestand und Liefertermin sichtbar?

## 4. Entscheidungen vergleichen

- [ ] **4.1 Wochenendbetrieb prüfen.** Varianten A, B und C mit gemeinsamem Start und gleichen Aufträgen vergleichen. Später paarweise identische Zufallseingaben verwenden. Geänderte Werte und nicht vergleichbare Läufe kennzeichnen. **Feedback:** Welcher zusätzliche Dienst hat für die Gutmenge einen messbaren Effekt?
- [ ] **4.2 Engpass gegenprüfen.** Vom verspäteten Auftrag zu einer Warteursache springen. Nur eine Ressource verändern, erneut rechnen und Unterschiede samt Streuung anzeigen. **Feedback:** Würdest du auf dieser Grundlage einen weiteren Versuch im Werk planen?
- [ ] **4.3 Modell kalibrieren.** Mit freigegebenen anonymisierten Schichtverläufen zuerst Parameter schätzen und anschließend andere Zeiträume prüfen. Toleranzen für Menge, Wechsel, Bestände und Wartezeiten vor dem Vergleich vereinbaren. **Feedback:** Für welche Entscheidungen reicht die Übereinstimmung?
- [ ] **4.4 Prozessänderung messen.** Erst den Meldeweg, danach separat JIT und Kanban vergleichen. Je Fluss Dauer, Fehlerwahrscheinlichkeit, Verzögerung und Folgeregel erfassen. Bei gleichem Auftragsmix, gleichem Anfangsbestand und gepaarten Zufallsfolgen Gutmenge und Streuung der Differenz für viele Modelljahre ausweisen. Erst nach Validierung mit realen Daten für Entscheidungen heranziehen.

## Protokoll

| Datum und Schritt      | Stand und Nachweis                                                                                                                                                                                                        | Rückmeldung und Folge                                                                                                                                                                                 |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 20.12.2026, 0.1        | [Bestand aus PR #158](https://github.com/paulzwecker/portfolio-app/pull/158) und Werksaufnahme in Ziel, Beispiel und [Modellgrenzen](ARCHITEKTUR.md) überführt. Nur Planung.                                              | Vorgegeben sind eine modulare Karte, Fließdiagramme und anklickbare Eigenschaften. Zuerst 0.2 gemeinsam prüfen.                                                                                       |
| 20.12.2026, 0.2        | Entwurf als Ausgangspunkt bestätigt. Gewünscht sind ein größeres Gelände, Hallen, Wände, Übergaben, Wartung, Phasen, Lieferpaare, Stücklisten, Schichtmatrix und Nacharbeit nach allen Fertigungsschritten außer Mischen. | Diese Regeln gemeinsam in der ersten editierbaren Fassung prüfen. Orange, Teal und Sand ersetzen die Entwurfsfarben.                                                                                  |
| 20.12.2026, Vorschau 1 | [Karte und Speicherung](../../apps/web/e2e/site-builder.spec.ts) sowie [Produkt- und Personaltest](../../apps/web/e2e/site-builder-workflows.spec.ts) decken die erste Testfahrt in Teilen ab.                            | Persönliche Abnahme offen. Die Schichtmatrix prüft gleichzeitige Besetzung. Zeitverlauf, Routensuche und Mengenbilanz bleiben offen.                                                                  |
| 21.12.2026, Vorschau 2 | [Editorabläufe](../../apps/web/e2e/site-builder-editors.spec.ts) und [Materialprüfungen](../../apps/web/src/app/lean-or-leave/site-builder/materials.test.ts) für die gemeinsame Werksdatei.                              | Gewünscht waren einfache Modelle vor dem Ausbau der Simulation. Persönliche Abnahme offen. Eigene Flüsse sind editierbar. Erste Ablaufregeln und Zeitverlauf ab Vorschau 3. Monte Carlo bleibt offen. |
| 21.12.2026, Vorschau 3 | [Ende-zu-Ende-Tests](../../apps/web/e2e/site-builder-simulation.spec.ts) und [Verpackung](../../apps/web/src/app/lean-or-leave/site-builder/packaging.test.ts) für Zeitverlauf, Abholung und Labor.                       | Rezeptausgang als veränderbare Abfüllung hinzugefügt. Persönliche Abnahme der Übergaberegeln und Abgleich mit dem Werk offen.                                                                         |
| 21.12.2026, V4         | [Werkswoche](#werkswoche-in-v4) mit vier Meilensteinen vom konkurrierenden Los bis zum Kalendervergleich.                                                                                                                 | Der gewünschte Umfang wurde von drei Harzlosen auf die Produktionswoche bis zu den Slit Tapes erweitert. Persönliche Abnahme und Kalibrierung stehen aus.                                             |
| 22.12.2026, V7         | [Detailablauf und Zeitvergleich](BEISPIELWERK.md#eine-rolle-verfolgen) lokal gerechnet. 38 Tests für Ablauf, Editoraufteilung, Schichtteam und Basisfall bestanden.                                                       | Die Versuchswoche reagiert auf feste Zeiten des ausgewählten Wegs. Schichtprotokolle und fachliche Abnahme fehlen.                                                                                    |

**Integration von V4** · [PR #172](https://github.com/paulzwecker/portfolio-app/pull/172) enthält die Editorgrundlagen. [PR #173](https://github.com/paulzwecker/portfolio-app/pull/173) verbindet Einzelbatch und Werkswoche. Die 170 lokalen Tests für Builder, Spiel und Zugriff prüfen unter anderem das sofortige Freiwerden eines Auftauplatzes, den Materialverbrauch am Wochenendstopp und die [Herkunft der Gutrollen](../../apps/web/src/app/lean-or-leave/site-builder/week-engine.test.ts). Die [Browsertests](../../apps/web/e2e/site-builder-week.spec.ts) prüfen Szenarien, Navigation und das Wiederöffnen einer Studie. Die [Ergebnisse der Beispielwoche](BEISPIELWERK.md#wochenendversuch) erklären die zusätzliche Gutmenge mit zwei Losen. Als Nächstes den Ablauf dieser Lose mit den realen Freigaberegeln vergleichen.

**Lokale Prüfung der zweiten Vorschau** · 104 gezielte Tests für Builder, Spiel und Zugriff sowie 23 Browserprüfungen im lokalen Produktionsbuild auf Desktop und Mobilgeräten bestanden. Ein Test für Mausziehen ist nur am Desktop anwendbar. Die geschützte Route lieferte ohne Anmeldung HTTP 401. Geprüft wurden unter anderem die Erfassung eines Materials, das Übernehmen der Gebindegröße am Abholplatz, die separate Anlagenrezeptur, die Meldezeit im Laborbeispiel und der Wechsel von JIT auf Kanban im Wertstrom. Die separate Testdatei bestand den Kopier-, Export- und Importversuch bei 320, 390 und 1440 Pixeln.

**Lokale Prüfung der ersten Vorschau** · Produktionsbuild, Typprüfung und 76 gezielte Tests für Builder, Spiel und Zugriff bestanden. 13 Browsertests am lokalen Produktionsbuild auf Desktop und Mobilgeräten bestanden. Der zusätzliche Test für das Ziehen direkt aus einer offenen Texteingabe gilt nur auf dem Desktop. Ohne Anmeldung antwortete die geschützte Route lokal mit HTTP 401. Die separate Testdatei lief auch bei 320 und 390 Pixel Breite.

**28.12.2026 · [Stand V20.11](MEILENSTEINE.md#v2011--28-dezember-2026)** · Nach dem Laborversuch hat die Einrichtung des eigenen Harz- und Prepregwerks Vorrang. Der erste Nachweis ist ein privates Werk, das sich ohne Assistenten anlegen und erneut öffnen lässt.
