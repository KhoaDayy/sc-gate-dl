import { BUILD_VERSION } from './appPaths';

/** Where the packaged app is released. */
export const RELEASES_REPO = 'KhoaDayy/sc-gate-dl';
const CHECK_INTERVAL_MS = 15 * 60 * 1000;

export type AppRelease = {
	/** The release this app was built for; null when run from source. */
	version: string | null;
	/** The newest published release, or null when unknown. */
	latest: string | null;
	/** Its page on GitHub, where the zip is. */
	url: string | null;
	outdated: boolean;
};

/** [major, minor, patch] of a tag such as v0.1.2; null for anything else. */
export function parseVersion(tag: string): [number, number, number] | null {
	const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(tag.trim());
	return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

/** Whether release tag `latest` is newer than `current`. */
export function isNewerVersion(latest: string, current: string): boolean {
	const a = parseVersion(latest);
	const b = parseVersion(current);
	if (!a || !b) return false;
	for (let i = 0; i < 3; i++) {
		if (a[i] !== b[i]) return (a[i] ?? 0) > (b[i] ?? 0);
	}
	return false;
}

/** Asks GitHub for the newest release and compares it with `version`. */
export async function checkLatestRelease(
	version: string | null,
	fetcher: typeof fetch = fetch,
): Promise<AppRelease> {
	const unknown = { version, latest: null, url: null, outdated: false };
	if (!version) return unknown;
	try {
		const response = await fetcher(
			`https://api.github.com/repos/${RELEASES_REPO}/releases/latest`,
			{
				headers: {
					Accept: 'application/vnd.github+json',
					'User-Agent': 'sc-gate-dl',
				},
				signal: AbortSignal.timeout(10_000),
			},
		);
		if (!response.ok) return unknown;
		const release = (await response.json()) as {
			tag_name?: unknown;
			html_url?: unknown;
		};
		if (typeof release.tag_name !== 'string') return unknown;
		return {
			version,
			latest: release.tag_name,
			url: typeof release.html_url === 'string' ? release.html_url : null,
			outdated: isNewerVersion(release.tag_name, version),
		};
	} catch {
		return unknown;
	}
}

/** Checks at most every 15 minutes, or now when `refresh` is set. */
export function createReleaseChecker(
	version: string | null = BUILD_VERSION,
	fetcher: typeof fetch = fetch,
) {
	let cached: { at: number; release: Promise<AppRelease> } | null = null;
	return (refresh = false): Promise<AppRelease> => {
		if (refresh || !cached || Date.now() - cached.at > CHECK_INTERVAL_MS) {
			cached = {
				at: Date.now(),
				release: checkLatestRelease(version, fetcher),
			};
		}
		return cached.release;
	};
}
