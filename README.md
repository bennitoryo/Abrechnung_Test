# Abrechnung_SSGBensheim

Statische Übungsleiterabrechnung für die DJK-SSG Bensheim. Die App läuft vollständig im Browser; es gibt keinen Anwendungsserver.

## Datenschutz und Entwürfe

Abrechnungsdaten und Unterschriften werden lokal im Browser gespeichert. Sie werden nicht an einen Server übertragen. Die Browser-Speicherung ist nicht verschlüsselt und gilt nur für den jeweiligen Browser und die jeweilige Website-Adresse. Auf gemeinsam genutzten Geräten daher nach der Nutzung „Formular leeren“ verwenden. Für den Umzug zwischen Geräten die JSON-Export- und Importfunktion nutzen.

Eine Content Security Policy blockiert Netzwerkverbindungen und externe Ressourcen in der App. Logo und Unterschriften werden als lokale Daten verwendet; es gibt keine Analyse- oder Tracking-Dienste.

Die Druckansicht öffnet sich in einem eigenen Tab, damit das Formular geöffnet bleibt. Druck- und PDF-Ausgabe werden vollständig im Browser erzeugt.

## Ferienkalender pflegen

Die hessischen Schulferien stehen im Array `FERIEN` in der HTML-Datei. Ein Administrator aktualisiert die Einträge anhand der veröffentlichten Termine des Hessischen Kultusministeriums. Gesetzliche Feiertage in Hessen werden im JavaScript berechnet.

## GitHub Pages

Der Workflow `.github/workflows/pages.yml` veröffentlicht ausschließlich die HTML-App als `index.html`. Das ausgefüllte Referenz-PDF ist nicht mehr in diesem Repository enthalten und wird nicht veröffentlicht. Zum Aktivieren in den Repository-Einstellungen unter **Pages** als Quelle **GitHub Actions** wählen.

Öffentliche Pages-Seiten sind für alle über ihre URL erreichbar. Die App enthält keine Abrechnungsdaten; diese werden nur lokal im Browser gespeichert. Beim Wechsel der Website-Adresse sind lokal gespeicherte Entwürfe nicht automatisch verfügbar; dafür die JSON-Export- und Importfunktion nutzen.

## Tests

Die Datums- und IBAN-Prüfungen verwenden Node.js' eingebaute Testbibliothek:

```sh
node --test tests/*.test.cjs
```
