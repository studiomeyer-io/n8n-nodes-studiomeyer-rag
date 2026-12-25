# StudioMeyer RAG for n8n

English | [Deutsch](https://github.com/studiomeyer-io/n8n-nodes-studiomeyer-rag/blob/main/README.de.md)

![StudioMeyer](nodes/StudioMeyerRag/studiomeyer.svg)

Search your document knowledge base, retrieve sources, and save or revise reports directly in n8n workflows and AI agents. The node connects to [StudioMeyer RAG](https://studiomeyer.io/en/services/rag) using MCP over HTTPS.

## Installation

Requires Node.js 20.15 or later and a self-hosted n8n instance supporting community nodes.

When the package is published on npm, open **Settings > Community Nodes > Install**, enter `n8n-nodes-studiomeyer-rag`, acknowledge the community-node notice and install it. Search for **StudioMeyer RAG** in the node picker.

Version 0.1.0 is also available as a tarball in the [GitHub release](https://github.com/studiomeyer-io/n8n-nodes-studiomeyer-rag/releases/tag/v0.1.0). On a self-hosted instance, copy the tarball to the n8n host, then install it in the community nodes directory:

```sh
cd ~/.n8n/nodes
npm install /path/to/n8n-nodes-studiomeyer-rag-0.1.0.tgz
```

Restart n8n after manual installation. For Docker, use the directory on the persistent n8n volume.

**n8n Cloud:** This package is designed for self-hosted use. The current [n8n verification rule for MCP clients](https://github.com/n8n-io/n8n/blob/master/packages/%40n8n/eslint-plugin-community-nodes/docs/rules/no-mcp-protocol-client.md) requires community nodes to use REST APIs, so a native MCP client is currently ineligible for verification. The built-in MCP Client node is available for direct MCP connections. The package has zero runtime dependencies. Published verified nodes also require provenance under the [verification guidelines](https://docs.n8n.io/integrations/creating-nodes/build/reference/verification-guidelines/).

## Credentials

Create a RAG API key in your StudioMeyer account and add a **StudioMeyer RAG API** credential in n8n.

| Field | Value |
| --- | --- |
| API Key | Your RAG key, e.g. `rags_<YOUR_API_KEY>` |
| Server URL | `https://rag.studiomeyer.io/mcp` |
| Request Timeout (ms) | 30000 |

The connection test performs authenticated MCP initialization. Custom endpoints must use HTTPS. HTTP is accepted for localhost and 127.0.0.1 during development. Redirects are rejected. Keep keys in n8n credentials.

## Operations

| Operation | Inputs |
| --- | --- |
| Search | Query; optionally collection, project, entity, language, limit (1–20), search mode, history, archived sources, memory and date filters |
| Fetch | Passage ID or Document ID; optionally revision ID, start offset, max characters, image |
| List Documents | Optional limit (1–100), cursor, collection, project, processing status, source status and dates |
| Outline | Document ID; optionally revision ID |
| Grep | Literal text; optionally limit (1–20), collection, project, archived sources |
| Save Report | Title, content; optionally collection, project, language, metadata, source reference, idempotency key |
| Revise Report | Document ID, expected revision, expected state version, content, reason; optionally metadata, idempotency key |
| Status | Optional document, job or operation ID; leave all empty for instance health |

Configure optional parameters under **Additional Fields**. If an idempotency key is omitted for Save Report or Revise Report, the node generates a UUID for that call. Provide a stable key when repeating a write after a timeout or retrying a workflow. For revisions, obtain the current revision and state version with Status.

Each input item produces a linked JSON item. Structured MCP results are returned directly, JSON text results are decoded, and other MCP content is retained as JSON. List responses retain their pagination cursor. Enable n8n's continue-on-fail setting to receive an error item and continue processing other items.

### Example workflow

1. Add a Manual Trigger and a **StudioMeyer RAG** node.
2. Select **Search** and enter a question about your documents.
3. Add a **Fetch** node and map a returned passage ID or document ID into Additional Fields.
4. Pass the retrieved content to the next workflow step.

### AI agent tool

Add an **AI Agent** and attach **StudioMeyer RAG** via its Tool connection. Choose a fixed operation for each attached tool, such as Search or Fetch. Let the model fill the relevant fields using n8n's AI parameter controls (or `$fromAI()` expressions). Attach separate tool instances for different operations. Use write operations only when the agent should be able to modify documents.

## Privacy and transport

StudioMeyer RAG is hosted at Hetzner in Nuremberg, Germany (EU). Only the parameters and documents required by a configured operation are sent to the RAG endpoint. n8n controls its own credential storage and workflow execution history. The integration uses MCP Streamable HTTP, JSON or SSE responses, negotiated sessions, and a per-request timeout. It masks the configured key from remote results and errors.

## Development

```sh
npm ci --ignore-scripts
npm run typecheck
npm run lint
npm test
npm pack
```

The development dependency n8n-workflow includes a native expression runtime which this node does not use; the install command skips native build scripts. Tests use Node's test runner and local HTTP mocks. The legacy n8n-nodes-base lint profile checks the self-hosted node. Tested on Node 20 and 22.

## License

MIT. [StudioMeyer](https://studiomeyer.io)
