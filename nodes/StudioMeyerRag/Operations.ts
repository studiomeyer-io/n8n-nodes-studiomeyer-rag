import { randomUUID } from 'node:crypto';
import type { IDataObject, INodeProperties, INodePropertyOptions } from 'n8n-workflow';

type Field = {
	name: string;
	displayName: string;
	description: string;
	type: 'string' | 'number' | 'boolean' | 'options' | 'json';
	default: string | number | boolean;
	min?: number;
	max?: number;
	options?: INodePropertyOptions[];
	multiline?: boolean;
};

const string = (name: string, displayName: string, description: string, multiline = false): Field =>
	({ name, displayName, description, type: 'string', default: '', multiline });
const integer = (name: string, displayName: string, description: string, min: number, max: number, value = min): Field =>
	({ name, displayName, description, type: 'number', default: value, min, max });
const boolean = (name: string, displayName: string, description: string): Field =>
	({ name, displayName, description, type: 'boolean', default: false });
const options = (name: string, displayName: string, description: string, values: string[]): Field => {
	const defaultValue = values[0];
	return { displayName, name, description, type: 'options', default: defaultValue,
		options: values.map((value) => ({ name: value.charAt(0).toUpperCase() + value.slice(1), value })) };
};
const json = (name: string, displayName: string, description: string): Field =>
	({ name, displayName, description, type: 'json', default: '{}' });

const collection = string('collection', 'Collection', 'Restrict results to or store in this collection');
const project = string('project', 'Project', 'Restrict results to or store in this project');
const language = options('language', 'Language', 'Document language', ['de', 'en', 'es', 'unknown']);
const documentId = string('documentId', 'Document ID', 'Document UUID');
const revisionId = string('revisionId', 'Revision ID', 'Revision UUID');
const archived = boolean('includeArchived', 'Include Archived', 'Whether to include archived sources');
const trackUsage: Field = { displayName: 'Track Usage', name: 'trackUsage',
	description: 'Disable recording of usage for this request', type: 'options', default: 'false',
	options: [{ name: 'Disabled', value: 'false' }] };
const idempotencyKey = string('idempotencyKey', 'Idempotency Key',
	'Stable key (8 to 200 characters) for safe repeat submissions. Leave empty to generate a UUID for this call');
const metadata = json('metadata', 'Metadata', 'Additional metadata as a JSON object');
const content = string('content', 'Content', 'Report content', true);
const date = (name: string, label: string) => string(name, label, 'UTC timestamp in ISO 8601 format');

interface Operation {
	label: string;
	description: string;
	action: string;
	required: Field[];
	optional: Field[];
}

export const operations: Record<string, Operation> = {
	fetch: {
		label: 'Fetch', description: 'Retrieve a document or passage', action: 'Fetch content',
		required: [],
		optional: [documentId, string('passageId', 'Passage ID', 'Passage identifier'), revisionId,
			integer('start', 'Start', 'Character offset', 0, Number.MAX_SAFE_INTEGER),
			integer('maxChars', 'Max Characters', 'Maximum character count', 1, 64000, 12000),
			boolean('includeImage', 'Include Image', 'Whether to include image data'), trackUsage],
	},
	grep: {
		label: 'Grep', description: 'Find exact literal matches in documents', action: 'Find literal matches',
		required: [string('literal', 'Literal', 'Exact text to find')],
		optional: [collection, archived, integer('limit', 'Limit', 'Maximum matches', 1, 20, 10), project, trackUsage],
	},
	list_documents: {
		label: 'List Documents', description: 'List documents with pagination', action: 'List documents',
		required: [],
		optional: [collection, string('cursor', 'Cursor', 'Cursor from a previous page'),
			integer('limit', 'Limit', 'Maximum documents', 1, 100, 20), project,
			date('since', 'Since'), options('sourceStatus', 'Source Status', 'Source lifecycle state',
				['active', 'archived', 'candidate', 'deprecated', 'draft', 'historical', 'superseded', 'unknown']),
			string('status', 'Status', 'Document processing status'), trackUsage, date('until', 'Until')],
	},
	outline: {
		label: 'Outline', description: 'Retrieve document structure', action: 'Get document outline',
		required: [documentId], optional: [revisionId],
	},
	revise_report: {
		label: 'Revise Report', description: 'Create a new revision with optimistic concurrency checks', action: 'Revise a report',
		required: [documentId, string('expectedRevision', 'Expected Revision', 'Current revision UUID'),
			integer('expectedStateVersion', 'Expected State Version', 'Current state version', 1, Number.MAX_SAFE_INTEGER),
			content, string('reason', 'Reason', 'Reason for this revision')],
		optional: [idempotencyKey, metadata],
	},
	save_report: {
		label: 'Save Report', description: 'Save a new report', action: 'Save a report',
		required: [string('title', 'Title', 'Report title'), content],
		optional: [collection, json('derivedFrom', 'Derived From', 'Source reference as a JSON object with documentId and revisionId'),
			idempotencyKey, language, metadata, project],
	},
	search: {
		label: 'Search', description: 'Search document content', action: 'Search documents',
		required: [string('query', 'Query', 'Search query')],
		optional: [collection, boolean('compact', 'Compact', 'Whether to request compact results'),
			options('embeddingProvider', 'Embedding Provider', 'Embedding provider', ['auto', 'fallback', 'primary']),
			string('entity', 'Entity', 'Entity name'), archived,
			boolean('includeHistory', 'Include History', 'Whether to include historical revisions'),
			boolean('includeMemory', 'Include Memory', 'Whether to include related memory'),
			date('ingestedSince', 'Ingested Since'), date('ingestedUntil', 'Ingested Until'), language,
			integer('limit', 'Limit', 'Maximum results', 1, 20, 10),
			integer('memoryTimeoutMs', 'Memory Timeout (ms)', 'Timeout for related memory search', 100, 5000, 4000),
			options('mode', 'Mode', 'Search mode', ['hybrid', 'lexical']), project,
			boolean('rerank', 'Rerank', 'Whether to rerank results'), date('since', 'Since'), trackUsage,
			date('until', 'Until'), boolean('verbose', 'Verbose', 'Whether to request verbose results')],
	},
	status: {
		label: 'Status', description: 'Check a document, job, operation or instance health', action: 'Get status',
		required: [], optional: [documentId, string('jobId', 'Job ID', 'Job UUID'),
			string('operationId', 'Operation ID', 'Operation UUID')],
	},
};

