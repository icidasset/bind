import { describe, test, expect } from 'vitest';
import mod from '../dropbox_api.js';
import { apiURL, contentURL, encodeArg, targetFromPath, unquote } from './common.js';
import { hashETag } from './folder-etag.js';
import nock from 'nock';
import stub from '$lib/stub.js';

const api = new URL(apiURL).origin;
const content = new URL(contentURL).origin;

const filesystem = () => mod.filesystem({ token: stub.ulid(), root: '' });

const _target = () => `/${ stub.ulid() }/${ stub.basename() }`;

const _headers = e => ({
	reqheaders: {
		'Dropbox-API-Arg': encodeArg(e),
	},
});

const _init = (entries = [], cursor = stub.ulid(), path = '', delay = 0) => {
	let scope = nock(api)
		.post('/2/files/list_folder', body => {
			expect(body.path).toEqual(path);
			expect(body.recursive).toEqual(true);
			expect(body.include_deleted).toEqual(true);
			expect(body.include_non_downloadable_files).toEqual(false);
			return true;
		});

	if (delay)
		scope = scope.delayConnection(delay);

	return scope.reply(200, {
		entries,
		cursor,
		has_more: false,
	});
};

describe('unquote', () => {

	test('no quotes', () => {
		const e = Math.random().toString();
		expect(unquote(e)).toBe(e);
	});

	test('single quotes', () => {
		const e = `'${ Math.random().toString() }'`;
		expect(unquote(e)).toBe(e);
	});

	test('double quotes', () => {
		const e = Math.random().toString();
		expect(unquote(`"${ e }"`)).toBe(e);
	});

	test('not set', () => {
		expect(unquote(undefined)).toBe(undefined);
		expect(unquote(null)).toBe(null);
	});

});


describe('targetFromPath', () => {

	test('app folder root', () => {
		expect(targetFromPath('', '/')).toEqual('/');
	});

	test('app folder target', () => {
		const target = `/${ stub.ulid() }`;

		expect(targetFromPath('', target)).toEqual(target);
	});

	test('rooted root', () => {
		const root = `/${ stub.ulid() }`;

		expect(targetFromPath(root, root)).toEqual('/');
	});

	test('rooted target', () => {
		const root = `/${ stub.ulid() }`;
		const target = `/${ stub.ulid() }`;

		expect(targetFromPath(root, `${ root }${ target }`)).toEqual(target);
	});

	test('outside root', () => {
		const root = `/${ stub.ulid() }`;
		const target = `/${ stub.ulid() }/${ stub.ulid() }`;

		expect(targetFromPath(root, target)).toEqual(target);
	});

});

