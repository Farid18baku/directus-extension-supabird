// The logic of the SupaBird operation. It takes `request` and `sleep` as arguments so it runs inside
// Directus's sandbox (where they come from 'directus:api') and in plain Node tests.

export interface Deps {
	request: (url: string, options?: { method?: string; headers?: Record<string, string>; body?: unknown }) => Promise<{ status: number; data: any }>;
	sleep: (ms: number) => Promise<void>;
}

export interface Options {
	api_key?: string;
	action?: 'me' | 'save_draft' | 'schedule_post' | 'next_slot_post' | 'generate_ideas' | 'list_posts';
	text?: string;
	networks?: string[] | string;
	social_set?: string;
	scheduled_at?: string;
	thread?: string[] | string;
	media_urls?: string[] | string;
	writing_style?: 'myStyle' | 'creators';
	creators?: string[] | string;
	number_of_posts?: number | string;
	instructions?: string;
	list_kind?: 'scheduled' | 'published' | 'drafts' | 'saved';
	limit?: number | string;
	cursor?: string;
	timeout_seconds?: number | string;
}

const BASE = 'https://api.supabird.io';
const NETWORKS = ['x', 'linkedin', 'threads', 'bluesky', 'instagram', 'tiktok', 'facebook', 'all'];
const LISTS: Record<string, string> = {
	scheduled: '/v1/posts/scheduled',
	published: '/v1/posts/published',
	drafts: '/v1/drafts',
	saved: '/v1/saved-posts',
};
// The most items the API returns per page; a higher limit is answered with an error.
const MAX_LIMIT: Record<string, number> = { scheduled: 100, published: 25, drafts: 50, saved: 50 };

const HTTP_HINTS: Record<number, [string, string]> = {
	400: ['invalid_request', 'SupaBird rejected the request (400). Check the options.'],
	401: ['invalid_api_key', 'The SupaBird API key is missing, wrong or revoked.'],
	402: ['plan_required', 'The API needs a SupaBird Pro plan or trial (or the credits ran out).'],
	404: ['not_found', 'SupaBird could not find that item (404).'],
	409: ['conflict', 'SupaBird refused the request (409): the account has several social sets (set Social set), the set is paused or no slot is free.'],
	413: ['payload_too_large', 'The request body is over 256 KB.'],
	422: ['request_failed', 'SupaBird could not do it (422): for example the images do not fit a network, or the account has too few posts for "My style" ideas.'],
	429: ['rate_limited', 'Over the SupaBird rate limit (60 requests and 20 writes a minute). Try again later.'],
	500: ['server_error', 'SupaBird had an error (500).'],
	503: ['unavailable', 'SupaBird could not check the key or plan right now. Try again.'],
};

export class SupaBirdError extends Error {
	constructor(public status: number, public code: string, message: string) {
		super(`${code}: ${message}`);
	}
}

// Accepts an array, a comma separated string, or a JSON array in a string (flow variables come through as strings).
function list(v: unknown): string[] {
	if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
	if (typeof v !== 'string' || !v.trim()) return [];
	const s = v.trim();
	if (s.startsWith('[')) {
		try {
			const parsed = JSON.parse(s);
			if (Array.isArray(parsed)) return list(parsed);
		} catch {
			// fall through to comma split
		}
	}
	return s.split(',').map((x) => x.trim()).filter(Boolean);
}

