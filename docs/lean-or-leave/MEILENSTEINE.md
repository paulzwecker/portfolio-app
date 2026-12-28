# Factory Twin · Wo stehen wir heute?

[Northstar und Erfolgskriterien](NORTHSTAR.md#woran-wir-erfolg-erkennen) · [Aktuelle Prioritäten](ROADMAP.md#prioritäten-für-factory-twin)

## Bericht nach jedem Meilenstein

Nach jedem erreichten Meilenstein, auch einem Teilschritt wie V21.1, einen datierten Bericht oben ergänzen und mit dem Nutzer besprechen. Frühere Einschätzungen bleiben erhalten. Die nächste Iteration richtet sich nach der größten belegten Lücke zum Northstar.

1. **Stand und Veränderung.** Version, geprüften Stand und wichtigste neue Fähigkeit nennen. Was gelingt einer Fachkraft heute, das beim letzten Mal noch scheiterte?
2. **Praxistest.** Dieselbe Aufgabe vom gleichen Ausgangspunkt ohne KI und mit Assistenz prüfen. Je Weg Ergebnis, nötige Hilfe, manuelle Korrekturen und erste Hürde festhalten. Kann die Fachkraft ohne Chat fortfahren? Stimmen nach erneutem Öffnen die bestätigten Werte, Verknüpfungen und fachlichen Ergebnisse überein?
3. **Produktreife.** Die Bereiche unten fortführen. Für geänderte Bewertungen Vorwert, neuen Wert und Beleg nennen. Ungeprüfte Bereiche kennzeichnen. Automatisierte Tests, echte Bedienprobe, Abgleich mit Werksdaten und Veröffentlichung getrennt ausweisen.
4. **Plausibilität.** Was würde im Werk anders ablaufen? Eine Gegenprobe dokumentieren. Unterscheiden, ob Daten fehlen, eine vorhandene Funktion schwer auffindbar ist, das Modell falsch verknüpft ist oder ein Baustein fehlt.
5. **Konsequenz.** Festhalten, was wir vorziehen, beibehalten oder verschieben und warum. Die Roadmap mit dem nächsten beobachtbaren Abnahmetest aktualisieren. Ausstehende Rückmeldungen offenlassen.

## V20.11 · 28. Dezember 2026

**Einordnung.** Am Beispielwerk können wir mit einer Fachkraft bereits eine Studie durchführen. Mit [V20.11 auf PR #196](https://github.com/paulzwecker/portfolio-app/pull/196) kann die Fachkraft für neue Experimente Genauigkeitskriterien wählen und die Konvergenz verfolgen. Ob sie ihr eigenes Werk ohne Entwicklerhilfe einrichten und eine Entscheidung aus realen Schichtdaten ableiten kann, ist offen.

**Automatisierte Prüfung am Stand [d01394a](https://github.com/paulzwecker/portfolio-app/commit/d01394ae4125fb978a62e9764ed67f72aa520853).** Lokal bestanden 26 Browserprüfungen auf Desktop und Mobilgeräten. 14 prüfen [Anlagen](../../apps/web/e2e/plant-equipment.spec.ts), [Materialien](../../apps/web/e2e/plant-materials.spec.ts) und [Verknüpfungen](../../apps/web/e2e/plant-model-links.spec.ts) am vorhandenen Werk. 12 prüfen [Assistenzvorschläge](../../apps/web/e2e/plant-assistant-objects.spec.ts) mit lokalen Beispielen oder vorgegebenen Antworten. Die fachliche Qualität eines realen KI-Entwurfs bleibt offen.

**Erste Hürde.** Im Projektarchiv ließ sich ein leerer lokaler Entwurf über „Project → New plant“ bei 390 und 1.440 Pixeln ohne KI anlegen und erneut öffnen. In der [Hauptansicht](../../apps/web/src/app/lean-or-leave/site-builder/builder.tsx) fehlt „New plant“. Beim [ersten Laden ohne privaten Stand](../../apps/web/src/app/lean-or-leave/site-builder/twin-api.ts) erscheint das Beispielwerk. Ein vollständiger Vergleich beider Bedienwege ab einem leeren privaten Werk fehlt.

**Ausgangswerte aus der ersten Produkteinschätzung.** Die Prozentwerte sind subjektive Orientierungswerte je Bereich. Sie messen weder Testabdeckung noch Datenqualität oder verbleibenden Entwicklungsaufwand. Es gibt keine gewichtete Gesamtnote.

| Bereich                              | V20.11 | Woran wir Fortschritt erkennen                                                   |
| ------------------------------------ | -----: | -------------------------------------------------------------------------------- |
| Werksstruktur und Stammdaten         |   85 % | Eigenes Werk leer aufbauen und mit allen Verweisen wieder öffnen                 |
| Anlagen, Rezepte und Wechselzeiten   |   80 % | Ein Rezept auf einem Mischer ändern und die übrigen Freigaben erhalten           |
| Personal und Qualifikationen         |   75 % | Eine fehlende Qualifikation erkennen und eine qualifizierte Vertretung einteilen |
| Materialfluss und Logistik           |   70 % | Eine Ladeeinheit über Abholung, Lagerung und Bereitstellung verfolgen            |
| Modularer Prozesseditor              |   60 % | Wirkung einer selbst gezeichneten Regel im Werkskalender belegen                 |
| Produktionsplanung                   |   60 % | Bei einem gemeldeten Verzug umplanen und den ursprünglichen Plan erhalten        |
| Simulationsengine                    |   80 % | Dieselbe Charge im Einzelversuch und im Kalender fachlich erklären               |
| Monte-Carlo-Experimente              |   85 % | Verteilungen und Unterschiede bei gleicher Nachfrage reproduzieren               |
| KI-gestützte Modellierung            |   55 % | Eine echte Wertstromkarte prüfen und Vorschläge im Editor korrigieren            |
| KI-gestützte Ergebnisanalyse         |   35 % | Eine Vermutung am betroffenen Los mit einer Gegenprobe überprüfen                |
| Visualisierung und Bedienbarkeit     |   45 % | Eine Fachkraft erledigt die Aufgabe ohne KI und ohne Einweisung                  |
| Modellvalidierung und Kalibrierung   |   15 % | Vorab vereinbarte Toleranzen in einer zweiten Periode einhalten                  |
| Automatische Optimierung             |   10 % | Eine umsetzbare Alternative im selben Auftragsprogramm nachweisen                |
| Wirtschaftliche Projektbewertung     |    5 % | Zahlungsströme aus belegten Annahmen und tatsächlich lieferbarer Menge ableiten  |
| Integration realer Unternehmensdaten |    5 % | Freigegebene Werksdaten mit Herkunft und Zeitbezug übernehmen                    |

**Plausibilität und Entscheidung.** Eine neu freigegebene Produktionsroute erzeugt im Werk keine Kundennachfrage. Bei fehlendem Plan kann die [Standardplanung](../../apps/web/src/app/lean-or-leave/site-builder/week-defaults.ts) aus verfügbaren Routen Beispielaufträge bilden. Deshalb prüfen wir den leeren Start auch nach der ersten gültigen Route. Erst eine bewusste Auswahl darf Testaufträge hinzufügen. [V21.1](ROADMAP.md#v21--karte-anlagen-und-materialien) hat Vorrang vor einem zweiten Industriezweig und der nächsten Simulationsmethode. Die Abnahme durch eine Fachkraft und die Validierung an echten Schichten stehen aus.
