/**
 * A small spring engine, ported from DesignBookmark's Motion Studies
 * `shared/motion.js` (MIT): the same integration (four substeps a frame,
 * frames capped at 1/30 s) and the same stiffness/damping pairs, so the
 * components move as they do there, with one change: no spring is damped
 * below {@link MIN_DAMPING_RATIO}, so a value overshoots by a few percent at
 * most instead of bouncing. With reduced motion every spring is critically
 * damped, so it settles without overshoot.
 */

export interface Spring {
	/** Current value. */
	x: number;
	/** Velocity per second. */
	v: number;
	/** Target. */
	t: number;
	/** Stiffness. */
	k: number;
	/** Damping. */
	c: number;
}

/** `[stiffness, damping]`, as `--spring-*` tokens write them. */
export type SpringParams = readonly [number, number];

export const prefersReducedMotion = (): boolean =>
	typeof matchMedia === 'function' &&
	matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The least damping ratio a spring gets: about 4.6% overshoot, no wobble. */
export const MIN_DAMPING_RATIO = 0.7;

export const damping = (k: number, c: number): number =>
	prefersReducedMotion()
		? 2 * Math.sqrt(k)
		: Math.max(c, 2 * MIN_DAMPING_RATIO * Math.sqrt(k));

export function S(x: number, k = 400, c = 30): Spring {
	return { x, v: 0, t: x, k, c: damping(k, c) };
}

export function tune(s: Spring, k: number, c: number): void {
	s.k = k;
	s.c = damping(k, c);
}

export function step(s: Spring, dt: number): void {
	const a = -s.k * (s.x - s.t) - s.c * s.v;
	s.v += a * dt;
	s.x += s.v * dt;
}

export const clamp = (v: number, a: number, b: number): number =>
	Math.max(a, Math.min(b, v));

/** True once [s] is at rest on its target; it then snaps there exactly. */
export function settle(s: Spring, epsilon = 0.01): boolean {
	if (Math.abs(s.x - s.t) < epsilon && Math.abs(s.v) < epsilon) {
		s.x = s.t;
		s.v = 0;
		return true;
	}
	return false;
}

export const allSettled = (springs: Spring[]): boolean =>
	springs.map((s) => settle(s)).every(Boolean);

/** The spring values from Motion Studies' `tokens.css`. */
export const SPRINGS = {
	follow: [900, 50],
	settle: [280, 22],
	soft: [260, 24],
	fade: [420, 32],
	pop: [520, 16],
	dockLead: [640, 38],
	dockTrail: [150, 16],
	dockDragLead: [1100, 56],
	dockDragTrail: [320, 26],
	dockPop: [520, 16],
	sliderFollow: [900, 50],
	sliderBubble: [420, 22],
	sliderRelease: [300, 14],
	sliderGlide: [420, 34],
	deckDrag: [900, 50],
	deckReturn: [280, 16],
	inputCaret: [700, 32],
	inputMorph: [300, 20],
	holdRelease: [260, 14],
	holdMorph: [320, 20],
	countWidth: [380, 22],
} as const satisfies Record<string, SpringParams>;

export const TOKENS = {
	sliderBlur: 8,
	deckThreshold: 110,
	holdSec: 1.2,
	holdDoneSec: 1.7,
} as const;

export interface MotionComponent {
	/** Advance by [dt] seconds (called four times a frame). */
	frame(dt: number): void;
	/** Write styles. Return true when nothing moves, so the loop may sleep. */
	render(): boolean | undefined;
}

interface Timer {
	t: number;
	fn: () => void;
}

const comps = new Set<MotionComponent>();
const timers: Timer[] = [];
const idle = new WeakSet<MotionComponent>();
let raf = 0;
let last = 0;
/** The last frame's length, used for the first frame after waking. */
let frameDt = 1 / 60;
let waking = false;

function loop(now: number) {
	// The first frame after waking counts as one whole frame, as it would in an
	// always-running loop; otherwise everything starts a frame late.
	const dt = waking ? frameDt : Math.min((now - last) / 1000, 1 / 30);
	if (!waking && dt > 0) frameDt = dt;
	waking = false;
	last = now;
	for (let i = timers.length - 1; i >= 0; i--) {
		const timer = timers[i];
		if (!timer) continue;
		timer.t -= dt;
		if (timer.t <= 0) {
			timers.splice(i, 1);
			timer.fn();
		}
	}
	const live = [...comps].filter((c) => !idle.has(c));
	for (let k = 0; k < 4; k++) for (const c of live) c.frame(dt / 4);
	for (const c of live) {
		if (c.render()) idle.add(c);
	}
	raf =
		timers.length || [...comps].some((c) => !idle.has(c))
			? requestAnimationFrame(loop)
			: 0;
}

function start() {
	if (raf || typeof requestAnimationFrame !== 'function') return;
	waking = true;
	raf = requestAnimationFrame(loop);
}

/** Runs [c] every frame until it reports it is at rest; [wake] starts it again. */
export function register(c: MotionComponent): () => void {
	comps.add(c);
	start();
	return () => {
		comps.delete(c);
	};
}

/** Call after changing a target, so a sleeping component moves again. */
export function wake(c: MotionComponent): void {
	idle.delete(c);
	start();
}

/** Runs [fn] after [seconds] of animation time. */
export function after(seconds: number, fn: () => void): Timer {
	const timer = { t: seconds, fn };
	timers.push(timer);
	start();
	return timer;
}

export function cancel(timer: Timer | null | undefined): void {
	if (!timer) return;
	const i = timers.indexOf(timer);
	if (i > -1) timers.splice(i, 1);
}

/** Pulls [x] past [min, max] back with rubber resistance, as the originals do. */
export function rubber(x: number, min: number, max: number, d = 18): number {
	if (x < min) return min - (1 - 1 / (((min - x) * 0.55) / d + 1)) * d;
	if (x > max) return max + (1 - 1 / (((x - max) * 0.55) / d + 1)) * d;
	return x;
}
