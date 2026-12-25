# StudioMeyer RAG für n8n

[English](README.md) | Deutsch

![StudioMeyer](nodes/StudioMeyerRag/studiomeyer.svg)

Durchsuche deine Dokumenten-Wissensbasis, rufe Quellen ab und speichere oder überarbeite Berichte direkt in n8n-Workflows und KI-Agenten. Die Node verbindet sich per MCP über HTTPS mit [StudioMeyer RAG](https://studiomeyer.io/en/services/rag).

## Installation

Voraussetzungen sind Node.js ab 20.15 und eine selbst gehostete n8n-Instanz mit Community Nodes.

Sobald das Paket auf npm veröffentlicht ist, öffne **Settings > Community Nodes > Install**, gib `n8n-nodes-studiomeyer-rag` ein, bestätige den Hinweis zu Community Nodes und installiere das Paket. Suche anschließend nach **StudioMeyer RAG**.

Version 0.1.0 gibt es auch als Tarball im [GitHub-Release](https://github.com/studiomeyer-io/n8n-nodes-studiomeyer-rag/releases/tag/v0.1.0). Kopiere die Datei auf deinen n8n-Host und installiere sie im Community-Node-Verzeichnis:

```sh
cd ~/.n8n/nodes
npm install /pfad/zu/n8n-nodes-studiomeyer-rag-0.1.0.tgz
```

Starte n8n nach der manuellen Installation neu. Bei Docker verwende das persistente n8n-Volume.

**n8n Cloud:** Die Node ist für selbst gehostetes n8n vorgesehen. Die aktuelle [n8n-Prüfregel zu MCP-Clients](https://github.com/n8n-io/n8n/blob/master/packages/%40n8n/eslint-plugin-community-nodes/docs/rules/no-mcp-protocol-client.md) verlangt REST-APIs für Community Nodes. Ein nativer MCP-Client ist daher derzeit von der Verifizierung ausgeschlossen. Für direkte MCP-Verbindungen steht die integrierte MCP-Client-Node zur Verfügung. Das Paket hat keine Runtime-Abhängigkeiten. Bei verifizierten Nodes ist außerdem die Veröffentlichung mit Provenance vorgesehen.

## Zugangsdaten

Erstelle einen RAG-API-Schlüssel in deinem StudioMeyer-Konto und lege in n8n ein Credential vom Typ **StudioMeyer RAG API** an.

| Feld | Wert |
| --- | --- |
| API Key | Dein Schlüssel, z. B. `rags_<DEIN_API_SCHLUESSEL>` |
| Server URL | `https://rag.studiomeyer.io/mcp` |
| Request Timeout (ms) | 30000 |

Der Verbindungstest führt eine authentifizierte MCP-Initialisierung aus. Eigene Endpunkte müssen HTTPS verwenden. HTTP ist für lokale Tests auf localhost und 127.0.0.1 erlaubt. Weiterleitungen werden abgelehnt. Hinterlege Schlüssel in den n8n-Credentials.

## Operationen

| Operation | Eingaben |
| --- | --- |
| Search | Suchanfrage; optional Collection, Projekt, Entität, Sprache, Limit (1–20), Suchmodus, Historie, archivierte Quellen, Memory und Datumsfilter |
| Fetch | Passage ID oder Document ID; optional Revision, Startposition, Zeichenlimit, Bild |
| List Documents | Optional Limit (1–100), Cursor, Collection, Projekt, Verarbeitungsstatus, Quellenstatus und Datum |
| Outline | Document ID; optional Revision ID |
| Grep | Wörtlicher Suchtext; optional Limit (1–20), Collection, Projekt, archivierte Quellen |
| Save Report | Titel, Inhalt; optional Collection, Projekt, Sprache, Metadaten, Quellenreferenz, Idempotency Key |
| Revise Report | Document ID, erwartete Revision und Statusversion, Inhalt, Grund; optional Metadaten, Idempotency Key |
| Status | Optional Document ID, Job ID oder Operation ID; ohne ID wird der Zustand der Instanz abgefragt |

Optionale Parameter befinden sich unter **Additional Fields**. Ohne Idempotency Key erzeugt die Node bei Save Report und Revise Report eine UUID für den jeweiligen Aufruf. Gib bei Wiederholung eines Schreibvorgangs nach einem Timeout oder bei erneutem Workflow-Lauf einen stabilen Schlüssel an. Die aktuelle Revision und Statusversion für Überarbeitungen liefert Status.

Pro Eingabe entsteht ein verknüpftes JSON-Item. Strukturierte Ergebnisse werden direkt zurückgegeben, JSON-Text wird dekodiert und weitere MCP-Inhalte bleiben als JSON erhalten. Die Dokumentliste behält ihren Cursor für die nächste Seite. Mit der n8n-Einstellung zum Fortsetzen bei Fehlern wird je fehlerhaftem Item eine Fehlermeldung ausgegeben, danach läuft die Verarbeitung weiter.

### Beispiel-Workflow

1. Erstelle einen Manual Trigger und eine **StudioMeyer RAG** Node.
2. Wähle **Search** und stelle eine Frage zu deinen Dokumenten.
3. Füge eine weitere Node mit **Fetch** hinzu und übernimm eine Passage ID oder Document ID in Additional Fields.
4. Verarbeite den abgerufenen Inhalt im nächsten Workflow-Schritt.

### Als KI-Agenten-Tool

Hänge **StudioMeyer RAG** an den Tool-Anschluss eines **AI Agent**. Wähle pro Tool eine feste Operation, etwa Search oder Fetch. Relevante Parameter kann der Agent über die AI-Parametersteuerung von n8n oder `$fromAI()`-Ausdrücke befüllen. Verwende für unterschiedliche Operationen mehrere Tool-Instanzen. Nutze Schreiboperationen, wenn der Agent Dokumente verändern darf.

## Datenschutz und Transport

StudioMeyer RAG läuft bei Hetzner in Nürnberg, Deutschland (EU). Die Node übermittelt die Parameter und Dokumente der konfigurierten Operation an den RAG-Endpunkt. n8n verwaltet die eigenen Credentials und die Workflow-Ausführungshistorie. Die Integration nutzt MCP Streamable HTTP, JSON- oder SSE-Antworten, ausgehandelte Sessions und einen Timeout pro Request. Der konfigurierte Schlüssel wird in zurückgegebenen Ergebnissen und Fehlern maskiert.

## Entwicklung

```sh
npm ci --ignore-scripts
npm run typecheck
npm run lint
npm test
npm pack
```

Die Entwicklungsabhängigkeit n8n-workflow enthält eine native Expression-Runtime, die diese Node nicht nutzt. Der Installationsbefehl überspringt deren Build-Skripte. Die Tests laufen mit Node-Test-Runner und lokalen HTTP-Mocks. Das bisherige n8n-nodes-base-Lintprofil prüft die self-hosted Node. Getestet auf Node 20 und 22.

## Lizenz

MIT. [StudioMeyer](https://studiomeyer.io)
