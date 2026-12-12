import { BUILD_VERSION } from './appPaths';

/** Where the packaged app is released. */
export const RELEASES_REPO = 'KhoaDayy/sc-gate-dl';
const CHECK_INTERVAL_MS = 15 * 60 * 1000;

/** A release's notes, as written on GitHub (Markdown). */
export type ReleaseNote = {
	tag: string;
	/** When it was published, ISO 8601. */
	date: string | null;
	body: string;
	url: string | null;
};

export type AppRelease = {
	/** The release this app was built for; null when run from source. */
	version: string | null;
	/** The newest published release, or null when unknown. */
	latest: string | null;
	/** Its page on GitHub, where the installer is. */
	url: string | null;
	outdated: boolean;
	/**
	 * What changed: every release newer than this app, newest first, or this
	 * app's own release when it is the newest.
	 */
	notes: ReleaseNote[];
};

const MAX_NOTES = 10;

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

type GitHubRelease = {
	tag_name?: unknown;
	html_url?: unknown;
	body?: unknown;
	published_at?: unknown;
	draft?: unknown;
	prerelease?: unknown;
};

function toNote(release: GitHubRelease & { tag_name: string }): ReleaseNote {
	return {
		tag: release.tag_name,
		date:
			typeof release.published_at === 'string' ? release.published_at : null,
		body: typeof release.body === 'string' ? release.body.trim() : '',
		url: typeof release.html_url === 'string' ? release.html_url : null,
	};
}

/** Asks GitHub for the published releases and compares them with `version`. */
export async function checkLatestRelease(
	version: string | null,
	fetcher: typeof fetch = fetch,
): Promise<AppRelease> {
	const unknown = {
		version,
		latest: null,
		url: null,
		outdated: false,
		notes: [],
	};
	if (!version) return unknown;
	try {
		const response = await fetcher(
			`https://api.github.com/repos/${RELEASES_REPO}/releases?per_page=30`,
			{
				headers: {
					Accept: 'application/vnd.github+json',
					'User-Agent': 'sc-gate-dl',
				},
				signal: AbortSignal.timeout(10_000),
			},
		);
		if (!response.ok) return unknown;
		const list = (await response.json()) as unknown;
		if (!Array.isArray(list)) return unknown;
		const releases = (list as GitHubRelease[])
			.filter(
				(r): r is GitHubRelease & { tag_name: string } =>
					typeof r?.tag_name === 'string' &&
					parseVersion(r.tag_name) !== null &&
					r.draft !== true &&
					r.prerelease !== true,
			)
			.sort((a, b) =>
				isNewerVersion(a.tag_name, b.tag_name)
					? -1
					: isNewerVersion(b.tag_name, a.tag_name)
						? 1
						: 0,
			);
		const newest = releases[0];
		if (!newest) return unknown;
		const outdated = isNewerVersion(newest.tag_name, version);
		const notes = outdated
			? releases.filter((r) => isNewerVersion(r.tag_name, version))
			: releases.filter(
					(r) =>
						!isNewerVersion(r.tag_name, version) &&
						!isNewerVersion(version, r.tag_name),
				);
		return {
			version,
			latest: newest.tag_name,
			url: typeof newest.html_url === 'string' ? newest.html_url : null,
			outdated,
			notes: notes.slice(0, MAX_NOTES).map(toNote),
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
