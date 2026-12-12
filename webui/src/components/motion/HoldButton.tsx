import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { after, cancel, S, SPRINGS, step, TOKENS, tune } from './springs';
import { useMotion } from './useMotion';

/**
 * Press and hold to confirm. Holding fills the pill from the left and the
 * label inverts under the fill. Let go early: the fill springs back (260/14)
 * and the pill shakes "no" (700/9). Hold to the end: the pill morphs into a
 * circle (320/20) and the check draws itself. Rebuilt from DesignBookmark's
 * Motion Studies "Hold button" (MIT); held for 1.2 s, done for 1.7 s.
 */
export function HoldButton({
	children,
	icon,
	doneLabel,
	onConfirm,
	width = 188,
	height = 40,
}: {
	/** "Hold to …" label. */
	children: string;
	icon?: ReactNode;
	/** Announced once it went through. */
	doneLabel: string;
	onConfirm: () => void;
	width?: number;
	height?: number;
}) {
	const btn = useRef<HTMLButtonElement>(null);
	const fill = useRef<HTMLSpanElement>(null);
	const top = useRef<HTMLSpanElement>(null);
	const [done, setDone] = useState(false);
	const latest = useRef(onConfirm);
	latest.current = onConfirm;
	const st = useRef({
		p: S(0, ...SPRINGS.holdRelease),
		W: S(width, ...SPRINGS.holdMorph),
		sc: S(1, 520, 20),
		shake: S(0, 700, 9),
		mode: 'idle' as 'idle' | 'holding' | 'done',
		timer: null as ReturnType<typeof after> | null,
	});

	const complete = () => {
		const s = st.current;
		s.mode = 'done';
		setDone(true);
		tune(s.W, ...SPRINGS.holdMorph);
		s.W.t = height;
		s.sc.t = 1;
		s.sc.v += 2.5;
		latest.current();
		s.timer = after(TOKENS.holdDoneSec, () => {
			s.timer = null;
			setDone(false);
			tune(s.W, SPRINGS.holdMorph[0] * 0.8, SPRINGS.holdMorph[1]);
			s.W.t = width;
			s.p.x = 0;
			s.p.v = 0;
			s.p.t = 0;
			s.mode = 'idle';
			poke();
		});
	};

	const poke = useMotion(
		(dt) => {
			const s = st.current;
			if (s.mode === 'holding') {
				// Linear while held: it is a progress bar. The spring takes over on release.
				s.p.x = Math.min(1, s.p.x + dt / TOKENS.holdSec);
				s.p.v = 0;
				s.p.t = s.p.x;
				if (s.p.x >= 1) complete();
			} else step(s.p, dt);
			step(s.W, dt);
			step(s.sc, dt);
			step(s.shake, dt);
		},
		() => {
			const s = st.current;
			const w = s.W.x;
			const fw = Math.max(0, s.p.x) * w;
			if (btn.current) {
				btn.current.style.width = `${w}px`;
				btn.current.style.transform = `translateX(${s.shake.x}px) scale(${s.sc.x})`;
			}
			if (fill.current) fill.current.style.width = `${fw}px`;
			if (top.current)
				top.current.style.clipPath = `inset(0 ${Math.max(0, w - fw)}px 0 0)`;
			const rest = [s.p, s.W, s.sc, s.shake].every(
				(sp) => Math.abs(sp.x - sp.t) < 0.001 && Math.abs(sp.v) < 0.001,
			);
			return rest && s.mode !== 'holding';
		},
	);

	const start = () => {
		const s = st.current;
		if (s.mode !== 'idle') return;
		s.mode = 'holding';
		s.sc.t = 0.96;
		poke();
	};
	const stop = () => {
		const s = st.current;
		if (s.mode !== 'holding') return;
		s.mode = 'idle';
		s.sc.t = 1;
		if (s.p.x < 1) {
			tune(s.p, ...SPRINGS.holdRelease);
			s.p.t = 0; // springs back, overshooting a hair below zero
			s.shake.v += 260 * Math.min(1, s.p.x * 2 + 0.3);
		}
		poke();
	};

	useEffect(() => () => cancel(st.current.timer), []);

	const content = (
		<>
			{icon}
			{children}
		</>
	);
	return (
		<button
			ref={btn}
			type="button"
			className={`hold${done ? ' is-done' : ''}`}
			style={{ width, height, borderRadius: height / 2 }}
			aria-label={done ? doneLabel : children}
			onPointerDown={(e) => {
				start();
				try {
					e.currentTarget.setPointerCapture(e.pointerId);
				} catch {}
			}}
			onPointerUp={stop}
			onPointerCancel={stop}
			onLostPointerCapture={stop}
			onKeyDown={(e) => {
				if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
					e.preventDefault();
					start();
				}
			}}
			onKeyUp={(e) => {
				if (e.key === ' ' || e.key === 'Enter') stop();
			}}
			onContextMenu={(e) => e.preventDefault()}
		>
			<span className="hold-label">{content}</span>
			<span ref={fill} className="hold-fill" />
			<span ref={top} className="hold-label hold-top" aria-hidden="true">
				{content}
			</span>
			<svg className="hold-check" viewBox="0 0 24 24" aria-hidden="true">
				<path d="M5 12.5l4.5 4.5L19 7.5" />
			</svg>
		</button>
	);
}
