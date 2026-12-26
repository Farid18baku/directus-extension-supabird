import { describe, expect, it } from 'vitest';
import { run, SupaBirdError } from '../src/run';

function deps(handler: (url: string, opts: any, n: number) => { status?: number; data?: any }) {
	const calls: { url: string; opts: any }[] = [];
	return {
		calls,
		request: async (url: string, opts: any = {}) => {
			calls.push({ url, opts });
			const r = handler(url, opts, calls.length);
			return { status: r.status ?? 200, data: r.data };
		},
		sleep: async () => {},
	};
}

describe('supabird operation', () => {
	it('needs an API key and makes no call without one', async () => {
		const d = deps(() => ({ data: {} }));
		await expect(run({ action: 'me' }, d)).rejects.toThrow(/missing_credentials/);
		expect(d.calls).toHaveLength(0);
	});

	it('me: GET /v1/me with the bearer key', async () => {
		const d = deps(() => ({ data: { name: 'Mikey' } }));
		expect(await run({ api_key: 'sb_live_x', action: 'me' }, d)).toEqual({ name: 'Mikey' });
		expect(d.calls[0]!.url).toBe('https://api.supabird.io/v1/me');
		expect(d.calls[0]!.opts.headers.Authorization).toBe('Bearer sb_live_x');
	});

	it('save_draft: POST /v1/drafts with text and networks, never /v1/posts', async () => {
		const d = deps(() => ({ status: 201, data: { id: 'd1' } }));
		await run({ api_key: 'k', action: 'save_draft', text: 'hello', networks: ['x', 'LinkedIn'], social_set: 'brand' }, d);
		expect(d.calls).toHaveLength(1);
		expect(d.calls[0]!.url).toBe('https://api.supabird.io/v1/drafts');
		expect(d.calls[0]!.opts.body).toEqual({ text: 'hello', networks: ['x', 'linkedin'], social_set: 'brand' });
	});

	it('save_draft: thread and media from comma strings or JSON strings', async () => {
		const d = deps(() => ({ status: 201, data: {} }));
		await run({ api_key: 'k', action: 'save_draft', thread: '["one","two"]', media_urls: 'https://a/x.png, https://a/y.png' }, d);
		expect(d.calls[0]!.opts.body).toEqual({ thread: ['one', 'two'], media_urls: ['https://a/x.png', 'https://a/y.png'] });
	});

	it('schedule_post: ISO time; 202 is followed to the job result', async () => {
		const d = deps((url, opts) => (opts.method === 'POST' ? { status: 202, data: { job_id: 'j1' } } : { data: { status: 'completed', result: { id: 'p1' } } }));
		const out = await run({ api_key: 'k', action: 'schedule_post', text: 'later', scheduled_at: '2027-06-01T10:00:00Z' }, d);
		expect(out).toEqual({ id: 'p1' });
		expect(d.calls[0]!.opts.body).toEqual({ text: 'later', scheduled_at: '2027-06-01T10:00:00.000Z' });
		expect(d.calls[1]!.url).toBe('https://api.supabird.io/v1/jobs/j1');
	});

	it('next_slot_post sends next_slot: true', async () => {
		const d = deps(() => ({ status: 201, data: { id: 'p2' } }));
		await run({ api_key: 'k', action: 'next_slot_post', text: 'slot' }, d);
		expect(d.calls[0]!.opts.body).toEqual({ text: 'slot', next_slot: true });
	});

	it('validates before calling the API', async () => {
		const d = deps(() => ({ data: {} }));
		await expect(run({ api_key: 'k', action: 'save_draft', text: ' ' }, d)).rejects.toThrow(/no_text/);
		await expect(run({ api_key: 'k', action: 'schedule_post', text: 'a' }, d)).rejects.toThrow(/no_time/);
		await expect(run({ api_key: 'k', action: 'schedule_post', text: 'a', scheduled_at: 'soon' }, d)).rejects.toThrow(/invalid_time/);
		await expect(run({ api_key: 'k', action: 'save_draft', text: 'a', networks: 'myspace' }, d)).rejects.toThrow(/invalid_network/);
		expect(d.calls).toHaveLength(0);
	});

	it('generate_ideas polls until completed and returns the ideas', async () => {
		let polls = 0;
		const d = deps((url, opts) => {
			if (opts.method === 'POST') return { status: 202, data: { job_id: 'jj' } };
			polls++;
			return { data: polls < 3 ? { status: 'running' } : { status: 'completed', posts: [{ id: 'a', content: 'idea' }] } };
		});
		const out = await run({ api_key: 'k', action: 'generate_ideas', creators: '@paulg', number_of_posts: 5, writing_style: 'creators' }, d);
		expect(out).toEqual({ job_id: 'jj', ideas: [{ id: 'a', content: 'idea' }] });
		expect(d.calls[0]!.opts.body).toEqual({ writing_style: 'creators', idea_source: 'creator', creators: ['paulg'], number_of_posts: 5 });
		expect(polls).toBe(3);
	});

	it('generate_ideas: failed job and timeout are errors', async () => {
		const failed = deps((url, opts) => (opts.method === 'POST' ? { status: 202, data: { job_id: 'j' } } : { data: { status: 'failed', error: 'too few posts' } }));
		await expect(run({ api_key: 'k', action: 'generate_ideas' }, failed)).rejects.toThrow(/too few posts/);
		const slow = deps((url, opts) => (opts.method === 'POST' ? { status: 202, data: { job_id: 'j' } } : { data: { status: 'running' } }));
		await expect(run({ api_key: 'k', action: 'generate_ideas', timeout_seconds: 8 }, slow)).rejects.toThrow(/job_timeout/);
	});

	it('list_posts: endpoint per kind with limit, set and cursor', async () => {
		const d = deps(() => ({ data: { data: [], has_more: false, next_cursor: null } }));
		await run({ api_key: 'k', action: 'list_posts', list_kind: 'drafts', limit: 5, social_set: 'b', cursor: 'c' }, d);
		expect(d.calls[0]!.url).toBe('https://api.supabird.io/v1/drafts?limit=5&social_set=b&cursor=c');
		await run({ api_key: 'k', action: 'list_posts' }, d);
		await run({ api_key: 'k', action: 'list_posts', list_kind: 'published', limit: 100 }, d);
		expect(d.calls[2]!.url).toBe('https://api.supabird.io/v1/posts/published?limit=25');
		expect(d.calls[1]!.url).toBe('https://api.supabird.io/v1/posts/scheduled?limit=20');
	});

	it('API errors carry status and code', async () => {
		const d = deps(() => ({ status: 402, data: { error: 'plan_required', message: 'Pro or trial needed' } }));
		const err: any = await run({ api_key: "k", action: "me" }, d).catch((e) => e);
		expect(err).toBeInstanceOf(SupaBirdError);
		expect(err.status).toBe(402);
		expect(err.message).toBe('plan_required: Pro or trial needed');
	});

	it('maps the sandbox request() throw on non-2xx to a SupaBird error', async () => {
		const d = {
			calls: [] as any[],
			request: async () => { throw new Error('Request failed with status code 402'); },
			sleep: async () => {},
		};
		const err: any = await run({ api_key: 'k', action: 'me' }, d).catch((e) => e);
		expect(err.status).toBe(402);
		expect(err.message).toMatch(/plan_required/);
	});
});
