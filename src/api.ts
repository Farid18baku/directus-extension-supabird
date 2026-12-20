/// <reference types="@directus/extensions/api.d.ts" />
import { request, sleep } from 'directus:api';
import type { SandboxOperationConfig } from 'directus:api';
import { run } from './run';

const operation: SandboxOperationConfig = {
	id: 'supabird',
	handler: (options) => run(options as any, { request: request as any, sleep: sleep as any }),
};

export default operation;
