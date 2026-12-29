import { LayoutGrid, Plus, Tag, Zap } from 'lucide-react';
import { useEffect } from 'react';
import { api, beiAbmeldung, type Anmeldestand } from './api.ts';
import { Ladezustand, MeldungBereich, useLaden } from './bausteine.tsx';
import { Glocke } from './Glocke.tsx';
import { Link, usePfad } from './router.tsx';
import { Anmelden } from './seiten/Anmelden.tsx';
import { AusloeserSeite } from './seiten/Ausloeser.tsx';
import { Einladung } from './seiten/Einladung.tsx';
import { Detail } from './seiten/Detail.tsx';
import { Einrichten } from './seiten/Einrichten.tsx';
import { GegenstandFormular } from './seiten/GegenstandFormular.tsx';
import { Konto } from './seiten/Konto.tsx';
import { Administration } from './seiten/Personen.tsx';
import { Uebersicht } from './seiten/Uebersicht.tsx';

function Seite({ stand, neuLaden }: { stand: Anmeldestand; neuLaden: () => Promise<void> }) {
  const pfad = usePfad();
  const [, id, bearbeiten] = /^\/gegenstand\/([^/]+)(\/bearbeiten)?$/.exec(pfad) ?? [];
  if (id && bearbeiten) return <GegenstandFormular key={id} id={id} />;
  if (id) return <Detail key={id} id={id} />;
  if (pfad === '/admin' && stand.admin) return <Administration />;
  switch (pfad) {
    case '/':
      return <Uebersicht />;
    case '/neu':
      return <GegenstandFormular />;
    case '/ausloeser':
      return <AusloeserSeite />;
    case '/ausloeser/neu':
      return <AusloeserSeite neu />;
    case '/konto':
      return <Konto stand={stand} neuLaden={neuLaden} />;
    default:
      return (
        <main className="hinweis">
          <p>Diese Seite gibt es nicht.</p>
          <Link href="/">Zur Übersicht</Link>
        </main>
      );
  }
}

/** Oben Marke und Avatar, unten die Leiste mit dem Plus in der Mitte. */
function Rahmen({ name }: { name: string }) {
  const pfad = usePfad();
  const beiAusloesern = pfad.startsWith('/ausloeser');
  // Formulare und Detailseiten haben auf dem Handy ihre eigene Kopfzeile.
  const art = pfad === '/neu' || pfad.endsWith('/bearbeiten') ? 'formularseite' : pfad.startsWith('/gegenstand/') ? 'detailseite' : '';
  return (
    <div className={`rahmen ${art}`}>
      <header className="oben">
        <Link href="/" className="marke">
          <span className="symbol">
            <Tag aria-hidden size={18} />
          </span>
          Follow
        </Link>
        <Glocke />
        <Link href="/konto" className="avatar" aria-label="Konto" aria-current={pfad === '/konto' ? 'page' : undefined}>
          {name.charAt(0).toUpperCase()}
        </Link>
      </header>
      <nav className="leiste">
        <Link href="/" aria-current={pfad === '/' ? 'page' : undefined}>
          <LayoutGrid aria-hidden size={22} />
          Übersicht
        </Link>
        <Link
          href={beiAusloesern ? '/ausloeser/neu' : '/neu'}
          className="plus"
          aria-label={beiAusloesern ? 'Neuer Auslöser' : 'Neuer Gegenstand'}
        >
          <Plus aria-hidden size={26} />
        </Link>
        <Link href="/ausloeser" aria-current={beiAusloesern ? 'page' : undefined}>
          <Zap aria-hidden size={22} />
          Auslöser
        </Link>
      </nav>
    </div>
  );
}

export function App() {
  const pfad = usePfad();
  const { daten: stand, fehler, neuLaden } = useLaden(api.stand);
  useEffect(() => {
    beiAbmeldung(() => void neuLaden());
  }, [neuLaden]);

  if (pfad === '/einladung') return <Einladung fertig={neuLaden} />;
  if (!stand) return <Ladezustand fehler={fehler} neuLaden={neuLaden} />;
  if (!stand.angemeldet) return <Anmelden fertig={neuLaden} />;
  if (!stand.eingerichtet) return <Einrichten fertig={neuLaden} />;
  return (
    <MeldungBereich>
      <Rahmen name={stand.name ?? ''} />
      <Seite stand={stand} neuLaden={neuLaden} />
    </MeldungBereich>
  );
}
