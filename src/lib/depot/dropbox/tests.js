import { describe, test, expect, vi } from 'vitest';
import mod from '../dropbox.js';
import { dropboxFilesystem } from './filesystem.js';

describe('meta', () => {

	test('output', () => {
		expect(mod.meta).toEqual({
			id: 'dropbox',
			name: 'Dropbox',
		});
	});

});

describe('credentials', () => {

	test('output', () => {
		expect(mod.credentials).toEqual([
			'DROPBOX_CLIENT_ID',
			'DROPBOX_CLIENT_SECRET',
		]);
	});

});

describe('invalidate', () => {

	test('config', () => {
		const accessToken = Math.random().toString();

		expect(mod.invalidate.config({ accessToken })).toEqual({
			url: 'https://api.dropboxapi.com/2/auth/token/revoke',
			method: 'POST',
			headers: {
				'Authorization': `Bearer ${ accessToken }`,
			},
		});
	});

});

describe('dropboxFilesystem', () => {

	const request = {
		headers: new Headers({
			cookie: 'session',
		}),
	};

	const _mocks = ({ accounts = [], accessToken = 'token' } = {}) => {
		const filesystem = vi.fn(params => ({
			filesystem: params,
		}));

		return {
			auth: {
				api: {
					getAccessToken: vi.fn(async () => ({ accessToken })),
					listUserAccounts: vi.fn(async () => accounts),
				},
			},
			hold: {
				options: {
					dropbox_api: {
						filesystem,
					},
				},
			},
			filesystem,
		};
	};

	test('missing account', async () => {
		const { auth, hold } = _mocks();

		await expect(dropboxFilesystem({
			auth,
			hold,
			request,
		})).rejects.toThrow('dropbox account not found');

		expect(auth.api.getAccessToken).not.toHaveBeenCalled();
	});

	test('output', async () => {
		const account = {
			id: 'local-account',
			accountId: 'dropbox-account',
			providerId: 'dropbox',
			userId: 'user',
		};

		const { auth, hold, filesystem } = _mocks({
			accounts: [{
				providerId: 'github',
			}, account],
			accessToken: 'access-token',
		});

		expect(await dropboxFilesystem({
			auth,
			hold,
			request,
		})).toEqual({
			filesystem: {
				token: 'access-token',
				key: 'dropbox-account',
			},
		});

		expect(auth.api.listUserAccounts).toHaveBeenCalledWith({
			headers: request.headers,
		});
		expect(auth.api.getAccessToken).toHaveBeenCalledWith({
			body: {
				providerId: 'dropbox',
				accountId: 'local-account',
				userId: 'user',
			},
			headers: request.headers,
		});
		expect(filesystem).toHaveBeenCalledWith({
			token: 'access-token',
			key: 'dropbox-account',
		});
	});

});
