import { describe, expect, spyOn, test } from 'bun:test';
import { SoundcloudClient } from './soundcloud';

type Page = { collection: unknown[]; next_href?: string | null };

describe('SoundcloudClient.cleanup', () => {
	test('removes activity from every page, not just the first', async () => {
		const firstPages: Record<string, Page> = {
			'users/1/followings': {
				collection: [{ id: 10, username: 'a' }],
				next_href: 'https://api-v2.soundcloud.com/users/1/followings?cursor=2',
			},
			'users/1/likes': {
				collection: [{ track: { id: 20, title: 'a' } }],
				next_href: 'https://api-v2.soundcloud.com/users/1/likes?cursor=2',
			},
			'users/1/comments': {
				collection: [{ id: 30 }],
				next_href: 'https://api-v2.soundcloud.com/users/1/comments?cursor=2',
			},
			'me/track_reposts/ids': {
				collection: [40],
				next_href:
					'https://api-v2.soundcloud.com/me/track_reposts/ids?cursor=2',
			},
		};
		const secondPages: Record<string, Page> = {
			'/users/1/followings': { collection: [{ id: 11, username: 'b' }] },
			'/users/1/likes': { collection: [{ track: { id: 21, title: 'b' } }] },
			'/users/1/comments': { collection: [{ id: 31 }] },
			'/me/track_reposts/ids': { collection: [41] },
		};
		const deleted: string[] = [];
		const api = {
			getV2: async (endpoint: string) =>
				endpoint === 'me' ? { id: 1 } : firstPages[endpoint],
			getURL: async (url: string, params: Record<string, string>) =>
				params.cursor === '2' ? secondPages[new URL(url).pathname] : undefined,
			deleteV2: async (endpoint: string) => {
				deleted.push(endpoint);
				return {};
			},
		};
		const client = new SoundcloudClient({
			credentials: { clientId: 'id', oauthToken: 'token' },
		});
		(client as unknown as { soundcloud: { api: typeof api } }).soundcloud = {
			api,
		};

		const originalLog = console.log;
		console.log = () => {};
		try {
			expect(await client.cleanup(false)).toEqual({
				unfollowed: 2,
				unliked: 2,
				deletedComments: 2,
				deletedReposts: 2,
				failed: 0,
				firstError: null,
			});
		} finally {
			console.log = originalLog;
		}
		expect(deleted).toEqual([
			'me/followings/10',
			'me/followings/11',
			'users/1/track_likes/20',
			'users/1/track_likes/21',
			'comments/30',
			'comments/31',
			'me/track_reposts/40',
			'me/track_reposts/41',
		]);
	});
});

describe('SoundcloudClient.cleanup errors', () => {
	test('counts an item that is already gone, and reports a real failure in one line', async () => {
		const pages: Record<string, Page> = {
			'users/1/followings': { collection: [] },
			'users/1/likes': { collection: [] },
			'users/1/comments': { collection: [] },
			'me/track_reposts/ids': { collection: [40, 41, 42] },
		};
		const api = {
			getV2: async (endpoint: string) =>
				endpoint === 'me' ? { id: 1 } : pages[endpoint],
			getURL: async () => undefined,
			deleteV2: async (endpoint: string) => {
				// How soundcloud.ts reports HTTP errors.
				if (endpoint.endsWith('/41')) throw new Error('Status code 404');
				if (endpoint.endsWith('/42')) throw new Error('Status code 500');
				return '';
			},
		};
		const client = new SoundcloudClient({
			credentials: { clientId: 'id', oauthToken: 'token' },
		});
		(client as unknown as { soundcloud: { api: typeof api } }).soundcloud = {
			api,
		};

		const lines: string[] = [];
		const originalLog = console.log;
		const originalError = console.error;
		console.log = (...args: unknown[]) => lines.push(args.join(' '));
		console.error = (...args: unknown[]) => lines.push(args.join(' '));
		try {
			expect((await client.cleanup(false))?.deletedReposts).toBe(2);
		} finally {
			console.log = originalLog;
			console.error = originalError;
		}
		expect(lines).toContain('✓ Deleted repost 40');
		expect(lines).toContain('✓ Deleted repost 41 (already gone)');
		expect(lines).toContain('✗ Failed to delete repost 42: Status code 500');
	});
});

