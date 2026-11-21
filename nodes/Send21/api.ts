import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
} from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';
import { SEND21_API_BASE, SEND21_ORIGIN } from './constants';

export type Send21Context = IExecuteFunctions | IHookFunctions | ILoadOptionsFunctions;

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
		throw new NodeApiError(this.getNode(), error);
	}
}
