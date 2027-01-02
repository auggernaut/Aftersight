// The fixed panoramas and albedo sheets sit behind the 3D scene and
// on its surfaces. Rendering tests can still exercise the procedural fallback.
export const art = {};

export async function loadArt() {
  await Promise.all(['valley', 'bluehour', 'materials', 'interior'].map(async key => {
    const image = new Image();
    image.src = new URL(`assets/art/${key}.webp`, document.baseURI).href;
    try {
      await image.decode();
      art[key] = image;
    } catch {
      // A failed image must not prevent an existing town from loading.
    }
  }));
}
