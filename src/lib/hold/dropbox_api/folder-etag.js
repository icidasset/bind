import path from 'node:path';

import { folderKey, normalize, targetFromPath } from './common.js';

/** @type {Map<string, string>} */
const cache = new Map();

const key = (namespace, root, target) => `${ namespace }:${ normalize(root) }:${ folderKey(target) }`;

/**
 * Clears every cached folder ETag for a namespace/root.
 * @param {string} namespace
 * @param {string} [root]
 */
export function clearFolderETags(namespace, root) {
	const prefix = `${ namespace }:${ normalize(root) }:`;

	cache.forEach((_, cacheKey) => cacheKey.startsWith(prefix) && cache.delete(cacheKey));
}

/**
 * Computes or returns the cached Merkle ETag for a folder and its descendants.
 * @param {string} namespace
 * @param {string} [root]
 * @param {string} target
 * @param {(target: string) => Promise<any[]>} list
 * @returns {Promise<string>}
 */
export async function folderETag(namespace, root, target, list) {
	const id = key(namespace, root, target);
	const cached = cache.get(id);

	if (cached)
		return cached;

	const entries = await list(target);

	const parts = await Promise.all(entries.map(async entry => [
		entry['.tag'],
		entry.name,
		entry['.tag'] === 'folder' ? await folderETag(namespace, root, `${ normalize(target) }/${ entry.name }`, list) : entry.rev,
	]));

	parts.sort((a, b) => a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0);

	const etag = await hashETag(JSON.stringify(parts));
	cache.set(id, etag);

	return etag;
}

/**
 * Builds a deterministic SHA-256 ETag from a serialized tree description.
 * @param {string} value
 * @returns {Promise<string>}
 */
export async function hashETag(value) {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));

	return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Invalidates a changed path plus all of its ancestor folders.
 * @param {string} namespace
 * @param {string} [root]
 * @param {string} target
 */
export function invalidateFolderETags(namespace, root, target) {
	cache.forEach((_, cacheKey) => cacheKey.startsWith(key(namespace, root, target)) && cache.delete(cacheKey));

	let current = path.posix.dirname(normalize(target) || '/');

	while (true) {
		cache.delete(key(namespace, root, current));

		if (current === '/')
			break;

		current = path.posix.dirname(current);
	}
}

/**
 * Seeds folder ETags from a recursive Dropbox listing.
 * @param {string} namespace
 * @param {string} [root]
 * @param {any[]} entries
 * @returns {Promise<void>}
 */
export async function seedFolderETags(namespace, root, entries) {
	/** @type {Map<string, any[]>} */
	const folders = new Map();

	const ensure = target => {
		const normalized = normalize(target);

		if (!folders.has(normalized))
			folders.set(normalized, []);

		return folders.get(normalized);
	};

	ensure('/');

	entries
		.filter(entry => entry['.tag'] !== 'deleted')
		.forEach(entry => {
			const target = targetFromPath(root, entry.path_display || entry.path_lower);

			if (entry['.tag'] === 'folder')
				ensure(target);

			ensure(path.posix.dirname(normalize(target) || '/')).push(Object.assign({}, entry, { target }));
		});

	const hashFolder = async target => {
		target = normalize(target);

		const children = folders.get(target) || [];

		const parts = await Promise.all(children.map(async entry => [
			entry['.tag'],
			entry.name,
			entry['.tag'] === 'folder' ? await hashFolder(entry.target) : entry.rev,
		]));

		parts.sort((a, b) => a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0);

		const etag = await hashETag(JSON.stringify(parts));
		cache.set(key(namespace, root, target), etag);

		return etag;
	};

	await hashFolder('/');
}
