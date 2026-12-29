import type { Umgebung } from './ports/umgebung.ts';
import { ausleihen } from './use-cases/ausleihen.ts';
import { ausloeser } from './use-cases/ausloeser.ts';
import { benachrichtigungen } from './use-cases/benachrichtigungen.ts';
import { dokumente } from './use-cases/dokumente.ts';
import { fristen } from './use-cases/fristen.ts';
import { gegenstaende } from './use-cases/gegenstaende.ts';
import { hinweise } from './use-cases/hinweise.ts';
import { nutzungen } from './use-cases/nutzungen.ts';
import { vertraege } from './use-cases/vertraege.ts';
import { verlauf } from './use-cases/verlauf.ts';

/** Die komplette Fachlogik. Der Server gibt Speicher, Uhr und IDs hinein. */
export function erstelleFollow(umgebung: Umgebung) {
  return {
    gegenstaende: gegenstaende(umgebung),
    verlauf: verlauf(umgebung),
    fristen: fristen(umgebung),
    hinweise: hinweise(umgebung),
    benachrichtigungen: benachrichtigungen(umgebung),
    vertraege: vertraege(umgebung),
    dokumente: dokumente(umgebung),
    nutzungen: nutzungen(umgebung),
    ausleihen: ausleihen(umgebung),
    ausloeser: ausloeser(umgebung),
  };
}

export type Follow = ReturnType<typeof erstelleFollow>;
