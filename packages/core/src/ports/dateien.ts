/** Ablage für Dokumentinhalte. */
export interface Dateispeicher {
  speichere(userId: string, id: string, inhalt: Uint8Array): Promise<void>;
  lese(userId: string, id: string): Promise<Uint8Array | null>;
  /** Kein Fehler, wenn es die Datei nicht gibt. */
  loesche(userId: string, id: string): Promise<void>;
}
