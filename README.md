# SupaBird for Directus Flows

A [Directus](https://directus.io) Flows operation for [SupaBird](https://supabird.io), your social media growth agent. When something happens in your project (a new article, a published product, a webhook), save a draft, schedule a post, generate post ideas or list posts in SupaBird, without leaving Flows.

![A flow that saves a SupaBird draft for each new article](https://raw.githubusercontent.com/Farid18baku/directus-extension-supabird/main/screenshots/01-flow-with-supabird-operation.png)

## What it does

One operation, **SupaBird**, with these actions:

| Action | What it does | API |
| --- | --- | --- |
| Check connection | Returns the account behind the key | `GET /v1/me` |
| Save a draft | Puts a post in your SupaBird Drafts. Nothing goes out | `POST /v1/drafts` |
| Schedule a post | Schedules a post for a date and time | `POST /v1/posts` |
| Post to the next free slot | Adds a post to your next free posting slot | `POST /v1/posts` |
| Generate post ideas | Asks SupaBird for 5 to 20 ideas and waits for the result | `POST /v1/ideas`, `GET /v1/jobs/{id}` |
| List posts | Scheduled, published, drafts or saved ideas, newest first, with paging | `GET /v1/posts/scheduled`, `/posts/published`, `/drafts`, `/saved-posts` |

Posts can go to X, LinkedIn, Threads, Bluesky, Instagram, TikTok and Facebook Pages (the networks your SupaBird account has connected). Text, a thread, image URLs, networks and the social set are options; use flow variables such as `{{ $trigger.payload.title }}` to fill them. The operation returns SupaBird's answer to the next operation in the flow (`{{ $last.id }}`).

![The SupaBird operation's options](https://raw.githubusercontent.com/Farid18baku/directus-extension-supabird/main/screenshots/02-operation-options.png)

## You need

- A SupaBird account. SupaBird is a paid app with a free trial; there is no free plan. Without a plan or trial the API answers `402 plan_required`: https://supabird.io
- A SupaBird API key: in SupaBird open **Profile → API & Apps** and create a key (starts with `sb_live_`, shown once).
- Directus 11 or 12 (tested on 11.17.4 and 12.7.0). The extension runs in Directus's extension sandbox and may only call `https://api.supabird.io`.

## Install

From the Directus Marketplace (**Settings → Marketplace**, search "SupaBird"), or with npm in your Directus project:

```
npm install directus-extension-supabird
```

Restart Directus. In a flow, add an operation and pick **SupaBird**.

## Notes

- **The API key is an operation option**, stored with the flow in your database like every other operation option (masked in the editor). Give the flow's editors only the access you want them to have with that key. Rotate it any time in SupaBird.
- **Errors** end the operation on its *reject* path. The message starts with SupaBird's code, for example `plan_required`, `invalid_api_key`, `rate_limited`. Directus's sandbox only hands the extension the HTTP status of a failed call, so the text is a standard explanation for that status, not SupaBird's own message.
- Limits: 60 requests a minute and 20 writes a minute per key. Idea generation costs credits from your SupaBird wallet (one idea is $0.01), and "My style" needs enough of your own posts; otherwise choose "Creators' style" and name creators.
- The API has no webhooks, so there is no SupaBird trigger. Use a Directus schedule trigger with *List posts*.
- No post-now action: use SupaBird, or *Schedule a post*.

## Develop

```
npm install
npm test           # unit tests (vitest)
npm run build      # directus-extension build
```

## Links

SupaBird https://supabird.io · API docs https://api.supabird.io/v1/docs · Issues https://github.com/Farid18baku/directus-extension-supabird/issues · Privacy https://supabird.io/privacy · Terms https://supabird.io/terms

MIT licence.
