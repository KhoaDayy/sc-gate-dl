import { Plus } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import {
	after,
	cancel,
	clamp,
	S,
	SPRINGS,
	settle,
	step,
	TOKENS,
	tune,
} from './springs';
import { useMotion } from './useMotion';

/**
 * Goo menu, after DesignBookmark's (MIT). A + that pours out liquid bubbles:
 * each bubble is a spring (out 230/15, back 520/34, 45 ms apart) and an SVG
 * goo filter fuses them while they are close, so they peel off like drops.
 * Bubbles can be dragged on a rubber band and snap home (300/12). Picking one
 * pulls everything back in and the + morphs into a toast pill (260/17).
 */

export interface GooAction {
	label: string;
	icon: ReactNode;
	/** Shown in the toast pill once the action ran. */
	toast: string;
	run: () => void;
}

type Props = { actions: GooAction[]; label?: string };

const OX = 210;
const OY = 250;
const BS = 48;
const MS = 56;

export function GooMenu({ actions, label = 'Quick actions' }: Props) {
	const filterId = `goo-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
	const root = useRef<HTMLDivElement>(null);
	const mainBlob = useRef<HTMLDivElement>(null);
	const mainBtn = useRef<HTMLButtonElement>(null);
	const plus = useRef<HTMLSpanElement>(null);
	const toastEl = useRef<HTMLSpanElement>(null);
	const blobs = useRef<(HTMLDivElement | null)[]>([]);
	const btns = useRef<(HTMLButtonElement | null)[]>([]);
	const [open, setOpenState] = useState(false);
	const [toast, setToast] = useState<GooAction | null>(null);
	const [hover, setHover] = useState<number | null>(null);

	// Fan up and to the left of the button, which sits in the corner.
	const angles = [-180, -150, -120, -90];
	const home = actions.map((_, i) => {
		const a = ((angles[i] ?? -90) * Math.PI) / 180;
		return {
			x: Math.cos(a) * TOKENS.gooRadius,
			y: Math.sin(a) * TOKENS.gooRadius,
		};
	});

	const st = useRef({
		open: false,
		main: { sc: S(1, 520, 16), w: S(MS, 300, 20), rot: S(0, 320, 20) },
		bubs: actions.map(() => ({
			x: S(0),
			y: S(0),
			s: S(0.5, 420, 22),
			pending: null as null | {
				t: number;
				x: number;
				y: number;
				k: number;
				c: number;
			},
			drag: null as null | {
				id: number;
				x0: number;
				y0: number;
				live: boolean;
			},
		})),
		toastTimer: null as ReturnType<typeof after> | null,
	});

	const all = () => {
		const s = st.current;
		return [
			s.main.sc,
			s.main.w,
			s.main.rot,
			...s.bubs.flatMap((b) => [b.x, b.y, b.s]),
		];
	};

	const poke = useMotion(
		(dt) => {
			for (const b of st.current.bubs) {
				if (b.pending) b.pending.t -= dt;
				if (b.pending && b.pending.t <= 0) {
					const p = b.pending;
					b.pending = null;
					tune(b.x, p.k, p.c);
					tune(b.y, p.k, p.c);
					b.x.t = p.x;
					b.y.t = p.y;
				}
			}
			for (const sp of all()) step(sp, dt);
		},
		() => {
			const s = st.current;
			const w = s.main.w.x;
			// The button sits in the corner, so the toast pill grows to the left.
			const mt = `translate(${OX + MS / 2 - w}px,${OY - MS / 2}px) scale(${s.main.sc.x})`;
			if (mainBlob.current) {
				mainBlob.current.style.width = `${w}px`;
				mainBlob.current.style.transform = mt;
			}
			if (mainBtn.current) {
				mainBtn.current.style.width = `${w}px`;
				mainBtn.current.style.transform = mt;
			}
			if (plus.current)
				plus.current.style.transform = `rotate(${s.main.rot.x}deg)`;
			s.bubs.forEach((b, i) => {
				const x = OX + b.x.x - BS / 2;
				const y = OY + b.y.x - BS / 2;
				const sc = b.s.x;
				// Squash and stretch along the direction of travel.
				const sp = Math.hypot(b.x.v, b.y.v);
				const stretch = 1 + Math.min(sp / 2600, 0.32);
				const a = Math.atan2(b.y.v, b.x.v);
				const blob = blobs.current[i];
				const btn = btns.current[i];
				if (blob)
					blob.style.transform = `translate(${x}px,${y}px) rotate(${a}rad) scale(${sc * stretch},${sc / stretch})`;
				if (btn) {
					btn.style.transform = `translate(${x}px,${y}px) scale(${sc})`;
					btn.style.opacity = String(
						clamp((Math.hypot(b.x.x, b.y.x) - 18) / 40, 0, 1),
					);
				}
			});
			const pending = s.bubs.some((b) => b.pending || b.drag);
			return (
				!pending &&
				all()
					.map((sp) => settle(sp, 0.005))
					.every(Boolean)
			);
		},
	);

	const setOpen = (v: boolean) => {
		const s = st.current;
		if (v === s.open) return;
		s.open = v;
		setOpenState(v);
		s.main.rot.t = v ? 135 : 0;
		s.main.sc.v -= v ? 3 : 1.6;
		const n = s.bubs.length;
		s.bubs.forEach((b, i) => {
			const h = home[i] ?? { x: 0, y: 0 };
			if (v) {
				b.pending = {
					t: i * TOKENS.gooStagger,
					...h,
					k: SPRINGS.gooOut[0],
					c: SPRINGS.gooOut[1],
				};
				b.s.t = 1;
				tune(b.s, 300, 14);
			} else {
				b.pending = {
					t: (n - 1 - i) * TOKENS.gooStagger * 0.66,
					x: 0,
					y: 0,
					k: SPRINGS.gooIn[0],
					c: SPRINGS.gooIn[1],
				};
				b.s.t = 0.5;
				tune(b.s, 420, 30);
			}
		});
		setHover(null);
		poke();
	};

	const endToast = () => {
		const s = st.current;
		s.toastTimer = null;
		setToast(null);
		tune(s.main.w, 320, 22);
		s.main.w.t = MS;
		s.main.sc.v -= 1.5;
		poke();
	};

	const showToast = (action: GooAction) => {
		const s = st.current;
		setToast(action);
		requestAnimationFrame(() => {
			const tw = toastEl.current?.scrollWidth ?? 120;
			tune(s.main.w, ...SPRINGS.gooToast);
			s.main.w.t = tw + 44;
			s.main.sc.v -= 2;
			cancel(s.toastTimer);
			s.toastTimer = after(TOKENS.gooToastSec, endToast);
			poke();
		});
	};

	const runAction = (i: number) => {
		const action = actions[i];
		if (!action) return;
		after(0.08, () => setOpen(false));
		after(0.32, () => {
			action.run();
			showToast(action);
		});
	};

	// biome-ignore lint/correctness/useExhaustiveDependencies: setOpen reads refs.
	useEffect(() => {
		if (!open) return;
		const away = (e: PointerEvent) => {
			if (!root.current?.contains(e.target as Node)) setOpen(false);
		};
		const esc = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				setOpen(false);
				mainBtn.current?.focus();
			}
		};
		document.addEventListener('pointerdown', away);
		window.addEventListener('keydown', esc);
		return () => {
			document.removeEventListener('pointerdown', away);
			window.removeEventListener('keydown', esc);
		};
	}, [open]);

	const band = (r: number, d = 70) => d * (1 - 1 / ((r * 0.55) / d + 1));

	return (
		<div ref={root} className="goo">
			<svg width="0" height="0" className="goo-defs" aria-hidden="true">
				<filter id={filterId} x="-50%" y="-50%" width="200%" height="200%">
					<feGaussianBlur
						in="SourceGraphic"
						stdDeviation={TOKENS.gooBlur}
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
			<div className="goo-layer" style={{ filter: `url(#${filterId})` }}>
				{actions.map((a, i) => (
					<div
						key={a.label}
						ref={(el) => {
							blobs.current[i] = el;
						}}
						className="goo-blob"
						style={{ width: BS, height: BS }}
					/>
				))}
				<div ref={mainBlob} className="goo-blob" style={{ height: MS }} />
			</div>
			<div className="goo-ui">
				{actions.map((a, i) => {
					const b = st.current.bubs[i];
					return (
						<button
							key={a.label}
							ref={(el) => {
								btns.current[i] = el;
							}}
							type="button"
							className="goo-btn goo-bub"
							data-hover={hover === i || undefined}
							aria-label={a.label}
							tabIndex={open ? 0 : -1}
							style={{ pointerEvents: open ? 'auto' : 'none' }}
							onPointerEnter={() => {
								if (!st.current.open || !b) return;
								setHover(i);
								b.s.t = 1.14;
								tune(b.s, 500, 18);
								poke();
							}}
							onPointerLeave={() => {
								setHover((h) => (h === i ? null : h));
								if (st.current.open && b && !b.drag) b.s.t = 1;
								poke();
							}}
							onPointerDown={(e) => {
								if (!st.current.open || !b) return;
								b.drag = {
									id: e.pointerId,
									x0: e.clientX,
									y0: e.clientY,
									live: false,
								};
								try {
									e.currentTarget.setPointerCapture(e.pointerId);
								} catch {}
								b.s.t = 0.92;
								poke();
							}}
							onPointerMove={(e) => {
								const d = b?.drag;
								if (!b || !d || d.id !== e.pointerId) return;
								const dx = e.clientX - d.x0;
								const dy = e.clientY - d.y0;
								const r = Math.hypot(dx, dy);
								if (!d.live && r > 4) {
									d.live = true;
									b.s.t = 1.08;
									setHover(null);
								}
								if (!d.live) return;
								const k = band(r) / (r || 1);
								b.pending = null;
								tune(b.x, 900, 50);
								tune(b.y, 900, 50);
								const h = home[i] ?? { x: 0, y: 0 };
								b.x.t = h.x + dx * k;
								b.y.t = h.y + dy * k;
								poke();
							}}
							onPointerUp={(e) => {
								const d = b?.drag;
								if (!b || !d || d.id !== e.pointerId) return;
								b.drag = null;
								if (d.live) {
									// Let go: it snaps home with a wobble.
									tune(b.x, ...SPRINGS.gooRelease);
									tune(b.y, ...SPRINGS.gooRelease);
									const h = home[i] ?? { x: 0, y: 0 };
									b.x.t = h.x;
									b.y.t = h.y;
									b.s.t = 1;
								} else {
									b.s.t = 1;
									b.s.v += 4;
									runAction(i);
								}
								poke();
							}}
							onPointerCancel={() => {
								if (b) b.drag = null;
							}}
							onKeyDown={(e) => {
								if (e.key === 'Enter' || e.key === ' ') {
									e.preventDefault();
									runAction(i);
								}
							}}
						>
							{a.icon}
							<span className="goo-tip">{a.label}</span>
						</button>
					);
				})}
				<button
					ref={mainBtn}
					type="button"
					className="goo-btn goo-main"
					data-toasting={toast ? '' : undefined}
					aria-label={label}
					aria-expanded={open}
					onClick={() => {
						if (st.current.toastTimer) {
							cancel(st.current.toastTimer);
							endToast();
						}
						setOpen(!st.current.open);
					}}
				>
					<span ref={plus} className="goo-plus">
						<Plus aria-hidden="true" />
					</span>
					<span ref={toastEl} className="goo-toast" aria-live="polite">
						{toast && (
							<>
								{toast.icon}
								<span>{toast.toast}</span>
							</>
						)}
					</span>
				</button>
			</div>
		</div>
	);
}
