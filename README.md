# Raumplaner

Raumplaner mit 2D-Planung und begehbarer 3D-Ansicht für die private Nutzung. Alle Pläne bleiben im Browser. Die fertige Anwendung benötigt keine Installation zusätzlicher Pakete.

## Starten

`index.html` im Browser öffnen oder mit installiertem Node.js `node server.cjs` ausführen und `http://localhost:5173` öffnen.

## Bedienung

1. Raum: Innenmaße in Metern eintragen (1–30 m).
2. Öffnungen: Wand, Bezugsecke, Breite und Abstand in Zentimetern wählen. Pro Wand stehen ihre beiden Ecken zur Auswahl. Der Abstand wird von der gewählten Ecke bis zum nächstgelegenen Rand der Öffnung gemessen. Vorhandene Öffnungen im Plan doppelklicken, um Wand, Bezugsecke und Maße in einem Dialog zu bearbeiten. Bei Änderungen der Raummaße bleibt der Abstand zur gewählten Ecke erhalten; unzulässige Überschneidungen werden abgewiesen.
3. Möbel: Aus der Bibliothek hinzufügen oder ein eigenes Rechteck im Raum aufziehen. Möbel durch Ziehen verschieben. Ein Klick oder Antippen wählt ein Objekt aus und blendet „Bearbeiten“ auf dem Plan ein. Der Button, ein Doppelklick oder ein Doppeltippen öffnet den Bearbeitungsdialog für Name, Breite, Tiefe und X-/Y-Position. Alternativ öffnet Enter das ausgewählte Objekt. „Änderungen übernehmen“ speichert und schließt den Dialog; das X oder Escape schließt ihn ohne Übernahme der Eingaben. Der Ursprung liegt oben links. Drehen tauscht Breite und Tiefe. Möbel stoppen beim Ziehen an allen vier Innenkanten. Auch manuell eingegebene Positionen werden auf die nutzbare Raumfläche begrenzt; zu große Möbelmaße werden abgewiesen. Die dargestellte Wandstärke liegt außerhalb der angegebenen Innenmaße.

Kleine Rasterfelder entsprechen 10 × 10 cm. Beim Herauszoomen werden für die Lesbarkeit größere Rasterfelder angezeigt; die Geometrie bleibt unverändert. Die optionale Einrastfunktion arbeitet mit 5 cm. Beide Achsen haben immer denselben Maßstab. Hinweise zeigen Möbelüberschneidungen, Türen mit blockiertem Schwenkbereich und Möbel direkt vor Fenstern an.

„Neuer Raum“ legt einen leeren Grundriss mit eigenem Raum- und Layoutnamen an. „Meine Räume“ zeigt alle gespeicherten Räume, ihre Layouts und die jeweilige Anzahl. Mit „Aktuelles Layout als Variante speichern“ wird eine unabhängige Kopie des aktuellen Layouts im selben Raum erstellt. Vor dem Wechsel wird das bisherige Layout gespeichert. Raum- und Layoutnamen lassen sich unter „Raum“ ändern und zusammen mit den Maßen übernehmen. Ein bisheriger Einzelplan wird automatisch als erster Raum in die Bibliothek übernommen.

Gleichnamige Räume werden automatisch zu einem Raum mit mehreren unabhängigen Layouts zusammengeführt, auch bei bereits gespeicherten Räumen und beim Umbenennen. Groß-/Kleinschreibung und zusätzliche Leerzeichen werden ignoriert. Doppelte Layoutnamen erhalten einen Nummernzusatz. In „Meine Räume“ entfernt „Raum löschen“ den Raum mit allen seinen Layouts. Der zuletzt gelöschte Raum kann dort bis zum Neuladen wiederhergestellt werden. Nach dem Löschen des letzten Raums ist die Bibliothek leer; der Editor zeigt einen neuen Entwurf, der erst bei einer Bearbeitung gespeichert wird.

Die Bibliothek wird automatisch im lokalen Browserspeicher abgelegt. Sie ist an diesen Browser und diese Adresse gebunden; das Löschen der Browserdaten entfernt auch die Bibliothek. „Plan herunterladen“ exportiert das aktuell geöffnete Layout einschließlich Namen als JSON-Datei. Unter „Daten & Hilfe“ lassen sich alle Räume sichern sowie Bibliotheken und einzelne Layouts importieren. Der Import ergänzt bestehende Räume; gleichnamige Räume erhalten weitere Layouts. Rückgängig funktioniert für die letzten 40 geometrischen Bearbeitungen während der laufenden Sitzung und wird beim Layoutwechsel zurückgesetzt. Escape bricht Zeichnen oder Verschieben ab; Entf löscht das ausgewählte Objekt. Auf der Zeichenfläche wählen Bild auf/Bild ab das vorherige/nächste Objekt, Enter öffnet es und Pfeiltasten verschieben ausgewählte Möbel (mit Umschalt 10 cm).

