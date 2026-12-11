// ERRORS

export interface DropboxConflict {
	body: DropboxErrorPayload;
	error: DropboxError;
	notFound: boolean;
}

export type DropboxError = Error & {
	status: number;
	body: DropboxErrorPayload;
};

export interface DropboxErrorPayload {
	error_summary?: string;
	[key: string]: unknown;
}
