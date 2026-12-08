import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import { payLinkFrom, send21Request } from './api';
import { PAYMENT_CURRENCIES, PAYMENT_METHODS, PAYMENT_NETWORKS } from './constants';

type ReceivingOption = {
	currency: string;
	network: string;
	address: string;
	method?: string;
};

export class Send21 implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'send21',
		name: 'send21',
		icon: { light: 'file:send21.svg', dark: 'file:send21.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description:
			'Create send21 pay links and payment drafts. A person signs and sends from their own wallet; send21 never holds keys or funds.',
		defaults: { name: 'send21' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'send21Api', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Payment Request',
						value: 'paymentRequest',
						description: 'A fiat-priced pay link the payer opens and pays from their own wallet',
					},
					{
						name: 'Draft',
						value: 'draft',
						description: 'A prepared payment the sender signs and sends from their own wallet',
					},
				],
				default: 'paymentRequest',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['paymentRequest'] } },
				options: [
					{
						name: 'Create',
						value: 'create',
						action: 'Create a payment request',
						description: 'Create a fiat-priced pay link (POST /payment-requests)',
					},
				],
				default: 'create',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['draft'] } },
				options: [
					{
						name: 'Create',
						value: 'create',
						action: 'Create a draft',
						description: 'Prepare a payment (POST /drafts). No funds move until a person signs.',
					},
					{
						name: 'Get',
						value: 'get',
						action: 'Get a draft',
						description: 'Read a draft, including amounts, fee, quote and core hash (GET /drafts/{ID})',
					},
					{
						name: 'Get Status',
						value: 'getStatus',
						action: 'Get draft status',
						description: 'Read the status snapshot: AwaitingPayment, Seen, Confirmed, Expired or Cancelled (GET /drafts/{ID}/status)',
					},
				],
				default: 'create',
			},

			// --- Payment request: create ---
			{
				displayName: 'Fiat Currency',
				name: 'fiatCurrency',
				type: 'string',
				required: true,
				default: 'EUR',
				placeholder: 'EUR',
				description: 'ISO currency code to price the pay link in, for example EUR, USD or SEK',
				displayOptions: { show: { resource: ['paymentRequest'], operation: ['create'] } },
			},
			{
				displayName: 'Fiat Amount',
				name: 'fiatAmount',
				type: 'number',
				required: true,
				default: 10,
				typeOptions: { minValue: 0 },
				description: 'Amount in the fiat currency. The rate locks when the payer picks an asset.',
				displayOptions: { show: { resource: ['paymentRequest'], operation: ['create'] } },
			},
			{
				displayName: 'Receiving Options',
				name: 'receivingOptions',
				type: 'fixedCollection',
				typeOptions: { multipleValues: true, multipleValueButtonText: 'Add Option' },
				required: true,
				default: {},
				description:
					'Currencies you accept, each with your own receiving address. New accounts only accept addresses the owner approved in send21 (passkey or authenticator code). Use only supported combinations: USDT on Solana or Ethereum; no ETH on Polygon. Add method Lightning for BTC paid to a Lightning address.',
				displayOptions: { show: { resource: ['paymentRequest'], operation: ['create'] } },
				options: [
					{
						name: 'option',
						displayName: 'Option',
						values: [
							{
								displayName: 'Currency',
								name: 'currency',
								type: 'options',
								options: [...PAYMENT_CURRENCIES],
								default: 'Usdc',
							},
							{
								displayName: 'Network',
								name: 'network',
								type: 'options',
								options: [...PAYMENT_NETWORKS],
								default: 'Solana',
							},
							{
								displayName: 'Address',
								name: 'address',
								type: 'string',
								default: '',
								placeholder: 'Your receiving address or name@wallet.com',
							},
							{
								displayName: 'Method',
								name: 'method',
								type: 'options',
								options: [...PAYMENT_METHODS],
								default: 'MultiOutput',
							},
						],
					},
				],
			},
			{
				displayName: 'Order ID',
				name: 'orderId',
				type: 'string',
				default: '',
				placeholder: 'ORDER-1042',
				description: 'Your own order or invoice ID, returned on the signed webhook',
				displayOptions: { show: { resource: ['paymentRequest'], operation: ['create'] } },
			},
			{
				displayName: 'Idempotency Key',
				name: 'idempotencyKey',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'order-1042',
				description:
					'Send the same key to retry the exact same create call and get the original object back. A reused key with a different amount, currency or address is refused with 422. Use a new key for each new payment.',
				displayOptions: {
					show: {
						resource: ['paymentRequest', 'draft'],
						operation: ['create'],
					},
				},
			},
			{
				displayName: 'Additional Fields',
				name: 'additionalFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: { show: { resource: ['paymentRequest'], operation: ['create'] } },
				options: [
					{
						displayName: 'Decline Note',
						name: 'declineNote',
						type: 'string',
						default: '',
						description:
							'Shown on the pay page under the amount as "If you don\'t pay:". Plain text, up to 200 characters.',
					},
					{
						displayName: 'Expiry Hours',
						name: 'expiryHours',
						type: 'number',
						default: 24,
						typeOptions: { minValue: 1, maxValue: 720 },
						description:
							'How long the pay link stays open, from 1 to 720 hours. Default 24. The expiry never moves once the request is created.',
					},
					{
						displayName: 'Memo',
						name: 'memo',
						type: 'string',
						default: '',
						description: 'Optional memo, for example an invoice number',
					},
					{
						displayName: 'Reuse Open For Order',
						name: 'reuseOpenForOrder',
						type: 'boolean',
						default: true,
						description:
							'Whether to return the open pay link for the same order ID instead of creating a second one. A new idempotency key alone always creates a new link.',
					},
					{
						displayName: 'Shortfall Absorb Up To Percent',
						name: 'absorbUpToPercent',
						type: 'number',
						default: 0,
						typeOptions: { minValue: 0, maxValue: 10 },
						description:
							'Automatically accept payments that arrive up to this percent short (for example when an exchange takes a fee), but only when the transfer carries the payment reference (so never on Bitcoin or native ETH, which have none). Overpayments always wait for a person. Leave 0 to turn this off.',
					},
				],
			},

			// --- Draft: create ---
			{
				displayName: 'Receiver Address',
				name: 'receiverAddress',
				type: 'string',
				required: true,
				default: '',
				description:
					'Address that will receive the payment. On default ApprovedOnly accounts the owner must have approved it first.',
				displayOptions: { show: { resource: ['draft'], operation: ['create'] } },
			},
			{
				displayName: 'Currency',
				name: 'currency',
				type: 'options',
				options: [...PAYMENT_CURRENCIES],
				default: 'Usdc',
				displayOptions: { show: { resource: ['draft'], operation: ['create'] } },
			},
			{
				displayName: 'Network',
				name: 'network',
				type: 'options',
				options: [...PAYMENT_NETWORKS],
				default: 'Solana',
				displayOptions: { show: { resource: ['draft'], operation: ['create'] } },
			},
			{
				displayName: 'Payment Method',
				name: 'paymentMethod',
				type: 'options',
				options: [...PAYMENT_METHODS],
				default: 'MultiOutput',
				description:
					'Use On-chain (MultiOutput) for any on-chain payment, or Lightning. Account keys use the live networks; the test networks are for the demo at https://send21.io/demo only.',
				displayOptions: { show: { resource: ['draft'], operation: ['create'] } },
			},
			{
				displayName: 'Amount Type',
				name: 'amountType',
				type: 'options',
				options: [
					{ name: 'Fiat Amount', value: 'fiat' },
					{ name: 'Base Units', value: 'base' },
				],
				default: 'fiat',
				description: 'Price in a fiat currency, or set the amount in the asset\'s base units (8 decimals for BTC, 6 for USDC, USDT and EURC, 9 for SOL and ETH — ETH in gwei). send21 adds a small random tail to every on-chain amount: the payer pays the returned amountSats exactly, never a rounded amount.',
				displayOptions: { show: { resource: ['draft'], operation: ['create'] } },
			},
			{
				displayName: 'Fiat Currency',
				name: 'draftFiatCurrency',
				type: 'string',
				default: 'EUR',
				placeholder: 'EUR',
				displayOptions: {
					show: { resource: ['draft'], operation: ['create'], amountType: ['fiat'] },
				},
			},
			{
				displayName: 'Fiat Amount',
				name: 'draftFiatAmount',
				type: 'number',
				default: 10,
				typeOptions: { minValue: 0 },
				displayOptions: {
					show: { resource: ['draft'], operation: ['create'], amountType: ['fiat'] },
				},
			},
			{
				displayName: 'Amount (Base Units)',
				name: 'amountSats',
				type: 'number',
				default: 0,
				typeOptions: { minValue: 0 },
				description:
					'Sent as amountSats. 8 decimals for BTC (sats), 6 for USDC, USDT and EURC, 9 for SOL and ETH (ETH in gwei). The draft comes back with a small random tail added to every on-chain amount (amountTailBaseUnits, included in amountSats), and Solana and EVM token drafts have a paymentReference. The payer pays the returned amountSats exactly.',
				displayOptions: {
					show: { resource: ['draft'], operation: ['create'], amountType: ['base'] },
				},
			},
			{
				displayName: 'Additional Fields',
				name: 'draftAdditionalFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: { show: { resource: ['draft'], operation: ['create'] } },
				options: [
					{
						displayName: 'Expiry Hours',
						name: 'expiryHours',
						type: 'number',
						default: 24,
						typeOptions: { minValue: 1, maxValue: 720 },
						description:
							'How long the draft stays open, from 1 to 720 hours. Default 24. The expiry never moves once the draft is created.',
					},
					{
						displayName: 'Memo',
						name: 'memo',
						type: 'string',
						default: '',
					},
					{
						displayName: 'Single Output',
						name: 'singleOutput',
						type: 'boolean',
						default: true,
						description: 'Whether to create one QR payment from any wallet, with the send21 fee billed to the account. When turned off, the fee is a separate output and the draft suits PSBT and batching wallets (Sparrow, Electrum, Bitcoin Core). Fetch wallet-ready instructions with GET /drafts/{ID}/tx-template.',
					},
					{
						displayName: 'Shortfall Absorb Up To Percent',
						name: 'absorbUpToPercent',
						type: 'number',
						default: 0,
						typeOptions: { minValue: 0, maxValue: 10 },
						description:
							'Automatically accept payments that arrive up to this percent short, but only when the transfer carries the payment reference (so never on Bitcoin or native ETH, which have none). Overpayments always wait for a person. Leave 0 to turn this off.',
					},
				],
			},

			// --- Draft: get / getStatus ---
			{
				displayName: 'Draft ID',
				name: 'draftId',
				type: 'string',
				required: true,
				default: '',
				placeholder: '3f6c2a9e-5d1b-4c8e-9a7f-2b4d6e8f0a1c',
				displayOptions: { show: { resource: ['draft'], operation: ['get', 'getStatus'] } },
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				let result: IDataObject;

				if (resource === 'paymentRequest' && operation === 'create') {
					result = await createPaymentRequest.call(this, i);
				} else if (resource === 'draft' && operation === 'create') {
					result = await createDraft.call(this, i);
				} else if (resource === 'draft' && operation === 'get') {
					const draftId = this.getNodeParameter('draftId', i) as string;
					result = await send21Request.call(this, 'GET', `/drafts/${draftId}`);
				} else if (resource === 'draft' && operation === 'getStatus') {
					const draftId = this.getNodeParameter('draftId', i) as string;
					result = await send21Request.call(this, 'GET', `/drafts/${draftId}/status`);
				} else {
					throw new NodeOperationError(
						this.getNode(),
						`Unknown resource or operation: ${resource}.${operation}`,
						{ itemIndex: i },
					);
				}

				returnData.push({ json: result, pairedItem: { item: i } });
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: { error: (error as Error).message },
						pairedItem: { item: i },
					});
					continue;
				}
				throw new NodeOperationError(this.getNode(), error, { itemIndex: i });
			}
		}

		return [returnData];
	}
}

