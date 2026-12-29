import type { Repositories, Speicher } from '../ports/speicher.ts';

interface Zeile {
  readonly id: string;
  readonly userId: string;
}

class Tabelle<T extends Zeile> {
  zeilen = new Map<string, T>();
  /** Liefert einen Schlüssel, der nur einmal vorkommen darf, oder null. */
  readonly #eindeutig: (zeile: T) => string | null;

  constructor(eindeutig: (zeile: T) => string | null = () => null) {
    this.#eindeutig = eindeutig;
  }

  suche(userId: string, passt: (zeile: T) => boolean = () => true): T[] {
    return [...this.zeilen.values()].filter((z) => z.userId === userId && passt(z));
  }

  finde(userId: string, id: string): T | null {
    return this.suche(userId, (z) => z.id === id)[0] ?? null;
  }

  speichere(userId: string, zeile: T): void {
    const vorher = this.zeilen.get(zeile.id);
    if (zeile.userId !== userId || (vorher && vorher.userId !== userId)) {
      throw new Error('Datensatz gehört einem anderen Nutzer');
    }
    const schluessel = this.#eindeutig(zeile);
    if (
      schluessel !== null &&
      this.suche(userId, (z) => z.id !== zeile.id && this.#eindeutig(z) === schluessel).length > 0
    ) {
      throw new Error('Datensatz ist nicht eindeutig');
    }
    this.zeilen.set(zeile.id, zeile);
  }

  loesche(userId: string, id: string): void {
    if (this.finde(userId, id)) this.zeilen.delete(id);
  }
}

const schluessel = (...teile: (string | null)[]) => JSON.stringify(teile);

/** Vollständiger Speicher ohne Datenbank, nur für Tests. */
export function speicherImArbeitsspeicher(): Speicher {
  type R = Repositories;
  type Satz<K extends keyof R> = NonNullable<Awaited<ReturnType<R[K]['finde']>>>;

  const t = {
    gegenstaende: new Tabelle<Satz<'gegenstaende'>>(),
    verlauf: new Tabelle<Satz<'verlauf'>>(),
    dokumente: new Tabelle<Satz<'dokumente'>>(),
    vertraege: new Tabelle<Satz<'vertraege'>>(),
    preise: new Tabelle<Satz<'preise'>>((p) => schluessel(p.gegenstandId, p.ab, String(p.einmalig))),
    fristen: new Tabelle<Satz<'fristen'>>(),
    ausleihen: new Tabelle<Satz<'ausleihen'>>((a) => (a.zurueckAm === null ? a.gegenstandId : null)),
    nutzungen: new Tabelle<Satz<'nutzungen'>>((n) =>
      n.herkunft === 'hand'
        ? schluessel('hand', n.gegenstandId, n.datum)
        : schluessel('ausloesung', n.ausloesungId, n.zuordnungId),
    ),
    benachrichtigungen: new Tabelle<Satz<'benachrichtigungen'>>((b) => schluessel(b.kennung, b.zustand)),
    ausloeser: new Tabelle<Satz<'ausloeser'>>(),
    zuordnungen: new Tabelle<Satz<'zuordnungen'>>(),
    verknuepfungen: new Tabelle<Satz<'verknuepfungen'>>((v) => schluessel(v.quelle, v.signal)),
    ausloesungen: new Tabelle<Satz<'ausloesungen'>>((a) => schluessel(a.quelle, a.externeId)),
  };
  const amGegenstand = [t.verlauf, t.dokumente, t.vertraege, t.preise, t.fristen, t.ausleihen, t.nutzungen, t.zuordnungen] as const;

  const ablage = <T extends Zeile>(tabelle: Tabelle<T>) => ({
    finde: async (userId: string, id: string) => tabelle.finde(userId, id),
    speichere: async (userId: string, zeile: T) => {
      tabelle.speichere(userId, zeile);
    },
    loesche: async (userId: string, id: string) => {
      tabelle.loesche(userId, id);
    },
    liste: async (userId: string) => tabelle.suche(userId),
  });
  const jeGegenstand = <T extends Zeile & { readonly gegenstandId: string }>(tabelle: Tabelle<T>) => ({
    ...ablage(tabelle),
    fuerGegenstand: async (userId: string, gegenstandId: string) =>
      tabelle.suche(userId, (z) => z.gegenstandId === gegenstandId),
  });

  const repositories: Repositories = {
    gegenstaende: {
      ...ablage(t.gegenstaende),
      loesche: async (userId, id) => {
        t.gegenstaende.loesche(userId, id);
        for (const tabelle of amGegenstand) {
          for (const zeile of tabelle.suche(userId)) {
            if (zeile.gegenstandId === id) tabelle.loesche(userId, zeile.id);
          }
        }
      },
    },
    verlauf: jeGegenstand(t.verlauf),
    dokumente: jeGegenstand(t.dokumente),
    vertraege: jeGegenstand(t.vertraege),
    preise: jeGegenstand(t.preise),
    fristen: jeGegenstand(t.fristen),
    ausleihen: jeGegenstand(t.ausleihen),
    nutzungen: {
      ...jeGegenstand(t.nutzungen),
      fuerAusloesung: async (userId, ausloesungId) =>
        t.nutzungen.suche(userId, (n) => n.ausloesungId === ausloesungId),
    },
    benachrichtigungen: ablage(t.benachrichtigungen),
    ausloeser: ablage(t.ausloeser),
    zuordnungen: {
      ...ablage(t.zuordnungen),
      fuerAusloeser: async (userId, ausloeserId) =>
        t.zuordnungen.suche(userId, (z) => z.ausloeserId === ausloeserId),
    },
    verknuepfungen: {
      finde: async (userId, quelle, signal) =>
        t.verknuepfungen.suche(userId, (v) => v.quelle === quelle && v.signal === signal)[0] ?? null,
      speichere: async (userId, zeile) => {
        t.verknuepfungen.speichere(userId, zeile);
      },
    },
    ausloesungen: {
      finde: async (userId, id) => t.ausloesungen.finde(userId, id),
      findeExtern: async (userId, quelle, externeId) =>
        t.ausloesungen.suche(userId, (a) => a.quelle === quelle && a.externeId === externeId)[0] ?? null,
      liste: async (userId) => t.ausloesungen.suche(userId),
      anlegen: async (userId, zeile) => {
        if (t.ausloesungen.zeilen.has(zeile.id)) throw new Error('Auslösung ist unveränderlich');
        t.ausloesungen.speichere(userId, zeile);
      },
    },
  };

  // Transaktionen laufen nacheinander, damit ein Abbruch keine fremden Änderungen verwirft.
  let warteschlange: Promise<unknown> = Promise.resolve();
  const ausfuehren = async <T>(arbeit: (r: Repositories) => Promise<T>): Promise<T> => {
    const sicherung = Object.values(t).map((tabelle) => new Map<string, never>(tabelle.zeilen as Map<string, never>));
    try {
      return await arbeit(repositories);
    } catch (fehler) {
      Object.values(t).forEach((tabelle, i) => {
        tabelle.zeilen = sicherung[i] ?? new Map<string, never>();
      });
      throw fehler;
    }
  };

  return {
    transaktion(arbeit) {
      const lauf = warteschlange.then(() => ausfuehren(arbeit));
      warteschlange = lauf.catch(() => undefined);
      return lauf;
    },
  };
}
