import { useEffect } from 'react';
import { api, beiAbmeldung } from './api.ts';
import { Ladezustand, MeldungBereich, useLaden } from './bausteine.tsx';
import { Link, usePfad } from './router.tsx';
import { Anmelden } from './seiten/Anmelden.tsx';
import { AusloeserSeite } from './seiten/Ausloeser.tsx';
import { Detail } from './seiten/Detail.tsx';
import { Einrichten } from './seiten/Einrichten.tsx';
import { GegenstandFormular } from './seiten/GegenstandFormular.tsx';
import { Konto } from './seiten/Konto.tsx';
import { Uebersicht } from './seiten/Uebersicht.tsx';

function Seite({ email, abgemeldet }: { email: string; abgemeldet: () => Promise<void> }) {
  const pfad = usePfad();
  const [, id, bearbeiten] = /^\/gegenstand\/([^/]+)(\/bearbeiten)?$/.exec(pfad) ?? [];
  if (id && bearbeiten) return <GegenstandFormular key={id} id={id} />;
  if (id) return <Detail key={id} id={id} />;
  switch (pfad) {
    case '/':
      return <Uebersicht />;
    case '/neu':
      return <GegenstandFormular />;
    case '/ausloeser':
      return <AusloeserSeite />;
    case '/konto':
      return <Konto email={email} abgemeldet={abgemeldet} />;
    default:
      return (
        <main className="hinweis">
          <p>Diese Seite gibt es nicht.</p>
          <Link href="/">Zur Übersicht</Link>
        </main>
      );
  }
}

function Leiste() {
  const pfad = usePfad();
  const punkt = (href: string, text: string) => (
    <Link href={href} aria-current={pfad === href ? 'page' : undefined}>
      {text}
    </Link>
  );
  return (
    <nav className="leiste">
      {punkt('/', 'Übersicht')}
      {punkt('/ausloeser', 'Auslöser')}
      {punkt('/konto', 'Konto')}
    </nav>
  );
}

export function App() {
  const { daten: stand, fehler, neuLaden } = useLaden(api.stand);
  useEffect(() => {
    beiAbmeldung(() => void neuLaden());
  }, [neuLaden]);

  if (!stand) return <Ladezustand fehler={fehler} neuLaden={neuLaden} />;
  if (!stand.angemeldet) return <Anmelden fertig={neuLaden} />;
  if (!stand.eingerichtet) return <Einrichten fertig={neuLaden} />;
  return (
    <MeldungBereich>
      <Seite email={stand.email ?? ''} abgemeldet={neuLaden} />
      <Leiste />
    </MeldungBereich>
  );
}
