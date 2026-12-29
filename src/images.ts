/** Pixel size of a PNG, GIF, JPEG or WebP file, or undefined. */
export function image_size(
  bytes: Uint8Array,
): { width: number; height: number } | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ascii = (at: number, length: number) =>
    String.fromCharCode(...bytes.subarray(at, at + length));
  try {
    if (ascii(1, 3) === "PNG") {
      return { width: view.getUint32(16), height: view.getUint32(20) };
    }
    if (ascii(0, 3) === "GIF") {
      return {
        width: view.getUint16(6, true),
        height: view.getUint16(8, true),
      };
    }
    if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") {
      const kind = ascii(12, 4);
      if (kind === "VP8X") {
        const u24 = (at: number) =>
          view.getUint16(at, true) + (bytes[at + 2] << 16);
        return { width: u24(24) + 1, height: u24(27) + 1 };
      }
      if (kind === "VP8L") {
        const bits = view.getUint32(21, true);
        return {
          width: (bits & 0x3fff) + 1,
          height: ((bits >>> 14) & 0x3fff) + 1,
        };
      }
      return {
        width: view.getUint16(26, true) & 0x3fff,
        height: view.getUint16(28, true) & 0x3fff,
      };
    }
    if (view.getUint16(0) === 0xffd8) {
      for (let at = 2; at < bytes.length;) {
        const marker = view.getUint16(at);
        // Start of frame, except DHT, JPG and DAC. Rotated photos (EXIF) are
        // left alone, because their stored size is not the displayed one.
        if (marker === 0xffe1 && ascii(at + 4, 4) === "Exif") return undefined;
        if (
          marker >= 0xffc0 && marker <= 0xffcf &&
          ![0xffc4, 0xffc8, 0xffcc].includes(marker)
        ) {
          return {
            width: view.getUint16(at + 7),
            height: view.getUint16(at + 5),
          };
        }
        at += 2 + view.getUint16(at + 2);
      }
    }
  } catch {
    // Truncated file.
  }
  return undefined;
}

/** Loads images lazily, and reserves their space so that text does not jump. */
export async function prepare_images(html: string): Promise<string> {
  const parts = html.split(/(<img\b[^>]*>)/);
  for (let i = 1; i < parts.length; i += 2) {
    let attrs = ' loading="lazy" decoding="async"';
    const src = parts[i].match(/\ssrc="(\/assets\/[^"]+)"/)?.[1];
    if (src && !/\swidth=/.test(parts[i])) {
      try {
        const path = decodeURIComponent(src.replaceAll("&amp;", "&"));
        const size = image_size(await Deno.readFile(`content${path}`));
        if (size) attrs += ` width="${size.width}" height="${size.height}"`;
      } catch {
        // A missing or oddly named image must not break the build.
      }
    }
    parts[i] = parts[i].replace(/^<img/, `<img${attrs}`);
  }
  return parts.join("");
}
