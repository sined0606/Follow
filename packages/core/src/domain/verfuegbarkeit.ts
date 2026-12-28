import type { Kalendertag } from '../time/kalender.ts';
import type { Ausleihe } from './ausleihe.ts';
import { inBesitz, type Gegenstand } from './gegenstand.ts';

export type Verfuegbarkeit = 'nutzbar' | 'nicht_in_besitz' | 'verliehen';

/** Verleih- und Rückgabetag zählen noch als nutzbar, die Tage dazwischen nicht. */
export function verfuegbarkeit(
  gegenstand: Gegenstand,
  ausleihen: readonly Ausleihe[],
  tag: Kalendertag,
): Verfuegbarkeit {
  if (!inBesitz(gegenstand, tag)) return 'nicht_in_besitz';
  const verliehen = ausleihen.some(
    (a) => a.von < tag && (a.zurueckAm === null || tag < a.zurueckAm),
  );
  return verliehen ? 'verliehen' : 'nutzbar';
}
