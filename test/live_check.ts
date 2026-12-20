// Live check of the operation logic against the real SupaBird API (test key read from the secrets file, never printed).
// Never posts: one draft, and one post scheduled ~300 days out that is deleted at once.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { run } from '../src/run';

const key = readFileSync(process.env['SUPABIRD_KEY_FILE'] ?? resolve(import.meta.dirname, '../../../_shared/secrets/supabird-test-api-key.txt'), 'utf8').trim();
// Same shape as the sandbox's request(): { status, data }.
const request = async (url: string, o: any = {}) => {
	const res = await fetch(url, { method: o.method, headers: o.headers, body: o.body !== undefined ? JSON.stringify(o.body) : undefined });
	const t = await res.text();
	return { status: res.status, data: t ? JSON.parse(t) : null };
};
const deps = { request, sleep: (ms: number) => new Promise<void>((r) => setTimeout(r, ms)) };
let failed = 0;
const check = (name: string, ok: boolean, extra = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ' - ' + extra : ''}`); };

const me: any = await run({ api_key: key, action: 'me' }, deps);
check('me', !!me.name, `${me.name} ${me.plan}`);
for (const k of ['scheduled', 'published', 'drafts', 'saved'] as const) {
	const l: any = await run({ api_key: key, action: 'list_posts', list_kind: k, limit: 3 }, deps);
	check('list ' + k, Array.isArray(l.data), l.data.length + ' items');
}
const draft: any = await run({ api_key: key, action: 'save_draft', text: 'Directus integration test draft, not for posting.' }, deps);
check('save draft', !!draft.id, draft.id);
const when = new Date(Date.now() + 300 * 864e5).toISOString();
const post: any = await run({ api_key: key, action: 'schedule_post', text: 'Directus integration test, not for posting.', scheduled_at: when }, deps);
check('schedule 300 days out', post.status === 'scheduled', post.id);
const del = await request('https://api.supabird.io/v1/posts/' + post.id, { method: 'DELETE', headers: { Authorization: 'Bearer ' + key } });
check('unschedule', del.status === 200);
const sched: any = await run({ api_key: key, action: 'list_posts', list_kind: 'scheduled', limit: 100 }, deps);
check('test post gone from scheduled', !sched.data.some((p: any) => p.id === post.id), sched.data.length + ' scheduled');
const ideas: any = await run({ api_key: key, action: 'generate_ideas', writing_style: 'creators', creators: 'paulg', number_of_posts: 5 }, deps);
check('generate ideas', ideas.ideas.length > 0, ideas.ideas.length + ' ideas');
process.exit(failed ? 1 : 0);
