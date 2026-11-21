import type {
	IDataObject,
	IHookFunctions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import { send21Request } from './api';
import { WEBHOOK_EVENTS } from './constants';
import { headerValue, verifySignatureV2 } from './signature';

type WebhookStaticData = IDataObject & {
	webhookId?: string;
	webhookSecret?: string;
	webhookUrl?: string;
};

function staticData(ctx: IHookFunctions): WebhookStaticData {
	return ctx.getWorkflowStaticData('node') as WebhookStaticData;
}

export class Send21Trigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'send21 Trigger',
		name: 'send21Trigger',
		icon: { light: 'file:send21.svg', dark: 'file:send21.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["events"].join(", ")}}',
		description:
			'Receive signed send21 webhook deliveries (X-Send21-Signature-V2). Use this to react when a payment is confirmed.',
		defaults: { name: 'send21 Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'send21Api', required: true }],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'send21',
			},
		],
		properties: [
			{
				displayName: 'Events',
				name: 'events',
				type: 'multiOptions',
				options: [...WEBHOOK_EVENTS],
				default: [
					'draft.confirmed',
					'draft.amount_mismatch',
					'payment_request.expired',
					'draft.expired',
				],
				required: true,
				description: 'Events to register with send21. The trigger verifies X-Send21-Signature-V2 (timestamp + delivery ID + raw body, 5-minute window) and answers 401 when the header is missing or wrong. Endpoints must be public HTTPS. Prefer draft.confirmed over polling.',
			},
		],
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const data = staticData(this);
				const url = this.getNodeWebhookUrl('default');
				if (!data.webhookId || !data.webhookSecret) {
					await deleteMatching.call(this, data, url);
					return false;
				}

				try {
					const listed = (await send21Request.call(this, 'GET', '/webhooks')) as unknown;
					const rows = Array.isArray(listed) ? (listed as IDataObject[]) : [];
					const found = rows.find((row) => row.id === data.webhookId && row.url === url);
					if (found) return true;
				} catch (error) {
					throw new NodeApiError(this.getNode(), error);
				}

				data.webhookId = undefined;
				data.webhookSecret = undefined;
				data.webhookUrl = undefined;
				return false;
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const url = this.getNodeWebhookUrl('default');
				if (!url || !url.startsWith('https://')) {
					throw new NodeOperationError(
						this.getNode(),
						'send21 only accepts public HTTPS webhook URLs. Use a public n8n host or a tunnel, then activate the workflow again.',
					);
				}

				const events = this.getNodeParameter('events') as string[];
				if (!events?.length) {
					throw new NodeOperationError(this.getNode(), 'Select at least one event.');
				}

				const created = await send21Request.call(this, 'POST', '/webhooks', {
					body: { url, events },
				});

				const id = created.id as string | undefined;
				const secret = created.secret as string | undefined;
				if (!id || !secret) {
					throw new NodeOperationError(
						this.getNode(),
						'POST /webhooks did not return an id and signing secret. The secret is shown only once; try deleting unused endpoints in send21 and activating again.',
					);
				}

				const data = staticData(this);
				data.webhookId = id;
				data.webhookSecret = secret;
				data.webhookUrl = url;
				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const data = staticData(this);
				await deleteMatching.call(this, data, data.webhookUrl ?? this.getNodeWebhookUrl('default'));
				data.webhookId = undefined;
				data.webhookSecret = undefined;
				data.webhookUrl = undefined;
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const req = this.getRequestObject();
		const headers = this.getHeaderData() as IDataObject;
		const data = this.getWorkflowStaticData('node') as WebhookStaticData;
		const secret = data.webhookSecret;

		const rawBody = rawRequestBody(req);
		const signature = headerValue(
			headers['x-send21-signature-v2'] ?? headers['X-Send21-Signature-V2'],
		);
		const deliveryId = headerValue(headers['x-send21-delivery'] ?? headers['X-Send21-Delivery']);
		const event = headerValue(headers['x-send21-event'] ?? headers['X-Send21-Event']);

		if (!secret || !verifySignatureV2(rawBody, signature, deliveryId, secret)) {
			const res = this.getResponseObject();
			res.status(401).json({ error: 'Invalid or missing X-Send21-Signature-V2' });
			return { noWebhookResponse: true };
		}

		const body = this.getBodyData() as IDataObject;
		return {
			workflowData: [
				[
					{
						json: {
							event: event ?? body.event,
							deliveryId,
							data: (body.data as IDataObject) ?? body,
							payload: body,
						},
					},
				],
			],
		};
	}
}

async function deleteMatching(
	this: IHookFunctions,
	data: WebhookStaticData,
	url: string | undefined,
): Promise<void> {
	try {
		if (data.webhookId) {
			await send21Request.call(this, 'DELETE', `/webhooks/${data.webhookId}`);
			return;
		}
		if (!url) return;
		const listed = (await send21Request.call(this, 'GET', '/webhooks')) as unknown;
		const rows = Array.isArray(listed) ? (listed as IDataObject[]) : [];
		for (const row of rows) {
			if (row.url === url && typeof row.id === 'string') {
				await send21Request.call(this, 'DELETE', `/webhooks/${row.id}`);
			}
		}
	} catch {
		// Already gone, or the key cannot list endpoints. Safe to continue.
	}
}

function rawRequestBody(req: { rawBody?: Buffer | string; body?: unknown }): Buffer {
	if (Buffer.isBuffer(req.rawBody)) return req.rawBody;
	if (typeof req.rawBody === 'string') return Buffer.from(req.rawBody);
	if (typeof req.body === 'string') return Buffer.from(req.body);
	if (Buffer.isBuffer(req.body)) return req.body;
	return Buffer.from(JSON.stringify(req.body ?? {}));
}
