import { Bell, CalendarX, Check, Clock, TriangleAlert, Wrench, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api, type Benachrichtigung, type Hinweis } from './api.ts';
import { useLaden, useMelder } from './bausteine.tsx';
import { benachrichtigungText, tonVon } from './format.ts';
import { Link, usePfad } from './router.tsx';

const SYMBOLE: Record<Hinweis['art'], LucideIcon> = { alter: TriangleAlert, wartung: Wrench, kuendigen: CalendarX, ablauf: Clock };

function Eintrag({ b, bestaetige }: { b: Benachrichtigung; bestaetige: () => void }) {
  const { was, wann } = benachrichtigungText(b);
  const ton = tonVon(b);
  const Symbol = ton === 'blau' ? Clock : SYMBOLE[b.art];
  const inhalt = (
    <>
      <span className={`ton ${ton}`}>
        <Symbol aria-hidden size={18} />
      </span>
      <span className="wer">
        {was}
        <small>{wann}</small>
      </span>
    </>
  );
  return (
    <li className={b.gelesen ? '' : 'ungelesen'}>
      {b.gegenstandId === null ? (
        inhalt
      ) : (
        <Link href={`/gegenstand/${b.gegenstandId}`} className="eintrag" onClickCapture={bestaetige}>
          {inhalt}
        </Link>
      )}
      {!b.gelesen && (
        <button type="button" className="still" aria-label={`${b.gegenstandName}: als gelesen bestätigen`} title="Als gelesen bestätigen" onClick={bestaetige}>
          <Check aria-hidden size={20} />
        </button>
      )}
    </li>
  );
}

/** Glocke mit allen Benachrichtigungen. Bestätigen geht, löschen nicht. */
export function Glocke() {
  const pfad = usePfad();
  const { versuche } = useMelder();
  // Bei jedem Seitenwechsel neu, denn dort kann etwas fällig geworden sein.
  const { daten: liste = [], neuLaden } = useLaden(api.benachrichtigungen, pfad);
  const [offenAuf, setOffenAuf] = useState<string | null>(null);
  const offen = offenAuf === pfad;
  const bereich = useRef<HTMLDivElement>(null);
  const ungelesen = liste.filter((b) => !b.gelesen).map((b) => b.id);

  useEffect(() => {
    if (!offen) return;
    const schliesse = () => setOffenAuf(null);
    const beiTaste = (e: KeyboardEvent) => {
      if (e.key === 'Escape') schliesse();
    };
    const beiKlick = (e: MouseEvent) => {
      if (!e.composedPath().includes(bereich.current as EventTarget)) schliesse();
    };
    document.addEventListener('keydown', beiTaste);
    document.addEventListener('click', beiKlick);
    return () => {
      document.removeEventListener('keydown', beiTaste);
      document.removeEventListener('click', beiKlick);
    };
  }, [offen]);

  const bestaetige = (ids: string[]) =>
    void versuche(async () => {
      if (ids.length === 0) return;
      await api.alsGelesen(ids);
      await neuLaden();
    });

  return (
    <div className="glocke" ref={bereich}>
      <button
        type="button"
        aria-expanded={offen}
        aria-label={ungelesen.length > 0 ? `Benachrichtigungen, ${String(ungelesen.length)} ungelesen` : 'Benachrichtigungen'}
        onClick={() => {
          setOffenAuf(offen ? null : pfad);
          if (!offen) void neuLaden();
        }}
      >
        <Bell aria-hidden size={22} />
        {ungelesen.length > 0 && <span className="punkt" />}
      </button>
      {offen && (
        <section aria-label="Benachrichtigungen">
          <header>
            <h2>Benachrichtigungen</h2>
            {ungelesen.length > 0 && (
              <button type="button" className="still" onClick={() => bestaetige(ungelesen)}>
                Alle gelesen
              </button>
            )}
          </header>
          {liste.length === 0 && <p className="leer">Noch keine Benachrichtigungen</p>}
          <ul className="eintraege">
            {liste.map((b) => (
              <Eintrag key={b.id} b={b} bestaetige={() => bestaetige(b.gelesen ? [] : [b.id])} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
