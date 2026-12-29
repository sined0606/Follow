import { useId, useState } from 'react';
import { api, STATUS, type Gegenstand, type Status } from '../api.ts';
import { Auswahl, betrag, betragOderLeer, Feld, Formular, Ladezustand, useLaden, wert } from '../bausteine.tsx';
import { centAlsEingabe, heute } from '../format.ts';
import { gehe, Link } from '../router.tsx';
import { vertragAus, VertragFelder } from './VertragFelder.tsx';

export const STATUSNAMEN: Record<Status, string> = {
  aktiv: 'Aktiv',
  verkauft: 'Verkauft',
  ausgemustert: 'Ausgemustert',
  kaputt: 'Kaputt',
  verloren: 'Verloren',
  verschenkt: 'Verschenkt',
};

const ARTEN = { einmalig: 'Einmalig', wiederkehrend: 'Wiederkehrend' };

function Eingaben({ g, mitVertrag, kategorien }: { g?: Gegenstand; mitVertrag: boolean; kategorien: string[] }) {
  const [art, setArt] = useState<keyof typeof ARTEN>(mitVertrag ? 'wiederkehrend' : 'einmalig');
  const [status, setStatus] = useState<Status>(g?.status ?? 'aktiv');
  const id = useId();
  const bisher = (fuer: Status) => (g?.status === fuer ? g.verkaufspreisCent : null);
  const zurueck = g ? `/gegenstand/${g.id}` : '/';

  async function speichere(f: HTMLFormElement): Promise<Gegenstand> {
    const info = { name: wert(f, 'name'), kategorie: wert(f, 'kategorie'), notiz: wert(f, 'notiz') };
    if (art === 'wiederkehrend') {
      return g ? api.aendern(g.id, { ...g, ...info }) : api.wiederkehrendAnlegen({ ...info, vertrag: vertragAus(f) });
    }
    const daten = {
      ...info,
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
    };
    return g ? api.aendern(g.id, daten) : api.anlegen(daten);
  }
  async function senden(f: HTMLFormElement) {
    const { id: gespeichert } = await speichere(f);
    gehe(`/gegenstand/${gespeichert}`, { ersetzen: true });
  }

  return (
    <main>
      <header className="kopf">
        <h1>{g ? 'Bearbeiten' : 'Neuer Gegenstand'}</h1>
        <Link href={zurueck}>Abbrechen</Link>
      </header>
      {!g && <Auswahl titel="Kosten" werte={ARTEN} wert={art} waehle={setArt} />}
      <Formular knopf="Speichern" senden={senden}>
        <Feld titel="Name" name="name" defaultValue={g?.name} required autoFocus={!g} />
        <Feld titel="Kategorie" name="kategorie" defaultValue={g?.kategorie} list={`${id}-k`} autoComplete="off" />
        <datalist id={`${id}-k`}>
          {kategorien.map((k) => (
            <option key={k} value={k} />
          ))}
        </datalist>
        {art === 'wiederkehrend' && !g && <VertragFelder />}
        {art === 'wiederkehrend' && g && <p className="info">Preis und Laufzeit änderst du auf der Detailseite unter „Vertrag“.</p>}
        {art === 'einmalig' && (
          <>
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
          </>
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
    const uebersicht = await api.uebersicht();
    const liste = uebersicht.map((u) => u.gegenstand);
    const mitVertrag = uebersicht.some((u) => u.gegenstand.id === id && u.vertrag !== null);
    const kategorien = [...new Set(liste.map((g) => g.kategorie).filter((k) => k !== ''))].sort((a, b) => a.localeCompare(b, 'de'));
    return { kategorien, mitVertrag, g: liste.find((g) => g.id === id) };
  });
  if (!daten) return <Ladezustand fehler={fehler} neuLaden={neuLaden} />;
  if (id !== undefined && !daten.g) return <p className="hinweis">Gegenstand nicht gefunden</p>;
  return <Eingaben kategorien={daten.kategorien} mitVertrag={daten.mitVertrag} {...(daten.g ? { g: daten.g } : {})} />;
}
