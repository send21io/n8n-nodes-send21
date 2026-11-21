import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
	Icon,
} from 'n8n-workflow';

export class Send21Api implements ICredentialType {
	name = 'send21Api';

	displayName = 'Send21 API';

	icon: Icon = { light: 'file:../icons/send21.svg', dark: 'file:../icons/send21.dark.svg' };

	documentationUrl = 'https://send21.io/docs/quickstart';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			placeholder: 's21_...',
			description:
				'Scoped key from https://send21.io/api-keys. Keys look like s21_ and cannot move funds: a person signs and sends every payment from their own wallet. Use drafts:write to create pay links and drafts, drafts:read to read them, and webhooks:manage so the trigger can register its endpoint.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey.replace(/^Bearer\\\\s+/i, "")}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://send21.io/api/v1',
			url: '/account/status',
			method: 'GET',
		},
	};
}
