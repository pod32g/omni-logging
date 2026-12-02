import type { Facet } from "../types";
import { LEVELS, includesTerm } from "../query";
import { fmtNum } from "../format";
import { GLYPH, levelStatus } from "../status";

interface Props {
  levels: Facet[];
  services: Facet[];
  query: string;
  wrap: boolean;
  onToggleTerm: (term: string) => void;
  onToggleWrap: () => void;
}

/**
 * Level and service counts as toggle chips. Omni UI 0.2.3 has no filter chip
 * (status-tag.md: "a tag that does something is a filter chip, which is not
 * specified yet"), so these are secondary buttons with aria-pressed. A level
 * chip carries the level's glyph, so it reads like the level column.
 */
export function FilterBar({ levels, services, query, wrap, onToggleTerm, onToggleWrap }: Props) {
  const levelMap = new Map(levels.map((f) => [f.value, f.count]));
  const chip = (name: string, count: number, term: string, level?: string) => {
    const status = level ? levelStatus(level) : undefined;
    return (
      <button
        type="button"
        key={term}
        className="o-btn o-btn--secondary lg-chip"
        aria-pressed={includesTerm(query, term)}
        onClick={() => onToggleTerm(term)}
      >
        {status && <span className={`lg-glyph lg-glyph--${status}`} aria-hidden="true">{GLYPH[status]}</span>}
        {name}
        <span className="lg-chip__count">{fmtNum(count)}</span>
      </button>
    );
  };

  return (
    <div className="lg-filterbar" id="filterbar">
      <div className="lg-filterbar__group" role="group" aria-labelledby="fb-levels">
        <span className="lg-filterbar__label" id="fb-levels">Levels</span>
        {LEVELS.filter((l) => levelMap.has(l)).map((l) => chip(l, levelMap.get(l)!, `level=${l}`, l))}
      </div>
      <div className="lg-filterbar__group" role="group" aria-labelledby="fb-services">
        <span className="lg-filterbar__label" id="fb-services">Services</span>
        {services.slice(0, 5).map((f) => chip(f.value, f.count, `service=${f.value}`))}
      </div>
      <span className="lg-spacer" />
      <button
        type="button"
        className="o-btn o-btn--secondary lg-chip"
        aria-pressed={wrap}
        onClick={onToggleWrap}
        title="Wrap long messages"
      >
        Wrap
      </button>
    </div>
  );
}
