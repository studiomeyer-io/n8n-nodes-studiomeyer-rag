import type { IDataObject } from 'n8n-workflow';

export const DEFAULT_URL = 'https://rag.studiomeyer.io/mcp';
export const USER_AGENT = 'StudioMeyer-n8n-RAG/0.1.0';
const MAX_BYTES = 16 * 1024 * 1024;
const PROTOCOL_VERSION = '2025-03-26';

type RpcMessage = Record<string, unknown>;
export type Credentials = { apiKey: string; baseUrl: string; requestTimeoutMs: number };

export function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function redact(value: unknown, key: string): unknown {
	if (!key) return value;
	if (typeof value === 'string') return value.split(key).join('[redacted]');
	if (Array.isArray(value)) return value.map((entry) => redact(entry, key));
	if (isObject(value)) {
		return Object.fromEntries(Object.entries(value).map(([name, entry]) => [
			name.split(key).join('[redacted]'), redact(entry, key),
		]));
	}
	return value;
}

export function readCredentials(data: Record<string, unknown>): Credentials {
	const key = data.apiKey;
	if (typeof key !== 'string' || !/^[!-~]+$/.test(key)) {
		throw new Error('A valid StudioMeyer RAG API key is required.');
	}
	const baseUrl = data.baseUrl ?? DEFAULT_URL;
	try {
		if (typeof baseUrl !== 'string' || /[^!-~]/.test(baseUrl)) throw new Error();
		const url = new URL(baseUrl);
		const loopback = ['localhost', '127.0.0.1'].includes(url.hostname);
		if ((!loopback || url.protocol !== 'http:') && url.protocol !== 'https:') throw new Error();
		if (url.username || url.password || url.search || url.hash || url.port === '0') throw new Error();
	} catch {
		throw new Error('Invalid MCP URL. Use HTTPS, or HTTP to localhost/127.0.0.1 for testing.');
	}
	const requestTimeoutMs = data.requestTimeoutMs ?? 30000;
	if (typeof requestTimeoutMs !== 'number' || !Number.isInteger(requestTimeoutMs) ||
		requestTimeoutMs < 1 || requestTimeoutMs > 300000) {
		throw new Error('Invalid request timeout.');
	}
	return { apiKey: key, baseUrl: baseUrl as string, requestTimeoutMs };
}

function parseMessage(text: string): RpcMessage {
	try {
		const value: unknown = JSON.parse(text);
		if (isObject(value) && value.jsonrpc === '2.0') return value;
	} catch {
		// The response may contain sensitive text. Return a fixed error.
	}
	throw new Error('Invalid JSON-RPC response from StudioMeyer RAG.');
}

async function* messages(response: Response): AsyncGenerator<RpcMessage> {
	const mediaType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
	if (mediaType !== 'application/json' && mediaType !== 'text/event-stream') {
		throw new Error('Unexpected MCP response content type.');
	}
	if (!response.body) throw new Error('Empty MCP response.');
	const reader = response.body.getReader();
	const decoder = new TextDecoder('utf-8', { fatal: true });
	let bytes = 0;
	let buffer = '';
	let data: string[] = [];
	try {
		while (true) {
			const { value, done } = await reader.read();
			bytes += value?.byteLength ?? 0;
			if (bytes > MAX_BYTES) throw new Error('MCP response exceeded the size limit.');
			buffer += decoder.decode(value, { stream: !done });
			if (mediaType === 'application/json') {
				if (done) yield parseMessage(buffer);
			} else {
				// Accept CRLF, LF and CR, keeping an incomplete CRLF across chunks.
				while (true) {
					const match = /\r\n|\r|\n/.exec(buffer);
					if (!match || (!done && match[0] === '\r' && match.index === buffer.length - 1)) break;
					const line = buffer.slice(0, match.index);
					buffer = buffer.slice(match.index + match[0].length);
					if (line === '') {
						if (data.some(Boolean)) yield parseMessage(data.join('\n'));
						data = [];
					} else if (line === 'data' || line.startsWith('data:')) {
						data.push(line.slice(5).replace(/^ /, ''));
					}
				}
				if (done) {
					if (buffer.startsWith('data:')) data.push(buffer.slice(5).replace(/^ /, ''));
					if (data.some(Boolean)) yield parseMessage(data.join('\n'));
				}
			}
			if (done) return;
		}
	} finally {
		await reader.cancel().catch(() => undefined);
		reader.releaseLock();
	}
}

