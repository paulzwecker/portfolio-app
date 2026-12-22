import { useId, useRef, useState } from "react";
import { Download, Paperclip } from "lucide-react";
import { email } from "./services";
import styles from "./photos.module.css";

const formats = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);
const limit =
  "Bis zu 3 Fotos als JPG, PNG oder WebP mit zusammen höchstens 10 MB.";

// MIME lines are at most 76 characters. Chunk on a multiple of 3 so
// padding can only occur at the very end, even for large phone photos.
function encode(bytes: Uint8Array) {
  const size = 57 * 128;
  const lines: string[] = [];
  for (let i = 0; i < bytes.length; i += size) {
    const data = String.fromCharCode(...bytes.subarray(i, i + size));
    lines.push(...(btoa(data).match(/.{1,76}/g) ?? []));
  }
  return lines.join("\r\n");
}

export async function makeDraft(draft: string, files: File[]) {
  if (
    !files.length ||
    files.length > 3 ||
    files.some((file) => !formats.has(file.type) || !file.size) ||
    files.reduce((total, file) => total + file.size, 0) > 10_000_000
  )
    throw new Error(limit);

  // Base64 payloads cannot contain the boundary. Never put customer input
  // or local filenames into mail headers.
  const boundary = "LF-Detail-Anfrage";
  const parts = [
    "X-Unsent: 1",
    "To: " + email,
    "Subject: Anfrage zur Fahrzeugaufbereitung",
    "MIME-Version: 1.0",
    'Content-Type: multipart/mixed; boundary="' + boundary + '"',
    "",
    "--" + boundary,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    encode(new TextEncoder().encode(draft.replace(/\r?\n/g, "\r\n"))),
  ];
  for (const [i, file] of files.entries()) {
    const name = "Fahrzeug-" + (i + 1) + "." + formats.get(file.type);
    parts.push(
      "--" + boundary,
      "Content-Type: " + file.type,
      'Content-Disposition: attachment; filename="' + name + '"',
      "Content-Transfer-Encoding: base64",
      "",
      encode(new Uint8Array(await file.arrayBuffer())),
    );
  }
  parts.push("--" + boundary + "--", "");
  return new Blob([parts.join("\r\n")], { type: "message/rfc822" });
}

export function PhotoDraft({
  draft,
  onSelection,
}: {
  draft: string;
  onSelection: (hasFiles: boolean) => void;
}) {
  const hint = useId();
  const picker = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function download() {
    setBusy(true);
    setError("");
    try {
      const file = await makeDraft(draft, files);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = "LF-Detail-Anfrage.eml";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
    } catch (reason) {
      setError(
        reason instanceof Error && reason.message === limit
          ? limit
          : "Der Entwurf ließ sich nicht speichern. Bitte hängen Sie die Fotos in Ihrer E-Mail-App an.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className={styles.photos}>
      <summary>
        <Paperclip size={16} />
        Fahrzeugfotos hinzufügen
      </summary>
      <div>
        <span>
          Der E-Mail-Link übernimmt nur den Text. Hängen Sie Fotos direkt in
          Ihrer E-Mail-App an.
        </span>
        <span id={hint}>
          Oder speichern Sie den Entwurf mit Fotos auf Ihrem Gerät. {limit} Die
          Originale können Standortdaten enthalten. Öffnen und senden Sie die
          Datei mit einer kompatiblen E-Mail-App.
        </span>
        <input
          ref={picker}
          aria-label="Fahrzeugfotos für den Entwurf auswählen"
          aria-describedby={hint}
          type="file"
          accept={[...formats.keys()].join(",")}
          multiple
          disabled={busy}
          onChange={(event) => {
            const photos = Array.from(event.target.files ?? []);
            setFiles(photos);
            onSelection(photos.length > 0);
            setError("");
          }}
        />
        {files.length > 0 && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={(event) => {
                if (event.currentTarget.form?.reportValidity() === false)
                  return;
                void download();
              }}
            >
              <Download size={16} />
              {busy
                ? "Entwurf wird erstellt …"
                : "Entwurf mit Fotos speichern (.eml)"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (picker.current) {
                  picker.current.value = "";
                  picker.current.focus();
                }
                setFiles([]);
                onSelection(false);
                setError("");
              }}
            >
              Fotoauswahl löschen
            </button>
          </>
        )}
        {error && <span role="alert">{error}</span>}
      </div>
    </details>
  );
}
