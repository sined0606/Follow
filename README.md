# Follow – Item Cost Tracker

Follow zeigt, was teure Dinge wirklich kosten: pro Tag im Besitz und pro Nutzung. Wanderschuhe für 180 € kosten nach 60 Touren nur noch 3 € pro Tour.

- Läuft auf deinem eigenen Server als ein einziges Docker-Image
- Als App auf dem Handy installierbar (PWA), Oberfläche auf Deutsch
- Mehrere Personen auf einer Instanz, Daten strikt getrennt
- Reparaturen, Pflege, Dokumente, Ausleihen, Verkauf und Erstattung
- Warnungen nach Zeit oder Nutzungen: „Klettergurt nach 10 Jahren zu alt“, „Jacke alle 50 Nutzungen imprägnieren“
- Wiederkehrendes wie Jahreskarten, Vereinsbeiträge und Abos: Zahlweise, Laufzeit, Kündigungsfrist und Preisänderungen
- Glocke mit allen Benachrichtigungen, ein roter Punkt zeigt Ungelesenes
- „Auslöser“: Ein Tipp auf „Wandern“ zählt Schuhe, Hose und Rucksack zusammen hoch
- Keine Telemetrie, keine Schriften oder Skripte von fremden Servern

## Installieren

Du brauchst Docker mit Compose und eine Adresse mit HTTPS. Ohne HTTPS funktionieren weder Anmeldung noch Installation auf dem Handy.

1. [`compose.yaml`](compose.yaml) in einen leeren Ordner legen und dort den Backup-Ordner anlegen. Follow läuft mit der Nutzer-ID 1000, ihr muss der Ordner gehören:

   ```sh
   curl -O https://raw.githubusercontent.com/sined0606/Follow/main/compose.yaml
   mkdir backup && sudo chown 1000:1000 backup
   ```

2. Schlüsselpaar für die Backups erzeugen. Den geheimen Schlüssel **nicht auf dem Server** aufbewahren, z. B. im Passwortmanager:

   ```sh
   docker run --rm ghcr.io/sined0606/follow backup key
   ```

3. Datei `.env` neben `compose.yaml` anlegen:

   ```sh
   FOLLOW_URL=https://follow.example.org
   # Zufallswert aus: openssl rand -base64 32
   FOLLOW_GEHEIMNIS=
   # Der öffentliche Schlüssel aus Schritt 2, beginnt mit age1
   FOLLOW_BACKUP_SCHLUESSEL=
   ```

4. Starten und das erste Konto anlegen. Es wird automatisch Admin:

   ```sh
   docker compose up -d
   docker compose exec follow follow user add anna@example.org Anna Muster
   ```

Beim ersten Anmelden richtest du den zweiten Faktor ein. Weitere Personen lädst du in der App ein: **Avatar → Administration → Einladen**. Eine offene Registrierung gibt es nicht.

## Aus dem Internet erreichbar: Cloudflare Tunnel

Follow spricht nur HTTP und ist im Compose-Beispiel nur auf dem Server selbst erreichbar. HTTPS übernimmt der Tunnel, am Router muss kein Port offen sein.

1. Im Dashboard von Cloudflare Zero Trust einen Tunnel anlegen.
2. Den Container `cloudflared` in das Netz `follow` hängen. In dessen Compose-Datei:

   ```yaml
   services:
     cloudflared:
       networks: [default, follow]
   networks:
     follow:
       external: true
   ```

3. Im Tunnel einen öffentlichen Hostnamen eintragen: Typ `HTTP`, Ziel `follow:3000`. Der Hostname muss zu `FOLLOW_URL` passen.

**Bitte beachten**

- **Besucher-IP:** Follow bremst Anmeldeversuche pro IP. Die echte IP glaubt es nur Absendern aus `FOLLOW_PROXY`, voreingestellt ist das Netz `follow`. Hängt der Tunnel in einem anderen Netz, trag dessen Bereich dort ein. Sonst teilen sich alle Besucher eine Bremse, und einer kann alle aussperren. Prüfen: In `docker compose logs follow` steht bei `ip` deine eigene Adresse, nicht die eines Containers.
- **Cloudflare liest mit:** Cloudflare entschlüsselt den Verkehr und verschlüsselt ihn neu. Gespeichert werden deine Daten nur auf deinem Server. Technisch könnte Cloudflare sie aber unterwegs sehen, auch Passwörter. Wer das nicht will, nimmt einen eigenen Reverse Proxy mit HTTPS, z. B. Caddy.
- **Kein Cloudflare Access davor:** Follow hat eine eigene Anmeldung mit zweitem Faktor. Läuft eine Access-Sitzung ab, meldet die installierte App nur „Keine Verbindung zum Server“. Eingeladene Personen kämen ohne Freigabe in Access gar nicht erst zu Follow.
- **Rocket Loader, Email Obfuscation und Web Analytics ausschalten:** Sie bauen fremde Skripte ein, die Follow absichtlich blockiert.

## Backup

