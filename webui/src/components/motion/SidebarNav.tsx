import { ChevronLeft } from 'lucide-react';
import { type ReactNode, useLayoutEffect, useRef } from 'react';
import { RollText } from './RollText';
import { after, cancel, clamp, S, settle, step } from './springs';
import { useMotion } from './useMotion';

/**
 * Sidebar collapse, after DesignBookmark's (MIT). The panel folds to an icon
 * rail and opens again; labels fade in one after another as it widens, the
 * toggle arrow turns over, and the highlight follows the picked item.
 * Springs as in the original: width 260/24, arrow 300/22, highlight 380/28,
 * labels 300/26 staggered .06 s + .04 s each.
 */

export const NAV_OPEN = 248;
export const NAV_CLOSED = 64;

export interface NavItem<Id extends string> {
	id: Id;
	label: string;
	icon: ReactNode;
	badge?: ReactNode;
}

type Props<Id extends string> = {
	items: NavItem<Id>[];
	current: Id;
	onPick: (id: Id) => void;
	collapsed: boolean;
	onToggle: () => void;
	brand: ReactNode;
	/** Between the brand and the items, such as a search button. */
	top?: ReactNode;
	footer?: ReactNode;
};

export function SidebarNav<Id extends string>({
	items,
	current,
	onPick,
	collapsed,
	onToggle,
	brand,
	top,
	footer,
}: Props<Id>) {
	const side = useRef<HTMLElement>(null);
	const list = useRef<HTMLUListElement>(null);
	const highlight = useRef<HTMLSpanElement>(null);
	const arrow = useRef<HTMLSpanElement>(null);
	const brandRef = useRef<HTMLDivElement>(null);
	const s = useRef({
		W: S(collapsed ? NAV_CLOSED : NAV_OPEN, 260, 24),
		R: S(collapsed ? 1 : 0, 300, 22),
		Y: S(0, 380, 28),
		labels: [] as ReturnType<typeof S>[],
		timers: [] as ReturnType<typeof after>[],
		placed: false,
	});

	const labelEls = () =>
		side.current
			? [...side.current.querySelectorAll<HTMLElement>('.nav-lb')]
			: [];

	const poke = useMotion(
		(dt) => {
			const { W, R, Y, labels } = s.current;
			for (const sp of [W, R, Y, ...labels]) step(sp, dt);
		},
		() => {
			const { W, R, Y, labels } = s.current;
			const el = side.current;
			if (!el) return true;
			const w = W.x.toFixed(2);
			el.style.width = `${w}px`;
			document.documentElement.style.setProperty('--desk-nav', `${w}px`);
			if (arrow.current) {
				arrow.current.style.transform = `rotate(${(180 * R.x).toFixed(2)}deg)`;
			}
			if (brandRef.current) {
				brandRef.current.style.opacity = clamp(1 - R.x * 2, 0, 1).toFixed(3);
			}
			labelEls().forEach((lb, i) => {
				const o = clamp(labels[i]?.x ?? 1, 0, 1);
				lb.style.opacity = o.toFixed(3);
				lb.style.transform = `translateX(${((1 - o) * -10).toFixed(2)}px)`;
			});
			if (highlight.current) {
				highlight.current.style.transform = `translateY(${Y.x.toFixed(2)}px)`;
			}
			return [W, R, Y, ...labels].map((sp) => settle(sp)).every(Boolean);
		},
	);

	// One opacity spring per label (the brand counts as the first).
	const count = items.length + 1 + (footer ? 1 : 0);
	if (s.current.labels.length !== count) {
		s.current.labels = Array.from({ length: count }, () =>
			S(collapsed ? 0 : 1, 300, 26),
		);
	}

	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when collapsed flips.
	useLayoutEffect(() => {
		const st = s.current;
		st.W.t = collapsed ? NAV_CLOSED : NAV_OPEN;
		st.R.t = collapsed ? 1 : 0;
		for (const t of st.timers) cancel(t);
		st.timers = st.labels
			.map((l, i) => {
				if (collapsed) {
					l.t = 0;
					return null;
				}
				return after(0.06 + i * 0.04, () => {
					l.t = 1;
					poke();
				});
			})
			.filter((t): t is ReturnType<typeof after> => t !== null);
		poke();
	}, [collapsed]);

	useLayoutEffect(() => {
		const index = items.findIndex((item) => item.id === current);
		// A view that is not in the list, such as search, shows no highlight.
		highlight.current?.toggleAttribute('data-hidden', index < 0);
		const button = list.current?.children[index]?.firstElementChild;
		if (!(button instanceof HTMLElement)) return;
		const st = s.current;
		st.Y.t = (button.parentElement as HTMLElement).offsetTop;
		if (!st.placed) {
			st.Y.x = st.Y.t;
			st.placed = true;
		}
		poke();
	}, [current, items, poke]);

	return (
		<nav
			ref={side}
			className="nav"
			data-collapsed={collapsed || undefined}
			aria-label="Sections"
		>
			<div className="nav-top">
				<div ref={brandRef} className="nav-brand nav-lb">
					{brand}
				</div>
				<button
					type="button"
					className="nav-toggle"
					aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
					aria-expanded={!collapsed}
					title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
					onClick={onToggle}
				>
					<span ref={arrow} className="nav-arrow">
						<ChevronLeft aria-hidden="true" />
					</span>
				</button>
			</div>
			{top && <div className="nav-search">{top}</div>}
			<div className="nav-listwrap">
				<span ref={highlight} className="nav-hl" aria-hidden="true" />
				<ul ref={list} className="nav-list">
					{items.map((item) => (
						<li key={item.id}>
							<button
								type="button"
								className="nav-it"
								aria-current={item.id === current ? 'page' : undefined}
								title={collapsed ? item.label : undefined}
								onClick={() => onPick(item.id)}
							>
								{item.icon}
								<span className="nav-lb">
									<RollText text={item.label} />
								</span>
								{item.badge}
							</button>
						</li>
					))}
				</ul>
			</div>
			{footer && <div className="nav-footer">{footer}</div>}
		</nav>
	);
}
