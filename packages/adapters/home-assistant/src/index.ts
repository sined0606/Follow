import { FachFehler, zeitpunkt, type Meldung, type Zeitpunkt } from '@follow/core';
import { z } from 'zod';

export const QUELLE = 'home-assistant';

/**
 * Was Home Assistant je Ereignis schicken soll. Die Namen folgen den Variablen des
 * Zonen-Auslösers (trigger.entity_id, trigger.event, trigger.zone, trigger.to_state):
 *
 *   { "entity_id": "{{ trigger.entity_id }}",
 *     "event": "{{ trigger.event }}",
 *     "zone": { "entity_id": "{{ trigger.zone.entity_id }}" },
 *     "to_state": { "last_updated": "{{ trigger.to_state.last_updated.isoformat() }}" } }
 *
 * Mehr wird abgelehnt, damit nie Koordinaten in der Datenbank landen.
 */
const zonenEreignis = z.strictObject({
  entity_id: z.string().min(1),
  event: z.enum(['enter', 'leave']),
  zone: z.strictObject({ entity_id: z.string().min(1) }),
  // Nicht last_changed: Das bleibt stehen, wenn sich nur Attribute ändern.
  to_state: z.strictObject({ last_updated: z.iso.datetime({ offset: true }) }),
});
type ZonenEreignis = z.infer<typeof zonenEreignis>;

/** Wessen Aufenthalt in welcher Zone zählt, und ab wie vielen Minuten. */
export interface Regel {
  readonly entityId: string;
  readonly zone: string;
  readonly mindestMinuten: number;
}

interface Zeile {
  readonly zeit: Zeitpunkt;
  readonly daten: ZonenEreignis;
}

function lies(roh: unknown): Zeile {
  const { success, data } = zonenEreignis.safeParse(roh);
  if (!success) throw new FachFehler('ungueltig', 'Kein gültiges Zonen-Ereignis von Home Assistant');
  return { zeit: zeitpunkt(data.to_state.last_updated), daten: data };
}

const minuten = (von: Zeitpunkt, bis: Zeitpunkt) => (Date.parse(bis) - Date.parse(von)) / 60_000;

/** Macht aus Betreten und Verlassen fertige Aufenthalte. Das Signal ist die Zone. */
export function zonenMeldungen(ereignisse: readonly unknown[], regeln: readonly Regel[]): Meldung[] {
  // Webhooks können vertauscht ankommen. Die Zeitpunkte sind als Text sortierbar.
  const zeilen = ereignisse.map(lies).sort((a, b) => (a.zeit < b.zeit ? -1 : a.zeit > b.zeit ? 1 : 0));

  return regeln.flatMap(({ entityId, zone, mindestMinuten }) => {
    const meldungen: Meldung[] = [];
    let betreten: Zeile | null = null;
    for (const zeile of zeilen) {
      if (zeile.daten.entity_id !== entityId || zeile.daten.zone.entity_id !== zone) continue;
      if (zeile.daten.event === 'enter') {
        // Fehlt das Verlassen davor, ist dessen Dauer unbekannt und zählt nicht.
        betreten = zeile;
        continue;
      }
      if (betreten && minuten(betreten.zeit, zeile.zeit) >= mindestMinuten) {
        meldungen.push({
          quelle: QUELLE,
          // Home Assistant liefert keine Ereignis-ID. Person, Zone und Beginn sind eindeutig.
          externeId: `${entityId}|${zone}|${betreten.zeit}`,
          signal: zone,
          beginn: betreten.zeit,
          ende: zeile.zeit,
          rohdaten: { betreten: betreten.daten, verlassen: zeile.daten },
        });
      }
      betreten = null;
    }
    return meldungen;
  });
}