function httpError(status: number): Error {
	const details: Record<number, string> = {
		401: 'Invalid or missing API key.',
		403: 'Access denied. Check API key permissions.',
		429: 'Rate limit reached. Retry later.',
	};
	return new Error(`HTTP ${status}: ${details[status] ??
		(status >= 500 ? 'StudioMeyer RAG is temporarily unavailable.' : 'Unexpected MCP response.')}`);
}

export class McpClient {
	private sessionId?: string;
	private protocolVersion?: string;
	private nextId = 1;

	constructor(private readonly credentials: Credentials) {}

	private async post(method: string, params: IDataObject, notification = false): Promise<unknown> {
		const { apiKey, baseUrl, requestTimeoutMs } = this.credentials;
		const id = this.nextId++;
		const headers: Record<string, string> = {
			Authorization: `Bearer ${apiKey}`,
			Accept: 'application/json, text/event-stream',
			'Content-Type': 'application/json',
			'User-Agent': USER_AGENT,
		};
		if (this.sessionId) headers['Mcp-Session-Id'] = this.sessionId;
		if (this.protocolVersion) headers['MCP-Protocol-Version'] = this.protocolVersion;
		const signal = AbortSignal.timeout(requestTimeoutMs);
		let response: Response;
		try {
			response = await fetch(baseUrl, {
				method: 'POST', headers, signal, redirect: 'manual',
				body: JSON.stringify({ jsonrpc: '2.0', ...(notification ? {} : { id }), method, params }),
			});
		} catch {
			throw new Error('Network error or timeout contacting StudioMeyer RAG.');
		}
		try {
			if (!response.ok) throw httpError(response.status);
			if (notification) return undefined;
			if (response.status === 202) throw new Error('HTTP 202 contained no JSON-RPC response.');
			for await (const message of messages(response)) {
				if (message.id !== id || (!('result' in message) && !('error' in message))) continue;
				if ('error' in message) {
					const error = message.error;
					const detail = isObject(error) && typeof error.message === 'string' ? error.message : 'Unknown error';
					throw new Error('MCP error: ' + redact(detail, apiKey));
				}
				if (method === 'initialize') {
					const session = response.headers.get('Mcp-Session-Id');
					const result = message.result;
					const version = response.headers.get('MCP-Protocol-Version') ??
						(isObject(result) ? result.protocolVersion : undefined);
					if (typeof version !== 'string' || !/^[!-~]+$/.test(version) ||
						(session !== null && !/^[!-~]+$/.test(session))) {
						throw new Error('Invalid MCP session or protocol version.');
					}
					this.sessionId = session ?? undefined;
					this.protocolVersion = version;
				}
				return message.result;
			}
			throw new Error('MCP response did not contain the matching JSON-RPC ID.');
		} catch (error) {
			if (signal.aborted) throw new Error('Network error or timeout contacting StudioMeyer RAG.');
			// Native stream/decoder errors are not exposed because they may include remote data.
			if (error instanceof TypeError || !(error instanceof Error)) {
				throw new Error('Invalid or interrupted MCP response.');
			}
			throw error;
		} finally {
			await response.body?.cancel().catch(() => undefined);
		}
	}

	async initialize(): Promise<void> {
		this.sessionId = undefined;
		this.protocolVersion = undefined;
		await this.post('initialize', {
			protocolVersion: PROTOCOL_VERSION,
			capabilities: {},
			clientInfo: { name: 'StudioMeyer RAG n8n', version: '0.1.0' },
		});
		await this.post('notifications/initialized', {}, true);
	}

	async callTool(name: string, args: IDataObject): Promise<IDataObject> {
		const value = await this.post('tools/call', { name, arguments: args });
		if (!isObject(value)) throw new Error('Invalid MCP tool result.');
		if (value.isError === true) {
			throw new Error('RAG tool failed: ' + JSON.stringify(redact(value.content ?? value, this.credentials.apiKey)));
		}
		// Structured content is the canonical result when present. For text-only
		// servers, decode JSON text while preserving other MCP content blocks.
		if (isObject(value.structuredContent)) return redact(value.structuredContent, this.credentials.apiKey) as IDataObject;
		if (Array.isArray(value.content) && value.content.length === 1) {
			const block: unknown = value.content[0];
			if (isObject(block) && block.type === 'text' && typeof block.text === 'string') {
				try {
					const decoded: unknown = JSON.parse(block.text);
					if (isObject(decoded)) return redact(decoded, this.credentials.apiKey) as IDataObject;
					if (Array.isArray(decoded)) return { results: redact(decoded, this.credentials.apiKey) } as IDataObject;
				} catch {
					// Plain text is valid MCP output.
				}
			}
		}
		return redact(value, this.credentials.apiKey) as IDataObject;
	}
}
