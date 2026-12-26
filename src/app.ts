import { defineOperationApp } from '@directus/extensions-sdk';

const only = (...actions: string[]) => [{ rule: { _and: [{ action: { _nin: actions } }] }, hidden: true }];

const ACTION_LABELS: Record<string, string> = {
	me: 'Check connection',
	save_draft: 'Save a draft',
	schedule_post: 'Schedule a post',
	next_slot_post: 'Post to the next free slot',
	generate_ideas: 'Generate post ideas',
	list_posts: 'List posts',
};

export default defineOperationApp({
	id: 'supabird',
	name: 'SupaBird',
	icon: 'send',
	description: 'Save drafts, schedule posts, generate ideas and list posts in SupaBird.',
	overview: ({ action }) => [{ label: 'Action', text: ACTION_LABELS[action as string] ?? String(action ?? '') }],
	options: [
		{
			field: 'api_key',
			name: 'SupaBird API key',
			type: 'string',
			meta: {
				width: 'full',
				interface: 'input',
				options: { masked: true, placeholder: 'sb_live_...' },
				note: 'Create it in SupaBird under Profile → API & Apps. Needs a Pro plan or trial.',
			},
		},
		{
			field: 'action',
			name: 'Action',
			type: 'string',
			schema: { default_value: 'save_draft' },
			meta: {
				width: 'full',
				interface: 'select-dropdown',
				options: { choices: Object.entries(ACTION_LABELS).map(([value, text]) => ({ text, value })) },
			},
		},
		{
			field: 'text',
			name: 'Post text',
			type: 'text',
			meta: { width: 'full', interface: 'input-multiline', conditions: only('save_draft', 'schedule_post', 'next_slot_post'), note: 'Use {{ $trigger.payload.title }} style variables to fill it from the flow.' },
		},
		{
			field: 'scheduled_at',
			name: 'Schedule for',
			type: 'string',
			meta: { width: 'full', interface: 'input', conditions: only('schedule_post'), options: { placeholder: '2027-01-15T09:00:00Z' }, note: 'ISO 8601 date and time in the future, at most a year ahead.' },
		},
		{
			field: 'networks',
			name: 'Networks',
			type: 'csv',
			meta: {
				width: 'full',
				interface: 'select-multiple-dropdown',
				conditions: only('save_draft', 'schedule_post', 'next_slot_post'),
				options: { choices: ['x', 'linkedin', 'threads', 'bluesky', 'instagram', 'tiktok', 'facebook', 'all'].map((v) => ({ text: v, value: v })) },
				note: 'Leave empty for the default (X only, or the networks switched on for new posts in a social set).',
			},
		},
		{
			field: 'media_urls',
			name: 'Image URLs',
			type: 'csv',
			meta: { width: 'full', interface: 'tags', conditions: only('save_draft', 'schedule_post', 'next_slot_post'), note: 'Public image URLs, up to 20.' },
		},
		{
			field: 'writing_style',
			name: 'Writing style',
			type: 'string',
			schema: { default_value: 'myStyle' },
			meta: { width: 'half', interface: 'select-dropdown', conditions: only('generate_ideas'), options: { choices: [{ text: 'My style', value: 'myStyle' }, { text: "Creators' style", value: 'creators' }] } },
		},
		{
			field: 'number_of_posts',
			name: 'Number of ideas',
			type: 'integer',
			schema: { default_value: 10 },
			meta: { width: 'half', interface: 'input', conditions: only('generate_ideas'), note: '5 to 20.' },
		},
		{
			field: 'creators',
			name: 'Creators',
			type: 'csv',
			meta: { width: 'full', interface: 'tags', conditions: only('generate_ideas'), note: 'X usernames to learn from (up to 10). Empty = ideas from your own posts.' },
		},
		{
			field: 'instructions',
			name: 'Instructions',
			type: 'text',
			meta: { width: 'full', interface: 'input-multiline', conditions: only('generate_ideas') },
		},
		{
			field: 'list_kind',
			name: 'List',
			type: 'string',
			schema: { default_value: 'scheduled' },
			meta: {
				width: 'half',
				interface: 'select-dropdown',
				conditions: only('list_posts'),
				options: { choices: [{ text: 'Scheduled posts', value: 'scheduled' }, { text: 'Published posts', value: 'published' }, { text: 'Drafts', value: 'drafts' }, { text: 'Saved ideas and posts', value: 'saved' }] },
			},
		},
		{
			field: 'limit',
			name: 'Limit',
			type: 'integer',
			schema: { default_value: 20 },
			meta: { width: 'half', interface: 'input', conditions: only('list_posts'), note: 'Posts per page: up to 100 scheduled, 25 published, 50 drafts or saved.' },
		},
		{
			field: 'social_set',
			name: 'Social set',
			type: 'string',
			meta: { width: 'full', interface: 'input', conditions: only('save_draft', 'schedule_post', 'next_slot_post', 'generate_ideas', 'list_posts'), note: 'Only needed when the account has several social sets: its name, id or a handle.' },
		},
	],
});