## Prüfen

`node --test app.test.cjs` prüft die Eckabstände auf allen vier Wänden, die Bearbeitung und Größenänderung, die Übernahme alter Pläne, unabhängige Layoutvarianten, Raumwechsel, das Zusammenführen gleichnamiger Räume, Löschen und Wiederherstellen sowie den Umgang mit fehlgeschlagenem Speichern. Verschieben gegen alle vier Wände wird bei mehreren Zoomstufen mit und ohne Rastereinrastung geprüft. Die Tests verwenden eine kleine DOM-Nachbildung und ersetzen keine visuelle Browserprüfung.

Der Planer unterstützt rechteckige Räume mit 2D- und 3D-Ansicht. Türanschlag und Öffnungsrichtung sind vorerst fest vorgegeben. In 3D haben Fenster eine Brüstungshöhe von 90 cm und eine Oberkante bei 2,15 m; Türen sind 2,10 m hoch. Diese Höhen sind bislang nicht einzeln einstellbar.

## Flüssiges Verschieben und Einrichtungsideen

Die Zeichenfläche behält am Desktop ihre Größe, während sich die linke Leiste zum Hinzufügen separat scrollen lässt. Objekte werden auf allen Bildschirmgrößen in einem Dialog bearbeitet. Warnhinweise haben einen festen Bereich. Mausbewegungen werden pro Bildschirmaktualisierung gebündelt gezeichnet; gespeichert und auf Überschneidungen geprüft wird am Ende des Ziehens. Die Auswahl fokussiert die Zeichenfläche ohne automatisches Scrollen. Eine kleine Bewegungstoleranz verhindert versehentliches Verschieben beim Doppelklick.

In der Kopfzeile des Raums stehen „Möbel automatisch anordnen“ und „Rückgängig“ nebeneinander. Jeder Klick sucht eine andere Anordnung der vorhandenen Möbel. Namen, Möbelanzahl und Größen bleiben erhalten; Möbel können um 90 Grad gedreht werden. Die Suche vermeidet Möbelüberschneidungen, Türschwenkbereiche und einen Bereich von 30 cm vor Fenstern. Jeder erfolgreiche Vorschlag ist ein einzelner Rückgängig-Schritt und wird im aktuellen Layout gespeichert. Gefällt eine Idee, kann sie über „Meine Räume“ als Layoutvariante gespeichert werden.

Die Suche ist begrenzt und dient der Inspiration: Wird keine weitere passende Anordnung gefunden, bleibt der aktuelle Plan unverändert. Ein leerer Raum wird durch den Button nicht automatisch mit Möbeln befüllt.

## In 3D sehen

Neben „Möbel automatisch anordnen“ öffnet „In 3D sehen“ zuerst die Materialauswahl: Wandfarbe, Eichenparkett, Nussbaum, helle Fliesen oder Beton sowie Raumhöhe (2,20–4,00 m). Diese Einstellungen werden pro Layout gespeichert. Nach „3D-Raum öffnen“ wird der aktuelle Grundriss in Metern aufgebaut, einschließlich echter Wandöffnungen und maßgetreuer Möbelmodelle.

- Rundumansicht: Ziehen dreht die Ansicht, das Mausrad zoomt, die rechte Maustaste verschiebt die Ansicht. Die vorderen Wände werden für den Einblick ausgeblendet.
- „Im Raum gehen“: WASD oder Pfeiltasten bewegen die Kamera auf Augenhöhe. Mausziehen verändert die Blickrichtung. „Maus zum Umsehen aktivieren“ ermöglicht freie Maussteuerung; Escape gibt die Maus frei. Auf Touchgeräten gibt es Bewegungstasten und Drehtasten. Die Kamera bleibt innerhalb des Raums und läuft nicht durch Möbel oder geöffnete Türblätter.
- „Ansicht zurücksetzen“ setzt die Kamera zurück. „Materialien“ öffnet die Auswahl erneut. „Zurück zu 2D“ beendet die Ansicht.

Die mitgelieferten Modelle für Bett, Schreibtisch, Tisch, Sofa, Regal und Schrank werden aus wiederverwendbaren Geometrien aufgebaut und an die tatsächlichen Möbelmaße angepasst. Eigene Rechtecke erscheinen als 75 cm hohe Möbelkörper. Die 3D-Modelle sind stilisierte Modelle, keine Herstellerprodukte. Ein Import externer GLB-/GLTF-Modelle ist noch nicht enthalten. Texturen und Bibliothek werden lokal mitgeliefert; zur Nutzung ist keine Internetverbindung erforderlich. Die Grafikausgabe benötigt WebGL 2.

