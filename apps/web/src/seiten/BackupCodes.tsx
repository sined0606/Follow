import { useState } from 'react';

export function BackupCodes({ codes }: { codes: string[] }) {
  const [kopiert, setKopiert] = useState(false);
  return (
    <section className="codes">
      <h2>Backup-Codes</h2>
      <p>Damit kommst du rein, wenn das Handy weg ist. Sicher aufheben, sie werden nur jetzt gezeigt.</p>
      <ul>
        {codes.map((code) => (
          <li key={code}>
            <code>{code}</code>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => void navigator.clipboard.writeText(codes.join('\n')).then(() => setKopiert(true))}
      >
        {kopiert ? 'Kopiert' : 'Codes kopieren'}
      </button>
    </section>
  );
}
