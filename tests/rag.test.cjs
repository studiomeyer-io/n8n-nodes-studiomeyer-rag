const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { McpClient, readCredentials, USER_AGENT, DEFAULT_URL } = require('../dist/nodes/StudioMeyerRag/McpClient');
const { buildToolCall, operations, operationFields } = require('../dist/nodes/StudioMeyerRag/Operations');
const { StudioMeyerRagApi } = require('../dist/credentials/StudioMeyerRagApi.credentials');
const { StudioMeyerRag } = require('../dist/nodes/StudioMeyerRag/StudioMeyerRag.node');

const KEY = 'mock-credential-value';
const UUID = '12345678-1234-4234-8234-123456789abc';

async function server(t, handler) {
	const calls = [];
	const http = createServer(async (req, res) => {
		let body = '';
		for await (const chunk of req) body += chunk;
		const message = JSON.parse(body);
		calls.push({ message, headers: req.headers });
		handler(message, req, res);
	});
	http.listen(0, '127.0.0.1');
	await once(http, 'listening');
	t.after(() => { http.closeAllConnections(); http.close(); });
	return { calls, baseUrl: `http://127.0.0.1:${http.address().port}/mcp` };
}

function rpc(res, id, result, headers = {}) {
	res.writeHead(200, { 'content-type': 'application/json', ...headers });
	res.end(JSON.stringify({ jsonrpc: '2.0', id, result }));
}

function initialize(message, res) {
	if (message.method === 'initialize') {
		rpc(res, message.id, { protocolVersion: '2025-03-26', capabilities: {} }, { 'Mcp-Session-Id': 'mock-session' });
		return true;
	}
	if (message.method === 'notifications/initialized') {
		res.writeHead(202).end();
		return true;
	}
	return false;
}

function credentials(baseUrl, requestTimeoutMs = 3000) {
	return { apiKey: KEY, baseUrl, requestTimeoutMs };
}

function params(operation, values = {}, extra = {}) {
	return buildToolCall(operation, (name, fallback) =>
		name === 'additionalFields' ? extra : values[name] ?? fallback);
}

test('metadata, credential name, password field and AI tool configuration', () => {
	const node = new StudioMeyerRag();
	const credential = new StudioMeyerRagApi();
	assert.equal(node.description.name, 'studioMeyerRag');
	assert.equal(node.description.usableAsTool, true);
	assert.equal(node.description.credentials[0].name, credential.name);
	assert.equal(credential.name, 'studioMeyerRagApi');
	assert.equal(credential.properties.find((field) => field.name === 'apiKey').typeOptions.password, true);
	assert.equal(credential.properties.find((field) => field.name === 'baseUrl').default, DEFAULT_URL);
	assert.deepEqual(Object.keys(operations).sort(), ['fetch','grep','list_documents','outline','revise_report','save_report','search','status']);
	for (const { options } of operationFields.filter((field) => field.name === 'additionalFields')) {
		for (const field of options.filter((field) => field.type === 'options')) {
			assert.ok(field.options.some((option) => option.value === field.default));
		}
	}
});

const mappings = [
	['search', { query: 'hello' }, { limit: 20, collection: 'docs', project: 'demo', language: 'de', includeHistory: false, includeArchived: true, mode: 'lexical', trackUsage: 'false' }, { query: 'hello', limit: 20, collection: 'docs', project: 'demo', language: 'de', includeHistory: false, includeArchived: true, mode: 'lexical', trackUsage: false }],
	['fetch', {}, { passageId: 'p-123' }, { passageId: 'p-123' }],
	['fetch', {}, { documentId: UUID, revisionId: UUID, start: 0, maxChars: 100 }, { documentId: UUID, revisionId: UUID, start: 0, maxChars: 100 }],
	['list_documents', {}, { limit: 100, cursor: 'next', collection: 'docs', project: 'demo', status: 'ready', sourceStatus: 'active' }, { limit: 100, cursor: 'next', collection: 'docs', project: 'demo', status: 'ready', sourceStatus: 'active' }],
	['outline', { documentId: UUID }, { revisionId: UUID }, { documentId: UUID, revisionId: UUID }],
	['grep', { literal: 'exact' }, { limit: 1, includeArchived: false }, { literal: 'exact', limit: 1, includeArchived: false }],
	['save_report', { title: 'Report', content: '' }, { collection: 'research', project: 'demo', language: 'en', idempotencyKey: 'stable-key', metadata: '{"x":1}', derivedFrom: { documentId: UUID, revisionId: UUID } }, { title: 'Report', content: '', collection: 'research', project: 'demo', language: 'en', idempotencyKey: 'stable-key', metadata: { x: 1 }, derivedFrom: { documentId: UUID, revisionId: UUID } }],
	['revise_report', { documentId: UUID, expectedRevision: UUID, expectedStateVersion: 1, content: 'new', reason: 'edit' }, { idempotencyKey: 'stable-key' }, { documentId: UUID, expectedRevision: UUID, expectedStateVersion: 1, content: 'new', reason: 'edit', idempotencyKey: 'stable-key' }],
	['status', {}, { jobId: UUID, operationId: UUID, documentId: UUID }, { jobId: UUID, operationId: UUID, documentId: UUID }],
	['status', {}, {}, {}],
];

