import { expect, test } from 'bun:test';
import { resolve } from 'node:path';
import { dataDir, isPackaged } from './appPaths';

test('the installed app keeps its data where SC_GATE_DL_DATA_DIR says', () => {
	expect(dataDir({ SC_GATE_DL_DATA_DIR: '/data/sc-gate-dl' }, '/app')).toBe(
		resolve('/data/sc-gate-dl'),
	);
	expect(dataDir({}, '/app')).toBe('/app');
	expect(dataDir({ SC_GATE_DL_DATA_DIR: '  ' }, '/app')).toBe('/app');
});

test('the packaged app is told apart by its embedded file system', () => {
	expect(isPackaged('/$bunfs/root')).toBe(true);
	expect(isPackaged('B:\\~BUN\\root')).toBe(true);
	expect(isPackaged('/home/you/sc-gate-dl/src')).toBe(false);
});
