import { useId, useState } from 'react';
import { api, STATUS, type Gegenstand, type Status } from '../api.ts';
import { Eingabefehler, Feld, Formular, Ladezustand, useLaden, wert } from '../bausteine.tsx';
import { centAlsEingabe, centAusText, heute } from '../format.ts';
import { gehe, Link } from '../router.tsx';

export const STATUSNAMEN: Record<Status, string> = {
  aktiv: 'Aktiv',
  verkauft: 'Verkauft',
  ausgemustert: 'Ausgemustert',
  kaputt: 'Kaputt',
  verloren: 'Verloren',
  verschenkt: 'Verschenkt',
};

export function betrag(formular: HTMLFormElement, name: string, titel: string): number {
  const cent = centAusText(wert(formular, name));
  if (cent === null) throw new Eingabefehler(`${titel}: bitte einen Betrag wie 45,90 eingeben`);
  return cent;
}
export const betragOderLeer = (formular: HTMLFormElement, name: string, titel: string): number | null =>
  wert(formular, name) === '' ? null : betrag(formular, name, titel);

function Eingaben({ g, kategorien }: { g?: Gegenstand; kategorien: string[] }) {
  const [status, setStatus] = useState<Status>(g?.status ?? 'aktiv');
  const id = useId();
  const bisher = (fuer: Status) => (g?.status === fuer ? g.verkaufspreisCent : null);
  const zurueck = g ? `/gegenstand/${g.id}` : '/';

  async function senden(f: HTMLFormElement) {
    const daten = {
      name: wert(f, 'name'),
      kategorie: wert(f, 'kategorie'),
      kaufpreisCent: betrag(f, 'kaufpreis', 'Kaufpreis'),
      kaufdatum: wert(f, 'kaufdatum'),
      restwertCent: betragOderLeer(f, 'restwert', 'Restwert'),
      status,
      enddatum: status === 'aktiv' ? null : wert(f, 'enddatum'),
      verkaufspreisCent:
        status === 'verkauft'
          ? betrag(f, 'verkaufspreis', 'Verkaufspreis')
          : status === 'kaputt'
            ? betragOderLeer(f, 'erstattung', 'Erstattung')
            : null,
      notiz: wert(f, 'notiz'),
    };
    const { id: gespeichert } = g ? await api.aendern(g.id, daten) : await api.anlegen(daten);
    gehe(`/gegenstand/${gespeichert}`, { ersetzen: true });
  }

  return (
    <main>
      <header className="kopf">
        <h1>{g ? 'Bearbeiten' : 'Neuer Gegenstand'}</h1>
        <Link href={zurueck}>Abbrechen</Link>
      </header>
      <Formular knopf="Speichern" senden={senden}>
        <Feld titel="Name" name="name" defaultValue={g?.name} required autoFocus={!g} />
        <Feld titel="Kategorie" name="kategorie" defaultValue={g?.kategorie} list={`${id}-k`} autoComplete="off" />
        <datalist id={`${id}-k`}>
          {kategorien.map((k) => (
            <option key={k} value={k} />
          ))}
        </datalist>
        <div className="paar">
          <Feld titel="Kaufpreis" name="kaufpreis" inputMode="decimal" placeholder="0,00" defaultValue={centAlsEingabe(g?.kaufpreisCent ?? null)} required />
          <Feld titel="Kaufdatum" name="kaufdatum" type="date" max={heute()} defaultValue={g?.kaufdatum ?? heute()} required />
        </div>
        <Feld titel="Restwert" name="restwert" inputMode="decimal" placeholder="leer lassen, wenn unklar" defaultValue={centAlsEingabe(g?.restwertCent ?? null)} hinweis="Was du heute noch dafür bekämst. Zählt, solange du ihn hast." />
        <div className="feld">
          <label htmlFor={`${id}-s`}>Status</label>
          <select id={`${id}-s`} value={status} onChange={(e) => setStatus(e.target.value as Status)}>
            {STATUS.map((s) => (
              <option key={s} value={s}>
                {STATUSNAMEN[s]}
              </option>
            ))}
          </select>
        </div>
        {status !== 'aktiv' && (
          <div className="paar">
            <Feld titel="Letzter Tag" name="enddatum" type="date" max={heute()} defaultValue={g?.enddatum ?? heute()} required />
            {status === 'verkauft' && (
              <Feld titel="Verkaufspreis" name="verkaufspreis" inputMode="decimal" placeholder="0,00" defaultValue={centAlsEingabe(bisher('verkauft'))} required />
            )}
            {status === 'kaputt' && (
              <Feld titel="Erstattung" name="erstattung" inputMode="decimal" placeholder="0,00" defaultValue={centAlsEingabe(bisher('kaputt'))} hinweis="Falls du nach einer Reklamation Geld zurückbekommen hast." />
            )}
          </div>
        )}
        <div className="feld">
          <label htmlFor={`${id}-n`}>Notiz</label>
          <textarea id={`${id}-n`} name="notiz" rows={3} defaultValue={g?.notiz} placeholder="Größe, Seriennummer, Garantie" />
        </div>
      </Formular>
    </main>
  );
}

export function GegenstandFormular({ id }: { id?: string }) {
  const { daten, fehler, neuLaden } = useLaden(async () => {
    const liste = (await api.uebersicht()).map((u) => u.gegenstand);
    const kategorien = [...new Set(liste.map((g) => g.kategorie).filter((k) => k !== ''))].sort((a, b) => a.localeCompare(b, 'de'));
    return { kategorien, g: liste.find((g) => g.id === id) };
  });
  if (!daten) return <Ladezustand fehler={fehler} neuLaden={neuLaden} />;
  if (id !== undefined && !daten.g) return <p className="hinweis">Gegenstand nicht gefunden</p>;
  return <Eingaben kategorien={daten.kategorien} {...(daten.g ? { g: daten.g } : {})} />;
}
