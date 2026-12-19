// Only what file systems reject or mangle, plus direction overrides that can disguise a name
const unicodeName = (name: string) =>
  name.normalize("NFC").replace(/[\s\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069\/\\:*?"<>|]+/gu, "_");

// RFC 5987 attr-chars exclude these, encodeURIComponent leaves them as is
const rfc5987 = (name: string) =>
  encodeURIComponent(name).replace(
    /['()]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`
  );

// Latin letters NFD does not split into a base letter and a mark
const SPELLED: Record<string, string> = {
  ß: "ss", ẞ: "SS", ø: "o", Ø: "O", ł: "l", Ł: "L", đ: "d", Đ: "D",
  æ: "ae", Æ: "AE", œ: "oe", Œ: "OE", þ: "th", Þ: "Th", ð: "d", Ð: "D", ı: "i",
};

const asciiName = (name: string) =>
  name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\x00-\x7f]/g, (letter) => SPELLED[letter] ?? letter)
    .replace(/[^A-Za-z0-9.\-]+/g, "_");

// Header values are Latin-1 only, so the full name travels in filename* (RFC 6266)
export function attachmentDisposition(name: string): string {
  const full = unicodeName(name);
  return `attachment; filename="${asciiName(full)}"; filename*=UTF-8''${rfc5987(full)}`;
}

export function filenameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const encoded = header.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  if (encoded) {
    try {
      return decodeURIComponent(encoded);
    } catch {
      // malformed filename*: the quoted filename still names the file
    }
  }
  return header.match(/filename="([^"]+)"/)?.[1] ?? null;
}