Mit `FOLLOW_BACKUP_SCHLUESSEL` sichert Follow einmal am Tag in den gemounteten Ordner `backup`: beide Datenbanken und alle Dokumente, verschlüsselt mit [age](https://age-encryption.org). Die letzten 14 Backups bleiben liegen. Fehler stehen im Protokoll, Follow versucht es dann stündlich neu.

Der Ordner liegt auf demselben Server. Kopiere ihn regelmäßig an einen anderen Ort, sonst hilft er bei einem Plattenschaden nicht.

**Nicht im Backup und getrennt aufzubewahren:**

- der geheime Backup-Schlüssel (`AGE-SECRET-KEY-1…`). Ohne ihn ist jedes Backup wertlos.
- `FOLLOW_GEHEIMNIS`. Fehlt es nach einer Wiederherstellung, muss jede Person ihren zweiten Faktor neu einrichten (`user reset-2fa`).

Sofort sichern:

```sh
docker compose exec follow follow backup now
```

Wiederherstellen geht nur in einen leeren Datenordner, damit nichts überschrieben wird. `down --volumes` **löscht die aktuellen Daten**:

```sh
docker compose down --volumes
docker compose run --rm follow backup restore /backup/follow-20260101T030000Z.tar.gz.age
docker compose up -d
```

Probier das einmal aus, bevor du es brauchst.

## Aktualisieren

```sh
docker compose exec follow follow backup now
docker compose pull
docker compose up -d
```

Das Beispiel nimmt immer die neueste Version. Eine feste stellst du in `.env` ein, z. B. `FOLLOW_IMAGE=ghcr.io/sined0606/follow:0.1.0`.

Neue Versionen passen die Datenbank beim Start an. Zurück zu einer älteren Version geht nur mit einem Backup.

## Befehle

Alle mit `docker compose exec follow` davor:

| Befehl | Wirkung |
|---|---|
| `follow user add <email> <name>` | Konto anlegen |
| `follow user password <email>` | Passwort neu setzen, meldet alle Geräte ab |
| `follow user reset-2fa <email>` | zweiten Faktor neu einrichten lassen |
| `follow user make-admin <email>` | zum Admin machen |
| `follow user remove-admin <email>` | Adminrechte entziehen |
| `follow backup now` | sofort sichern |

## Einstellungen

| Variable | Vorgabe | Bedeutung |
|---|---|---|
| `FOLLOW_URL` | – | öffentliche Adresse mit `https://`, ohne Pfad |
| `FOLLOW_GEHEIMNIS` | – | Zufallswert mit mindestens 32 Zeichen |
| `FOLLOW_SITZUNG_TAGE` | `30` | so lange bleibt man angemeldet, verlängert sich bei Nutzung |
| `FOLLOW_PROXY` | Netz `follow` | IP oder Bereich des Tunnels oder Reverse Proxys, mehrere mit Komma |
| `FOLLOW_BACKUP_SCHLUESSEL` | leer | öffentlicher Schlüssel, leer heißt: kein Backup |
| `FOLLOW_BACKUP_ANZAHL` | `14` | so viele Backups bleiben liegen |

## Sicherheit

- Passwort mit mindestens 12 Zeichen und ein zweiter Faktor (Authenticator-App) sind Pflicht.
- Passwort vergessen oder Handy verloren? Das geht nur per Befehl auf dem Server.
- Admins sehen Konten, aber nie die Gegenstände anderer. Wer Zugriff auf den Server hat, kann die Datenbank lesen.
- Im Browser wird nur die App selbst gespeichert, keine deiner Daten. Follow braucht deshalb eine Verbindung.
- Eingeladene Personen können Dokumente bis 20 MB je Datei hochladen, eine Obergrenze pro Person gibt es nicht. Lade nur Leute ein, denen du vertraust.

## Noch nicht dabei

- **Home Assistant und Health Connect:** Die Umrechnung in Auslöser ist vorbereitet und getestet, aber noch nicht mit dem Server verbunden.
- **Anmeldung über einen eigenen Anbieter (SSO):** Nur die Schnittstelle ist vorbereitet. Kommt sie dazu, ist der Anbieter für den zweiten Faktor zuständig.

Weitere Ideen stehen in [IDEEN.md](IDEEN.md).

## Entwickeln

Node 24 und pnpm 12:

```sh
pnpm install
cp .env.example .env    # FOLLOW_GEHEIMNIS eintragen
pnpm build
pnpm user add ich@example.org Ich
pnpm start              # http://localhost:3000
pnpm test && pnpm lint && pnpm typecheck
```

Eigenes Image bauen und verwenden:

```sh
docker build -t follow .    # dann FOLLOW_IMAGE=follow in .env
```

Ein Tag wie `v1.2.3` löst auf GitHub alle Prüfungen aus und veröffentlicht danach das Image für x86 und ARM.

## Lizenz

[AGPL-3.0](LICENSE). Du darfst Follow nutzen, ändern und weitergeben. Betreibst du eine veränderte Version für andere, musst du ihnen deren Quellcode anbieten. Pass dann auch den Link unter **Konto** an.

Die Lizenzen der eingebauten Pakete liefert die App unter `/lizenzen.md` und `/lizenz-poppins.txt` mit aus.
