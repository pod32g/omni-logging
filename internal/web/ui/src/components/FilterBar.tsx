import type { Facet } from "../types";
import { LEVELS, includesTerm } from "../query";
import { fmtNum } from "../format";
import { levelStatus } from "../status";
import { StatusTag } from "./omni";

interface Props {
  levels: Facet[];
  services: Facet[];
  query: string;
  onToggleTerm: (term: string) => void;
}

/**
 * Level and service counts as filter chips (layout.md, o-filter-chip, 0.5.0):
 * toggles with aria-pressed, a ✓ when pressed and a count. A level chip names
 * its level with the same status dot as the level column, so it reads like it.
 */
export function FilterBar({ levels, services, query, onToggleTerm }: Props) {
  const levelMap = new Map(levels.map((f) => [f.value, f.count]));
  const chip = (name: string, count: number, term: string, level?: string) => (
    <li key={term}>
      <button
        type="button"
        className="o-filter-chip"
        aria-pressed={includesTerm(query, term)}
        onClick={() => onToggleTerm(term)}
      >
        {level ? <StatusTag dot status={levelStatus(level)} word={name} /> : name}
        <span className="o-filter-chip__count">{fmtNum(count)}</span>
      </button>
    </li>
  );

  return (
    <div className="lg-filterbar" id="filterbar">
      <div className="lg-filterbar__group">
        <span className="lg-filterbar__label" id="fb-levels">Levels</span>
        <ul className="o-filter-chips" aria-labelledby="fb-levels">
          {LEVELS.filter((l) => levelMap.has(l)).map((l) => chip(l, levelMap.get(l)!, `level=${l}`, l))}
        </ul>
      </div>
      <div className="lg-filterbar__group">
        <span className="lg-filterbar__label" id="fb-services">Services</span>
        <ul className="o-filter-chips" aria-labelledby="fb-services">
          {services.slice(0, 5).map((f) => chip(f.value, f.count, `service=${f.value}`))}
        </ul>
      </div>
    </div>
  );
}
