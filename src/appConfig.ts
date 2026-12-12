/**
 * The `.env` settings the desktop app edits in Settings, so nobody has to
 * open the file. SoundCloud and Spotify logins are not here: Accounts signs
 * in and saves them.
 */

export type ConfigKind = 'text' | 'email' | 'secret' | 'switch';

export interface ConfigField {
	key: string;
	group: 'gate' | 'handles' | 'network';
	label: string;
	kind: ConfigKind;
	hint?: string;
	placeholder?: string;
	/** Needed before a gate can run. */
	required?: boolean;
}

export const CONFIG_FIELDS: ConfigField[] = [
	{
		key: 'GATE_NAME',
		group: 'gate',
		label: 'Name',
		kind: 'text',
		hint: 'Typed into gates that ask for a name.',
		placeholder: 'Alex',
	},
	{
		key: 'GATE_EMAIL',
		group: 'gate',
		label: 'Email',
		kind: 'email',
		hint: 'Typed into gates that ask for an email. A throwaway address is fine.',
		placeholder: 'you@example.com',
	},
	{
		key: 'SC_COMMENT',
		group: 'gate',
		label: 'Comment',
		kind: 'text',
		hint: 'Posted when a gate asks for a SoundCloud comment. At least 2 characters.',
		placeholder: 'Fire track!',
		required: true,
	},
	{
		key: 'INSTAGRAM_HANDLE',
		group: 'handles',
		label: 'Instagram',
		kind: 'text',
		placeholder: '@name',
	},
	{
		key: 'TIKTOK_HANDLE',
		group: 'handles',
		label: 'TikTok',
		kind: 'text',
		placeholder: '@name',
	},
	{
		key: 'X_HANDLE',
		group: 'handles',
		label: 'X',
		kind: 'text',
		placeholder: '@name',
	},
	{
		key: 'YOUTUBE_HANDLE',
		group: 'handles',
		label: 'YouTube',
		kind: 'text',
		placeholder: '@name',
	},
	{
		key: 'SC_API_PROXY',
		group: 'network',
		label: 'SoundCloud proxy',
		kind: 'secret',
		hint: 'For likes, reposts and comments when SoundCloud blocks this IP.',
		placeholder: 'http://user:pass@host:port',
	},
	{
		key: 'CLOAKBROWSER_PROXY',
		group: 'network',
		label: 'Browser proxy',
		kind: 'secret',
		hint: 'The gates’ browser goes out through it.',
		placeholder: 'http://user:pass@host:port',
	},
	{
		key: 'SC_GATE_DL_DISABLE_GPU',
		group: 'network',
		label: 'Turn off the browser’s GPU',
		kind: 'switch',
		hint: 'Try it when the browser shows blank pages or crashes.',
	},
];

const FIELDS = new Map(CONFIG_FIELDS.map((field) => [field.key, field]));

type Env = Record<string, string | undefined>;

/** A field as the app sees it. A secret's value is never sent back. */
export interface ConfigValue {
	key: string;
	value: string | boolean | null;
	set: boolean;
}

function isOn(value: string | undefined): boolean {
	return value?.trim().toLowerCase() === 'true' || value?.trim() === '1';
}

export function configView(env: Env): ConfigValue[] {
	return CONFIG_FIELDS.map(({ key, kind }) => {
		const raw = env[key]?.trim() ?? '';
		if (kind === 'switch') return { key, value: isOn(raw), set: isOn(raw) };
		if (kind === 'secret') return { key, value: null, set: raw !== '' };
		return { key, value: raw, set: raw !== '' };
	});
}

/** Settings still needed before a gate can run. */
export function missingConfig(env: Env): string[] {
	return CONFIG_FIELDS.filter(
		({ key, required }) => required && (env[key]?.trim().length ?? 0) < 2,
	).map(({ key }) => key);
}

/**
 * Checks a save and turns it into `.env` values. Unknown keys and bad values
 * are refused whole. A secret sent as null is left as it is.
 */
export function parseConfigUpdate(
	input: unknown,
): { values: Record<string, string> } | { error: string } {
	if (!input || typeof input !== 'object' || Array.isArray(input)) {
		return { error: 'Send the settings as an object.' };
	}
	const values: Record<string, string> = {};
	for (const [key, raw] of Object.entries(input)) {
		const field = FIELDS.get(key);
		if (!field) return { error: `${key} is not a setting the app can change.` };
		if (raw === null && field.kind === 'secret') continue;
		if (field.kind === 'switch') {
			if (typeof raw !== 'boolean')
				return { error: `${field.label}: on or off.` };
			values[key] = raw ? 'true' : '';
			continue;
		}
		if (typeof raw !== 'string') return { error: `${field.label}: send text.` };
		const value = raw.trim();
		if (/[\r\n]/.test(value))
			return { error: `${field.label}: one line only.` };
		if (field.required && value.length < 2) {
			return { error: `${field.label} needs at least 2 characters.` };
		}
		if (
			field.kind === 'email' &&
			value &&
			!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
		) {
			return { error: 'Email: enter an address like you@example.com.' };
		}
		if (
			field.kind === 'secret' &&
			value &&
			!/^(https?|socks5h?):\/\/\S+$/i.test(value)
		) {
			return {
				error: `${field.label}: start it with http://, https:// or socks5://.`,
			};
		}
		values[key] = value;
	}
	return { values };
}
