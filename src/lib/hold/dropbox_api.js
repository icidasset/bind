import path from 'node:path';

import {
	contentType as guessContentType,
	decode,
	download,
	normalize,
} from './dropbox_api/common.js';

import {
	clearCursor,
	syncFromCursor,
} from './dropbox_api/cursor.js';

import {
	clearFolderETags,
	folderETag,
	invalidateFolderETags,
} from './dropbox_api/folder-etag.js';

import {
	deletePath,
	getMetadata,
	listEntries,
	uploadFile,
} from './dropbox_api/files.js';

/**
 * @typedef {import('./types').HoldMeta} HoldMeta
 * @typedef {import('./types').PutParams} PutParams
 * @typedef {import('./types').GetParams} GetParams
 * @typedef {import('./types').MetaParams} MetaParams
 * @typedef {import('./types').RemoveParams} RemoveParams
 * @typedef {import('./types').ListParams} ListParams
 * @typedef {import('./types').Filesystem} Filesystem
 */

const mod = {

	/**
	 * Create a Dropbox hold (filesystem).
	 *
	 * NOTE:
	 * App Folder is the default (`root: ''`).
	 * For full Dropbox access, pass a namespace such as `/Bind`.
	 *
	 * @param {Object} params
	 * @param {string} params.token
	 * @param {string} [params.root='']
	 * @param {string} [params.key=params.token] A stable cache namespace, such as an account ID.
	 * @returns {Filesystem}
	 */
	filesystem: ({ token, root = '', key = token }) => ({

		/**
		 * Maps a remoteStorage target to its full Dropbox path under `root`.
		 * @param {string} target
		 * @returns {string}
		 */
		_path: target => {
			const rootPath = normalize(root);
			const targetPath = normalize(target);

			return targetPath ? path.posix.join(rootPath || '/', targetPath) : rootPath;
		},

		/**
		 * Synchronizes the Merkle cache with Dropbox using the root cursor.
		 * @returns {Promise<void>}
		 */
		_syncFromCursor () {
			if (this._synced)
				return Promise.resolve();

			return syncFromCursor({
				token,
				key,
				root,
				path: target => this._path(target),
				onSynced: () => {
					this._synced = true;
				},
			});
		},

		/**
		 * Computes or returns a cached Merkle ETag for a folder and its descendants.
		 * @param {string} target
		 * @returns {Promise<string>}
		 */
		_folderETag (target) {
			return folderETag(key, root, target, target => listEntries(token, this._path(target)));
		},

		/**
		 * Writes a file to Dropbox and updates `meta` with its rev, size, and modification date.
		 * @param {PutParams} params
		 * @returns {Promise<void>}
		 */
		async put (params) {
			const { target, data, meta } = params;

			Object.assign(meta, await uploadFile(token, this._path(target), data, meta));
			invalidateFolderETags(key, root, target);
		},

		/**
		 * Reads a file, returning text for text-like content types and bytes otherwise.
		 * @param {GetParams} params
		 * @returns {Promise<string | Uint8Array>}
		 */
		async get (params) {
			const { target, contentType } = params;

			return decode(await download(token, this._path(target)), contentType);
		},

		/**
		 * Fetches file or folder metadata, returning `null` when the path does not exist.
		 * @param {MetaParams} params
		 * @returns {Promise<HoldMeta | null>}
		 */
		async meta (params) {
			const { target, isFolderRequest } = params;
			const json = await getMetadata(token, this._path(target));

			if (!json)
				return null;

			if (json['.tag'] === 'folder') {
				await this._syncFromCursor();

				return {
					ETag: await this._folderETag(target),
				};
			}

			if (isFolderRequest)
				return {
					ETag: json.rev,
				};

			return {
				ETag: json.rev,
				'Content-Length': json.size,
				'Content-Type': await guessContentType(token, target),
				'Last-Modified': new Date(json.server_modified).toUTCString(),
			};
		},

		/**
		 * Deletes a file or folder and invalidates the ETags of its parent folders.
		 * @param {RemoveParams} params
		 * @returns {Promise<void>}
		 */
		async remove (params) {
			const { target } = params;

			await deletePath(token, this._path(target));
			invalidateFolderETags(key, root, target);
		},

		/**
		 * Lists a folder as remoteStorage items with per-item metadata.
		 * @param {ListParams} params
		 * @returns {Promise<Record<string, HoldMeta>>}
		 */
		async list (params) {
			const { target } = params;

			await this._syncFromCursor();

			const entries = await listEntries(token, this._path(target));

			return Object.fromEntries(await Promise.all(entries.map(async entry => {
				const child = `${ normalize(target) }/${ entry.name }`;

				if (entry['.tag'] === 'folder')
					return [entry.name + '/', {
						ETag: await this._folderETag(child),
					}];

				return [entry.name, {
					ETag: entry.rev,
					'Content-Length': entry.size,
					'Content-Type': await guessContentType(token, child),
					'Last-Modified': new Date(entry.server_modified).toUTCString(),
				}];
			})));
		},

		/**
		 * Clears local ETag and cursor caches; does not modify Dropbox data.
		 * @returns {Promise<void>}
		 */
		async erase () {
			clearFolderETags(key, root);
			clearCursor(key, root);
			this._synced = false;
		},

	}),

};

export default mod;
