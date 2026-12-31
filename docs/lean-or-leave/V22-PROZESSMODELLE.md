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

1. **Wiederverwendung.** Welche Eigenschaften darf eine Fachkraft je Verwendung überschreiben? Vorschlag für den ersten Vergleich sind Material und Ziel beim selben Transport in zwei Produkten. Ein geänderter Weg darf die andere Verwendung nicht unbemerkt ändern.
2. **Bestand und Status.** Wie bindet man physische Ankunft, Qualitätsentscheidung und erlaubte Entnahme an dasselbe Los? Die Gegenprobe ist ein einziger belegter Platz, der trotz vorhandener Menge noch keine Entnahme erlaubt. Ein späterer Statuswechsel darf die Menge nicht nochmals einbuchen.
3. **Arbeit und Verfügbarkeit.** Wie sieht die Fachkraft, welche Person gerade gebunden ist und welches Ereignis sie freigibt? Die Gegenprobe ist ein fehlendes qualifiziertes Lagerteam bei freiem Produktionspersonal.
4. **Prüfbarkeit.** Für jeden neuen Baustein dieselbe Aufgabe manuell und per Assistenz vormerken. Positive und negative Verzweigungen, Wiederöffnen, Konflikte, Varianten und die Wirkung im verknüpften Wochenplan prüfen. Für stochastische Parameter bleibt der Ursprung der Verteilung nachvollziehbar.
