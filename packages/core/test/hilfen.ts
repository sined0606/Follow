import {
  kalendertag,
  type Gegenstand,
  type Nutzung,
  type Verlaufseintrag,
} from '@follow/core';

export const tag = kalendertag;

export function gegenstand(teil: Partial<Gegenstand> = {}): Gegenstand {
  return {
    id: 'g1',
    userId: 'anna',
    name: 'Kletterschuhe',
    kategorie: 'Klettern',
    kaufpreisCent: 180_00,
    kaufdatum: tag('2026-01-01'),
    restwertCent: null,
    status: 'aktiv',
    enddatum: null,
    verkaufspreisCent: null,
    notiz: '',
    ...teil,
  };
}

export function eintrag(teil: Partial<Verlaufseintrag> = {}): Verlaufseintrag {
  return {
    id: 'v1',
    userId: 'anna',
    gegenstandId: 'g1',
    datum: tag('2026-02-01'),
    art: 'reparatur',
    text: 'Neubesohlung',
    betragCent: null,
    ...teil,
  };
}

export function nutzung(datum: string, teil: Partial<Nutzung> = {}): Nutzung {
  return {
    id: `n-${datum}`,
    userId: 'anna',
    gegenstandId: 'g1',
    datum: tag(datum),
    herkunft: 'hand',
    ausloesungId: null,
    zuordnungId: null,
    korrigiert: false,
    entfernt: false,
    ...teil,
  };
}
