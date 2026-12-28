import type { Kalendertag } from '../time/kalender.ts';
import { pruefeCent, pruefeNichtZukunft, ungueltig } from './pruefen.ts';

export const VERLAUFSARTEN = ['reparatur', 'pflege', 'zubehoer', 'sonstiges'] as const;
export type Verlaufsart = (typeof VERLAUFSARTEN)[number];

export interface VerlaufseintragDaten {
  readonly datum: Kalendertag;
  readonly art: Verlaufsart;
  readonly text: string;
  /** Mit Betrag erhöht der Eintrag die echten Kosten. */
  readonly betragCent: number | null;
}

export interface Verlaufseintrag extends VerlaufseintragDaten {
  readonly id: string;
  readonly userId: string;
  readonly gegenstandId: string;
}

export function pruefeVerlaufseintrag(
  daten: VerlaufseintragDaten,
  heute: Kalendertag,
): VerlaufseintragDaten {
  const { datum, art, betragCent } = daten;
  const text = daten.text.trim();
  if (text === '' && betragCent === null) ungueltig('Text oder Betrag fehlt');
  if (betragCent !== null) pruefeCent(betragCent, 'Betrag');
  pruefeNichtZukunft(datum, heute, 'Datum');
  return { datum, art, text, betragCent };
}
