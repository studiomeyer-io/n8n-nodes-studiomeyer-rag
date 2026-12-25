import type { ICredentialTestFunction, ICredentialType, INodeProperties } from 'n8n-workflow';
import { DEFAULT_URL, McpClient, readCredentials, redact } from '../nodes/StudioMeyerRag/McpClient';

export const testCredential: ICredentialTestFunction = async function (credential) {
	const data = credential.data ?? {};
	const key = typeof data.apiKey === 'string' ? data.apiKey : '';
	try {
		const client = new McpClient(readCredentials(data));
		await client.initialize();
		return { status: 'OK', message: 'Connected to StudioMeyer RAG.' };
	} catch (error) {
		const message = error instanceof Error ? error.message : 'MCP connection failed.';
		return { status: 'Error', message: String(redact(message, key)) };
	}
};

export class StudioMeyerRagApi implements ICredentialType {
	name = 'studioMeyerRagApi';

	displayName = 'StudioMeyer RAG API';

	// The current n8n ICredentialType interface uses documentationUrl.
	// eslint-disable-next-line n8n-nodes-base/cred-class-field-documentation-url-miscased
	documentationUrl = 'https://studiomeyer.io/en/services/rag';

	icon = 'file:studiomeyer.svg' as const;

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description: 'StudioMeyer RAG API key from your account',
		},
		{
			displayName: 'Server URL',
			name: 'baseUrl',
			type: 'string',
			default: DEFAULT_URL,
			required: true,
			description: 'Full HTTPS MCP endpoint. HTTP is accepted only for localhost or 127.0.0.1.',
		},
		{
			displayName: 'Request Timeout (ms)',
			name: 'requestTimeoutMs',
			type: 'number',
			typeOptions: { minValue: 1000, maxValue: 300000 },
			default: 30000,
			description: 'Maximum time for each HTTP request in milliseconds',
		},
	];

	test = testCredential;
}
