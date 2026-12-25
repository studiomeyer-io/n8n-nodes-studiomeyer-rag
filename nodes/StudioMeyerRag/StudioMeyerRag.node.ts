import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import type { IExecuteFunctions, INodeExecutionData, INodeType, INodeTypeDescription } from 'n8n-workflow';
import { testCredential } from '../../credentials/StudioMeyerRagApi.credentials';
import { McpClient, readCredentials, redact } from './McpClient';
import { buildToolCall, operationFields } from './Operations';

export class StudioMeyerRag implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'StudioMeyer RAG',
		name: 'studioMeyerRag',
		icon: 'file:studiomeyer.svg',
		group: ['transform'],
		version: 1,
		subtitle: '={{ $parameter["operation"] }}',
		description: 'Search, retrieve and manage documents in StudioMeyer RAG',
		defaults: { name: 'StudioMeyer RAG' },
		// Use the typed connection constants from the current n8n API.
		// eslint-disable-next-line n8n-nodes-base/node-class-description-inputs-wrong-regular-node
		inputs: [NodeConnectionTypes.Main],
		// eslint-disable-next-line n8n-nodes-base/node-class-description-outputs-wrong
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [{ name: 'studioMeyerRagApi', required: true, testedBy: 'testRagCredential' }],
		properties: operationFields,
	};

	methods = {
		credentialTest: { testRagCredential: testCredential },
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const data = await this.getCredentials('studioMeyerRagApi');
		const key = typeof data.apiKey === 'string' ? data.apiKey : '';
		let client: McpClient | undefined;
		const results: INodeExecutionData[] = [];
		for (let i = 0; i < items.length; i++) {
			try {
				const operation = this.getNodeParameter('operation', i) as string;
				const args = buildToolCall(operation, (name, fallback) => this.getNodeParameter(name, i, fallback));
				if (!client) {
					const connection = new McpClient(readCredentials(data));
					await connection.initialize();
					client = connection;
				}
				const json = await client.callTool(operation, args);
				results.push({ json, pairedItem: { item: i } });
			} catch (error) {
				const message = String(redact(error instanceof Error ? error.message : 'RAG request failed.', key));
				if (this.continueOnFail()) {
					results.push({ json: { error: message }, pairedItem: { item: i } });
					continue;
				}
				throw new NodeOperationError(this.getNode(), message, { itemIndex: i });
			}
		}
		return [results];
	}
}
