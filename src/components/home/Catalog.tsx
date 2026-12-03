import { useEffect, useRef, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { sceneStore, setHoverRow } from '../../lib/sceneStore';
import { scrollToY } from '../../lib/smoothScroll';
import { categoryBuckets, totalProjects } from '../../data/stats';

const maxCount = Math.max(...categoryBuckets.map((b) => b.count));
const pad2 = (n: number) => String(n).padStart(2, '0');
const href = (label: string) => `/work?c=${encodeURIComponent(label)}`;
const delay = (n: number) => ({ '--rd': n }) as CSSProperties;

// With the scene running on a wide screen, the blocks themselves line up as
// one row per category and these labels pin to the rows. Otherwise the same
// counts are drawn as plain bars.
export default function Catalog({ live }: { live: boolean }) {
  const wide = useMediaQuery(
    '(min-width: 960px) and (min-aspect-ratio: 5/4) and (min-height: 620px)',
  );
  const pinned = live && wide;
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = stage.current;
    if (!pinned || !el) return;
    sceneStore.rowStage = el;
    sceneStore.rowLabels = Array.from(el.querySelectorAll<HTMLElement>('.catalog__pin'));
    sceneStore.rowCounts = Array.from(el.querySelectorAll<HTMLElement>('.catalog__pin-count'));
    return () => {
      sceneStore.rowStage = null;
      sceneStore.rowLabels = [];
      sceneStore.rowCounts = [];
      sceneStore.hoverRow = -1;
    };
  }, [pinned]);

  // The pinned labels only show while the rows are formed. Tabbing to one from
  // elsewhere scrolls to where they are.
  const onPinFocus = (row: number) => {
    setHoverRow(row);
    const el = stage.current;
    const section = el?.parentElement;
    if (!el || !section || el.dataset.pinned === 'true') return;
    scrollToY(section.getBoundingClientRect().top + window.scrollY + window.innerHeight * 0.6);
  };

  return (
    <section
      className={`catalog${pinned ? ' catalog--pinned' : ' catalog--bars'}`}
      data-scene="rows"
      aria-labelledby="catalog-title"
    >
      <div className="catalog__stage" ref={stage} data-scene-open="">
        <div className="wrap catalog__head">
          <h2 id="catalog-title" className="catalog__title" data-reveal="">
            By category
          </h2>
          <p className="catalog__sub" data-reveal="" style={delay(1)}>
            The same {totalProjects} blocks, regrouped: one row per category, one block per project.
            Each row opens that group in the index.
          </p>
        </div>

        {pinned ? (
          <ul className="catalog__pins">
            {categoryBuckets.map((b, r) => (
              <li key={b.label}>
                <Link
                  to={href(b.label)}
                  className="catalog__pin"
                  viewTransition
                  onPointerEnter={() => setHoverRow(r)}
                  onPointerLeave={() => setHoverRow(-1)}
                  onFocus={() => onPinFocus(r)}
                  onBlur={() => setHoverRow(-1)}
                >
                  {b.label}
                </Link>
                <span className="catalog__pin-count mono num">
                  {pad2(b.count)}
                  <span className="visually-hidden"> projects</span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="wrap">
            <ul className="spread__rows surface" data-solid="" data-reveal="" style={delay(2)}>
              {categoryBuckets.map((b) => (
                <li key={b.label}>
                  <Link to={href(b.label)} className="spread__row" viewTransition>
                    <span className="spread__name">{b.label}</span>
                    <span
                      className="spread__blocks"
                      aria-hidden="true"
                      style={{ width: `${(b.count / maxCount) * 100}%` }}
                    >
                      {Array.from({ length: b.count }).map((_, i) => (
                        <i key={i} />
                      ))}
                    </span>
                    <span className="spread__count mono num">{pad2(b.count)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
