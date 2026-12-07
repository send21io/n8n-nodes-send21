import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';
import { SEND21_API_BASE, SEND21_ORIGIN } from './constants';

export const TRY_LATER =
	'send21 answered 429: it is limiting how fast requests or payments are made (300 requests a minute per key; at most 100 payments an hour to one receiving address outside Bitcoin). Nothing was created. Try again later; do not retry at once.';

export type Send21Context = IExecuteFunctions | IHookFunctions | ILoadOptionsFunctions;

export function isRateLimited(error: unknown): boolean {
	const e = error as { httpCode?: string | number; statusCode?: number; response?: { status?: number } };
	return Number(e?.httpCode ?? e?.statusCode ?? e?.response?.status) === 429;
}

export function payLinkFrom(body: IDataObject): IDataObject {
	const payPath = typeof body.payPath === 'string' ? body.payPath : '';
	if (payPath && body.payLink === undefined) {
		return { ...body, payLink: `${SEND21_ORIGIN}${payPath}` };
	}
	return body;
}

export async function send21Request(
	this: Send21Context,
	method: IHttpRequestMethods,
	path: string,
	{
		body,
		qs,
		idempotencyKey,
	}: { body?: IDataObject; qs?: IDataObject; idempotencyKey?: string } = {},
): Promise<IDataObject> {
	const headers: IDataObject = {
		Accept: 'application/json',
		'Content-Type': 'application/json',
	};
	if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;

	const options: IHttpRequestOptions = {
		method,
		url: `${SEND21_API_BASE}${path}`,
		headers,
		qs,
		body,
		json: true,
	};

	try {
		return (await this.helpers.httpRequestWithAuthentication.call(
			this,
			'send21Api',
			options,
		)) as IDataObject;
	} catch (error) {
		if (isRateLimited(error)) {
			throw new NodeApiError(this.getNode(), error as JsonObject, {
				message: 'send21 rate limit (429): try later',
				description: TRY_LATER,
				httpCode: '429',
			});
		}
		throw new NodeApiError(this.getNode(), error as JsonObject);
	}
}
