// FILESYSTEM

export interface Filesystem {
	_path(target: string): string;
	put(params: PutParams): Promise<void>;
	get(params: GetParams): Promise<string | Uint8Array>;
	meta(params: MetaParams): Promise<HoldMeta | null>;
	remove(params: RemoveParams): Promise<void>;
	list(params: ListParams): Promise<Record<string, HoldMeta>>;
	erase(): Promise<void>;
}

/**
 * Metadata passed to/from the remoteStorage middleware.
 */
export interface HoldMeta {
	ETag?: string;
	'Content-Length'?: number;
	'Content-Type'?: string;
	'Last-Modified'?: string;
}

// PARAMS

export interface GetParams {
	target: string;
	contentType?: string;
}

export interface ListParams {
	target: string;
}

export interface MetaParams {
	target: string;
	isFolderRequest?: boolean;
}

export interface PutParams {
	target: string;
	data: any;
	breadcrumbs?: string[];
	meta: HoldMeta;
}

export interface RemoveParams {
	target: string;
	breadcrumbs?: string[];
}