for (const [operation, values, fields, expected] of mappings) {
	test(`mapping: ${operation} ${Object.keys(fields).join(',')}`, () => {
		assert.deepEqual(params(operation, values, { ...fields, unexpectedParameter: 'ignored' }), expected);
	});
}

test('optional fields omitted, false and zero preserved, generated idempotency keys', () => {
	assert.deepEqual(params('search', { query: 'hello' }), { query: 'hello' });
	const first = params('save_report', { title: 'Report', content: 'content' }).idempotencyKey;
	const second = params('revise_report', { documentId: UUID, expectedRevision: UUID, expectedStateVersion: 1, content: 'new', reason: 'edit' }).idempotencyKey;
	assert.match(first, /^[0-9a-f-]{36}$/);
	assert.notEqual(first, second);
});

test('reject invalid operations, missing fields, bounds, options and JSON', () => {
	assert.throws(() => params('toString'), /Unsupported/);
	assert.throws(() => params('search'), /Query is required/);
	assert.throws(() => params('search', { query: 'x' }, { limit: 21 }), /range/);
	assert.throws(() => params('search', { query: 'x' }, { mode: 'other' }), /Invalid/);
	assert.throws(() => params('fetch'), /either/);
	assert.throws(() => params('fetch', {}, { documentId: UUID, passageId: 'passage' }), /either/);
	assert.throws(() => params('save_report', { title: 'x', content: '' }, { metadata: '[1]' }), /JSON object/);
	assert.throws(() => params('save_report', { title: 'x', content: '' }, { idempotencyKey: 'short' }), /8 to 200/);
});

test('credentials validate HTTPS and loopback HTTP, reject userinfo, redirects and malformed values', () => {
	assert.equal(readCredentials({ apiKey: KEY }).baseUrl, DEFAULT_URL);
	for (const url of ['https://example.com/mcp','http://localhost:2048/mcp','http://127.0.0.1:2048/mcp']) {
		assert.equal(readCredentials(credentials(url)).baseUrl, url);
	}
	for (const url of ['http://example.com/mcp','file:///etc/hosts','https://user:pass@example.com','https://example.com/?x=1','https://example.com/#fragment']) {
		assert.throws(() => readCredentials(credentials(url)), /Invalid MCP URL/);
	}
	assert.throws(() => readCredentials({ apiKey: '' }), /API key/);
	assert.throws(() => readCredentials({ apiKey: 'bad\nvalue' }), /API key/);
});

test('JSON initialization, notification, session and protocol headers, JSON tool result', async (t) => {
	const mock = await server(t, (message, req, res) => {
		if (initialize(message, res)) return;
		rpc(res, message.id, { content: [{ type: 'text', text: '{"hits":[{"title":"Test"}]}' }] });
	});
	const client = new McpClient(readCredentials(credentials(mock.baseUrl)));
	await client.initialize();
	const result = await client.callTool('search', { query: 'test' });
	assert.deepEqual(result, { hits: [{ title: 'Test' }] });
	assert.deepEqual(mock.calls.map(({ message }) => message.method), ['initialize','notifications/initialized','tools/call']);
	assert.equal(mock.calls[1].message.id, undefined);
	assert.equal(mock.calls[0].headers['mcp-session-id'], undefined);
	for (const call of mock.calls) {
		assert.equal(call.headers.authorization, 'Bearer ' + KEY);
		assert.equal(call.headers['user-agent'], USER_AGENT);
		assert.equal(call.headers.accept, 'application/json, text/event-stream');
	}
	for (const call of mock.calls.slice(1)) {
		assert.equal(call.headers['mcp-session-id'], 'mock-session');
		assert.equal(call.headers['mcp-protocol-version'], '2025-03-26');
	}
	assert.deepEqual(mock.calls[2].message.params, { name: 'search', arguments: { query: 'test' } });
});

