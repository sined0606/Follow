import { useState } from 'react';
import { EINHEITEN, type Einheit, type VertragDaten } from '../api.ts';
import { betrag, Feld, wert, zahlOderLeer } from '../bausteine.tsx';
import { centAlsEingabe, heute, preisText } from '../format.ts';

type Laufzeiteinheit = VertragDaten['einheit'];
const LAUFZEIT = ['monate', 'jahre'] as const;
const FRIST = ['tage', 'monate', 'jahre'] as const;

function Dauer<T extends Einheit>({
  titel,
  name,
  werte,
  dauer,
  einheit,
  aendere,
  pflicht = true,
}: {
  titel: string;
  name: string;
  werte: readonly T[];
  dauer: string;
  einheit: T;
  aendere: (dauer: string, einheit: T) => void;
  pflicht?: boolean;
}) {
  return (
    <div className="dauer">
      <Feld
        titel={titel}
        name={name}
        type="number"
        min={1}
        value={dauer}
        onChange={(e) => aendere(e.target.value, einheit)}
        {...(pflicht ? { required: true } : { placeholder: 'keine' })}
      />
      <select aria-label={`${titel}: Einheit`} name={`${name}Einheit`} value={einheit} onChange={(e) => aendere(dauer, e.target.value as T)}>
        {werte.map((w) => (
          <option key={w} value={w}>
            {EINHEITEN[w][dauer === '1' ? 0 : 1]}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Kurze Laufzeiten erinnern nur auf Wunsch, sonst meldet sich ein Monatsabo jeden Monat. */
const erinnerungFuer = (dauer: string, einheit: Laufzeiteinheit) =>
  einheit === 'monate' && Number(dauer) < 3 ? '' : '30';

/** Eingaben für einen Vertrag. „von“ überschreibt den Beginn, z. B. beim Verlängern. */
export function VertragFelder({ alt, von }: { alt?: VertragDaten; von?: string }) {
  const [laufzeit, setLaufzeit] = useState({ dauer: String(alt?.dauer ?? 1), einheit: alt?.einheit ?? ('monate') });
  const [zahlung, setZahlung] = useState({ dauer: String(alt?.zahlDauer ?? 1), einheit: alt?.zahlEinheit ?? ('monate') });
  const [frist, setFrist] = useState({ dauer: String(alt?.fristDauer ?? ''), einheit: alt?.fristEinheit ?? ('monate') });
  const [automatisch, setAutomatisch] = useState(alt?.automatisch ?? true);
  const [erinnern, setErinnern] = useState(alt ? String(alt.vorwarnTage ?? '') : null);
  return (
    <>
      <div className="paar">
        <Feld titel={preisText(Number(zahlung.dauer), zahlung.einheit)} name="betrag" inputMode="decimal" placeholder="0,00" defaultValue={centAlsEingabe(alt?.betragCent ?? null)} required />
        <Feld titel="Beginn" name="von" type="date" defaultValue={von ?? alt?.von ?? heute()} required />
      </div>
      <div className="paar breit">
        <Dauer titel="Zahlung alle" name="zahl" werte={LAUFZEIT} {...zahlung} aendere={(dauer, einheit) => setZahlung({ dauer, einheit })} />
        <Dauer titel="Laufzeit" name="dauer" werte={LAUFZEIT} {...laufzeit} aendere={(dauer, einheit) => setLaufzeit({ dauer, einheit })} />
      </div>
      <label className="haken">
        <input type="checkbox" name="automatisch" checked={automatisch} onChange={(e) => setAutomatisch(e.target.checked)} />
        Verlängert sich automatisch
      </label>
      <div className="paar breit">
        {automatisch && (
          <Dauer titel="Kündigungsfrist" name="frist" werte={FRIST} {...frist} pflicht={false} aendere={(dauer, einheit) => setFrist({ dauer, einheit })} />
        )}
        <Feld
          titel="Erinnern, Tage vorher"
          name="vorwarnTage"
          type="number"
          min={0}
          placeholder="nicht erinnern"
          hinweis={automatisch ? 'Vor dem letzten Kündigungstag' : 'Vor dem Ende der Laufzeit'}
          value={erinnern ?? erinnerungFuer(laufzeit.dauer, laufzeit.einheit)}
          onChange={(e) => setErinnern(e.target.value)}
        />
      </div>
    </>
  );
}

export function vertragAus(f: HTMLFormElement): VertragDaten {
  const automatisch = new FormData(f).has('automatisch');
  const fristDauer = automatisch ? zahlOderLeer(f, 'frist') : null;
  return {
    von: wert(f, 'von'),
    dauer: Number(wert(f, 'dauer')),
    einheit: wert(f, 'dauerEinheit') as Laufzeiteinheit,
    zahlDauer: Number(wert(f, 'zahl')),
    zahlEinheit: wert(f, 'zahlEinheit') as Laufzeiteinheit,
    betragCent: betrag(f, 'betrag', 'Preis'),
    automatisch,
    fristDauer,
    fristEinheit: fristDauer === null ? null : (wert(f, 'fristEinheit') as Einheit),
    vorwarnTage: zahlOderLeer(f, 'vorwarnTage'),
  };
}
