import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { api, istDa, type AusloeserEintrag, type Gegenstand } from '../api.ts';
import { Feld, Fenster, Formular, Ladezustand, useLaden, useMelder, wert } from '../bausteine.tsx';
import { gehe } from '../router.tsx';

function Bearbeiten({ eintrag, gegenstaende, fertig }: { eintrag: AusloeserEintrag | null; gegenstaende: Gegenstand[]; fertig: () => Promise<void> }) {
  const { versuche } = useMelder();
  const alt = eintrag?.ausloeser;
  const gewaehlt = eintrag?.gegenstandIds ?? [];

  async function senden(f: HTMLFormElement) {
    const name = wert(f, 'name');
    const id = alt?.id ?? (await api.ausloeserAnlegen(name)).id;
    if (alt && alt.name !== name) await api.ausloeserUmbenennen(id, name);
    // Nicht angezeigte (z. B. verkaufte) Gegenstände bleiben zugeordnet.
    const unsichtbar = gewaehlt.filter((g) => !gegenstaende.some((x) => x.id === g));
    await api.zuordnen(id, [...unsichtbar, ...new FormData(f).getAll('gegenstand').map(String)]);
    await fertig();
  }

  return (
    <>
      <Formular knopf="Speichern" senden={senden}>
        <Feld titel="Name" name="name" placeholder="z. B. Wandern" defaultValue={alt?.name} required autoFocus={!alt} />
        <fieldset>
          <legend>Zählt hoch</legend>
          {gegenstaende.map((g) => (
            <label key={g.id} className="haken">
              <input type="checkbox" name="gegenstand" value={g.id} defaultChecked={gewaehlt.includes(g.id)} />
              {g.name}
            </label>
          ))}
          {gegenstaende.length === 0 && <p className="leer">Lege zuerst einen Gegenstand an.</p>}
        </fieldset>
        {alt && <p className="info">Änderungen gelten ab jetzt. Alte Nutzungen bleiben, wie sie sind.</p>}
      </Formular>
      {alt && (
        <button type="button" className="still gefahr" onClick={() => void versuche(() => api.ausloeserLoeschen(alt.id).then(fertig))}>
          Auslöser löschen
        </button>
      )}
    </>
  );
}

/** „neu“ kommt vom Plus in der Leiste. */
export function AusloeserSeite({ neu = false }: { neu?: boolean }) {
  const { daten, fehler, neuLaden } = useLaden(async () => {
    const [ausloeser, uebersicht] = await Promise.all([api.ausloeser(), api.uebersicht()]);
    return { ausloeser, alle: uebersicht.map((u) => u.gegenstand), waehlbar: uebersicht.filter(istDa).map((u) => u.gegenstand) };
  });
  const [offen, setOffen] = useState<AusloeserEintrag | null>(null);
  if (!daten) return <Ladezustand fehler={fehler} neuLaden={neuLaden} />;
  const { ausloeser, alle, waehlbar } = daten;
  const schliessen = () => {
    setOffen(null);
    if (neu) gehe('/ausloeser', { ersetzen: true });
  };
  const namen = (ids: string[]) =>
    alle.filter((g) => ids.includes(g.id)).map((g) => g.name).join(', ') || 'noch nichts zugeordnet';

  return (
    <main>
      <header className="kopf">
        <h1>Auslöser</h1>
      </header>
      {ausloeser.length === 0 && (
        <p className="info">Ein Tipp auf „Wandern“ zählt Schuhe, Hose und Rucksack auf einmal. Lege fest, was zusammengehört.</p>
      )}
      <ul className="liste">
        {ausloeser.map((a) => (
          <li key={a.ausloeser.id}>
            <button type="button" className="zeile" onClick={() => setOffen(a)}>
              <span className="wer">
                <strong>{a.ausloeser.name}</strong>
                <small>{namen(a.gegenstandIds)}</small>
              </span>
              <ChevronRight aria-hidden size={18} />
            </button>
          </li>
        ))}
      </ul>
      {(neu || offen) && (
        <Fenster titel={neu ? 'Neuer Auslöser' : 'Auslöser bearbeiten'} schliessen={schliessen}>
          <Bearbeiten
            eintrag={neu ? null : offen}
            gegenstaende={waehlbar}
            fertig={async () => {
              schliessen();
              await neuLaden();
            }}
          />
        </Fenster>
      )}
    </main>
  );
}