describe('SoundcloudClient cleanup when SoundCloud blocks Bun', () => {
	test('retries a refused delete the way a browser sends it, and reports what still failed', async () => {
		const pages: Record<string, Page> = {
			'users/1/followings': { collection: [{ id: 10, username: 'a' }] },
			'users/1/likes': { collection: [{ track: { id: 20, title: 'a' } }] },
			'users/1/comments': { collection: [] },
			'me/track_reposts/ids': { collection: [] },
		};
		const api = {
			getV2: async (endpoint: string) =>
				endpoint === 'me' ? { id: 1 } : pages[endpoint],
			getURL: async () => undefined,
			deleteV2: async () => {
				throw new Error('Status code 403');
			},
		};
		const client = new SoundcloudClient({
			credentials: { clientId: 'id', oauthToken: 'token' },
		});
		const retried: string[] = [];
		Object.assign(client as unknown as Record<string, unknown>, {
			soundcloud: { api },
			chromeTlsMutate: async (_method: string, endpoint: string) => {
				retried.push(endpoint);
				return endpoint.startsWith('me/followings')
					? { status: 204, body: '' }
					: { status: 403, body: '{"url":"https://geo.captcha-delivery.com"}' };
			},
		});

		const quiet = silence();
		try {
			const result = await client.cleanup(false);
			expect(result?.unfollowed).toBe(1);
			expect(result?.unliked).toBe(0);
			expect(result?.failed).toBe(1);
			expect(result?.firstError).toContain('DataDome');
		} finally {
			quiet();
		}
		expect(retried).toEqual(['me/followings/10', 'users/1/track_likes/20']);
	});
});

describe('SoundcloudClient.cleanupTrack', () => {
	test('undoes only what the gate did for that one track', async () => {
		const pages: Record<string, Page> = {
			'users/1/followings': {
				collection: [
					{ id: 10, username: 'kept' },
					{ id: 11, username: 'uploader' },
					{ id: 12, username: 'gate extra' },
				],
			},
			'users/1/comments': {
				collection: [
					{ id: 30, track_id: 99 },
					{ id: 31, track_id: 5 },
				],
			},
		};
		const deleted: string[] = [];
		const api = {
			getV2: async (endpoint: string) =>
				endpoint === 'me' ? { id: 1 } : pages[endpoint],
			getURL: async () => undefined,
			deleteV2: async (endpoint: string) => {
				deleted.push(endpoint);
				if (endpoint.startsWith('me/track_reposts')) {
					throw new Error('Status code 404');
				}
				return '';
			},
		};
		const client = new SoundcloudClient({
			credentials: { clientId: 'id', oauthToken: 'token' },
		});
		Object.assign(client as unknown as Record<string, unknown>, {
			soundcloud: { api },
			getTrack: async () => ({ id: 99, title: 't', user: { id: 11 } }),
		});

		const quiet = silence();
		try {
			expect(
				await client.cleanupTrack(
					'https://soundcloud.com/a/t',
					new Set([10, 11]),
				),
			).toEqual({
				unfollowed: 2,
				unliked: 1,
				deletedComments: 1,
				deletedReposts: 0,
				failed: 0,
				firstError: null,
			});
		} finally {
			quiet();
		}
		expect(deleted).toEqual([
			'me/followings/11',
			'me/followings/12',
			'users/1/track_likes/99',
			'comments/30',
			'me/track_reposts/99',
		]);
	});

	test('without a record of earlier follows, unfollows only the uploader', async () => {
		const deleted: string[] = [];
		const api = {
			getV2: async (endpoint: string) => {
				if (endpoint === 'me') return { id: 1 };
				if (endpoint === 'users/1/followings') {
					return {
						collection: [
							{ id: 10, username: 'kept' },
							{ id: 11, username: 'uploader' },
						],
					};
				}
				return { collection: [] };
			},
			getURL: async () => undefined,
			deleteV2: async (endpoint: string) => {
				deleted.push(endpoint);
				return '';
			},
		};
		const client = new SoundcloudClient({
			credentials: { clientId: 'id', oauthToken: 'token' },
		});
		Object.assign(client as unknown as Record<string, unknown>, {
			soundcloud: { api },
			getTrack: async () => ({ id: 99, title: 't', user: { id: 11 } }),
		});
		const quiet = silence();
		try {
			await client.cleanupTrack('https://soundcloud.com/a/t', null);
		} finally {
			quiet();
		}
		expect(deleted.filter((e) => e.startsWith('me/followings'))).toEqual([
			'me/followings/11',
		]);
	});
});

