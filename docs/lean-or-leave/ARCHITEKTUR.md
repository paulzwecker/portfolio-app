# Architekturentwurf für Werkskarte und Simulation

[Northstar](NORTHSTAR.md) · [Lieferfolge und Tests](ROADMAP.md) · [Beispielwerk](BEISPIELWERK.md)

**Vorschlag für die kommenden Iterationen.** Das [heutige Spiel](../architecture/personal-universe.md#lean-or-leave) rechnet in Minuten mit acht festen Maschinen. Die neue Werksbeschreibung soll unabhängig von deren Reihenfolge, Anzahl und Bildschirmposition funktionieren. Der erste kleine Kartentest braucht nur platzierbare Objekte und die zugehörigen Felder.

## Zwei Sichten und ein gemeinsamer Bezug

| Sicht         | Was auf der Zeichenfläche liegt                                                                              | Was eine Verbindung bedeutet                                                                                        |
| ------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Werkskarte    | Hallen, Anlagen, Lagerflächen, Regale, Übergabepunkte und Hindernisse mit metrischer Position und Ausdehnung | Ein befahrbarer Weg mit Strecke, Richtung und zulässigem Transportmittel. Eine Linie ist eine frei wählbare Gruppe. |
| Prozessmodell | Arbeitsgänge mit Eingängen, Ausgängen, Prüfungen, Verzweigungen und Rückführung                              | Ein Materialbedarf oder ein Ergebnis. Der Arbeitsgang verweist über feste Kennungen auf geeignete Anlagen.          |

Ein Gerät kann mehrere Arbeitsgänge bedienen. Ein Arbeitsgang kann auf mehreren Geräten laufen. Verschieben auf der Werkskarte beeinflusst Wege. Verschieben im Fließdiagramm ordnet nur die Zeichnung. Umbenennen erhält die Zuordnung. Vor dem Löschen zeigt die App betroffene Prozesse und verlangt Ersatz oder eine bewusste Auflösung. Unvollständige Entwürfe dürfen gespeichert werden.

Die linke Palette bietet in jeder Sicht passende Bausteine. In der Mitte liegen Raster, Fangpunkte, Schwenken, Zoom, Verbinder sowie Rückgängig und Wiederholen. Klick oder Tastaturauswahl öffnet rechts die Eigenschaften. Am Handy wählen Nutzer erst das Element und dann den Zielort. Ein ausziehbarer Bereich unten erhält den Bezug zur Auswahl. Die Rückkehr aus einer anderen Sicht stellt Auswahl und Ausschnitt wieder her.

## Wo welcher Wert gepflegt wird

| Gültigkeit                         | Beispiel                                                                   | Ort der Bearbeitung                                       |
| ---------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------- |
| Einzelne Anlage                    | M3, Position, Breite, Nutzmenge, Schichtkalender                           | Werkskarte, Anlage                                        |
| Produkt und Arbeitsgang            | H1, Mischzeit, Materialbedarf, Rollenlänge                                 | Prozessmodell, Schritt                                    |
| Kombination aus Schritt und Anlage | Produkt A auf M3 zulässig, abweichende Mischzeit nur für diese Kombination | Zuordnung im Schritt mit Rückverweis vom Gerät            |
| Lager oder Strecke                 | Stellplätze, zulässige Materialien, Temperatur, Nachschubschwelle, Distanz | Werkskarte, Lager oder Weg                                |
| Geteilte Ressource                 | Bedienqualifikation, Springer, Prüfplatz, Stapler, Verfügbarkeit           | Ressourcenliste, erreichbar über die zugehörigen Elemente |
| Versuchsvariante                   | Geänderte Kampagnengröße oder zusätzlicher Sonntagsdienst                  | Szenario mit Delta zur gespeicherten Ausgangslage         |

Jeder Bausteintyp beschreibt Felder, Einheit, zulässigen Bereich, Pflichtangaben und Abhängigkeiten einmal. Seitenleiste und Prüfung verwenden dieselbe Definition. Für eine fachliche Größe gilt die spezifischste gültige Angabe im gewählten Szenario, dann die gespeicherte Zuordnung, dann der Standard des Schritts. Die App zeigt den wirksamen Wert samt Herkunft und bietet „Auf Vorgabe zurücksetzen“. Physische Grenzen und Freigaben bleiben bindend. Fehlende Angaben bleiben sichtbar, null ist ein eigener Wert.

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

## Übergang vom Spiel

Die ersten Vorschauen arbeiten lokal mit einer kopierbaren Vorlage. Bestehende Spielstände, Rekorde und Zugriffsschutz bleiben getrennt. Für Vergleiche zuerst dieselben kleinen Fälle im Modell und von Hand prüfen. Erst nach fachlicher Abnahme entscheiden wir, welche Spielmechaniken die neue Engine verwenden. Die Wahl eines Diagrammwerkzeugs, eines Servers für große Versuchsreihen oder einer Datenbank bleibt offen, bis eine vereinbarte Aufgabe dies erfordert.
