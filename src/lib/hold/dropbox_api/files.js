import {
	api,
	content,
	parseConflict,
	parseError,
	toBytes,
	unquote,
} from './common.js';

/**
 * Deletes a file or folder.
 * @param {string} token
 * @param {string} path
 * @returns {Promise<void>}
 */
export async function deletePath(token, path) {
	const res = await api(token, '/files/delete_v2', {
		path,
	});

	if (res.status === 409) {
		const { notFound, error } = await parseConflict(res);

		if (notFound)
			return;

		throw error;
	}

	if (res.status !== 200)
		throw await parseError(res);
}

/**
 * Erases the data under a root path, either by deleting the root folder or its contents.
 * @param {string} token
 * @param {string} path
 * @param {boolean} rooted
 * @returns {Promise<void>}
 */
export async function eraseFiles(token, path, rooted) {
	if (rooted) {
		await deletePath(token, path);
		return;
	}

	const entries = await listEntries(token, path);

	await Promise.all(entries.map(entry => deletePath(token, `${ path }/${ entry.name }`)));
}

/**
 * Reads a file's metadata, returning `null` when it does not exist.
 * @param {string} token
 * @param {string} path
 * @returns {Promise<any|null>}
 */
export async function getMetadata(token, path) {
	const res = await api(token, '/files/get_metadata', {
		path,
	});

	if (res.status === 409) {
		const { notFound, error } = await parseConflict(res);

		if (notFound)
			return null;

		throw error;
	}

	if (res.status !== 200)
		throw await parseError(res);

	return res.json();
}

/**
 * Lists a folder's immediate entries, following pagination.
 * @param {string} token
 * @param {string} path
 * @returns {Promise<any[]>}
 */
export async function listEntries(token, path) {
	let res = await api(token, '/files/list_folder', {
		path,
		recursive: false,
		include_deleted: false,
		include_non_downloadable_files: false,
	});

	if (res.status === 409) {
		const { notFound, error } = await parseConflict(res);

		if (notFound)
			return [];

		throw error;
	}

	if (res.status !== 200)
		throw await parseError(res);

	let json = await res.json();

	const entries = json.entries || [];

	while (json.has_more) {
		res = await api(token, '/files/list_folder/continue', {
			cursor: json.cursor,
		});

		if (res.status !== 200)
			throw await parseError(res);

		json = await res.json();
		entries.push(...(json.entries || []));
	}

	return entries;
}

/**
 * Writes a file and returns the metadata fields to merge into `meta`.
 * @param {string} token
 * @param {string} path
 * @param {any} data
 * @param {any} meta
 * @returns {Promise<Object>}
 */
export async function uploadFile(token, path, data, meta) {
	const buffer = toBytes(data, meta['Content-Type']);
	const ETag = unquote(meta.ETag);

	const res = await content(token, '/files/upload', {
		path,
		mode: ETag ? {
			'.tag': 'update',
			update: ETag,
		} : 'overwrite',
		autorename: false,
		mute: true,
	}, buffer);

	if (res.status !== 200)
		throw await parseError(res);

	const json = await res.json();

	return {
		ETag: json.rev,
		'Content-Length': json.size,
		'Last-Modified': new Date(json.server_modified).toUTCString(),
	};
}
