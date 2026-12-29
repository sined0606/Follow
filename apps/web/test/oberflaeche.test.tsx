// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { App } from '../src/App.tsx';
import { heute } from '../src/format.ts';

type Antwort = [status: number, daten?: unknown];
type Route = (body: unknown) => Antwort;

let routen: Record<string, Route>;
let anfragen: string[];

/** Ersetzt nur das Netz. Alles andere ist die echte App. */
beforeEach(() => {
  anfragen = [];
  routen = {
    'GET /anmeldung': () => [200, { angemeldet: true, eingerichtet: true, email: 'a@x.org', sso: null }],
    'GET /hinweise': () => [200, []],
    'GET /benachrichtigungen': () => [200, []],
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) => {
    const name = `${init.method ?? 'GET'} ${url.replace('/api', '')}`;
    anfragen.push(name);
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    const [status, daten] = routen[name]?.(body) ?? [404, { fehler: `Keine Route ${name}` }];
    return Promise.resolve(new Response(daten === undefined ? null : JSON.stringify(daten), { status }));
  });
  history.replaceState(null, '', '/');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const SCHUHE = {
  id: 'g1', name: 'Wanderschuhe', kategorie: 'Wandern', kaufpreisCent: 200_00, kaufdatum: '2026-01-01',
  restwertCent: null, status: 'aktiv', enddatum: null, verkaufspreisCent: null, notiz: '',
};
function details(nutzungstage: number, mehr: object = {}) {
  const kosten = {
    gesamtCent: 200_00,
    proBesitztag: { cent: 200_00, tage: 100 },
    proNutzungstag: nutzungstage === 0 ? null : { cent: 200_00, tage: nutzungstage },
  };
  return {
    gegenstand: SCHUHE,
    kennzahlen: { besitztage: 100, nutzungstage, einfach: kosten, echt: kosten },
    verliehenAn: null, nutzungen: [], verlauf: [], fristen: [], ausleihen: [], dokumente: [], ...mehr,
  };
}
const NUTZUNG = {
  id: 'n1', gegenstandId: 'g1', datum: heute(), herkunft: 'hand',
  ausloesungId: null, zuordnungId: null, korrigiert: false, entfernt: false,
};

describe('Übersicht', () => {
  test('zeigt Gegenstände, „noch nicht genutzt“ und wer ausgeliehen hat', async () => {
    routen['GET /gegenstaende'] = () => [200, [details(0, { verliehenAn: 'Max' })]];
    routen['GET /ausloeser'] = () => [200, []];
    render(<App />);
    expect(await screen.findByText('Wanderschuhe')).toBeTruthy();
    expect(screen.getByText('noch nicht genutzt')).toBeTruthy();
    expect(screen.getByText(/ausgeliehen an Max/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: /pro Tag/i }));
    expect(screen.getByText(/2,00/)).toBeTruthy();
  });

  test('leere Übersicht führt zum Anlegen', async () => {
    routen['GET /gegenstaende'] = () => [200, []];
    routen['GET /ausloeser'] = () => [200, []];
    render(<App />);
    await userEvent.click(await screen.findByRole('link', { name: 'Ersten Gegenstand anlegen' }));
    expect(location.pathname).toBe('/neu');
  });

  test('Auslöser-Knopf zählt einmal und lässt sich zurücknehmen', async () => {
    routen['GET /gegenstaende'] = () => [200, [details(1)]];
    routen['GET /ausloeser'] = () => [200, [{ ausloeser: { id: 'w', name: 'Wandern', archiviert: false }, gegenstandIds: ['g1'] }]];
    const klicks: unknown[] = [];
    routen['POST /ausloeser/w/ausloesen'] = (body) => {
      klicks.push(body);
      return [201, { ausloesungId: 'a1', nutzungen: [NUTZUNG], neu: true }];
    };
    routen['DELETE /ausloesungen/a1'] = () => [204];
    render(<App />);
    await userEvent.click(await screen.findByRole('button', { name: 'Wandern' }));
    const meldung = await screen.findByRole('status');
    expect(klicks).toEqual([{ klickId: expect.stringMatching(/^[0-9a-f-]{36}$/) as string }]);
    await userEvent.click(within(meldung).getByRole('button', { name: 'Rückgängig' }));
    await waitFor(() => expect(anfragen).toContain('DELETE /ausloesungen/a1'));
  });
});

describe('Auslöser', () => {
  test('Bearbeiten behält Zuordnungen, die nicht zur Auswahl stehen', async () => {
    const verkauft = details(0, { gegenstand: { ...SCHUHE, id: 'g0', name: 'Alte Schuhe', status: 'verkauft' } });
    routen['GET /gegenstaende'] = () => [200, [details(0), verkauft]];
    routen['GET /ausloeser'] = () => [200, [{ ausloeser: { id: 'w', name: 'Wandern' }, gegenstandIds: ['g0'] }]];
    let gesendet: unknown;
    routen['PUT /ausloeser/w/gegenstaende'] = (body) => {
      gesendet = body;
      return [204];
    };
    history.replaceState(null, '', '/ausloeser');
    render(<App />);
    await userEvent.click(await screen.findByRole('button', { name: /Wandern/ }));
    expect(screen.queryByLabelText('Alte Schuhe')).toBeNull();
    await userEvent.click(screen.getByLabelText('Wanderschuhe'));
    await userEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(gesendet).toEqual({ gegenstandIds: ['g0', 'g1'] }));
    expect(anfragen).not.toContain('PATCH /ausloeser/w');
  });
});

