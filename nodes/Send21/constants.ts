export const SEND21_API_BASE = 'https://send21.io/api/v1';
export const SEND21_ORIGIN = 'https://send21.io';

export const PAYMENT_CURRENCIES = [
	{ name: 'BTC', value: 'Btc' },
	{ name: 'USDC', value: 'Usdc' },
	{ name: 'USDT', value: 'Usdt' },
	{ name: 'EURC', value: 'Eurc' },
	{ name: 'SOL', value: 'Sol' },
	{ name: 'ETH', value: 'Eth' },
] as const;

/** Live networks used by account API keys. Test networks are for https://send21.io/demo only. */
export const PAYMENT_NETWORKS = [
	{ name: 'Bitcoin (Mainnet)', value: 'Mainnet' },
	{ name: 'Solana', value: 'Solana' },
	{ name: 'Ethereum', value: 'Ethereum' },
	{ name: 'Base', value: 'Base' },
	{ name: 'Arbitrum', value: 'Arbitrum' },
	{ name: 'Polygon', value: 'Polygon' },
] as const;

export const PAYMENT_METHODS = [
	{ name: 'On-Chain (MultiOutput)', value: 'MultiOutput' },
	{ name: 'Lightning', value: 'Lightning' },
] as const;

export const WEBHOOK_EVENTS = [
	{ name: 'draft.created', value: 'draft.created' },
	{ name: 'draft.seen', value: 'draft.seen' },
	{ name: 'draft.confirmed', value: 'draft.confirmed' },
	{ name: 'draft.amount_mismatch', value: 'draft.amount_mismatch' },
	{ name: 'draft.mismatch_accepted', value: 'draft.mismatch_accepted' },
	{ name: 'draft.mismatch_rejected', value: 'draft.mismatch_rejected' },
	{ name: 'draft.mismatch_reminder', value: 'draft.mismatch_reminder' },
	{ name: 'draft.mismatch_unresolved', value: 'draft.mismatch_unresolved' },
	{ name: 'draft.expired', value: 'draft.expired' },
	{ name: 'draft.cancelled', value: 'draft.cancelled' },
	{ name: 'payment_request.expired', value: 'payment_request.expired' },
	{ name: 'Test', value: 'test' },
] as const;

export const DEFAULT_WEBHOOK_EVENTS = [
	'draft.confirmed',
	'draft.amount_mismatch',
	'payment_request.expired',
	'draft.expired',
];
