import type { SoundcloudLoginState } from './soundcloud';

/** Sent with a refused download, so clients can offer the sign-in. */
export const LOGIN_REQUIRED_CODE = 'SOUNDCLOUD_LOGIN_REQUIRED';

/** How long a login SoundCloud accepted is trusted without asking again. */
const VALID_FOR_MS = 5 * 60_000;

export interface LoginGate {
	/** Why downloads are blocked, or null when they may run. */
	blocked(): Promise<'missing' | 'invalid' | null>;
	/** Asks SoundCloud now, whatever is cached. */
	check(): Promise<SoundcloudLoginState>;
	/** Forgets the last answer, such as after a sign-in. */
	reset(): void;
}

/**
 * Decides whether downloads may run. Only a missing or refused login blocks
 * them: when SoundCloud cannot be reached, the login may still be fine. A
 * blocked answer is never cached, so signing in takes effect at once.
 */
export function createLoginGate({
	hasLogin,
	checkLogin,
	now = Date.now,
}: {
	hasLogin: () => boolean;
	checkLogin: () => Promise<SoundcloudLoginState>;
	now?: () => number;
}): LoginGate {
	let validUntil = 0;
	let running: Promise<SoundcloudLoginState> | null = null;

	const reset = () => {
		validUntil = 0;
		running = null;
	};

	const check = (): Promise<SoundcloudLoginState> => {
		// Adding many tracks at once shares one request.
		if (running) return running;
		const mine: Promise<SoundcloudLoginState> = checkLogin()
			.then((state) => {
				// A reset meanwhile means this answer is about an older login.
				if (running === mine) {
					validUntil = state === 'valid' ? now() + VALID_FOR_MS : 0;
				}
				return state;
			})
			.finally(() => {
				if (running === mine) running = null;
			});
		running = mine;
		return mine;
	};

	return {
		check,
		reset,
		async blocked() {
			if (!hasLogin()) return 'missing';
			if (now() < validUntil) return null;
			const state = await check();
			return state === 'missing' || state === 'invalid' ? state : null;
		},
	};
}

/** What to tell the person whose download was refused. */
export function loginRequiredMessage(
	state: 'missing' | 'invalid',
	desktop: boolean,
): string {
	const reason =
		state === 'missing'
			? 'You are not signed in to SoundCloud.'
			: 'Your SoundCloud sign-in no longer works.';
	const fix = desktop
		? 'Sign in under Settings → Accounts to download.'
		: 'Run `bun start --login` on the server, then restart it.';
	return `${reason} ${fix}`;
}
