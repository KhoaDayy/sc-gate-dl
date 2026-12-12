import { describe, expect, test } from 'bun:test';
import { configView, missingConfig, parseConfigUpdate } from './appConfig';

describe('configView', () => {
	test('never sends a proxy back, only whether it is set', () => {
		const view = configView({
			SC_COMMENT: 'Fire',
			SC_API_PROXY: 'http://user:pass@host:1',
			SC_GATE_DL_DISABLE_GPU: 'true',
		});
		expect(view.find((f) => f.key === 'SC_COMMENT')).toEqual({
			key: 'SC_COMMENT',
			value: 'Fire',
			set: true,
		});
		expect(view.find((f) => f.key === 'SC_API_PROXY')).toEqual({
			key: 'SC_API_PROXY',
			value: null,
			set: true,
		});
		expect(view.find((f) => f.key === 'SC_GATE_DL_DISABLE_GPU')?.value).toBe(
			true,
		);
		expect(JSON.stringify(view)).not.toContain('pass');
	});
});

describe('missingConfig', () => {
	test('asks for the comment until it has 2 characters', () => {
		expect(missingConfig({})).toEqual(['SC_COMMENT']);
		expect(missingConfig({ SC_COMMENT: 'a' })).toEqual(['SC_COMMENT']);
		expect(missingConfig({ SC_COMMENT: 'ok' })).toEqual([]);
	});
});

describe('parseConfigUpdate', () => {
	test('turns a save into .env values, keeping a secret sent as null', () => {
		expect(
			parseConfigUpdate({
				GATE_NAME: ' Alex ',
				SC_COMMENT: 'Fire track!',
				SC_API_PROXY: null,
				SC_GATE_DL_DISABLE_GPU: false,
			}),
		).toEqual({
			values: {
				GATE_NAME: 'Alex',
				SC_COMMENT: 'Fire track!',
				SC_GATE_DL_DISABLE_GPU: '',
			},
		});
	});

	test('refuses unknown keys, logins and bad values', () => {
		expect(parseConfigUpdate({ SC_OAUTH_TOKEN: 'x' })).toHaveProperty('error');
		expect(parseConfigUpdate({ SC_COMMENT: 'x' })).toHaveProperty('error');
		expect(parseConfigUpdate({ GATE_EMAIL: 'nope' })).toHaveProperty('error');
		expect(parseConfigUpdate({ GATE_NAME: 'a\nB=1' })).toHaveProperty('error');
		expect(parseConfigUpdate({ SC_API_PROXY: 'host:1' })).toHaveProperty(
			'error',
		);
		expect(parseConfigUpdate([])).toHaveProperty('error');
	});

	test('an empty optional value clears it', () => {
		expect(parseConfigUpdate({ GATE_EMAIL: '' })).toEqual({
			values: { GATE_EMAIL: '' },
		});
	});
});