test('SSE initialization, split CRLF multiline data, keepalive, progress and matching response', async (t) => {
	const mock = await server(t, (message, req, res) => {
		if (!('id' in message)) return res.writeHead(202).end();
		res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'Mcp-Session-Id': 'sse-session', 'MCP-Protocol-Version': '2025-06-18' });
		const result = message.method === 'initialize' ? { protocolVersion: '2025-06-18' } : { structuredContent: { result: 'ok' } };
		res.write(':keepalive\r');
		res.write('\n\r\ndata: {"jsonrpc":"2.0","method":"notifications/progress","params":{}}\r\n\r\n');
		res.write('event: message\r\ndata: {"jsonrpc":"2.0",\r\n');
		res.write(`data: "id":${message.id},"result":${JSON.stringify(result)}}\r\n\r\n`);
		// Leave the SSE stream open. The client must stop after the matching response.
	});
	const client = new McpClient(readCredentials(credentials(mock.baseUrl)));
	await client.initialize();
	assert.deepEqual(await client.callTool('status', {}), { result: 'ok' });
	assert.equal(mock.calls[2].headers['mcp-session-id'], 'sse-session');
	assert.equal(mock.calls[2].headers['mcp-protocol-version'], '2025-06-18');
});

for (const status of [401, 403, 429, 500, 503]) {
	test(`HTTP ${status} is safe and credential test fails`, async (t) => {
		const mock = await server(t, (message, req, res) => res.writeHead(status).end(KEY));
		const result = await new StudioMeyerRagApi().test({ data: credentials(mock.baseUrl) });
		assert.equal(result.status, 'Error');
		assert.match(result.message, new RegExp('HTTP ' + status));
		assert.ok(!JSON.stringify(result).includes(KEY));
		assert.equal(mock.calls.length, 1);
	});
}

test('credential test performs authenticated initialize and initialized notification', async (t) => {
	const mock = await server(t, (message, req, res) => initialize(message, res));
	const result = await new StudioMeyerRagApi().test({ data: credentials(mock.baseUrl) });
	assert.equal(result.status, 'OK');
	assert.equal(mock.calls.length, 2);
});

test('timeout before response and during SSE', async (t) => {
	const mock = await server(t, (message, req, res) => {
		if (message.method === 'initialize') {
			res.writeHead(200, { 'content-type': 'text/event-stream' });
			res.write(':waiting\n\n');
		}
	});
	const client = new McpClient(readCredentials(credentials(mock.baseUrl, 120)));
	await assert.rejects(client.initialize(), /timeout/);
	const silent = await server(t, () => {});
	const client2 = new McpClient(readCredentials(credentials(silent.baseUrl, 120)));
	await assert.rejects(client2.initialize(), /timeout/);
});

test('redirect does not forward the key', async (t) => {
	const target = await server(t, (message, req, res) => res.end());
	const source = await server(t, (message, req, res) => res.writeHead(302, { location: target.baseUrl }).end());
	await assert.rejects(new McpClient(readCredentials(credentials(source.baseUrl))).initialize(), /HTTP 302/);
	assert.equal(target.calls.length, 0);
});

test('reject malformed or unmatched response and JSON-RPC errors; mask remote key', async (t) => {
	let mode = 'bad-json';
	const mock = await server(t, (message, req, res) => {
		if (mode === 'bad-json') return res.writeHead(200, { 'content-type': 'application/json' }).end(KEY);
		if (mode === 'rpc-error') return res.writeHead(200, { 'content-type': 'application/json' })
			.end(JSON.stringify({ jsonrpc: '2.0', id: message.id, error: { code: -32000, message: KEY } }));
		rpc(res, 'unrelated', {});
	});
	const client = new McpClient(readCredentials(credentials(mock.baseUrl)));
	await assert.rejects(client.initialize(), /Invalid JSON-RPC/);
	mode = 'rpc-error';
	await assert.rejects(client.initialize(), (error) => error.message.includes('[redacted]') && !error.message.includes(KEY));
	mode = 'unmatched';
	await assert.rejects(client.initialize(), /matching JSON-RPC ID/);
});

