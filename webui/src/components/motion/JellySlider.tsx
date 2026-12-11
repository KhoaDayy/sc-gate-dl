import { useEffect, useId, useRef, useState } from 'react';
import {
	clamp,
	rubber,
	S,
	SPRINGS,
	settle,
	step,
	TOKENS,
	tune,
} from './springs';
import { useMotion } from './useMotion';

/**
 * Jelly slider, after DesignBookmark's (MIT). The thumb follows the pointer
 * through a spring (900/50) and stretches with its speed; while dragging, a
 * value drop rises out of it (420/22). Both sit in one goo layer, so the drop
 * peels off like liquid and melts back in. Past either end the thumb meets
 * rubber resistance and snaps back (300/14); the keyboard glides (420/34).
 */

type Props = {
	label: string;
	value: number;
	min: number;
	max: number;
	step: number;
	/** Values with a tall mark and a number under it. */
	majors: number[];
	/** Called when the thumb settles on a new value (release or key). */
	onChange: (value: number) => void;
	format?: (value: number) => string;
};

// R thumb radius, TR drawn thumb half size (the goo filter trims about 2px),
// D drop radius, CY track centre, OX/OY goo layer offset.
const R = 12;
const TR = 14;
const D = 18;
const OX = 40;
const OY = 80;
const CY = 16;
const RISE = -38;
const REST_DROP = 0.5;