async function createPaymentRequest(this: IExecuteFunctions, i: number): Promise<IDataObject> {
	const fiatCurrency = this.getNodeParameter('fiatCurrency', i) as string;
	const fiatAmount = this.getNodeParameter('fiatAmount', i) as number;
	const orderId = (this.getNodeParameter('orderId', i, '') as string).trim();
	const idempotencyKey = (this.getNodeParameter('idempotencyKey', i) as string).trim();
	const additional = this.getNodeParameter('additionalFields', i, {}) as IDataObject;
	const receiving = this.getNodeParameter('receivingOptions.option', i, []) as ReceivingOption[];

	if (!receiving.length) {
		throw new NodeOperationError(
			this.getNode(),
			'Add at least one receiving option (currency, network and your own address).',
			{ itemIndex: i },
		);
	}

	const options = receiving.map((opt) => {
		const item: IDataObject = {
			currency: opt.currency,
			network: opt.network,
			address: opt.address,
		};
		if (opt.method) item.method = opt.method;
		return item;
	});

	const body: IDataObject = { fiatCurrency, fiatAmount, options };
	if (orderId) body.orderId = orderId;
	if (additional.memo) body.memo = additional.memo;
	if (additional.declineNote) body.declineNote = additional.declineNote;
	if (additional.expiryHours !== undefined && additional.expiryHours !== '') {
		body.expiryHours = additional.expiryHours;
	}
	if (additional.reuseOpenForOrder !== undefined) {
		body.reuseOpenForOrder = additional.reuseOpenForOrder;
	}
	const absorb = Number(additional.absorbUpToPercent ?? 0);
	if (absorb > 0) {
		body.shortfallPolicy = { absorbUpToPercent: absorb, absorbedBy: 'receiver' };
	}

	const created = await send21Request.call(this, 'POST', '/payment-requests', {
		body,
		idempotencyKey,
	});
	return payLinkFrom(created);
}

