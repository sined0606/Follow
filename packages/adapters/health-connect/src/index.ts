import { FachFehler, zeitpunkt, type Meldung } from '@follow/core';
import { z } from 'zod';

export const QUELLE = 'health-connect';

/** Signale aus ExerciseSessionRecord: EXERCISE_TYPE_HIKING und EXERCISE_TYPE_ROCK_CLIMBING. */
export const WANDERN = '37';
export const KLETTERN = '51';

/**
 * Diese Felder eines ExerciseSessionRecord soll die Android-Brücke später schicken.
 * Mehr wird abgelehnt, damit nie eine Route in der Datenbank landet.
 */
const aktivitaet = z.strictObject({
  // Vor dem Speichern in Health Connect ist die ID leer und damit nicht eindeutig.
  metadata: z.strictObject({ id: z.string().min(1) }),
  exerciseType: z.int(),
  startTime: z.iso.datetime({ offset: true }),
  endTime: z.iso.datetime({ offset: true }),
});

/** Übersetzt eine Aktivität. Das Signal ist die Nummer der Aktivitätsart. */
export function aktivitaetMeldung(roh: unknown): Meldung {
  const { success, data } = aktivitaet.safeParse(roh);
  if (!success) throw new FachFehler('ungueltig', 'Keine gültige Aktivität aus Health Connect');
  return {
    quelle: QUELLE,
    externeId: data.metadata.id,
    signal: String(data.exerciseType),
    beginn: zeitpunkt(data.startTime),
    ende: zeitpunkt(data.endTime),
    rohdaten: data,
  };
}
