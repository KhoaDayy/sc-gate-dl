import { useRef, useState } from 'react';
import {
	after,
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
 * Swipe deck, after DesignBookmark's (MIT). The top card follows the pointer
 * (900/50) and tilts around the point you grabbed it by; the cards behind rise
 * as you drag (260/22). Throw it past 110px or fast enough and it flies off;
 * short of that it springs back (280/16). Right adds, left skips.
 */

export interface DeckCard {
	id: string;
	title: string;
	subtitle: string;
	meta: string;
	tags: string[];
	imageUrl: string | null;
}

type Props = {
	cards: DeckCard[];
	onDecide: (card: DeckCard, keep: boolean) => void;
	keepLabel: string;
	skipLabel: string;
};

type CardSprings = {
	x: ReturnType<typeof S>;
	y: ReturnType<typeof S>;
	d: ReturnType<typeof S>;
	grabSign: number;
	flying: boolean;
};

const VISIBLE = 4;

export function SwipeDeck({ cards, onDecide, keepLabel, skipLabel }: Props) {
	const [pos, setPos] = useState(0);
	const [flying, setFlying] = useState<string[]>([]);
	const els = useRef(new Map<string, HTMLElement>());
	const springs = useRef(new Map<string, CardSprings>());
	const order = useRef<string[]>([]);
	const drag = useRef<null | {
		id: string;
		pointer: number;
		x0: number;
		y0: number;
		lx: number;
		lt: number;
		vx: number;
		vy: number;
		ly: number;
	}>(null);

	const shown = cards.slice(pos, pos + VISIBLE);
	order.current = shown.map((c) => c.id);
	const springsFor = (id: string, depth: number) => {
		let s = springs.current.get(id);
		if (!s) {
			s = {
				x: S(0, ...SPRINGS.deckDrag),
				y: S(0, ...SPRINGS.deckDrag),
				d: S(depth + 0.5, 260, 22),
				grabSign: 1,
				flying: false,
			};
			springs.current.set(id, s);
		}
		return s;
	};

	const poke = useMotion(
		(dt) => {
			order.current.forEach((id, i) => {
				const s = springs.current.get(id);
				if (s && !s.flying) s.d.t = i;
			});
			for (const s of springs.current.values()) {
				step(s.x, dt);
				step(s.y, dt);
				step(s.d, dt);
			}
		},
		() => {
			const topId = order.current[0];
			const top = topId ? springs.current.get(topId) : undefined;
			const th = TOKENS.deckThreshold;
			const p =
				top && !top.flying ? clamp(Math.abs(top.x.x) / (th * 1.6), 0, 1) : 0;
			let rest = true;
			for (const [id, s] of springs.current) {
				const el = els.current.get(id);
				if (!el) continue;
				const isTop = id === topId;
				const depth = Math.max(0, s.d.x - (isTop || s.flying ? 0 : p));
				const sc = 1 - Math.min(depth, 3) * 0.055;
				const y = Math.min(depth, 3) * 16;
				const rot = s.x.x * 0.065 * s.grabSign;
				el.style.transform = `translate(${s.x.x}px,${s.y.x + y}px) rotate(${rot}deg) scale(${sc})`;
				el.style.opacity = String(clamp(3.6 - depth, 0, 1));
				// No shadows: each card behind is a step darker.
				el.style.filter =
					depth > 0.01 ? `brightness(${1 - Math.min(depth, 3) * 0.04})` : '';
				el.style.zIndex = String(s.flying ? 50 : 40 - Math.round(s.d.t));
				const keep = el.querySelector<HTMLElement>('.deck-stamp-keep');
				const skip = el.querySelector<HTMLElement>('.deck-stamp-skip');
				if (keep)
					keep.style.opacity = String(
						isTop || s.flying ? clamp(s.x.x / th, 0, 1) : 0,
					);
				if (skip)
					skip.style.opacity = String(
						isTop || s.flying ? clamp(-s.x.x / th, 0, 1) : 0,
					);
				if (
					!s.flying &&
					![s.x, s.y, s.d].map((sp) => settle(sp)).every(Boolean)
				)
					rest = false;
				if (s.flying) rest = false;
			}
			return rest && !drag.current;
		},
	);

	const fling = (dir: number, vx = 0, vy = 0) => {
		const card = shown[0];
		if (!card) return;
		const s = springsFor(card.id, 0);
		if (s.flying) return;
		// Bake the rise of the cards behind into their springs (see the original).
		const p = clamp(Math.abs(s.x.x) / (TOKENS.deckThreshold * 1.6), 0, 1);
		for (const id of order.current.slice(1)) {
			const o = springs.current.get(id);
			if (o) o.d.x = Math.max(0, o.d.x - p);
		}
		s.flying = true;
		tune(s.x, 70, 17);
		tune(s.y, 70, 17);
		s.x.v = dir * Math.max(Math.abs(vx), 1500);
		s.x.t = dir * Math.max(innerWidth / 2 + 360, Math.abs(s.x.x) + 420);
		s.y.t = s.y.x + clamp(vy * 0.2, -120, 120);
		setFlying((f) => [...f, card.id]);
		setPos((n) => n + 1);
		onDecide(card, dir > 0);
		after(0.42, () => {
			springs.current.delete(card.id);
			els.current.delete(card.id);
			setFlying((f) => f.filter((id) => id !== card.id));
		});
		poke();
	};

	const flyingCards = flying
		.map((id) => cards.find((c) => c.id === id))
		.filter((c): c is DeckCard => Boolean(c));
	const rendered = [...shown, ...flyingCards.filter((c) => !shown.includes(c))];

	return (
		<div className="deck-wrap">
			<section
				className="deck"
				aria-label="Tracks to review"
				// biome-ignore lint/a11y/noNoninteractiveTabindex: arrow keys add or skip the top card
				tabIndex={0}
				onKeyDown={(e) => {
					if (e.key === 'ArrowLeft') fling(-1);
					if (e.key === 'ArrowRight') fling(1);
				}}
			>
				{rendered.map((card) => {
					const depth = shown.indexOf(card);
					const s = springsFor(card.id, Math.max(0, depth));
					return (
						<article
							key={card.id}
							ref={(el) => {
								if (el) els.current.set(card.id, el);
								else els.current.delete(card.id);
							}}
							className="deck-card"
							aria-hidden={card !== shown[0]}
							aria-label={`${card.title}, ${card.subtitle}, ${card.meta}`}
							onPointerDown={(e) => {
								if (card !== shown[0] || s.flying) return;
								const r = e.currentTarget.getBoundingClientRect();
								drag.current = {
									id: card.id,
									pointer: e.pointerId,
									x0: e.clientX - s.x.x,
									y0: e.clientY - s.y.x,
									lx: e.clientX,
									ly: e.clientY,
									lt: performance.now(),
									vx: 0,
									vy: 0,
								};
								s.grabSign = e.clientY < r.top + r.height / 2 ? 1 : -1;
								tune(s.x, ...SPRINGS.deckDrag);
								tune(s.y, ...SPRINGS.deckDrag);
								e.currentTarget.dataset.dragging = '';
								try {
									e.currentTarget.setPointerCapture(e.pointerId);
								} catch {}
								poke();
							}}
							onPointerMove={(e) => {
								const d = drag.current;
								if (!d || d.pointer !== e.pointerId) return;
								const now = performance.now();
								const dt = Math.max(1, now - d.lt) / 1000;
								d.vx = d.vx * 0.5 + ((e.clientX - d.lx) / dt) * 0.5;
								d.vy = d.vy * 0.5 + ((e.clientY - d.ly) / dt) * 0.5;
								d.lx = e.clientX;
								d.ly = e.clientY;
								d.lt = now;
								s.x.t = e.clientX - d.x0;
								s.y.t = (e.clientY - d.y0) * 0.6;
								poke();
							}}
							onPointerUp={(e) => {
								const d = drag.current;
								if (!d || d.pointer !== e.pointerId) return;
								drag.current = null;
								delete e.currentTarget.dataset.dragging;
								const x = s.x.t;
								const th = TOKENS.deckThreshold;
								const dir =
									Math.abs(x) > th
										? Math.sign(x)
										: Math.abs(d.vx) > 700 &&
												Math.sign(d.vx) === Math.sign(x || d.vx)
											? Math.sign(d.vx)
											: 0;
								if (dir) fling(dir, d.vx, d.vy);
								else {
									tune(s.x, ...SPRINGS.deckReturn);
									tune(s.y, ...SPRINGS.deckReturn);
									s.x.t = 0;
									s.y.t = 0;
									poke();
								}
							}}
						>
							<div
								className="deck-cover"
								style={
									card.imageUrl
										? { backgroundImage: `url("${card.imageUrl}")` }
										: undefined
								}
							/>
							<div className="deck-body">
								<p className="deck-title">
									<b>{card.title}</b>
									<span>{card.meta}</span>
								</p>
								<p className="deck-sub">{card.subtitle}</p>
								{card.tags.length > 0 && (
									<p className="deck-tags">
										{card.tags.map((t) => (
											<span key={t}>{t}</span>
										))}
									</p>
								)}
							</div>
							<span className="deck-stamp deck-stamp-keep">{keepLabel}</span>
							<span className="deck-stamp deck-stamp-skip">{skipLabel}</span>
						</article>
					);
				})}
			</section>
			<div className="deck-actions">
				<button
					type="button"
					className="btn-secondary btn-small"
					disabled={!shown[0]}
					onClick={() => fling(-1)}
				>
					{skipLabel}
				</button>
				<span className="deck-count">
					{Math.min(pos, cards.length)} of {cards.length}
				</span>
				<button
					type="button"
					className="btn-primary btn-small"
					disabled={!shown[0]}
					onClick={() => fling(1)}
				>
					{keepLabel}
				</button>
			</div>
		</div>
	);
}