describe('Aufbau', () => {
  const ohneInhalt = () => {
    routen['GET /ausloeser'] = () => [200, []];
    routen['GET /gegenstaende'] = () => [200, [details(1)]];
  };

  test('Avatar oben führt zum Konto, Plus unten legt das an, was zur Seite passt', async () => {
    ohneInhalt();
    routen['GET /geraete'] = () => [200, []];
    render(<App />);
    await screen.findByText('Wanderschuhe');
    await userEvent.click(screen.getByRole('link', { name: 'Auslöser' }));
    await userEvent.click(await screen.findByRole('link', { name: 'Neuer Auslöser' }));
    expect(await screen.findByRole('dialog', { name: 'Neuer Auslöser' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Schließen' }));
    expect(location.pathname).toBe('/ausloeser');
    await userEvent.click(screen.getByRole('link', { name: 'Konto' }));
    expect(await screen.findByText('Aktive Geräte')).toBeTruthy();
    await userEvent.click(screen.getByRole('link', { name: 'Neuer Gegenstand' }));
    expect(location.pathname).toBe('/neu');
  });

  test('Übersicht trennt aktive und frühere Gegenstände', async () => {
    ohneInhalt();
    const verkauft = details(1, { gegenstand: { ...SCHUHE, id: 'g0', name: 'Alte Schuhe', status: 'verkauft' } });
    routen['GET /gegenstaende'] = () => [200, [details(1), verkauft]];
    render(<App />);
    await screen.findByText('Wanderschuhe');
    expect(screen.queryByText('Alte Schuhe')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Nicht mehr da' }));
    expect(screen.getByText('Alte Schuhe')).toBeTruthy();
    expect(screen.queryByText('Wanderschuhe')).toBeNull();
  });

  test('Sortierknopf dreht die Reihenfolge um', async () => {
    ohneInhalt();
    const oftGenutzt = details(10, { gegenstand: { ...SCHUHE, id: 'g0', name: 'Rucksack' } });
    routen['GET /gegenstaende'] = () => [200, [oftGenutzt, details(1)]];
    render(<App />);
    await screen.findByText('Wanderschuhe');
    const namen = () => screen.getAllByText(/^(Wanderschuhe|Rucksack)$/).map((e) => e.textContent);
    expect(namen()).toEqual(['Wanderschuhe', 'Rucksack']);
    await userEvent.click(screen.getByRole('button', { name: 'Teuerste zuerst' }));
    expect(namen()).toEqual(['Rucksack', 'Wanderschuhe']);
    expect(screen.getByRole('button', { name: 'Günstigste zuerst' })).toBeTruthy();
  });

  test('Nachtragen und Verleihen erklären, ab wann ein Tag möglich ist', async () => {
    routen['GET /gegenstaende/g1'] = () => [200, details(1)];
    history.replaceState(null, '', '/gegenstand/g1');
    render(<App />);
    await userEvent.click(await screen.findByRole('button', { name: 'Nachtragen' }));
    expect(screen.getByText(/Ab dem Kaufdatum 01\.01\.2026/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Schließen' }));
    await userEvent.click(screen.getByRole('button', { name: 'Verlauf' }));
    await userEvent.click(screen.getByRole('button', { name: 'Verleihen' }));
    expect(screen.getByText(/Ab dem Kaufdatum 01\.01\.2026/)).toBeTruthy();
  });

  test('Detailseite hat Bereiche statt einer langen Seite', async () => {
    routen['GET /gegenstaende/g1'] = () => [200, details(1)];
    history.replaceState(null, '', '/gegenstand/g1');
    render(<App />);
    await screen.findByRole('button', { name: 'Heute benutzt' });
    expect(screen.queryByText('Pflege und Folgekosten')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Verlauf' }));
    expect(screen.getByText('Pflege und Folgekosten')).toBeTruthy();
    expect(screen.getByText('Ausgeliehen')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Dokumente' }));
    expect(screen.getByRole('button', { name: 'Hochladen' })).toBeTruthy();
    expect(screen.queryByText('Pflege und Folgekosten')).toBeNull();
  });
});

describe('Detailseite', () => {
  test('„Heute benutzt“ zählt hoch, Rückgängig zählt zurück', async () => {
    let benutzt = false;
    routen['GET /gegenstaende/g1'] = () => [200, details(benutzt ? 1 : 0, { nutzungen: benutzt ? [NUTZUNG] : [] })];
    routen['POST /gegenstaende/g1/heute-benutzt'] = () => {
      benutzt = true;
      return [201, { nutzung: NUTZUNG, neu: true }];
    };
    routen['DELETE /nutzungen/n1'] = () => {
      benutzt = false;
      return [204];
    };
    history.replaceState(null, '', '/gegenstand/g1');
    render(<App />);
    await userEvent.click(await screen.findByRole('button', { name: 'Heute benutzt' }));
    const zurueck = await screen.findByRole('button', { name: /Heute gezählt/ });
    expect(screen.queryByText('noch nicht genutzt')).toBeNull();
    await userEvent.click(zurueck);
    expect(await screen.findByRole('button', { name: 'Heute benutzt' })).toBeTruthy();
  });

  test('zählt Nutzungstage und sagt das auch so', async () => {
    routen['GET /gegenstaende/g1'] = () => [200, details(3)];
    history.replaceState(null, '', '/gegenstand/g1');
    render(<App />);
    expect(await screen.findByText('An 3 von 100 Tagen genutzt')).toBeTruthy();
  });

  test('scheitert eine Aktion, steht der Grund da', async () => {
    routen['GET /gegenstaende/g1'] = () => [200, details(0)];
    routen['POST /gegenstaende/g1/heute-benutzt'] = () => [409, { fehler: 'Gerade verliehen' }];
    history.replaceState(null, '', '/gegenstand/g1');
    render(<App />);
    await userEvent.click(await screen.findByRole('button', { name: 'Heute benutzt' }));
    expect((await screen.findByRole('status')).textContent).toContain('Gerade verliehen');
  });

  test('während der Ausleihe gibt es „Zurückbekommen“ statt „Heute benutzt“', async () => {
    const leihe = { id: 'l1', gegenstandId: 'g1', anWen: 'Max', von: '2026-01-05', zurueckAm: null };
    routen['GET /gegenstaende/g1'] = () => [200, details(0, { verliehenAn: 'Max', ausleihen: [leihe] })];
    history.replaceState(null, '', '/gegenstand/g1');
    render(<App />);
    expect(await screen.findByRole('button', { name: 'Zurückbekommen' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Heute benutzt' })).toBeNull();
  });

  test('Texte aus Daten werden nie als HTML ausgeführt', async () => {
    const boese = '<img src=x onerror=alert(1)>';
    routen['GET /gegenstaende/g1'] = () => [200, details(0, { gegenstand: { ...SCHUHE, name: boese, notiz: boese } })];
    history.replaceState(null, '', '/gegenstand/g1');
    render(<App />);
    expect((await screen.findAllByText(boese)).length).toBeGreaterThan(0);
    expect(document.querySelector('img[src="x"]')).toBeNull();
  });
});

/** Kalendertag, der so viele Tage von heute entfernt ist. */
const inTagen = (tage: number) => new Date(Date.parse(heute()) + tage * 86_400_000).toISOString().slice(0, 10);

describe('Warnungen', () => {
  const HINWEIS = {
    kennung: 'k1', gegenstandId: 'g1', gegenstandName: 'Wanderschuhe', titel: 'Lebensdauer',
    art: 'alter', zustand: 'faellig', faelligAm: inTagen(-3), nochNutzungen: null,
  };
  const FRIST = {
    id: 'f1', gegenstandId: 'g1', titel: 'Imprägnieren', art: 'wartung', dauer: 6, einheit: 'monate', nutzungen: 50,
    zaehltAb: '2026-01-01', zuletztErledigt: null, vorwarnTage: 30,
  };
  const detailseite = async (fristen: object[]) => {
    routen['GET /gegenstaende/g1'] = () => [200, details(1, { fristen })];
    history.replaceState(null, '', '/gegenstand/g1');
    render(<App />);
    await screen.findByText('Warnungen');
  };

  test.each<[string, object]>([
    ['Zu alt seit 3 Tagen', {}],
    ['Zu alt seit 60 Tagen', { faelligAm: inTagen(-60) }],
    ['Zu alt seit 20.05.2016', { faelligAm: '2016-05-20' }],
    ['Zu alt seit heute', { faelligAm: heute() }],
    ['Zu warten seit 1 Tag', { art: 'wartung', faelligAm: inTagen(-1) }],
    ['Bald: in 12 Tagen', { zustand: 'bald', faelligAm: inTagen(12) }],
    ['Bald: noch 4 Nutzungen', { zustand: 'bald', faelligAm: null, nochNutzungen: 4 }],
    ['Bald: in 200 Tagen oder noch 1 Nutzung', { zustand: 'bald', faelligAm: inTagen(200), nochNutzungen: 1 }],
  ])('Übersicht nennt „%s“', async (text, teil) => {
    routen['GET /gegenstaende'] = () => [200, [details(1)]];
    routen['GET /ausloeser'] = () => [200, []];
    routen['GET /hinweise'] = () => [200, [{ ...HINWEIS, ...teil }]];
    render(<App />);
    const karte = (await screen.findByRole('heading', { name: 'Fällig' })).closest('section') as HTMLElement;
    expect(within(karte).getByText(text)).toBeTruthy();
    await userEvent.click(within(karte).getByRole('link', { name: /Wanderschuhe.*Lebensdauer/ }));
    expect(location.pathname).toBe('/gegenstand/g1');
  });

  test('die Liste markiert Fälliges, die Karte fehlt ohne Hinweise', async () => {
    routen['GET /gegenstaende'] = () => [200, [details(1), details(1, { gegenstand: { ...SCHUHE, id: 'g2', name: 'Seil' } })]];
    routen['GET /ausloeser'] = () => [200, []];
    routen['GET /hinweise'] = () => [200, [HINWEIS, { ...HINWEIS, kennung: 'k2', gegenstandId: 'g2', zustand: 'bald' }]];
    render(<App />);
    expect(await screen.findAllByText('Zu alt')).toHaveLength(1);
    cleanup();
    routen['GET /hinweise'] = () => [200, []];
    render(<App />);
    await screen.findByText('Seil');
    expect(screen.queryByText('Zu alt')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Fällig' })).toBeNull();
  });

  test('Lebensdauer eintragen: zählt ab Kaufdatum, ohne „Zuletzt erledigt“', async () => {
    let gesendet: unknown;
    routen['POST /gegenstaende/g1/fristen'] = (body) => {
      gesendet = body;
      return [201, FRIST];
    };
    await detailseite([]);
    await userEvent.click(screen.getByRole('button', { name: 'Warnung hinzufügen' }));
    await userEvent.selectOptions(screen.getByLabelText('Art'), 'alter');
    expect(screen.queryByLabelText('Zuletzt erledigt')).toBeNull();
    await userEvent.type(screen.getByLabelText('Was'), 'Lebensdauer');
    await userEvent.type(screen.getByLabelText('Dauer'), '10');
    await userEvent.selectOptions(screen.getByLabelText('Einheit'), 'jahre');
    await userEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() =>
      expect(gesendet).toEqual({
        titel: 'Lebensdauer', art: 'alter', dauer: 10, einheit: 'jahre', nutzungen: null,
        zaehltAb: '2026-01-01', zuletztErledigt: null, vorwarnTage: 30,
      }),
    );
  });

  test('nur nach Nutzungen: Dauer und Einheit bleiben leer', async () => {
    let gesendet: unknown;
    routen['POST /gegenstaende/g1/fristen'] = (body) => {
      gesendet = body;
      return [201, FRIST];
    };
    await detailseite([]);
    await userEvent.click(screen.getByRole('button', { name: 'Warnung hinzufügen' }));
    await userEvent.type(screen.getByLabelText('Was'), 'Imprägnieren');
    await userEvent.type(screen.getByLabelText('Nutzungen'), '50');
    await userEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(gesendet).toMatchObject({ art: 'wartung', dauer: null, einheit: null, nutzungen: 50 }));
  });

  test('zeigt Intervall und Stand, „Erledigt“ nur bei Wartung', async () => {
    let gesendet: unknown;
    routen['POST /fristen/f1/erledigt'] = (body) => {
      gesendet = body;
      return [200, FRIST];
    };
    const alt = { ...FRIST, id: 'f2', titel: 'Lebensdauer', art: 'alter', dauer: 1, einheit: 'jahre', nutzungen: null };
    await detailseite([
      { frist: FRIST, stand: { zustand: 'faellig', faelligAm: '2026-07-01', nutzungen: 12 } },
      { frist: alt, stand: { zustand: 'ok', faelligAm: '2027-01-01', nutzungen: 12 } },
    ]);
    expect(screen.getByText('alle 6 Monate oder 50 Nutzungen · 12 von 50 · fällig seit 01.07.2026')).toBeTruthy();
    expect(screen.getByText('nach 1 Jahr · bis 01.01.2027')).toBeTruthy();
    expect(screen.getByText('Zu warten')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Erledigt' }));
    await userEvent.type(screen.getByLabelText('Betrag'), '12');
    await userEvent.click(screen.getByRole('button', { name: 'Eintragen' }));
    await waitFor(() => expect(gesendet).toEqual({ datum: heute(), betragCent: 12_00 }));
  });

  test.each<[string, object]>([
    ['jedes Jahr · bis 01.01.2027', { dauer: 1, einheit: 'jahre', nutzungen: null }],
    ['jeden Monat oder 5 Nutzungen · 2 von 5 · bis 01.01.2027', { dauer: 1, nutzungen: 5 }],
    ['jeden Tag · bis 01.01.2027', { dauer: 1, einheit: 'tage', nutzungen: null }],
    ['jede Nutzung · 2 von 1 · bis 01.01.2027', { dauer: null, einheit: null, nutzungen: 1 }],
  ])('Intervall liest sich als „%s“', async (text, teil) => {
    await detailseite([{ frist: { ...FRIST, ...teil }, stand: { zustand: 'ok', faelligAm: '2027-01-01', nutzungen: 2 } }]);
    expect(screen.getByText(text)).toBeTruthy();
  });

  test('ehemalige Gegenstände zeigen keine Markierung und kein „Erledigt“', async () => {
    await detailseite([{ frist: FRIST, stand: null }]);
    expect(screen.getByText('Imprägnieren')).toBeTruthy();
    expect(screen.queryByText('Zu warten')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Erledigt' })).toBeNull();
  });

  test('bearbeiten behält das letzte „Erledigt“, löschen geht auch', async () => {
    let gesendet: unknown;
    routen['PUT /fristen/f1'] = (body) => {
      gesendet = body;
      return [200, FRIST];
    };
    routen['DELETE /fristen/f1'] = () => [204];
    await detailseite([{ frist: { ...FRIST, zuletztErledigt: '2026-03-01' }, stand: { zustand: 'ok', faelligAm: '2026-09-01', nutzungen: 0 } }]);
    await userEvent.click(screen.getByRole('button', { name: /Imprägnieren/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() =>
      expect(gesendet).toEqual({
        titel: 'Imprägnieren', art: 'wartung', dauer: 6, einheit: 'monate', nutzungen: 50,
        zaehltAb: '2026-01-01', zuletztErledigt: '2026-03-01', vorwarnTage: 30,
      }),
    );
    await userEvent.click(await screen.findByRole('button', { name: /Imprägnieren/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Warnung löschen' }));
    await waitFor(() => expect(anfragen).toContain('DELETE /fristen/f1'));
  });
});

describe('Glocke', () => {
  const NACHRICHT = {
    id: 'b1', gegenstandId: 'g1', gegenstandName: 'Klettergurt', titel: 'Lebensdauer', art: 'alter', zustand: 'faellig',
    faelligAm: '2026-05-20', nochNutzungen: null, entstandenAm: '2026-05-20T08:00:00.000Z', gelesen: false,
  };
  const BALD = {
    ...NACHRICHT, id: 'b2', gegenstandName: 'Regenjacke', titel: 'Imprägnieren', art: 'wartung', zustand: 'bald',
    faelligAm: null, nochNutzungen: 4,
  };
  let gelesen: string[];
  const starte = (...liste: (Omit<typeof NACHRICHT, 'gegenstandId' | 'faelligAm' | 'nochNutzungen'> & object)[]) => {
    gelesen = [];
    routen['GET /gegenstaende'] = () => [200, [details(1)]];
    routen['GET /gegenstaende/g1'] = () => [200, details(1)];
    routen['GET /ausloeser'] = () => [200, []];
    routen['GET /benachrichtigungen'] = () => [200, liste.map((b) => ({ ...b, gelesen: b.gelesen || gelesen.includes(b.id) }))];
    routen['POST /benachrichtigungen/gelesen'] = (body) => {
      gelesen.push(...(body as { ids: string[] }).ids);
      return [204];
    };
    render(<App />);
  };
  const punkt = () => document.querySelector('.glocke .punkt');

  test('roter Punkt nur bei Ungelesenem, Öffnen allein liest nichts', async () => {
    starte(NACHRICHT, { ...BALD, gelesen: true });
    const glocke = await screen.findByRole('button', { name: 'Benachrichtigungen, 1 ungelesen' });
    expect(punkt()).toBeTruthy();
    await userEvent.click(glocke);
    const liste = screen.getByRole('region', { name: 'Benachrichtigungen' });
    expect(within(liste).getByText('Klettergurt: Zu alt')).toBeTruthy();
    expect(within(liste).getByText(/Lebensdauer · fällig am 20\.05\.2026/)).toBeTruthy();
    expect(within(liste).getByText('Regenjacke: Bald zu warten')).toBeTruthy();
    expect(within(liste).getByText(/Imprägnieren · noch 4 Nutzungen/)).toBeTruthy();
    expect(within(liste).queryByRole('button', { name: /lösch/i })).toBeNull();
    expect(gelesen).toEqual([]);
    expect(punkt()).toBeTruthy();
  });

  test('einzeln und alle als gelesen bestätigen, die Einträge bleiben', async () => {
    starte(NACHRICHT, BALD, { ...NACHRICHT, id: 'b3', gegenstandName: 'Seil' });
    await userEvent.click(await screen.findByRole('button', { name: /3 ungelesen/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Klettergurt: als gelesen bestätigen' }));
    expect(await screen.findByRole('button', { name: /2 ungelesen/ })).toBeTruthy();
    expect(gelesen).toEqual(['b1']);
    await userEvent.click(screen.getByRole('button', { name: 'Alle gelesen' }));
    expect(await screen.findByRole('button', { name: 'Benachrichtigungen' })).toBeTruthy();
    expect(gelesen).toEqual(['b1', 'b2', 'b3']);
    expect(punkt()).toBeNull();
    expect(screen.getByText('Klettergurt: Zu alt')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Alle gelesen' })).toBeNull();
  });

  test('Antippen öffnet den Gegenstand, bestätigt und schließt die Liste', async () => {
    starte(NACHRICHT);
    await userEvent.click(await screen.findByRole('button', { name: /1 ungelesen/ }));
    await userEvent.click(screen.getByRole('link', { name: /Klettergurt: Zu alt/ }));
    expect(location.pathname).toBe('/gegenstand/g1');
    await waitFor(() => expect(gelesen).toEqual(['b1']));
    expect(screen.queryByRole('region', { name: 'Benachrichtigungen' })).toBeNull();
    await waitFor(() => expect(punkt()).toBeNull());
  });

  test('Einträge zu gelöschten Gegenständen bleiben, ohne Link', async () => {
    starte({ ...NACHRICHT, ...{ gegenstandId: null } });
    await userEvent.click(await screen.findByRole('button', { name: /1 ungelesen/ }));
    expect(screen.getByText('Klettergurt: Zu alt')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Klettergurt/ })).toBeNull();
  });

  test('schließt mit Escape und beim Tippen daneben, leer steht es da', async () => {
    starte();
    const glocke = await screen.findByRole('button', { name: 'Benachrichtigungen' });
    const offen = () => screen.queryByText('Noch keine Benachrichtigungen');
    await userEvent.click(glocke);
    expect(offen()).toBeTruthy();
    await userEvent.keyboard('{Escape}');
    expect(offen()).toBeNull();
    await userEvent.click(glocke);
    await userEvent.click(await screen.findByText('Wanderschuhe'));
    expect(offen()).toBeNull();
  });
});

describe('Formular', () => {
  test('legt an, mit Vorschlägen aus bisherigen Kategorien', async () => {
    routen['GET /gegenstaende'] = () => [200, [details(0)]];
    let gesendet: unknown;
    routen['POST /gegenstaende'] = (body) => {
      gesendet = body;
      return [201, { ...SCHUHE, id: 'g2' }];
    };
    routen['GET /gegenstaende/g2'] = () => [200, details(0)];
    history.replaceState(null, '', '/neu');
    render(<App />);
    await userEvent.type(await screen.findByLabelText('Name'), 'Zelt');
    await waitFor(() => expect(document.querySelector('datalist option[value="Wandern"]')).toBeTruthy());
    await userEvent.type(screen.getByLabelText('Kategorie'), 'Camping');
    await userEvent.type(screen.getByLabelText('Kaufpreis'), '349,90');
    await userEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(location.pathname).toBe('/gegenstand/g2'));
    expect(gesendet).toEqual({
      name: 'Zelt', kategorie: 'Camping', kaufpreisCent: 349_90, kaufdatum: heute(),
      restwertCent: null, status: 'aktiv', enddatum: null, verkaufspreisCent: null, notiz: '',
    });
  });

  test('ungültiger Betrag wird erklärt und nicht gesendet', async () => {
    routen['GET /gegenstaende'] = () => [200, []];
    history.replaceState(null, '', '/neu');
    render(<App />);
    await userEvent.type(await screen.findByLabelText('Name'), 'Zelt');
    await userEvent.type(screen.getByLabelText('Kaufpreis'), 'viel');
    await userEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Kaufpreis');
    expect(anfragen).not.toContain('POST /gegenstaende');
  });

  test('Verkaufspreis erscheint nur bei „verkauft“', async () => {
    routen['GET /gegenstaende'] = () => [200, []];
    history.replaceState(null, '', '/neu');
    render(<App />);
    const status = await screen.findByLabelText('Status');
    expect(screen.queryByLabelText('Verkaufspreis')).toBeNull();
    await userEvent.selectOptions(status, 'verkauft');
    expect(screen.getByLabelText('Verkaufspreis')).toBeTruthy();
    await userEvent.selectOptions(status, 'verloren');
    expect(screen.queryByLabelText('Verkaufspreis')).toBeNull();
    expect(screen.getByLabelText('Letzter Tag')).toBeTruthy();
  });

  test.each([['120', 120_00], ['', null]])('Erstattung „%s“ bei „kaputt“ wird gespeichert', async (eingabe, cent) => {
    let gesendet: unknown;
    routen['GET /gegenstaende'] = () => [200, [details(1)]];
    routen['PUT /gegenstaende/g1'] = (body) => {
      gesendet = body;
      return [200, SCHUHE];
    };
    routen['GET /gegenstaende/g1'] = () => [200, details(1)];
    history.replaceState(null, '', '/gegenstand/g1/bearbeiten');
    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Status'), 'kaputt');
    if (eingabe) await userEvent.type(screen.getByLabelText('Erstattung'), eingabe);
    await userEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(gesendet).toMatchObject({ status: 'kaputt', verkaufspreisCent: cent }));
  });

  test('ein alter Verkaufspreis wird nicht zur Erstattung', async () => {
    const verkauft = { ...SCHUHE, status: 'verkauft', enddatum: '2026-02-01', verkaufspreisCent: 80_00 };
    routen['GET /gegenstaende'] = () => [200, [details(1, { gegenstand: verkauft })]];
    history.replaceState(null, '', '/gegenstand/g1/bearbeiten');
    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Status'), 'kaputt');
    expect(screen.getByLabelText<HTMLInputElement>('Erstattung').value).toBe('');
  });
});

describe('Anmelden', () => {
  test('Passwort, dann Code. SSO-Knopf fehlt ohne Anbieter', async () => {
    let angemeldet = false;
    routen['GET /anmeldung'] = () => [200, { angemeldet, eingerichtet: angemeldet, email: null, sso: null }];
    routen['POST /anmeldung'] = () => [200, { naechsterSchritt: 'code' }];
    routen['POST /anmeldung/code'] = () => {
      angemeldet = true;
      return [204];
    };
    routen['GET /gegenstaende'] = () => [200, []];
    routen['GET /ausloeser'] = () => [200, []];
    render(<App />);
    await userEvent.type(await screen.findByLabelText('E-Mail'), 'a@x.org');
    await userEvent.type(screen.getByLabelText('Passwort'), 'ein langes Passwort');
    expect(screen.queryByText(/SSO/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Anmelden' }));
    await userEvent.type(await screen.findByLabelText('Code aus der App'), '123456');
    await userEvent.click(screen.getByRole('button', { name: 'Bestätigen' }));
    expect(await screen.findByRole('link', { name: 'Ersten Gegenstand anlegen' })).toBeTruthy();
  });

  test('das Passwort wird unverändert gesendet, auch mit Leerzeichen am Rand', async () => {
    routen['GET /anmeldung'] = () => [200, { angemeldet: false, eingerichtet: false, email: null, sso: null }];
    let gesendet: unknown;
    routen['POST /anmeldung'] = (body) => {
      gesendet = body;
      return [200, { naechsterSchritt: 'code' }];
    };
    render(<App />);
    await userEvent.type(await screen.findByLabelText('E-Mail'), 'a@x.org');
    await userEvent.type(screen.getByLabelText('Passwort'), ' langes Passwort ');
    await userEvent.click(screen.getByRole('button', { name: 'Anmelden' }));
    await waitFor(() => expect(gesendet).toEqual({ email: 'a@x.org', passwort: ' langes Passwort ' }));
  });

  test('ohne 2FA kommt man nur zur Einrichtung mit QR-Code und Backup-Codes', async () => {
    routen['GET /anmeldung'] = () => [200, { angemeldet: true, eingerichtet: false, email: 'a@x.org', sso: null }];
    routen['POST /zweiter-faktor'] = () => [
      200,
      { totpAdresse: 'otpauth://totp/Follow:a?secret=ABCDEF&issuer=Follow', backupCodes: ['aaaaa-bbbbb', 'ccccc-ddddd'] },
    ];
    render(<App />);
    await userEvent.type(await screen.findByLabelText('Passwort'), 'ein langes Passwort');
    await userEvent.click(screen.getByRole('button', { name: 'Weiter' }));
    expect(await screen.findByRole('img', { name: 'QR-Code' })).toBeTruthy();
    expect(screen.getByText('ABCDEF')).toBeTruthy();
    expect(screen.getByText('aaaaa-bbbbb')).toBeTruthy();
    expect(anfragen).not.toContain('GET /gegenstaende');
  });

  test('abgelaufene Sitzung führt zurück zum Anmelden', async () => {
    let angemeldet = true;
    routen['GET /anmeldung'] = () => [200, { angemeldet, eingerichtet: angemeldet, email: null, sso: null }];
    routen['GET /ausloeser'] = () => [200, []];
    routen['GET /gegenstaende'] = () => {
      angemeldet = false;
      return [401, { fehler: 'Nicht angemeldet' }];
    };
    render(<App />);
    expect(await screen.findByLabelText('E-Mail')).toBeTruthy();
  });
});

describe('Personen', () => {
  const PERSONEN = {
    konten: [
      { id: 'a', name: 'Anna', email: 'a@x.org', admin: true, eingerichtet: true, angelegtAm: '2026-01-01T10:00:00.000Z' },
      { id: 'b', name: 'Ben', email: 'ben@x.org', admin: false, eingerichtet: false, angelegtAm: '2026-01-02T10:00:00.000Z' },
    ],
    einladungen: [{ id: 'e1', gueltigBis: '2026-01-09T10:00:00.000Z' }],
  };
  const seite = (pfad: string, admin: boolean) => {
    routen['GET /anmeldung'] = () => [200, { angemeldet: true, eingerichtet: true, admin, name: 'Anna', email: 'a@x.org', sso: null }];
    routen['GET /geraete'] = () => [200, []];
    routen['GET /personen'] = () => [200, PERSONEN];
    history.replaceState(null, '', pfad);
    render(<App />);
  };

  test('Admins sehen alle Personen und verteilen einen Einladungslink', async () => {
    routen['POST /personen/einladungen'] = () => [201, { code: 'geheimer-code', gueltigBis: '2026-01-09T10:00:00.000Z' }];
    seite('/admin', true);
    expect(await screen.findByText('ben@x.org')).toBeTruthy();
    expect(screen.getByText('Ben')).toBeTruthy();
    expect(screen.getByText('Offener Link')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Einladen' }));
    expect(await screen.findByText(`${location.origin}/einladung#geheimer-code`)).toBeTruthy();
  });

  test('Admins legen Konten direkt an', async () => {
    let gesendet: unknown;
    routen['POST /personen'] = (body) => {
      gesendet = body;
      return [204];
    };
    seite('/admin', true);
    await userEvent.click(await screen.findByRole('button', { name: 'Konto anlegen' }));
    await userEvent.type(screen.getByLabelText('Name'), 'Dana');
    await userEvent.type(screen.getByLabelText('E-Mail'), 'dana@x.org');
    await userEvent.type(screen.getByLabelText('Startpasswort'), ' zwölf Zeichen ');
    await userEvent.click(screen.getByRole('button', { name: 'Anlegen' }));
    await waitFor(() => expect(gesendet).toEqual({ name: 'Dana', email: 'dana@x.org', passwort: ' zwölf Zeichen ' }));
  });

  test('Admins kommen über das Konto zur Administration', async () => {
    seite('/konto', true);
    await userEvent.click(await screen.findByRole('link', { name: /Administration/ }));
    expect(await screen.findByText('ben@x.org')).toBeTruthy();
  });

  test('das Konto verlinkt Quellcode und Lizenz, wie es die AGPL verlangt', async () => {
    seite('/konto', false);
    const link = await screen.findByRole('link', { name: /Quellcode/ });
    expect(link.getAttribute('href')).toBe('https://github.com/sined0606/Follow');
    expect(link.textContent).toContain('AGPL-3.0');
  });

  test('eigener Name im Konto änderbar', async () => {
    let name = 'Anna';
    seite('/konto', false);
    routen['GET /anmeldung'] = () => [200, { angemeldet: true, eingerichtet: true, admin: false, name, email: 'a@x.org', sso: null }];
    routen['PUT /konto/name'] = (body) => {
      ({ name } = body as { name: string });
      return [204];
    };
    await userEvent.click(await screen.findByRole('button', { name: 'Name ändern' }));
    const feld = screen.getByLabelText<HTMLInputElement>('Name');
    expect(feld.value).toBe('Anna');
    await userEvent.clear(feld);
    await userEvent.type(feld, 'Zoe');
    await userEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(await screen.findByText('Zoe')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Konto' }).textContent).toBe('Z');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('ohne Adminrecht fehlt der Bereich und wird nicht geladen', async () => {
    seite('/konto', false);
    expect(await screen.findByText('Aktive Geräte')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Administration/ })).toBeNull();
    cleanup();
    seite('/admin', false);
    expect(await screen.findByText('Diese Seite gibt es nicht.')).toBeTruthy();
    expect(anfragen).not.toContain('GET /personen');
  });

  test('Einladung annehmen: eigenes Passwort, dann gleich angemeldet', async () => {
    let angemeldet = false;
    const passwoerter: unknown[] = [];
    routen['GET /anmeldung'] = () => [200, { angemeldet, eingerichtet: false, admin: false, email: null, sso: null }];
    routen['POST /einladung'] = (body) => (expect(body).toEqual({ code: 'abc' }), [204]);
    routen['POST /einladung/annehmen'] = (body) => (passwoerter.push(body), [204]);
    routen['POST /anmeldung'] = (body) => {
      passwoerter.push(body);
      angemeldet = true;
      return [200, { naechsterSchritt: 'einrichten' }];
    };
    history.replaceState(null, '', '/einladung#abc');
    render(<App />);
    await userEvent.type(await screen.findByLabelText('Name'), 'Dana');
    await userEvent.type(screen.getByLabelText('E-Mail'), 'dana@x.org');
    await userEvent.type(screen.getByLabelText('Passwort'), 'ein langes Passwort');
    await userEvent.type(screen.getByLabelText('Passwort wiederholen'), 'ein anderes Passwort');
    await userEvent.click(screen.getByRole('button', { name: 'Konto erstellen' }));
    expect((await screen.findByRole('alert')).textContent).toContain('verschieden');
    expect(passwoerter).toEqual([]);
    await userEvent.clear(screen.getByLabelText('Passwort wiederholen'));
    await userEvent.type(screen.getByLabelText('Passwort wiederholen'), 'ein langes Passwort');
    await userEvent.click(screen.getByRole('button', { name: 'Konto erstellen' }));
    expect(await screen.findByText('Zweiter Faktor')).toBeTruthy();
    expect(passwoerter).toEqual([
      { code: 'abc', name: 'Dana', email: 'dana@x.org', passwort: 'ein langes Passwort' },
      { email: 'dana@x.org', passwort: 'ein langes Passwort' },
    ]);
    expect(location.pathname + location.hash).toBe('/');
  });

  test('abgelaufene Einladung wird erklärt', async () => {
    routen['GET /anmeldung'] = () => [200, { angemeldet: false, eingerichtet: false, admin: false, email: null, sso: null }];
    routen['POST /einladung'] = () => [404, { fehler: 'Einladung ist ungültig oder abgelaufen' }];
    history.replaceState(null, '', '/einladung#alt');
    render(<App />);
    expect(await screen.findByText('Einladung ist ungültig oder abgelaufen')).toBeTruthy();
  });
});

test('im Browser-Speicher landet nichts', async () => {
  routen['GET /gegenstaende'] = () => [200, [details(3)]];
  routen['GET /ausloeser'] = () => [200, []];
  render(<App />);
  await screen.findByText('Wanderschuhe');
  expect([localStorage.length, sessionStorage.length]).toEqual([0, 0]);
});
