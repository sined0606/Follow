import { FileText } from 'lucide-react';
import { useRef, useState } from 'react';
import { api, type Dokument } from '../api.ts';
import { Fenster, Formular, Karte, useMelder } from '../bausteine.tsx';
import { zeitpunktText } from '../format.ts';
import type { AbschnittProps } from './Detail.tsx';

const MAX_MB = 20;
const groesse = (byte: number) =>
  byte < 1_000_000 ? `${String(Math.max(1, Math.round(byte / 1000)))} KB` : `${(byte / 1_000_000).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB`;

export function Dokumente({ d, neuLaden }: AbschnittProps) {
  const { melde, versuche } = useMelder();
  const auswahl = useRef<HTMLInputElement>(null);
  const [laeuft, setLaeuft] = useState(false);
  const [loeschen, setLoeschen] = useState<Dokument | null>(null);

  async function hochladen(datei: File) {
    if (datei.size > MAX_MB * 1024 * 1024) {
      melde({ text: `Datei ist größer als ${String(MAX_MB)} MB` });
      return;
    }
    setLaeuft(true);
    await versuche(() => api.hochladen(d.gegenstand.id, datei).then(neuLaden));
    setLaeuft(false);
  }

  return (
    <Karte symbol={FileText} titel="Dokumente" aktion={<button type="button" className="still" disabled={laeuft} onClick={() => auswahl.current?.click()}>
          {laeuft ? 'Lädt hoch …' : 'Hochladen'}
        </button>}>
      <input
        ref={auswahl}
        type="file"
        hidden
        aria-label="Dokument auswählen"
        accept="application/pdf,image/jpeg,image/png,image/webp"
        onChange={(e) => {
          const datei = e.target.files?.[0];
          e.target.value = '';
          if (datei) void hochladen(datei);
        }}
      />
      {d.dokumente.length === 0 && <p className="leer">Rechnung oder Garantie als PDF oder Bild</p>}
      <ul className="eintraege">
        {d.dokumente.map((dok) => (
          <li key={dok.id}>
            <a href={api.dokumentAdresse(dok.id)} target="_blank" rel="noopener">
              {dok.dateiname}
              <small>
                {zeitpunktText(dok.hochgeladenAm)} · {groesse(dok.groesse)}
              </small>
            </a>
            <button type="button" className="still" aria-label={`${dok.dateiname} löschen`} onClick={() => setLoeschen(dok)}>
              Löschen
            </button>
          </li>
        ))}
      </ul>
      {loeschen && (
        <Fenster titel="Dokument löschen?" schliessen={() => setLoeschen(null)}>
          <p>{loeschen.dateiname}</p>
          <Formular
            knopf="Löschen"
            gefaehrlich
            senden={async () => {
              await api.dokumentLoeschen(loeschen.id);
              setLoeschen(null);
              await neuLaden();
            }}
          />
        </Fenster>
      )}
    </Karte>
  );
}