export async function run(options: Options, deps: Deps): Promise<unknown> {
	const key = (options.api_key ?? '').trim();
	if (!key) throw new SupaBirdError(401, 'missing_credentials', 'Set the SupaBird API key in the operation options.');
	const action = options.action ?? 'save_draft';

	async function call(method: 'GET' | 'POST', path: string, body?: unknown, query?: Record<string, unknown>) {
		let url = BASE + path;
		if (query) {
			const qs = Object.entries(query)
				.filter(([, v]) => v !== undefined && v !== null && v !== '')
				.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
				.join('&');
			if (qs) url += '?' + qs;
		}
		let res;
		try {
			res = await deps.request(url, {
				method,
				headers: { Authorization: `Bearer ${key}`, Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
				...(body !== undefined ? { body } : {}),
			});
		} catch (e) {
			// Directus's sandboxed request() throws on non-2xx and only keeps the status in the message.
			const status = Number(/status code (\d{3})/.exec(String((e as Error)?.message ?? e))?.[1]);
			if (!status) throw e;
			const info = HTTP_HINTS[status] ?? ['request_failed', `SupaBird answered ${status}.`];
			throw new SupaBirdError(status, info[0], info[1]);
		}
		if (res.status >= 400) {
			const d = res.data && typeof res.data === 'object' ? res.data : {};
			throw new SupaBirdError(res.status, d.error ?? `http_${res.status}`, d.message ?? `SupaBird answered ${res.status}`);
		}
		return res;
	}

	async function waitForJob(jobId: string) {
		const timeoutMs = (Number(options.timeout_seconds) || 240) * 1000;
		let waited = 0;
		for (;;) {
			const job = (await call('GET', `/v1/jobs/${encodeURIComponent(jobId)}`)).data;
			if (job.status === 'completed') return job;
			if (job.status === 'failed') throw new SupaBirdError(job.http_status ?? 500, 'job_failed', job.error ?? 'The SupaBird job failed.');
			if (waited >= timeoutMs) throw new SupaBirdError(504, 'job_timeout', `Job ${jobId} was still running after ${Math.round(timeoutMs / 1000)} s.`);
			await deps.sleep(4000);
			waited += 4000;
		}
	}

	function postBody() {
		const body: Record<string, unknown> = {};
		const thread = list(options.thread);
		if (thread.length) body['thread'] = thread;
		else if (typeof options.text === 'string' && options.text.trim()) body['text'] = options.text;
		else throw new SupaBirdError(400, 'no_text', 'The post needs text (or a thread).');
		const networks = list(options.networks).map((n) => n.toLowerCase());
		const bad = networks.filter((n) => !NETWORKS.includes(n));
		if (bad.length) throw new SupaBirdError(400, 'invalid_network', `Unknown network: ${bad.join(', ')}.`);
		if (networks.length) body['networks'] = networks;
		if (options.social_set) body['social_set'] = options.social_set;
		const media = list(options.media_urls);
		if (media.length) body['media_urls'] = media;
		return body;
	}

	switch (action) {
		case 'me':
			return (await call('GET', '/v1/me')).data;

		case 'save_draft':
			return (await call('POST', '/v1/drafts', postBody())).data;

		case 'schedule_post': {
			const body = postBody();
			if (!options.scheduled_at) throw new SupaBirdError(400, 'no_time', 'Set the date and time to schedule for.');
			const when = new Date(options.scheduled_at);
			if (isNaN(when.getTime())) throw new SupaBirdError(400, 'invalid_time', `Not a valid date: ${options.scheduled_at}`);
			body['scheduled_at'] = when.toISOString();
			return await post(body);
		}

		case 'next_slot_post': {
			const body = postBody();
			body['next_slot'] = true;
			return await post(body);
		}

		case 'generate_ideas': {
			const creators = list(options.creators).map((c) => c.replace(/^@/, ''));
			const body: Record<string, unknown> = {
				writing_style: options.writing_style ?? 'myStyle',
				idea_source: creators.length ? 'creator' : 'user',
			};
			if (creators.length) body['creators'] = creators;
			if (Number(options.number_of_posts)) body['number_of_posts'] = Number(options.number_of_posts);
			if (options.instructions) body['instructions'] = options.instructions;
			if (options.social_set) body['social_set'] = options.social_set;
			const started = await call('POST', '/v1/ideas', body);
			const job = await waitForJob(started.data.job_id);
			return { job_id: started.data.job_id, ideas: job.posts ?? [] };
		}

		case 'list_posts': {
			const kind = options.list_kind ?? 'scheduled';
			const path = LISTS[kind];
			if (!path) throw new SupaBirdError(400, 'invalid_list', `Unknown list: ${kind}`);
			const res = await call('GET', path, undefined, { limit: Math.min(Number(options.limit) || 20, MAX_LIMIT[kind] ?? 20), social_set: options.social_set, cursor: options.cursor });
			return res.data;
		}

		default:
			throw new SupaBirdError(400, 'invalid_action', `Unknown action: ${action}`);
	}

	async function post(body: Record<string, unknown>) {
		const res = await call('POST', '/v1/posts', body);
		if (res.status === 202) return (await waitForJob(res.data.job_id)).result ?? res.data;
		return res.data;
	}
}
