export type FehlerArt = 'ungueltig' | 'nicht_gefunden' | 'konflikt';

/** Erwartbarer Fehler der Fachlogik. Die API macht daraus eine Antwort. */
export class FachFehler extends Error {
  readonly art: FehlerArt;

  constructor(art: FehlerArt, nachricht: string) {
    super(nachricht);
    this.name = 'FachFehler';
    this.art = art;
  }
}