Technische Grundlage: [Three.js](https://threejs.org/) mit [OrbitControls](https://threejs.org/docs/pages/OrbitControls.html). Das fertige `viewer3d.bundle.js` ist enthalten und funktioniert auch beim direkten Öffnen von `index.html`. Für Änderungen am 3D-Code: `npm.cmd install`, danach `npm.cmd run build`. Alle Tests einschließlich 3D-Geometrie, Modellabmessungen und Geh-Kollisionen: `npm.cmd test`. Die Geometrietests benötigen keine GPU; ein visueller Test im Zielbrowser bleibt zusätzlich sinnvoll.

## Zuverlässigkeit und private Nutzung

- Beschädigte Bibliotheken werden beim Start nicht überschrieben. Ein ausdrücklicher Import einer gültigen Sicherung stellt sie wieder her; zuvor wird der ursprüngliche Rohinhalt unter einem separaten Wiederherstellungsschlüssel behalten.
- Fehlgeschlagene Speichervorgänge werden mit einer dauerhaft sichtbaren Meldung angezeigt. Der aktuelle Stand lässt sich weiterhin herunterladen. Bei ungesicherten Speicherfehlern erscheint beim Verlassen der Seite die normale Browserabfrage.
- Änderungen in anderen Tabs blockieren das Überschreiben einer veralteten Bibliothek. Erst den eigenen Stand sichern, dann neu laden.
- Importdateien werden auf Struktur, gültige Maße, doppelte Kennungen, Öffnungsüberschneidungen und Größe geprüft. Maximal 2 MB je Import, 200 Räume / 500 Layouts und je Layout 100 Möbel / 100 Öffnungen. Automatische Einrichtungsideen sind auf 30 Möbel begrenzt.
- Die Anwendung benötigt keine externen Laufzeitdienste, Analysen oder Werbeverbindungen. Eine Content Security Policy blockiert Netzwerkverbindungen aus dem Seitencode. Suchmaschinen werden durch `noindex` ausgeschlossen. Der lokale Server liefert ausschließlich die benötigten Anwendungsdateien aus und bindet an `127.0.0.1`.
- Bei fehlendem WebGL, unterbrochener Grafikverbindung oder gesperrter Maussteuerung gibt es eine Fehlermeldung beziehungsweise eine alternative Bedienung. Der 2D-Plan bleibt erhalten.

Die veröffentlichte Website muss beim Hoster für den Eigentümer privat gestellt werden. Die statische Anwendung stellt keine Benutzeranmeldung bereit. Suchmaschinenanweisungen und lokale Datenspeicherung sind kein Zugriffsschutz: [MDN zu Suchmaschinenanweisungen](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/meta/name/robots). Die Einstellungen zum Blockieren von Seitenverbindungen sind in der [MDN-Dokumentation zu connect-src](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/connect-src) beschrieben.

## Handy und iPad

„Raum importieren“ ist direkt im Seitenkopf und als „Raum / Sicherung importieren“ unter „Meine Räume“ verfügbar. Die Dateiauswahl nimmt die JSON-Datei aus der Dateien-App beziehungsweise dem Dateimanager an. Der Import unterstützt einzelne Räume und komplette Bibliotheken. Nach Fehlern oder einem erfolgreichen Import kann dieselbe Datei erneut ausgewählt werden.

Für das Bearbeiten ist auf Touchgeräten kein Browser-Doppelklick nötig: Einmal antippen und „Bearbeiten“ verwenden. Doppeltippen wird zusätzlich über Pointer-Ereignisse erkannt. Kleine Fingerbewegungen verschieben Möbel nicht versehentlich; eine tatsächliche Ziehbewegung wird nicht als Doppeltippen behandelt. Fenster und Türen haben größere Trefferbereiche. Kleine Möbel lassen sich auch knapp neben ihrer Kontur auswählen.

Unter 900 px stehen Werkzeuge und Raum untereinander. Formulare verwenden bei Touchbedienung mindestens 16 px große Eingabetexte, die Dialoghöhe folgt dem sichtbaren Bereich bei geöffneter Tastatur. Steuerelemente, Zoomtasten und 3D-Bewegungstasten haben größere Touchflächen. Aussparungen am Bildschirmrand und Hoch-/Querformat werden berücksichtigt. Auf Touchgeräten nutzt 3D eine geringere Pixeldichte und kleinere Schattenkarten; die Rundumansicht unterstützt die Touchgesten von OrbitControls, im Gehmodus werden Bildschirmtasten und Fingerziehen verwendet.

Automatisierte Tests prüfen Pointer- und Dateiabläufe sowie Zeichenflächen mit 320, 390, 768 und 1024 px Breite. Sie ersetzen keine Prüfung auf einem echten iOS-/iPadOS-Gerät. Die Touchbehandlung folgt den [Pointer-Events](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events).
