import { QUELLE_APP, type Meldung, type Zeitpunkt } from '@follow/core';

/** Übersetzt den Knopf in der App in eine Meldung. Die klickId verhindert doppeltes Zählen. */
export function knopfMeldung(ausloeserId: string, klickId: string, jetzt: Zeitpunkt): Meldung {
  return {
    quelle: QUELLE_APP,
    externeId: klickId,
    signal: ausloeserId,
    beginn: jetzt,
    ende: null,
    rohdaten: { ausloeserId, klickId },
  };
}