function silence(): () => void {
	const log = console.log;
	const error = console.error;
	console.log = () => {};
	console.error = () => {};
	return () => {
		console.log = log;
		console.error = error;
	};
}

describe('SoundcloudClient.searchTracks', () => {
	test('sends only the client ID, so an expired login cannot break search', async () => {
		let request: Request | undefined;
		const fetch = spyOn(globalThis, 'fetch').mockImplementation(
			Object.assign(
				async (input: string | URL | Request, init?: RequestInit) => {
					request = new Request(input, init);
					return Response.json({ collection: [], next_href: null });
				},
				{ preconnect: globalThis.fetch.preconnect },
			),
		);
		try {
			const client = new SoundcloudClient({
				credentials: { clientId: 'client', oauthToken: 'expired' },
			});
			await client.searchTracks('flickermood', 5, 10);
		} finally {
			fetch.mockRestore();
		}

		const url = new URL(request?.url ?? '');
		expect(url.pathname).toBe('/search/tracks');
		expect(Object.fromEntries(url.searchParams)).toEqual({
			q: 'flickermood',
			limit: '5',
			offset: '10',
			client_id: 'client',
		});
		expect(request?.headers.get('Authorization')).toBeNull();
	});
});

describe('SoundcloudClient.checkLogin', () => {
	function mockFetch(respond: (url: URL) => Response | Promise<Response>) {
		const requests: Request[] = [];
		const fetch = spyOn(globalThis, 'fetch').mockImplementation(
			Object.assign(
				async (input: string | URL | Request, init?: RequestInit) => {
					const request = new Request(input, init);
					requests.push(request);
					return respond(new URL(request.url));
				},
				{ preconnect: globalThis.fetch.preconnect },
			),
		);
		return { requests, restore: () => fetch.mockRestore() };
	}

	async function check(respond: (url: URL) => Response | Promise<Response>) {
		const fetch = mockFetch(respond);
		try {
			const state = await new SoundcloudClient({
				credentials: { clientId: 'client', oauthToken: 'token' },
			}).checkLogin();
			return { state, requests: fetch.requests };
		} finally {
			fetch.restore();
		}
	}

	test('reads /me once with the account token', async () => {
		const { state, requests } = await check(() => Response.json({ id: 1 }));
		expect(state).toBe('valid');
		expect(requests).toHaveLength(1);
		expect(requests[0]?.url).toBe(
			'https://api-v2.soundcloud.com/me?client_id=client',
		);
		expect(requests[0]?.headers.get('Authorization')).toBe('OAuth token');
	});

	test('only a rejection makes the login invalid', async () => {
		for (const [status, expected] of [
			[401, 'invalid'],
			[403, 'invalid'],
			[429, 'unverifiable'],
			[500, 'unverifiable'],
			[503, 'unverifiable'],
		] as const) {
			expect((await check(() => new Response('{}', { status }))).state).toBe(
				expected,
			);
		}
		expect(
			(
				await check(() => {
					throw new TypeError('fetch failed');
				})
			).state,
		).toBe('unverifiable');
	});

	test('a rejected refresh token is invalid, a failing token server is not', async () => {
		const saved = {
			SC_CLIENT_ID: process.env.SC_CLIENT_ID,
			SC_OAUTH_TOKEN: process.env.SC_OAUTH_TOKEN,
			SC_REFRESH_TOKEN: process.env.SC_REFRESH_TOKEN,
		};
		try {
			for (const [status, expected] of [
				[400, 'invalid'],
				[401, 'invalid'],
				[429, 'unverifiable'],
				[502, 'unverifiable'],
			] as const) {
				Object.assign(process.env, {
					SC_CLIENT_ID: 'client',
					SC_OAUTH_TOKEN: '',
					// A new seed per case, so each one gets a fresh refresher.
					SC_REFRESH_TOKEN: `check-login-${status}`,
				});
				const fetch = mockFetch(() => new Response('{}', { status }));
				try {
					expect(await new SoundcloudClient().checkLogin()).toBe(expected);
					expect(fetch.requests.map((r) => new URL(r.url).host)).toEqual([
						'secure.soundcloud.com',
					]);
				} finally {
					fetch.restore();
				}
			}
		} finally {
			for (const [key, value] of Object.entries(saved)) {
				if (value === undefined) delete process.env[key];
				else process.env[key] = value;
			}
		}
	});
});
