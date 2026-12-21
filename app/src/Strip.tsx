import { type CSSProperties, useEffect, useMemo, useRef } from "react";
import "@djwirzz/components/grid";
import type { Day, Role } from "./adherence";
import { WEEKDAYS, toGridCells } from "./grid";

interface Props {
  role: Role;
  days: Day[];
  selected: string | null; // a date
  changed: Set<string>;
  onSelect: (date: string) => void;
  /** Draw the grid's built-in key (what the three day states look like) under this grid. */
  showKey?: boolean;
}

// The key's words are ours (ADR 0010, 0018). Not known is never zero.
const KEY_WORDS = {
  confirmed: "Confirmed: a proven count, zero included",
  provisional: "Provisional: at least this many; may still change",
  notKnown: "Not known: nothing proves this day. It is not zero",
};

/** The day strip: parts-bin's pb-grid, given cells built by `toGridCells` (ADR 0018). */
export function Strip({ role, days, selected, changed, onSelect, showKey = false }: Props) {
  const ref = useRef<HTMLElement>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const grid = useMemo(() => toGridCells(days, role, changed), [days, role, changed]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const handler = (e: Event) => onSelectRef.current((e as CustomEvent<{ key: string }>).detail.key);
    el.addEventListener("pb-select", handler);
    return () => el.removeEventListener("pb-select", handler);
  }, [grid === null]);

  if (!grid) return null;
  const tone = { "--pb-grid-tone": `var(--pb-color-${role})` } as CSSProperties;
  return (
    <pb-grid
      ref={ref}
      label={`${role} inhaler, day by day`}
      cells={grid.cells}
      rows={WEEKDAYS}
      columns={grid.columns}
      selected={selected}
      wrap
      hideKey={!showKey}
      keyWords={KEY_WORDS}
      style={tone}
    />
  );
}
