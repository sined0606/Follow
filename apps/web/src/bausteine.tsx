import {
  createContext,
  use,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';
import type { LucideIcon } from 'lucide-react';
import { ApiFehler, type Anteil } from './api.ts';
import { centAusText, kostenText } from './format.ts';

export const fehlerText = (fehler: unknown): string =>
  fehler instanceof ApiFehler ? fehler.message : 'Etwas ist schiefgelaufen';

/** Lädt Daten nur in den Arbeitsspeicher. „schluessel“ bestimmt, wann neu geladen wird. */
export function useLaden<T>(lade: () => Promise<T>, schluessel = '') {
  const [stand, setStand] = useState<{ daten?: T; fehler?: string }>({});
  const aktuell = useRef(lade);
  useEffect(() => {
    aktuell.current = lade;
  });
  const neuLaden = useCallback(async () => {
    try {
      setStand({ daten: await aktuell.current() });
    } catch (fehler) {
      setStand({ fehler: fehlerText(fehler) });
    }
  }, []);
  useEffect(() => {
    void neuLaden();
  }, [neuLaden, schluessel]);
  return { ...stand, neuLaden };
}

interface Meldung {
  text: string;
  zurueck?: () => Promise<unknown>;
}
interface Melder {
  melde: (meldung: Meldung) => void;
  /** Führt eine Aktion aus und zeigt Fehler an. true, wenn sie geklappt hat. */
  versuche: (aktion: () => Promise<unknown>) => Promise<boolean>;
}
const MeldungKontext = createContext<Melder>({
  melde: () => undefined,
  versuche: () => Promise.resolve(false),
});
export const useMelder = (): Melder => use(MeldungKontext);

export function MeldungBereich({ children }: { children: ReactNode }) {
  const [meldung, setMeldung] = useState<Meldung | null>(null);
  useEffect(() => {
    if (!meldung) return;
    const uhr = setTimeout(() => setMeldung(null), 8000);
    return () => clearTimeout(uhr);
  }, [meldung]);

  const melder = useMemo<Melder>(
    () => ({
      melde: setMeldung,
      versuche: async (aktion) => {
        try {
          await aktion();
          return true;
        } catch (fehler) {
          setMeldung({ text: fehlerText(fehler) });
          return false;
        }
      },
    }),
    [],
  );
  const { zurueck } = meldung ?? {};

  return (
    <MeldungKontext value={melder}>
      {children}
      {meldung && (
        <div className="meldung" role="status">
          <span>{meldung.text}</span>
          {zurueck && (
            <button
              type="button"
              onClick={() => {
                setMeldung(null);
                void melder.versuche(zurueck);
              }}
            >
              Rückgängig
            </button>
          )}
        </div>
      )}
    </MeldungKontext>
  );
}

/** Weiße Karte mit getönter Kopfzeile: Symbol, Titel, Aktion. */
export function Karte({
  symbol: Symbol,
  titel,
  hinweis,
  aktion,
  children,
}: {
  symbol: LucideIcon;
  titel: string;
  hinweis?: string;
  aktion?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="karte">
      <header>
        <span className="symbol">
          <Symbol aria-hidden size={18} />
        </span>
        <h2>{titel}</h2>
        {aktion}
        {hinweis && <small>{hinweis}</small>}
      </header>
      {children}
    </section>
  );
}

/** Umschalter als Pillen. */
export function Auswahl<T extends string>({
  titel,
  werte,
  wert: gewaehlt,
  waehle,
}: {
  titel: string;
  werte: Record<T, string>;
  wert: T;
  waehle: (wert: T) => void;
}) {
  return (
    <div className="auswahl" role="group" aria-label={titel}>
      {(Object.entries(werte) as [T, string][]).map(([w, text]) => (
        <button key={w} type="button" aria-pressed={w === gewaehlt} onClick={() => waehle(w)}>
          {text}
        </button>
      ))}
    </div>
  );
}

/** Gelbes Preisschild: das Zeichen von Follow. */
export function Preisschild({ anteil, einheit }: { anteil: Anteil | null; einheit: string }) {
  return (
    <span className={anteil ? 'schild' : 'schild leer'}>
      <strong>{kostenText(anteil)}</strong>
      {anteil && <small>{einheit}</small>}
    </span>
  );
}

export function Feld({
  titel,
  hinweis,
  ...eingabe
}: InputHTMLAttributes<HTMLInputElement> & { titel: string; hinweis?: string }) {
  const id = useId();
  return (
    <div className="feld">
      <label htmlFor={id}>{titel}</label>
      <input id={id} aria-describedby={hinweis ? `${id}-h` : undefined} {...eingabe} />
      {hinweis && <small id={`${id}-h`}>{hinweis}</small>}
    </div>
  );
}

/** Unverändert, denn bei Passwörtern zählt jedes Leerzeichen. */
export function passwortAus(formular: HTMLFormElement, name = 'passwort'): string {
  const eintrag = new FormData(formular).get(name);
  return typeof eintrag === 'string' ? eintrag : '';
}
/** Liest ein Textfeld aus einem abgeschickten Formular. */
export function wert(formular: HTMLFormElement, name: string): string {
  const eintrag = new FormData(formular).get(name);
  return typeof eintrag === 'string' ? eintrag.trim() : '';
}

export const zahlOderLeer = (formular: HTMLFormElement, name: string): number | null =>
  wert(formular, name) === '' ? null : Number(wert(formular, name));

export function betrag(formular: HTMLFormElement, name: string, titel: string): number {
  const cent = centAusText(wert(formular, name));
  if (cent === null) throw new Eingabefehler(`${titel}: bitte einen Betrag wie 45,90 eingeben`);
  return cent;
}
export const betragOderLeer = (formular: HTMLFormElement, name: string, titel: string): number | null =>
  wert(formular, name) === '' ? null : betrag(formular, name, titel);

/** Formular mit Fehlerzeile. Solange es sendet, ist der Knopf gesperrt. */
export function Formular({
  knopf,
  senden,
  children,
  gefaehrlich = false,
}: {
  knopf: string;
  senden: (formular: HTMLFormElement) => Promise<unknown>;
  children?: ReactNode;
  gefaehrlich?: boolean;
}) {
  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  return (
    <form
      className="formular"
      onSubmit={(e) => {
        e.preventDefault();
        const formular = e.currentTarget;
        setLaeuft(true);
        setFehler('');
        senden(formular)
          .catch((f: unknown) => setFehler(f instanceof Eingabefehler ? f.message : fehlerText(f)))
          .finally(() => setLaeuft(false));
      }}
    >
      {children}
      {fehler && (
        <p className="fehler" role="alert">
          {fehler}
        </p>
      )}
      <button type="submit" className={gefaehrlich ? 'haupt gefahr' : 'haupt'} disabled={laeuft}>
        {knopf}
      </button>
    </form>
  );
}

/** Meldung für das Formular, ohne dass etwas gesendet wurde. */
export class Eingabefehler extends Error {}

export function Fenster({
  titel,
  schliessen,
  children,
}: {
  titel: string;
  schliessen: () => void;
  children: ReactNode;
}) {
  const fenster = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    fenster.current?.showModal();
  }, []);
  return (
    <dialog ref={fenster} aria-labelledby={id} onClose={schliessen}>
      <header>
        <h2 id={id}>{titel}</h2>
        <button type="button" className="still" onClick={schliessen}>
          Schließen
        </button>
      </header>
      {children}
    </dialog>
  );
}

export function Ladezustand({ fehler, neuLaden }: { fehler: string | undefined; neuLaden: () => Promise<void> }) {
  if (!fehler) return <p className="hinweis">Lädt …</p>;
  return (
    <div className="hinweis">
      <p>{fehler}</p>
      <button type="button" onClick={() => void neuLaden()}>
        Nochmal versuchen
      </button>
    </div>
  );
}
