import { posterAngle, posterFor } from "@/lib/calls/poster";

/**
 * The wall behind the home page.
 *
 * What the product is, said as a picture: a lot of people making a lot of
 * things, in vertical frames, the shape every one of these videos is actually
 * in. The front page used to be a wordmark on an empty ground, which told a
 * visitor nothing about what was on the other side of the sign-in.
 *
 * These tiles are NOT creator work and must never be mistaken for it. There
 * are no handles, no faces, no view counts and no captions — nothing that
 * could read as a real post by a real person, or as a testimonial from a
 * creator who never gave one. They are the same duotone washes the call
 * posters are built from (lib/calls/poster.ts), which is also why the page
 * belongs to the same product as the rest: one palette, one grain, one idea.
 *
 * Deterministic from the index, because this renders on the server for a
 * static page — Math.random() here would hand the client a different wall
 * than the HTML it was sent and hydrate into a mismatch.
 */

/** Enough to fill a tall desktop; the grid hides the overflow on a phone. */
const COUNT = 36;

/* Vertical, like the video. Varied so the wall has a rhythm rather than a
   waffle pattern — the spans are picked off the index, not at random. */
const SPANS = [20, 26, 22, 30, 24, 28, 18, 32];

export function TileWall() {
  return (
    <div
      // Decoration. A screen reader should hear the wordmark and the two
      // doors, not thirty-six empty divs.
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      <div className="grid h-full w-full grid-cols-3 gap-2 p-2 sm:grid-cols-5 sm:gap-3 sm:p-3 lg:grid-cols-7">
        {Array.from({ length: COUNT }, (_, i) => {
          const seed = `tile-${i}`;
          const { from, to } = posterFor(seed);
          return (
            <div
              key={seed}
              className="grain overflow-hidden rounded-xl sm:rounded-2xl"
              style={{
                height: `${SPANS[i % SPANS.length]}vh`,
                // No white highlight here, unlike a call poster: at a
                // seventh of the width it stops reading as light falling on
                // a surface and just bleaches the top corner.
                backgroundImage: [
                  // Something in the frame. A soft off-centre blob, placed
                  // off the index, so a tile reads as a shot of something
                  // rather than a swatch — set in --foreground, so it is a
                  // shadow on white and a glow on black, and in neither case
                  // a shape anyone could mistake for a person.
                  `radial-gradient(55% 38% at ${28 + ((i * 17) % 45)}% ${34 + ((i * 23) % 38)}%, color-mix(in srgb, var(--foreground) 14%, transparent) 0%, transparent 72%)`,
                  // Stopped short of the palette's dark end on purpose. A
                  // call poster is read close up against white; these sit on
                  // a near-black page at a third of the size, and taken all
                  // the way to `to` they disappear into it.
                  `linear-gradient(${posterAngle(seed)}deg, ${from} 0%, color-mix(in srgb, ${to} 55%, ${from}) 100%)`,
                ].join(", "),
                // The wall is a texture, not a slideshow. Alternating weights
                // keep it from reading as a flat quilt.
                opacity:
                  i % 3 === 0 ? 1 : i % 3 === 1 ? "var(--wall-dim-a)" : "var(--wall-dim-b)",
              }}
            />
          );
        })}
      </div>

      {/*
        The scrim, and the reason any of this is legible. A column of the
        page's own ground down the middle, fading out at the edges, so the
        wordmark sits on background rather than on a gradient. Painted with
        the theme variable, so it inverts with everything else.
      */}
      <div
        className="absolute inset-0"
        style={{
          background: [
            // The core: solid ground under the wordmark and the three doors,
            // falling away by the time it reaches the edges.
            "radial-gradient(var(--wall-core) at 50% 45%, var(--background) 0%, var(--background) 42%, color-mix(in srgb, var(--background) 55%, transparent) 80%, transparent 100%)",
            // And a veil over everything else, so a tile never gets bright
            // enough to compete with the paragraph that runs over it.
            "linear-gradient(color-mix(in srgb, var(--background) var(--wall-veil), transparent), color-mix(in srgb, var(--background) var(--wall-veil), transparent))",
          ].join(", "),
        }}
      />
    </div>
  );
}