async function createDraft(this: IExecuteFunctions, i: number): Promise<IDataObject> {
	const idempotencyKey = (this.getNodeParameter('idempotencyKey', i) as string).trim();
	const amountType = this.getNodeParameter('amountType', i) as string;
	const additional = this.getNodeParameter('draftAdditionalFields', i, {}) as IDataObject;

	const body: IDataObject = {
		receiverAddress: this.getNodeParameter('receiverAddress', i),
		currency: this.getNodeParameter('currency', i),
		network: this.getNodeParameter('network', i),
		paymentMethod: this.getNodeParameter('paymentMethod', i),
	};

	if (amountType === 'fiat') {
		body.fiatCurrency = this.getNodeParameter('draftFiatCurrency', i);
		body.fiatAmount = this.getNodeParameter('draftFiatAmount', i);
	} else {
		body.amountSats = this.getNodeParameter('amountSats', i);
	}

	if (additional.memo) body.memo = additional.memo;
	if (additional.expiryHours !== undefined && additional.expiryHours !== '') {
		body.expiryHours = additional.expiryHours;
	}
	if (additional.singleOutput !== undefined) body.singleOutput = additional.singleOutput;
	const absorb = Number(additional.absorbUpToPercent ?? 0);
	if (absorb > 0) {
		body.shortfallPolicy = { absorbUpToPercent: absorb, absorbedBy: 'receiver' };
	}

	return send21Request.call(this, 'POST', '/drafts', { body, idempotencyKey });
}