test('mask keys recursively in success and tool errors', async (t) => {
	let isError = false;
	const mock = await server(t, (message, req, res) => {
		if (initialize(message, res)) return;
		rpc(res, message.id, { isError, structuredContent: { [KEY]: [KEY] }, content: [{ type: 'text', text: KEY }] });
	});
	const client = new McpClient(readCredentials(credentials(mock.baseUrl)));
	await client.initialize();
	assert.deepEqual(await client.callTool('status', {}), { '[redacted]': ['[redacted]'] });
	isError = true;
	await assert.rejects(client.callTool('status', {}), (error) => error.message.includes('[redacted]') && !error.message.includes(KEY));
});

function context(url, inputs, continueOnFail = false) {
	return {
		getInputData: () => inputs.map(() => ({ json: {} })),
		getCredentials: async () => credentials(url),
		getNodeParameter: (name, index, fallback) => inputs[index][name] ?? fallback,
		continueOnFail: () => continueOnFail,
		getNode: () => ({ name: 'StudioMeyer RAG', type: 'studioMeyerRag', typeVersion: 1, position: [0,0], parameters: {} }),
	};
}

test('execute maps every operation through MCP, preserves item linkage and one session', async (t) => {
	const mock = await server(t, (message, req, res) => {
		if (initialize(message, res)) return;
		rpc(res, message.id, { structuredContent: message.params.arguments });
	});
	const inputs = mappings.map(([operation, values, extra]) => ({ operation, ...values, additionalFields: extra }));
	const [results] = await new StudioMeyerRag().execute.call(context(mock.baseUrl, inputs));
	assert.equal(results.length, mappings.length);
	for (const [index, result] of results.entries()) {
		assert.deepEqual(result.json, mappings[index][3]);
		assert.deepEqual(result.pairedItem, { item: index });
		assert.equal(mock.calls[index + 2].message.params.name, mappings[index][0]);
	}
	assert.equal(mock.calls.filter(({ message }) => message.method === 'initialize').length, 1);
});

test('execute continueOnFail masks a failed item and continues; otherwise reports item error', async (t) => {
	const mock = await server(t, (message, req, res) => {
		if (initialize(message, res)) return;
		if (message.params.arguments.query === 'fail') return res.writeHead(503).end(KEY);
		rpc(res, message.id, { structuredContent: { ok: true } });
	});
	const inputs = [{ operation: 'search', query: 'fail' }, { operation: 'search', query: 'success' }];
	const [results] = await new StudioMeyerRag().execute.call(context(mock.baseUrl, inputs, true));
	assert.match(results[0].json.error, /HTTP 503/);
	assert.deepEqual(results[1], { json: { ok: true }, pairedItem: { item: 1 } });
	assert.ok(!JSON.stringify(results).includes(KEY));
	await assert.rejects(new StudioMeyerRag().execute.call(context(mock.baseUrl, inputs)), /HTTP 503/);
});

test('protocol errors: empty 202 request, unexpected content type, invalid initialize version', async (t) => {
	let mode = 'accepted';
	const mock = await server(t, (message, req, res) => {
		if (mode === 'accepted') return res.writeHead(202).end();
		if (mode === 'content') return res.writeHead(200, { 'content-type': 'text/plain' }).end(KEY);
		rpc(res, message.id, { protocolVersion: '' });
	});
	const client = new McpClient(readCredentials(credentials(mock.baseUrl)));
	await assert.rejects(client.initialize(), /HTTP 202/);
	mode = 'content';
	await assert.rejects(client.initialize(), /content type/);
	mode = 'version';
	await assert.rejects(client.initialize(), /session or protocol version/);
});

test('stateless JSON result preserves image blocks and arrays', async (t) => {
	let result = { content: [{ type: 'text', text: 'caption' }, { type: 'image', data: 'image-data', mimeType: 'image/jpeg' }] };
	const mock = await server(t, (message, req, res) => {
		if (message.method === 'initialize') return rpc(res, message.id, { protocolVersion: '2025-03-26' });
		if (message.method === 'notifications/initialized') return res.writeHead(202).end();
		rpc(res, message.id, result);
	});
	const client = new McpClient(readCredentials(credentials(mock.baseUrl)));
	await client.initialize();
	assert.deepEqual(await client.callTool('fetch', { passageId: 'p' }), result);
	assert.equal(mock.calls[2].headers['mcp-session-id'], undefined);
	result = { content: [{ type: 'text', text: '[{"title":"test"}]' }] };
	assert.deepEqual(await client.callTool('search', { query: 'demo' }), { results: [{ title: 'test' }] });
});