export function JellySlider({
	label,
	value,
	min,
	max,
	step: stepSize,
	majors,
	onChange,
	format = String,
}: Props) {
	const filterId = `goo-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
	const rail = useRef<HTMLDivElement>(null);
	const fill = useRef<HTMLDivElement>(null);
	const thumb = useRef<HTMLDivElement>(null);
	const drop = useRef<HTMLDivElement>(null);
	const dropLabel = useRef<HTMLDivElement>(null);
	const hit = useRef<HTMLDivElement>(null);
	const [shown, setShown] = useState(value);
	const ratioOf = (v: number) => (v - min) / (max - min);
	const snap = (r: number) =>
		clamp(Math.round((min + r * (max - min)) / stepSize) * stepSize, min, max);

	const st = useRef({
		Wd: 0,
		ratio: ratioOf(value),
		X: S(0, ...SPRINGS.sliderFollow),
		DX: S(0, 260, 18),
		DY: S(CY, ...SPRINGS.sliderBubble),
		DS: S(REST_DROP, ...SPRINGS.sliderBubble),
		PS: S(1, 520, 16),
		dragging: false,
		hover: false,
		lifted: false,
	});
	const span = () => Math.max(st.current.Wd - 2 * R, 1);
	const toX = (r: number) => R + r * span();
	const toR = (x: number) => clamp((x - R) / span(), 0, 1);

	const poke = useMotion(
		(dt) => {
			const s = st.current;
			s.DX.t = s.X.x;
			if (s.Wd > 2 * R) s.ratio = toR(s.X.t);
			for (const sp of [s.X, s.DX, s.DY, s.DS, s.PS]) step(sp, dt);
		},
		() => {
			const s = st.current;
			if (!thumb.current || !drop.current || !dropLabel.current) return true;
			const x = s.X.x;
			const current = snap(toR(x));
			const st1 = 1 + Math.min(Math.abs(s.X.v) / 2400, 0.4);
			thumb.current.style.transform = `translate(${x - TR + OX}px,${CY - TR + OY}px) scale(${st1 * s.PS.x},${s.PS.x / st1})`;
			const tilt = clamp((s.DX.x - s.X.x) * 0.9, -28, 28);
			const dTr = `translate(${s.DX.x - D}px,${s.DY.x - D}px) rotate(${tilt}deg) scale(${s.DS.x})`;
			drop.current.style.transform = `translate(${OX}px,${OY}px) ${dTr}`;
			dropLabel.current.style.transform = dTr;
			dropLabel.current.style.opacity = String(
				clamp((s.DS.x - 0.7) / 0.25, 0, 1),
			);
			dropLabel.current.textContent = format(current);
			if (fill.current) {
				fill.current.style.width = `${clamp(x, 0, Math.max(s.Wd, 0)) * clamp((x - R) / R, 0, 1)}px`;
			}
			if (hit.current) hit.current.style.left = `${x - R}px`;
			setShown((prev) => (prev === current ? prev : current));
			return [s.X, s.DX, s.DY, s.DS, s.PS]
				.map((sp) => settle(sp, 0.02))
				.every(Boolean);
		},
	);

	const sync = () => {
		const s = st.current;
		const up = s.dragging || s.lifted;
		s.DY.t = up ? CY + RISE : CY;
		s.DS.t = up ? 1 : REST_DROP;
		s.PS.t = s.dragging ? 1.16 : s.hover ? 1.08 : 1;
		poke();
	};

	// Width is 0 until laid out, so the value is kept as a ratio.
	// biome-ignore lint/correctness/useExhaustiveDependencies: measures once and on resize.
	useEffect(() => {
		const el = rail.current;
		if (!el) return;
		const place = () => {
			const s = st.current;
			const w = el.clientWidth;
			if (!w || w === s.Wd) return;
			s.Wd = w;
			s.X.x = s.X.t = s.DX.x = s.DX.t = toX(s.ratio);
			s.X.v = s.DX.v = 0;
			poke();
		};
		place();
		const observer = new ResizeObserver(place);
		observer.observe(el);
		return () => observer.disconnect();
	}, []);

	// A value from outside (loaded settings) glides there.
	// biome-ignore lint/correctness/useExhaustiveDependencies: only when value changes.
	useEffect(() => {
		const s = st.current;
		if (s.dragging || snap(s.ratio) === value) return;
		s.ratio = ratioOf(value);
		tune(s.X, ...SPRINGS.sliderGlide);
		s.X.t = toX(s.ratio);
		poke();
	}, [value]);

	const localX = (e: React.PointerEvent) =>
		e.clientX - (rail.current?.getBoundingClientRect().left ?? 0);

	const commit = (r: number) => {
		const v = snap(r);
		if (v !== value) onChange(v);
	};

	const goTo = (v: number) => {
		const s = st.current;
		tune(s.X, ...SPRINGS.sliderGlide);
		s.X.t = toX(ratioOf(v));
		commit(ratioOf(v));
		poke();
	};

	const ticks: number[] = [];
	for (let v = min; v <= max + 1e-9; v += stepSize) ticks.push(v);
	const left = (v: number) => `calc(12px + (100% - 24px) * ${ratioOf(v)})`;

	return (
		<div className="jelly">
			<svg width="0" height="0" className="jelly-defs" aria-hidden="true">
				<filter id={filterId} x="-50%" y="-50%" width="200%" height="200%">
					<feGaussianBlur
						in="SourceGraphic"
						stdDeviation={TOKENS.sliderBlur}
						result="b"
					/>
					<feColorMatrix
						in="b"
						mode="matrix"
						values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -10"
						result="g"
					/>
					<feComposite in="SourceGraphic" in2="g" operator="atop" />
				</filter>
			</svg>
			<div
				ref={rail}
				className="jelly-rail"
				onPointerDown={(e) => {
					const s = st.current;
					s.dragging = true;
					try {
						e.currentTarget.setPointerCapture(e.pointerId);
					} catch {}
					tune(s.X, ...SPRINGS.sliderFollow);
					s.X.t = rubber(localX(e), R, s.Wd - R);
					sync();
					hit.current?.focus({ preventScroll: true });
				}}
				onPointerMove={(e) => {
					const s = st.current;
					if (!s.dragging) return;
					s.X.t = rubber(localX(e), R, s.Wd - R);
					poke();
				}}
				onPointerUp={() => {
					const s = st.current;
					if (!s.dragging) return;
					s.dragging = false;
					tune(s.X, ...SPRINGS.sliderRelease);
					s.X.t = toX(ratioOf(snap(toR(clamp(s.X.t, R, s.Wd - R)))));
					commit(toR(s.X.t));
					sync();
				}}
				onPointerCancel={() => {
					st.current.dragging = false;
					sync();
				}}
				onPointerEnter={(e) => {
					if (e.pointerType === 'mouse') {
						st.current.hover = true;
						sync();
					}
				}}
				onPointerLeave={() => {
					st.current.hover = false;
					sync();
				}}
			>
				<div className="jelly-track">
					<div ref={fill} className="jelly-fill" />
				</div>
				<div className="jelly-goo" style={{ filter: `url(#${filterId})` }}>
					<div ref={drop} className="jelly-blob jelly-drop" />
					<div ref={thumb} className="jelly-blob jelly-thumb" />
				</div>
				<div ref={dropLabel} className="jelly-drop-label" aria-hidden="true" />
				<div
					ref={hit}
					className="jelly-hit"
					role="slider"
					tabIndex={0}
					aria-label={label}
					aria-valuemin={min}
					aria-valuemax={max}
					aria-valuenow={shown}
					aria-valuetext={format(shown)}
					onKeyDown={(e) => {
						const delta = {
							ArrowRight: stepSize,
							ArrowUp: stepSize,
							ArrowLeft: -stepSize,
							ArrowDown: -stepSize,
							PageUp: stepSize * 2,
							PageDown: -stepSize * 2,
						}[e.key];
						const abs = { Home: min, End: max }[e.key];
						if (delta === undefined && abs === undefined) return;
						e.preventDefault();
						const next =
							abs !== undefined
								? abs
								: clamp(snap(toR(st.current.X.t)) + (delta ?? 0), min, max);
						st.current.lifted = true;
						goTo(next);
						sync();
					}}
					onFocus={(e) => {
						if (e.currentTarget.matches(':focus-visible')) {
							st.current.lifted = true;
							sync();
						}
					}}
					onBlur={() => {
						st.current.lifted = false;
						sync();
					}}
				/>
			</div>
			<div className="jelly-ticks" aria-hidden="true">
				<div className="jelly-marks">
					{ticks.map((v) => (
						<i
							key={v}
							className={majors.includes(v) ? 'major' : undefined}
							data-on={v <= shown || undefined}
							style={{ left: left(v) }}
						/>
					))}
				</div>
				<div className="jelly-nums">
					{majors.map((v) => (
						<span
							key={v}
							data-on={v <= shown || undefined}
							style={{ left: left(v) }}
						>
							{format(v)}
						</span>
					))}
				</div>
			</div>
		</div>
	);
}
