const unicodeName = (name: string) =>
  name.normalize("NFC").replace(/[^\p{L}\p{M}\p{N}.\-]+/gu, "_");

const asciiName = (name: string) =>
  name.normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\w.\-]+/g, "_");

// Header values are Latin-1 only, so the full name travels in filename* (RFC 6266)
export function attachmentDisposition(name: string): string {
  const full = unicodeName(name);
  return `attachment; filename="${asciiName(full)}"; filename*=UTF-8''${encodeURIComponent(full)}`;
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
