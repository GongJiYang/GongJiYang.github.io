import { image_size, prepare_images } from "./images.ts";

function equal(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${JSON.stringify(actual)} != ${JSON.stringify(expected)}`);
  }
}

Deno.test("image_size reads common formats", () => {
  const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));
  const size = (bytes: number[]) => image_size(new Uint8Array(bytes));
  equal(
    size([0x89, ...ascii("PNG"), ...Array(12).fill(0), 0, 0, 2, 0, 0, 0, 1, 4]),
    { width: 512, height: 260 },
  );
  equal(size([...ascii("GIF89a"), 5, 0, 6, 1]), { width: 5, height: 262 });
  equal(
    // deno-fmt-ignore
    size([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 9, 8, 0, 3, 0, 7, 0]),
    { width: 7, height: 3 },
  );
  equal(
    // deno-fmt-ignore
    size([...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBPVP8X"), ...Array(8).fill(0), 9, 0, 0, 4, 0, 0]),
    { width: 10, height: 5 },
  );
  equal(size([1, 2, 3]), undefined);
});

Deno.test("prepare_images reserves space and tolerates missing files", async () => {
  const html = await prepare_images(
    '<img src="/assets/2026-09-04-ctm-1.png" alt=""><img src="/assets/no.png">',
  );
  equal(
    html,
    '<img loading="lazy" decoding="async" width="938" height="557" src="/assets/2026-09-04-ctm-1.png" alt="">' +
      '<img loading="lazy" decoding="async" src="/assets/no.png">',
  );
});
