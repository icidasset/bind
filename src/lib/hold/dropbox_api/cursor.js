import {
	api,
	normalize,
	parseConflict,
	parseError,
	targetFromPath,
} from './common.js';

import {
	clearFolderETags,
	invalidateFolderETags,
	seedFolderETags,
} from './folder-etag.js';

/** @type {Map<string, string>} */
const cursors = new Map();

/** @type {Map<string, Promise<void>>} */
const syncs = new Map();

const id = (key, root) => `${ key }:${ normalize(root) }`;

/**
 * @param {string} key
 * @param {string} [root]
 */
export function clearCursor(key, root) {
	cursors.delete(id(key, root));
}

/**
 * @param {string} key
 * @param {string} [root]
 * @returns {string|undefined}
 */
export function getCursor(key, root) {
	return cursors.get(id(key, root));
}

/**
 * @param {string} key
 * @param {string} [root]
 * @param {string} cursor
 */
export function setCursor(key, root, cursor) {
	cursors.set(id(key, root), cursor);
}

/**
 * Synchronizes a namespace with Dropbox changes using the stored cursor.
 * @param {Object} params
 * @param {string} params.token
 * @param {string} params.key
 * @param {string} [params.root]
 * @param {(target: string) => string} params.path
 * @param {() => void} params.onSynced
 * @returns {Promise<void>}
 */
export function syncFromCursor({ token, key, root, path, onSynced }) {
	const syncId = id(key, root);

	if (!syncs.has(syncId))
		syncs.set(syncId, run({ token, key, root, path }).finally(() => syncs.delete(syncId)));

	return syncs.get(syncId).then(onSynced);
}

/**
 * @param {Object} params
 * @param {string} params.token
 * @param {string} params.key
 * @param {string} [params.root]
 * @param {(target: string) => string} params.path
 * @returns {Promise<void>}
 */
async function run({ token, key, root, path }) {
	const cursor = getCursor(key, root);

	if (cursor)
		await delta({ token, key, root, path, cursor });
	else
		await initialize({ token, key, root, path });
}

/**
 * @param {Object} params
 * @param {string} params.token
 * @param {string} params.key
 * @param {string} [params.root]
 * @param {(target: string) => string} params.path
 * @returns {Promise<void>}
 */
async function initialize({ token, key, root, path }) {
	let res = await api(token, '/files/list_folder', {
		path: path('/'),
		recursive: true,
		include_deleted: true,
		include_non_downloadable_files: false,
	});

	if (res.status !== 200)
		throw await parseError(res);

	let json = await res.json();

	const entries = [...(json.entries || [])];
	let cursor = json.cursor;

	while (json.has_more) {
		res = await api(token, '/files/list_folder/continue', {
			cursor,
		});

		if (res.status !== 200)
			throw await parseError(res);

		json = await res.json();
		entries.push(...(json.entries || []));
		cursor = json.cursor;
	}

	clearFolderETags(key, root);
	await seedFolderETags(key, root, entries);
	setCursor(key, root, cursor);
}

/**
 * @param {Object} params
 * @param {string} params.token
 * @param {string} params.key
 * @param {string} [params.root]
 * @param {(target: string) => string} params.path
 * @param {string} params.cursor
 * @returns {Promise<void>}
 */
async function delta({ token, key, root, path, cursor }) {
	let res = await api(token, '/files/list_folder/continue', {
		cursor,
	});

	if (res.status === 409) {
		const { body, error } = await parseConflict(res);
		const reset = (body.error_summary || '').includes('reset') || (body.error && body.error['.tag'] === 'reset');

		if (reset) {
			clearCursor(key, root);
			await initialize({ token, key, root, path });
			return;
		}

		throw error;
	}

	if (res.status !== 200)
		throw await parseError(res);

	let json = await res.json();

	const entries = [...(json.entries || [])];
	let next = json.cursor;

	while (json.has_more) {
		res = await api(token, '/files/list_folder/continue', {
			cursor: next,
		});

		if (res.status !== 200)
			throw await parseError(res);

		json = await res.json();
		entries.push(...(json.entries || []));
		next = json.cursor;
	}

	entries.forEach(entry => invalidateFolderETags(key, root, targetFromPath(root, entry.path_display || entry.path_lower)));
	setCursor(key, root, next);
}