function fieldProperty(field: Field): INodeProperties {
	return {
		displayName: field.displayName, name: field.name, description: field.description,
		type: field.type, default: field.default,
		...(field.options ? { options: field.options } : {}),
		...(field.type === 'number' ? { typeOptions: { minValue: field.min, maxValue: field.max, numberPrecision: 0 } } : {}),
		...(field.multiline ? { typeOptions: { rows: 5 } } : {}),
	};
}

export const operationFields: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		options: Object.entries(operations).map(([value, operation]) => ({
			name: operation.label, value, description: operation.description, action: operation.action,
		})),
		default: 'search',
	},
	...Object.entries(operations).flatMap(([operation, definition]): INodeProperties[] => [
		...definition.required.map((field) => ({
			...fieldProperty(field), required: true,
			displayOptions: { show: { operation: [operation] } },
		})),
		{
			displayName: 'Additional Fields', name: 'additionalFields', type: 'collection',
			placeholder: 'Add Field', default: {},
			displayOptions: { show: { operation: [operation] } },
			options: definition.optional.map(fieldProperty),
		},
	]),
];

function convert(field: Field, value: unknown): IDataObject[string] {
	if (field.name === 'trackUsage') {
		if (value === 'false' || value === false) return false;
		throw new Error('Track Usage can only be disabled.');
	}
	if (field.type === 'json') {
		try {
			const parsed: unknown = typeof value === 'string' ? JSON.parse(value) : value;
			if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as IDataObject;
		} catch {
			// Do not echo input data in the error.
		}
		throw new Error(field.displayName + ' must be a JSON object.');
	}
	if (field.type === 'number') {
		if (typeof value !== 'number' || !Number.isInteger(value) ||
			value < (field.min ?? 0) || value > (field.max ?? Number.MAX_SAFE_INTEGER)) {
			throw new Error(field.displayName + ' is outside the allowed integer range.');
		}
		return value;
	}
	if (field.type === 'boolean' && typeof value === 'boolean') return value;
	if (field.type === 'string' && typeof value === 'string') return value;
	if (field.type === 'options' && field.options?.some((option) => option.value === value)) return value as string;
	throw new Error('Invalid value for ' + field.displayName + '.');
}

export function buildToolCall(operation: string, getParam: (name: string, fallback?: unknown) => unknown): IDataObject {
	if (!Object.hasOwn(operations, operation)) throw new Error('Unsupported RAG operation.');
	const definition = operations[operation];
	const args: IDataObject = {};
	for (const field of definition.required) {
		const value = getParam(field.name);
		if (value === undefined || value === null || (value === '' && field.name !== 'content')) {
			throw new Error(field.displayName + ' is required.');
		}
		args[field.name] = convert(field, value);
	}
	const extra = getParam('additionalFields', {}) as Record<string, unknown> | undefined;
	for (const field of definition.optional) {
		const value = extra?.[field.name];
		if (value !== undefined && value !== null && value !== '') {
			args[field.name] = convert(field, value);
		}
	}
	if (operation === 'fetch' && Boolean(args.documentId) === Boolean(args.passageId)) {
		throw new Error('Provide either Document ID or Passage ID.');
	}
	if (operation === 'save_report' || operation === 'revise_report') {
		args.idempotencyKey ??= randomUUID();
		if (typeof args.idempotencyKey !== 'string' || args.idempotencyKey.length < 8 || args.idempotencyKey.length > 200) {
			throw new Error('Idempotency Key must contain 8 to 200 characters.');
		}
	}
	return args;
}
