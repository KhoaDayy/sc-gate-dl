import { describe, expect, test } from 'bun:test';
import { allSettled, clamp, rubber, S, SPRINGS, step, tune } from './springs';

function run(s: ReturnType<typeof S>, seconds: number) {
	for (let t = 0; t < seconds; t += 1 / 240) step(s, 1 / 240);
}

describe('springs', () => {
	test('a spring reaches its target', () => {
		const s = S(0, ...SPRINGS.soft);
		s.t = 100;
		run(s, 2);
		expect(s.x).toBeCloseTo(100, 1);
		expect(allSettled([s])).toBe(true);
		expect(s.x).toBe(100);
	});

	test('a loose spring overshoots a little, never bounces', () => {
		const loose = S(0, ...SPRINGS.pop);
		loose.t = 1;
		let peak = 0;
		for (let i = 0; i < 480; i++) {
			step(loose, 1 / 240);
			peak = Math.max(peak, loose.x);
		}
		expect(peak).toBeGreaterThan(1.01);
		expect(peak).toBeLessThan(1.06);

		const follow = S(0);
		tune(follow, ...SPRINGS.follow);
		follow.t = 1;
		let max = 0;
		for (let i = 0; i < 480; i++) {
			step(follow, 1 / 240);
			max = Math.max(max, follow.x);
		}
		expect(max).toBeLessThan(1.01);
	});

	test('rubber resists past the ends', () => {
		expect(rubber(50, 0, 100)).toBe(50);
		expect(rubber(200, 0, 100)).toBeLessThan(118);
		expect(rubber(200, 0, 100)).toBeGreaterThan(100);
		expect(rubber(-200, 0, 100)).toBeGreaterThan(-18);
	});

	test('clamp', () => {
		expect(clamp(5, 0, 1)).toBe(1);
		expect(clamp(-5, 0, 1)).toBe(0);
	});
});