describe('filesystem', () => {

	test('default root', () => {
		const filesystem = mod.filesystem({ token: stub.ulid() });

		expect(filesystem._path('/')).toEqual('');
	});

	test('default root target', () => {
		const filesystem = mod.filesystem({ token: stub.ulid() });
		const target = `/${ stub.ulid() }`;

		expect(filesystem._path(target)).toEqual(target);
	});

	test('rooted root', () => {
		const root = `/${ stub.ulid() }`;
		const filesystem = mod.filesystem({ token: stub.ulid(), root });

		expect(filesystem._path('/')).toEqual(root);
	});

	test('rooted target', () => {
		const root = `/${ stub.ulid() }`;
		const target = `/${ stub.ulid() }`;
		const filesystem = mod.filesystem({ token: stub.ulid(), root });

		expect(filesystem._path(`${ target }/`)).toEqual(`${ root }${ target }`);
	});

	test('rooted nested target', () => {
		const root = `/${ stub.ulid() }`;
		const target = `/${ stub.ulid() }/${ stub.ulid() }`;
		const filesystem = mod.filesystem({ token: stub.ulid(), root });

		expect(filesystem._path(target)).toEqual(`${ root }${ target }`);
	});

	describe('put', () => {

		test('string', async () => {
			const target = _target();
			const data = stub.ulid() + stub.ulid();
			const contentType = 'text/plain';
			const meta = stub.headers(contentType);

			const rev = stub.ulid();
			const size = Buffer.byteLength(data);
			const date = new Date();

			nock(content, _headers({
				path: target,
				mode: 'overwrite',
				autorename: false,
				mute: true,
			}))
			  .post('/2/files/upload', body => {
			  	expect(Buffer.from(body).toString()).toBe(data);
			  	return true;
			  })
			  .reply(200, {
			    rev,
			    size,
			    server_modified: date.toJSON(),
			  });

			expect(await filesystem().put({
				target,
				data,
				meta,
			})).toBe(undefined);

			expect(meta).toEqual(Object.assign(stub.headers(contentType), {
				ETag: rev,
				'Content-Length': size,
				'Last-Modified': date.toUTCString(),
			}));
		});

		test('blob', async () => {
			const target = _target();
			const data = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from(stub.ulid())]);
			const contentType = 'application/octet-stream';
			const meta = stub.headers(contentType);

			const rev = stub.ulid();
			const size = data.length;
			const date = new Date();

			nock(content, _headers({
				path: target,
				mode: 'overwrite',
				autorename: false,
				mute: true,
			}))
			  .post('/2/files/upload', body => {
			  	expect(Buffer.from(body).equals(data)).toBe(true);
			  	return true;
			  })
			  .reply(200, {
			    rev,
			    size,
			    server_modified: date.toJSON(),
			  });

			expect(await filesystem().put({
				target,
				data,
				meta,
			})).toBe(undefined);

			expect(meta).toEqual(Object.assign(stub.headers(contentType), {
				ETag: rev,
				'Content-Length': size,
				'Last-Modified': date.toUTCString(),
			}));
		});

		test('ETag', async () => {
			const target = _target();
			const data = Math.random().toString();
			const ETag = stub.ulid();
			const meta = Object.assign(stub.headers('text/plain'), { ETag });
			const rev = stub.ulid();
			const date = new Date();

			nock(content, _headers({
				path: target,
				mode: {
					'.tag': 'update',
					update: ETag,
				},
				autorename: false,
				mute: true,
			}))
			  .post('/2/files/upload')
			  .reply(200, {
			    rev,
			    size: Buffer.byteLength(data),
			    server_modified: date.toJSON(),
			  });

			expect(await filesystem().put({
				target,
				data,
				meta,
			})).toBe(undefined);

			expect(meta.ETag).toEqual(rev);
		});

		test('changes parent ETag', async () => {
			const folder = `/${ stub.ulid() }`;
			const name = stub.basename();
			const target = `${ folder }/${ name }`;
			const rev = stub.ulid();
			const filesystem = mod.filesystem({ token: stub.ulid(), root: '' });

			nock(api)
			  .post('/2/files/get_metadata', { path: folder })
			  .reply(200, {
			    '.tag': 'folder',
			  });

			_init([{
				'.tag': 'folder',
				name: folder.slice(1),
				path_display: folder,
			}]);

			const before = await filesystem.meta({
				target: folder + '/',
				isFolderRequest: true,
			});

			nock(content, _headers({
				path: target,
				mode: 'overwrite',
				autorename: false,
				mute: true,
			}))
			  .post('/2/files/upload')
			  .reply(200, {
			    rev,
			    size: stub.size(),
			    server_modified: new Date().toJSON(),
			  });

			await filesystem.put({
				target,
				data: Math.random().toString(),
				breadcrumbs: ['/', folder],
				meta: stub.headers('text/plain'),
			});

			nock(api)
			  .post('/2/files/get_metadata', { path: folder })
			  .reply(200, {
			    '.tag': 'folder',
			  });

			nock(api)
			  .post('/2/files/list_folder', body => {
			  	expect(body.path).toEqual(folder);
			  	return true;
			  })
			  .reply(200, {
			  	entries: [{
			  		'.tag': 'file',
			  		name,
			  		rev,
			  	}],
			    cursor: stub.ulid(),
			    has_more: false,
			  });

			const after = await filesystem.meta({
				target: folder + '/',
				isFolderRequest: true,
			});

			expect(before).toEqual({ ETag: await hashETag('[]') });
			expect(after).toEqual({
				ETag: await hashETag(JSON.stringify([['file', name, rev]])),
			});
			expect(after.ETag).not.toEqual(before.ETag);
		});

	});

	describe('get', () => {

		test('string', async () => {
			const target = _target();
			const data = Math.random().toString();

			nock(content, _headers({
				path: target,
			}))
			  .post('/2/files/download')
			  .reply(200, data);

			expect(await filesystem().get({
				target,
				contentType: 'text/plain',
			})).toBe(data);
		});

		test('blob', async () => {
			const target = _target();
			const data = stub.buffer();

			nock(content, _headers({
				path: target,
			}))
			  .post('/2/files/download')
			  .reply(200, data);

			expect(await filesystem().get({
				target,
				contentType: 'application/octet-stream',
			})).toEqual(new Uint8Array(data));
		});

	});

	describe('meta', () => {

		test('non-existant', async () => {
			const target = _target();

			nock(api)
			  .post('/2/files/get_metadata', { path: target })
			  .reply(409, {
			    error_summary: 'path/not_found/..',
			  });

			expect(await filesystem().meta({ target })).toEqual(null);
		});

		test('file', async () => {
			const target = `/${ stub.ulid() }.json`;
			const size = stub.size();
			const date = new Date();
			const rev = stub.ulid();

			nock(api)
			  .post('/2/files/get_metadata', { path: target })
			  .reply(200, {
			    '.tag': 'file',
			    rev,
			    size,
			    server_modified: date.toJSON(),
			  });

			expect(await filesystem().meta({ target })).toEqual({
				'Content-Length': size,
				'Content-Type': 'application/json',
				ETag: rev,
				'Last-Modified': date.toUTCString(),
			});
		});

		test('file without extension', async () => {
			const target = `/${ stub.ulid() }`;
			const data = JSON.stringify({ id: stub.ulid() });
			const size = Buffer.byteLength(data);
			const date = new Date();
			const rev = stub.ulid();

			nock(api)
			  .post('/2/files/get_metadata', { path: target })
			  .reply(200, {
			    '.tag': 'file',
			    rev,
			    size,
			    server_modified: date.toJSON(),
			  });

			nock(content, _headers({
				path: target,
			}))
			  .post('/2/files/download')
			  .reply(200, data);

			expect(await filesystem().meta({ target })).toEqual({
				'Content-Length': size,
				'Content-Type': 'application/json',
				ETag: rev,
				'Last-Modified': date.toUTCString(),
			});
		});

		test('folder', async () => {
			const target = `/${ stub.ulid() }`;

			nock(api)
			  .post('/2/files/get_metadata', { path: target })
			  .reply(200, {
			    '.tag': 'folder',
			  });

			_init([{
				'.tag': 'folder',
				name: target.slice(1),
				path_display: target,
			}]);

			expect(await filesystem().meta({
				target: target + '/',
				isFolderRequest: true,
			})).toEqual({
				ETag: await hashETag('[]'),
			});
		});

		test('caches folder ETag', async () => {
			const target = `/${ stub.ulid() }`;
			const name = stub.basename();
			const rev = stub.ulid();
			const key = stub.ulid();
			const cursor = stub.ulid();

			nock(api)
			  .post('/2/files/get_metadata', { path: target })
			  .twice()
			  .reply(200, {
			    '.tag': 'folder',
			  });

			_init([{
				'.tag': 'folder',
				name: target.slice(1),
				path_display: target,
			}, {
				'.tag': 'file',
				name,
				rev,
				path_display: `${ target }/${ name }`,
			}], cursor);

			const continuation = nock(api)
			  .post('/2/files/list_folder/continue', { cursor })
			  .reply(200, {
			  	entries: [],
			    cursor: stub.ulid(),
			    has_more: false,
			  });

			const first = await mod.filesystem({ token: stub.ulid(), key, root: '' }).meta({ target: target + '/', isFolderRequest: true });
			const second = await mod.filesystem({ token: stub.ulid(), key, root: '' }).meta({ target: target + '/', isFolderRequest: true });

			expect(first).toEqual(second);
			expect(first).toEqual({
				ETag: await hashETag(JSON.stringify([['file', name, rev]])),
			});
			expect(continuation.isDone()).toBe(true);
		});

		test('applies cursor changes', async () => {
			const folder = `/${ stub.ulid() }`;
			const name = stub.basename();
			const rev = stub.ulid();
			const key = stub.ulid();
			const cursor = stub.ulid();

			nock(api)
			  .post('/2/files/get_metadata', { path: folder })
			  .twice()
			  .reply(200, {
			    '.tag': 'folder',
			  });

			_init([{
				'.tag': 'folder',
				name: folder.slice(1),
				path_display: folder,
			}], cursor);

			nock(api)
			  .post('/2/files/list_folder/continue', { cursor })
			  .reply(200, {
			  	entries: [{
			  		'.tag': 'file',
			  		name,
			  		rev,
			  		path_display: `${ folder }/${ name }`,
			  	}],
			    cursor: stub.ulid(),
			    has_more: false,
			  });

			const first = await mod.filesystem({ token: stub.ulid(), key, root: '' }).meta({ target: folder + '/', isFolderRequest: true });

			nock(api)
			  .post('/2/files/list_folder', body => {
			  	expect(body.path).toEqual(folder);
			  	expect(body.recursive).toEqual(false);
			  	return true;
			  })
			  .reply(200, {
			  	entries: [{
			  		'.tag': 'file',
			  		name,
			  		rev,
			  	}],
			    cursor: stub.ulid(),
			    has_more: false,
			  });

			const second = await mod.filesystem({ token: stub.ulid(), key, root: '' }).meta({ target: folder + '/', isFolderRequest: true });

			expect(first).toEqual({ ETag: await hashETag('[]') });
			expect(second).toEqual({
				ETag: await hashETag(JSON.stringify([['file', name, rev]])),
			});
		});

		test('is deterministic across filesystems', async () => {
			const folder = `/${ stub.ulid() }`;
			const name = stub.basename();
			const rev = stub.ulid();

			const _mock = () => {
				nock(api)
				  .post('/2/files/get_metadata', { path: folder })
				  .reply(200, {
				    '.tag': 'folder',
				  });

				_init([{
					'.tag': 'folder',
					name: folder.slice(1),
					path_display: folder,
				}, {
					'.tag': 'file',
					name,
					rev,
					path_display: `${ folder }/${ name }`,
				}]);
			};

			_mock();
			const first = await mod.filesystem({ token: stub.ulid(), root: '' }).meta({ target: folder + '/', isFolderRequest: true });

			_mock();
			const second = await mod.filesystem({ token: stub.ulid(), root: '' }).meta({ target: folder + '/', isFolderRequest: true });

			expect(first).toEqual(second);
			expect(first).toEqual({
				ETag: await hashETag(JSON.stringify([['file', name, rev]])),
			});
		});

	});

	describe('cursor', () => {

		test('recovers from a reset', async () => {
			const folder = `/${ stub.ulid() }`;
			const name = stub.basename();
			const rev = stub.ulid();
			const key = stub.ulid();
			const cursor = stub.ulid();

			nock(api)
			  .post('/2/files/get_metadata', { path: folder })
			  .twice()
			  .reply(200, {
			    '.tag': 'folder',
			  });

			_init([{
				'.tag': 'folder',
				name: folder.slice(1),
				path_display: folder,
			}], cursor);

			nock(api)
			  .post('/2/files/list_folder/continue', { cursor })
			  .reply(409, {
			    error: { '.tag': 'reset' },
			    error_summary: 'reset/..',
			  });

			_init([{
				'.tag': 'folder',
				name: folder.slice(1),
				path_display: folder,
			}, {
				'.tag': 'file',
				name,
				rev,
				path_display: `${ folder }/${ name }`,
			}]);

			const first = await mod.filesystem({ token: stub.ulid(), key, root: '' }).meta({ target: folder + '/', isFolderRequest: true });
			const second = await mod.filesystem({ token: stub.ulid(), key, root: '' }).meta({ target: folder + '/', isFolderRequest: true });

			expect(first).toEqual({ ETag: await hashETag('[]') });
			expect(second).toEqual({
				ETag: await hashETag(JSON.stringify([['file', name, rev]])),
			});
		});

		test('paginates the initial listing', async () => {
			const folder = `/${ stub.ulid() }`;
			const name = stub.basename();
			const rev = stub.ulid();
			const cursor = stub.ulid();

			nock(api)
			  .post('/2/files/get_metadata', { path: folder })
			  .reply(200, {
			    '.tag': 'folder',
			  });

			nock(api)
			  .post('/2/files/list_folder', body => {
			  	expect(body.path).toEqual('');
			  	expect(body.recursive).toEqual(true);
			  	return true;
			  })
			  .reply(200, {
			  	entries: [{
			  		'.tag': 'folder',
			  		name: folder.slice(1),
			  		path_display: folder,
			  	}],
			    cursor,
			    has_more: true,
			  });

			nock(api)
			  .post('/2/files/list_folder/continue', { cursor })
			  .reply(200, {
			  	entries: [{
			  		'.tag': 'file',
			  		name,
			  		rev,
			  		path_display: `${ folder }/${ name }`,
			  	}],
			    cursor: stub.ulid(),
			    has_more: false,
			  });

			expect(await filesystem().meta({
				target: folder + '/',
				isFolderRequest: true,
			})).toEqual({
				ETag: await hashETag(JSON.stringify([['file', name, rev]])),
			});
		});

		test('paginates cursor deltas', async () => {
			const folder = `/${ stub.ulid() }`;
			const name = stub.basename();
			const rev = stub.ulid();
			const key = stub.ulid();
			const cursor = stub.ulid();
			const next = stub.ulid();

			nock(api)
			  .post('/2/files/get_metadata', { path: folder })
			  .twice()
			  .reply(200, {
			    '.tag': 'folder',
			  });

			_init([{
				'.tag': 'folder',
				name: folder.slice(1),
				path_display: folder,
			}], cursor);

			nock(api)
			  .post('/2/files/list_folder/continue', { cursor })
			  .reply(200, {
			  	entries: [{
			  		'.tag': 'file',
			  		name,
			  		rev,
			  		path_display: `${ folder }/${ name }`,
			  	}],
			    cursor: next,
			    has_more: true,
			  });

			nock(api)
			  .post('/2/files/list_folder/continue', { cursor: next })
			  .reply(200, {
			  	entries: [],
			    cursor: stub.ulid(),
			    has_more: false,
			  });

			const first = await mod.filesystem({ token: stub.ulid(), key, root: '' }).meta({ target: folder + '/', isFolderRequest: true });

			nock(api)
			  .post('/2/files/list_folder', body => {
			  	expect(body.path).toEqual(folder);
			  	expect(body.recursive).toEqual(false);
			  	return true;
			  })
			  .reply(200, {
			  	entries: [{
			  		'.tag': 'file',
			  		name,
			  		rev,
			  	}],
			    cursor: stub.ulid(),
			    has_more: false,
			  });

			const second = await mod.filesystem({ token: stub.ulid(), key, root: '' }).meta({ target: folder + '/', isFolderRequest: true });

			expect(first).toEqual({ ETag: await hashETag('[]') });
			expect(second).toEqual({
				ETag: await hashETag(JSON.stringify([['file', name, rev]])),
			});
		});

		test('invalidates deleted entries', async () => {
			const folder = `/${ stub.ulid() }`;
			const name = stub.basename();
			const rev = stub.ulid();
			const key = stub.ulid();
			const cursor = stub.ulid();

			nock(api)
			  .post('/2/files/get_metadata', { path: folder })
			  .twice()
			  .reply(200, {
			    '.tag': 'folder',
			  });

			_init([{
				'.tag': 'folder',
				name: folder.slice(1),
				path_display: folder,
			}, {
				'.tag': 'file',
				name,
				rev,
				path_display: `${ folder }/${ name }`,
			}], cursor);

			nock(api)
			  .post('/2/files/list_folder/continue', { cursor })
			  .reply(200, {
			  	entries: [{
			  		'.tag': 'deleted',
			  		name,
			  		path_display: `${ folder }/${ name }`,
			  	}],
			    cursor: stub.ulid(),
			    has_more: false,
			  });

			const first = await mod.filesystem({ token: stub.ulid(), key, root: '' }).meta({ target: folder + '/', isFolderRequest: true });

			nock(api)
			  .post('/2/files/list_folder', body => {
			  	expect(body.path).toEqual(folder);
			  	expect(body.recursive).toEqual(false);
			  	return true;
			  })
			  .reply(200, {
			  	entries: [],
			    cursor: stub.ulid(),
			    has_more: false,
			  });

			const second = await mod.filesystem({ token: stub.ulid(), key, root: '' }).meta({ target: folder + '/', isFolderRequest: true });

			expect(first).toEqual({
				ETag: await hashETag(JSON.stringify([['file', name, rev]])),
			});
			expect(second).toEqual({ ETag: await hashETag('[]') });
		});

		test('supports a full Dropbox root', async () => {
			const folder = `/${ stub.ulid() }`;
			const name = stub.basename();
			const rev = stub.ulid();
			const key = stub.ulid();
			const cursor = stub.ulid();
			const root = '/Bind';
			const target = `${ root }${ folder }`;

			nock(api)
			  .post('/2/files/get_metadata', { path: target })
			  .twice()
			  .reply(200, {
			    '.tag': 'folder',
			  });

			_init([{
				'.tag': 'folder',
				name: folder.slice(1),
				path_display: target,
			}], cursor, root);

			nock(api)
			  .post('/2/files/list_folder/continue', { cursor })
			  .reply(200, {
			  	entries: [{
			  		'.tag': 'file',
			  		name,
			  		rev,
			  		path_display: `${ target }/${ name }`,
			  	}],
			    cursor: stub.ulid(),
			    has_more: false,
			  });

			const first = await mod.filesystem({ token: stub.ulid(), key, root }).meta({ target: folder + '/', isFolderRequest: true });

			nock(api)
			  .post('/2/files/list_folder', body => {
			  	expect(body.path).toEqual(target);
			  	expect(body.recursive).toEqual(false);
			  	return true;
			  })
			  .reply(200, {
			  	entries: [{
			  		'.tag': 'file',
			  		name,
			  		rev,
			  	}],
			    cursor: stub.ulid(),
			    has_more: false,
			  });

			const second = await mod.filesystem({ token: stub.ulid(), key, root }).meta({ target: folder + '/', isFolderRequest: true });

			expect(first).toEqual({ ETag: await hashETag('[]') });
			expect(second).toEqual({
				ETag: await hashETag(JSON.stringify([['file', name, rev]])),
			});
		});

		test('shares one sync across concurrent instances', async () => {
			const folder = `/${ stub.ulid() }`;
			const key = stub.ulid();
			const cursor = stub.ulid();

			nock(api)
			  .post('/2/files/get_metadata', { path: folder })
			  .twice()
			  .reply(200, {
			    '.tag': 'folder',
			  });

			_init([{
				'.tag': 'folder',
				name: folder.slice(1),
				path_display: folder,
			}], cursor, '', 50);

			const results = await Promise.all([
				mod.filesystem({ token: stub.ulid(), key, root: '' }).meta({ target: folder + '/', isFolderRequest: true }),
				mod.filesystem({ token: stub.ulid(), key, root: '' }).meta({ target: folder + '/', isFolderRequest: true }),
			]);

			expect(results[0]).toEqual(results[1]);
			expect(results[0]).toEqual({ ETag: await hashETag('[]') });
		});

	});

	test('remove', async () => {
		const target = _target();

		nock(api)
		  .post('/2/files/delete_v2', { path: target })
		  .reply(200, {
		    metadata: {},
		  });

		 expect(await filesystem().remove({
			target,
			breadcrumbs: [],
		})).toBe(undefined);
	});

	test('remove missing', async () => {
		const target = _target();

		nock(api)
		  .post('/2/files/delete_v2', { path: target })
		  .reply(409, {
		    error_summary: 'path_lookup/not_found/..',
		  });

		expect(await filesystem().remove({ target })).toBe(undefined);
	});

	test('remove changes parent ETag', async () => {
		const folder = `/${ stub.ulid() }`;
		const name = stub.basename();
		const rev = stub.ulid();
		const target = `${ folder }/${ name }`;
		const filesystem = mod.filesystem({ token: stub.ulid(), root: '' });

		nock(api)
		  .post('/2/files/get_metadata', { path: folder })
		  .twice()
		  .reply(200, {
		    '.tag': 'folder',
		  });

		_init([{
			'.tag': 'folder',
			name: folder.slice(1),
			path_display: folder,
		}, {
			'.tag': 'file',
			name,
			rev,
			path_display: target,
		}]);

		const before = await filesystem.meta({ target: folder + '/', isFolderRequest: true });

		nock(api)
		  .post('/2/files/delete_v2', { path: target })
		  .reply(200, {
		    metadata: {},
		  });

		await filesystem.remove({ target });

		nock(api)
		  .post('/2/files/list_folder', body => {
		  	expect(body.path).toEqual(folder);
		  	expect(body.recursive).toEqual(false);
		  	return true;
		  })
		  .reply(200, {
		  	entries: [],
		    cursor: stub.ulid(),
		    has_more: false,
		  });

		const after = await filesystem.meta({ target: folder + '/', isFolderRequest: true });

		expect(before).toEqual({
			ETag: await hashETag(JSON.stringify([['file', name, rev]])),
		});
		expect(after).toEqual({ ETag: await hashETag('[]') });
	});

	describe('list', () => {

		test('file', async () => {
			const folder = `/${ stub.ulid() }`;
			const name = stub.basename();
			const rev = stub.ulid();
			const size = stub.size();
			const date = new Date();

			_init();

			nock(api)
			  .post('/2/files/list_folder', body => {
			  	expect(body.path).toEqual(folder);
			  	expect(body.recursive).toEqual(false);
			  	return true;
			  })
			  .reply(200, {
			  	entries: [{
			  		'.tag': 'file',
			  		name,
			  		rev,
			  		size,
			  		server_modified: date.toJSON(),
			  	}],
			    cursor: stub.ulid(),
			    has_more: false,
			  });

			expect(await filesystem().list({ target: folder })).toEqual({
				[name]: {
					'Content-Length': size,
					'Content-Type': 'text/plain',
					ETag: rev,
					'Last-Modified': date.toUTCString(),
				},
			});
		});

		test('folder', async () => {
			const folder = `/${ stub.ulid() }`;
			const name = stub.ulid();

			_init([{
				'.tag': 'folder',
				name: folder.slice(1),
				path_display: folder,
			}, {
				'.tag': 'folder',
				name,
				path_display: `${ folder }/${ name }`,
			}]);

			nock(api)
			  .post('/2/files/list_folder', body => {
			  	expect(body.path).toEqual(folder);
			  	return true;
			  })
			  .reply(200, {
			  	entries: [{
			  		'.tag': 'folder',
			  		name,
			  	}],
			    cursor: stub.ulid(),
			    has_more: false,
			  });

			expect(await filesystem().list({ target: folder })).toEqual({
				[name + '/']: {
					ETag: await hashETag('[]'),
				},
			});
		});

		test('pagination', async () => {
			const folder = `/${ stub.ulid() }`;
			const cursor = stub.ulid();
			const entry = () => ({
				'.tag': 'file',
				name: `${ stub.ulid() }.txt`,
				rev: stub.ulid(),
				size: stub.size(),
				server_modified: new Date().toJSON(),
			});

			const first = entry();
			const second = entry();

			_init();

			nock(api)
			  .post('/2/files/list_folder')
			  .reply(200, {
			  	entries: [first],
			    cursor,
			    has_more: true,
			  });

			nock(api)
			  .post('/2/files/list_folder/continue', { cursor })
			  .reply(200, {
			  	entries: [second],
			    cursor: stub.ulid(),
			    has_more: false,
			  });

			expect(Object.keys(await filesystem().list({ target: folder }))).toEqual([
				first.name,
				second.name,
			]);
		});

		test('missing folder', async () => {
			const folder = `/${ stub.ulid() }`;

			_init();

			nock(api)
			  .post('/2/files/list_folder', body => {
			  	expect(body.path).toEqual(folder);
			  	expect(body.recursive).toEqual(false);
			  	return true;
			  })
			  .reply(409, {
			    error_summary: 'path/not_found/..',
			  });

			expect(await filesystem().list({ target: folder })).toEqual({});
		});

	});

	describe('errors', () => {

		test('put', async () => {
			const target = _target();

			nock(content, _headers({
				path: target,
				mode: 'overwrite',
				autorename: false,
				mute: true,
			}))
			  .post('/2/files/upload')
			  .reply(500, {
			    error_summary: 'server_error/..',
			  });

			await expect(filesystem().put({
				target,
				data: 'x',
				meta: stub.headers('text/plain'),
			})).rejects.toThrow('server_error');
		});

		test('get', async () => {
			const target = _target();

			nock(content, _headers({
				path: target,
			}))
			  .post('/2/files/download')
			  .reply(404, {
			    error_summary: 'path/not_found/..',
			  });

			await expect(filesystem().get({
				target,
				contentType: 'text/plain',
			})).rejects.toThrow('path/not_found');
		});

		test('meta', async () => {
			const target = _target();

			nock(api)
			  .post('/2/files/get_metadata', { path: target })
			  .reply(500, {
			    error_summary: 'server_error/..',
			  });

			await expect(filesystem().meta({ target })).rejects.toThrow('server_error');
		});

		test('remove', async () => {
			const target = _target();

			nock(api)
			  .post('/2/files/delete_v2', { path: target })
			  .reply(409, {
			    error_summary: 'path_write/conflict/..',
			  });

			await expect(filesystem().remove({ target })).rejects.toThrow('path_write/conflict');
		});

		test('list', async () => {
			const folder = `/${ stub.ulid() }`;
			const cursor = stub.ulid();

			_init();

			nock(api)
			  .post('/2/files/list_folder', body => {
			  	expect(body.path).toEqual(folder);
			  	expect(body.recursive).toEqual(false);
			  	return true;
			  })
			  .reply(200, {
			  	entries: [],
			    cursor,
			    has_more: true,
			  });

			nock(api)
			  .post('/2/files/list_folder/continue', { cursor })
			  .reply(500, {
			    error_summary: 'server_error/..',
			  });

			await expect(filesystem().list({ target: folder })).rejects.toThrow('server_error');
		});

	});

	describe('erase', () => {

		test('clears cache and cursor without modifying Dropbox', async () => {
			const folder = `/${ stub.ulid() }`;
			const name = stub.basename();
			const rev = stub.ulid();
			const filesystem = mod.filesystem({ token: stub.ulid(), root: '' });

			nock(api)
			  .post('/2/files/get_metadata', { path: folder })
			  .twice()
			  .reply(200, {
			    '.tag': 'folder',
			  });

			_init([{
				'.tag': 'folder',
				name: folder.slice(1),
				path_display: folder,
			}]);

			_init([{
				'.tag': 'folder',
				name: folder.slice(1),
				path_display: folder,
			}, {
				'.tag': 'file',
				name,
				rev,
				path_display: `${ folder }/${ name }`,
			}]);

			const before = await filesystem.meta({ target: folder + '/', isFolderRequest: true });

			await filesystem.erase();

			const after = await filesystem.meta({ target: folder + '/', isFolderRequest: true });

			expect(before).toEqual({ ETag: await hashETag('[]') });
			expect(after).toEqual({
				ETag: await hashETag(JSON.stringify([['file', name, rev]])),
			});
		});

	});

});
