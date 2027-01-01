# Malatelier

Die private Zeichenhilfe unter `/malatelier` ist Teil des Personal Universe App Hub.
Sie verwendet die gemeinsame Next.js-Anwendung, OwnerArea, ThemeSelector und Button-Komponenten.
Kamera, Position, Größe, Drehung, Deckkraft, Spiegelung, Raster und Konturfilter werden lokal verarbeitet.
Die Kamera wird erst nach Benutzeraktion aktiviert und beim Moduswechsel oder Verlassen beendet.
Eigene Bilder werden nicht gespeichert oder an einen Server übertragen; ein Neuladen setzt die Sitzung zurück.
Sechs generierte Acryl-Stillleben sind als WebP-Vorlagen enthalten. Der Glasmodus zeigt das Bildschirmbild zur optischen Spiegelung, keine echte Projektion.
Es werden weder FastAPI-Route, Neon-Tabelle noch externer Dienst benötigt.
Die Kamera setzt einen HTTPS-fähigen Browser und Freigabe voraus. Physische Ausrichtung und tatsächliche Mobilkamera sind am Gerät zu prüfen.

## Perspektivische Erfassung

V1.1 projiziert das Motiv über eine Homographie auf vier Leinwandecken im Kamerabild.
Die kleine, lokal analysierte Bildkopie erkennt helle, kontrastreiche, zusammenhängende
Vierecke. Der Algorithmus ist heuristisch; bei mehrdeutigen Hintergründen oder
bemalter Leinwand die vier Ecken manuell verschieben und fixieren. Bei kurzzeitigem
Verlust bleibt die letzte Position erhalten, der Status weist darauf hin. Das
Leinwandformat steuert die Proportionen im virtuellen Malraum. Keine Bilddaten
verlassen den Browser. Die Erkennung setzt sichtbare Ecken voraus.
