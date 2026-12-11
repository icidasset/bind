import mime from 'mime';
import util from '../util.js';

// CONSTANTS

export const apiURL = 'https://api.dropboxapi.com/2';
export const contentURL = 'https://content.dropboxapi.com/2';

// CONTENT

/**
 * @param {string} token
 * @param {string} target
 * @returns {Promise<string>}
 */
export async function contentType(token, target) {
	const type = mime.getType(target);

	if (type)
		return type;

	return util._guessType(await download(token, target), target);
}

/**
 * @param {string} token
 * @param {string} target
 * @returns {Promise<Uint8Array>}
 */
export async function download(token, target) {
	const res = await content(token, '/files/download', {
		path: target,
	});

	if (res.status !== 200)
		throw await parseError(res);

	return new Uint8Array(await res.arrayBuffer());
}

// ENCODING

/**
 * Decodes byte content as text when the content type is text-like.
 * @param {Uint8Array} bytes
 * @param {string} [contentType]
 * @returns {string | Uint8Array}
 */
export function decode(bytes, contentType) {
	const encoding = util.encoding(contentType);

	return encoding ? new TextDecoder(encoding).decode(bytes) : bytes;
}

/**
 * Dropbox-API-Arg must be ASCII; escape non-ASCII characters.
 * @param {any} e
 * @returns {string}
 */
export function encodeArg(e) {
	return JSON.stringify(e).replace(/[\u007f-\uffff]/g, c => `\\u${ c.charCodeAt(0).toString(16).padStart(4, '0') }`);
}

/**
 * Converts request data to bytes, JSON-encoding objects when appropriate.
 * @param {any} data
 * @param {string} [contentType]
 * @returns {Uint8Array}
 */
export function toBytes(data, contentType) {
	if ((contentType || '').startsWith('application/json'))
		return new TextEncoder().encode(JSON.stringify(data));

	if (typeof data === 'string')
		return new TextEncoder().encode(data);

	if (data instanceof Uint8Array)
		return data;

	return new Uint8Array(data);
}

/**
 * @param {string|null|undefined} e
 * @returns {string|null|undefined}
 */
export function unquote(e) {
	return e ? e.replace(/^\"/i, '').replace(/\"$/i, '') : e;
}


// HTTP

/**
 * @param {string} token
 * @param {string} endpoint
 * @param {any} [body]
 * @returns {Promise<Response>}
 */
export function api(token, endpoint, body) {
	return request(token, `${ apiURL }${ endpoint }`, {
		'Content-Type': 'application/json',
	}, body === undefined ? undefined : JSON.stringify(body));
}

/**
 * @param {string} token
 * @param {string} endpoint
 * @param {any} arg
 * @param {RequestInit['body']} [body]
 * @returns {Promise<Response>}
 */
export function content(token, endpoint, arg, body) {
	return request(token, `${ contentURL }${ endpoint }`, {
		'Content-Type': 'application/octet-stream',
		'Dropbox-API-Arg': encodeArg(arg),
	}, body);
}

/**
 * @param {Response} res
 * @returns {Promise<import('./types').DropboxConflict>}
 */
export async function parseConflict(res) {
	const body = await res.json().catch(() => ({}));
	const error = new Error(body.error_summary || 'dropbox conflict');

	return {
		body,
		error: Object.assign(error, {
			status: res.status,
			body,
		}),
		notFound: (body.error_summary || '').includes('not_found'),
	};
}

/**
 * @param {Response} res
 * @returns {Promise<import('./types').DropboxError>}
 */
export async function parseError(res) {
	const body = await res.json().catch(() => ({}));
	const error = new Error(body.error_summary || `dropbox status ${ res.status }`);

	return Object.assign(error, {
		status: res.status,
		body,
	});
}

/**
 * @param {string} token
 * @param {string} url
 * @param {Record<string, string>} headers
 * @param {RequestInit['body']} [body]
 * @returns {Promise<Response>}
 */
export function request(token, url, headers, body) {
	return fetch(url, {
		method: 'POST',
		headers: Object.assign({
			'Authorization': `Bearer ${ token }`,
		}, headers),
		body,
	});
}

// PATHS

/**
 * Canonical key for a folder path.
 * @param {string} [e]
 * @returns {string}
 */
export function folderKey(e) {
	e = normalize(e);
	return e ? `${ e }/` : '/';
}

/**
 * Normalize a remoteStorage path for Dropbox.
 * @param {string} [e]
 * @returns {string}
 */
export function normalize(e) {
	e = (e || '').trim().replace(/\/+$/, '');

	if (!e)
		return '';

	return e.startsWith('/') ? e : `/${ e }`;
}

/**
 * Returns the parent folder of a remoteStorage target.
 * @param {string} target
 * @returns {string}
 */
export function parentPath(target) {
	const parts = normalize(target).split('/').filter(Boolean);

	parts.pop();

	return parts.length ? `/${ parts.join('/') }` : '/';
}

/**
 * Map a remoteStorage target to a Dropbox path under an optional root.
 * @param {string} [root]
 * @param {string} [target]
 * @returns {string}
 */
export function path(root, target) {
	root = normalize(root);
	target = normalize(target);

	return target ? `${ root }${ target }` : root;
}

/**
 * Convert a Dropbox path back to a remoteStorage target under `root`.
 * @param {string} [root]
 * @param {string} target
 * @returns {string}
 */
export function targetFromPath(root, target) {
	root = normalize(root);
	target = normalize(target) || '/';

	if (!root || target === root)
		return target === root ? '/' : target;

	return target.startsWith(`${ root }/`) ? target.slice(root.length) : target;
}
