import { posterAngle, posterFor } from "@/lib/calls/poster";

/**
 * The wall behind the home page, drifting.
 *
 * What this place is, said as a picture: a lot of people making a lot of
 * things, in vertical frames, the shape every one of these videos is in. The
 * front page used to be a wordmark on an empty ground, which told a visitor
 * nothing about what was on the other side of the sign-in.
 *
 * These tiles are NOT creator work and must never be mistaken for it. No
 * handles, no faces, no view counts, no captions — nothing that could read as
 * a real post by a real person, or as a testimonial from a creator who never
 * gave one. They are the same duotone washes the call posters are built from
 * (lib/calls/poster.ts), which is what keeps the front page and the rest of
 * the product looking like one thing.
 *
 * `posters` is the seam for the real thing. When creators are uploading
 * video, pass frames from those uploads and they take the front tiles; the
 * generated washes fill whatever is left, so the wall is never half-empty
 * while the first few come in. Nothing passes it yet — the only honest wall
 * today is an abstract one.
 *
 * ## The motion
 *
 * Rows, not a grid, because a CSS grid has no row element to move. Each row
 * is a flex strip holding its tiles twice over and sliding by exactly half
 * its own width, which is what makes the loop seamless: at -50% the second
 * copy sits precisely where the first started. Rows alternate direction and
 * run at different speeds, and each one also rides a slow vertical bob, so
 * the wall reads as drifting rather than as a carousel.
 *
 * Everything is transform-only and runs on the compositor — no layout, no
 * paint, no JavaScript, and nothing that can jank the page it sits behind.
 * Speeds and offsets come off the row index rather than Math.random(): this
 * renders on the server for a static page, and a random number here would
 * hand the client a different wall than the HTML it was sent.
 *
 * Motion is removed wholesale under prefers-reduced-motion — see globals.css.
 */

export type TilePoster = {
  /** A still from a creator's video. Served from wherever uploads land. */
  url: string;
  /** Said out loud by a screen reader only if the wall ever stops being
   *  decorative — today the whole wall is aria-hidden. */
  alt?: string;
};

/**
 * Six strips is enough to overflow a tall screen; ten tiles each is enough
 * that no row visibly repeats inside a viewport.
 */
const ROWS = 6;
const PER_ROW = 10;

/* Per row: how tall, how long one full pass takes, which way it goes, and how
   far it bobs. Hand-picked rather than generated — the durations are coprime
   enough that the rows do not fall into step with each other, which is the
   thing that would make it read as a machine. */
const TRACKS = [
  { height: "23vh", seconds: 96, reverse: false, bob: "-14px", bobSeconds: 19 },
  { height: "30vh", seconds: 141, reverse: true, bob: "11px", bobSeconds: 27 },
  { height: "25vh", seconds: 113, reverse: false, bob: "16px", bobSeconds: 23 },
  { height: "33vh", seconds: 167, reverse: true, bob: "-12px", bobSeconds: 31 },
  { height: "27vh", seconds: 124, reverse: false, bob: "13px", bobSeconds: 21 },
  { height: "21vh", seconds: 151, reverse: true, bob: "-15px", bobSeconds: 29 },
];

export function TileWall({ posters = [] }: { posters?: TilePoster[] }) {
  return (
    <div
      // Decoration. A screen reader should hear the wordmark and the two
      // doors, not sixty empty divs.
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      {/* Taller than the screen and pulled up a little, so the top and bottom
          rows are cut off by the viewport rather than sitting inside it with
          a visible edge. */}
      <div className="absolute inset-x-0 -top-[6vh] flex flex-col gap-2 sm:gap-3">
        {TRACKS.slice(0, ROWS).map((track, row) => (
          <div
            key={row}
            className="wall-bob"
            style={{
              "--wall-bob-distance": track.bob,
              animationDuration: `${track.bobSeconds}s`,
            } as React.CSSProperties}
          >
            <div
              className="wall-row flex w-max gap-2 sm:gap-3"
              style={{
                animationDuration: `${track.seconds}s`,
                animationDirection: track.reverse ? "reverse" : "normal",
              }}
            >
              {/* Twice over: the animation slides the strip by half its own
                  width, so the copy lands exactly where the original was. */}
              {[0, 1].map((copy) =>
                Array.from({ length: PER_ROW }, (_, i) => {
                  const index = row * PER_ROW + i;
                  const seed = `tile-${index}`;
                  const { from, to } = posterFor(seed);
                  const poster = posters[index];
                  return (
                    <div
                      key={`${copy}-${i}`}
                      className="grain relative w-28 shrink-0 overflow-hidden rounded-xl sm:w-40 sm:rounded-2xl"
                      style={{
                        height: track.height,
                        backgroundImage: [
                          // Something in the frame. A soft off-centre blob,
                          // placed off the index, so a tile reads as a shot
                          // of something rather than a swatch — set in
                          // --foreground, so it is a shadow on white and a
                          // glow on black, and in neither case a shape anyone
                          // could mistake for a person.
                          `radial-gradient(55% 38% at ${28 + ((index * 17) % 45)}% ${34 + ((index * 23) % 38)}%, color-mix(in srgb, var(--foreground) 14%, transparent) 0%, transparent 72%)`,
                          // Stopped short of the palette's dark end on
                          // purpose. A call poster is read close up against
                          // white; these sit on a near-black page at a
                          // fraction of the size, and taken all the way to
                          // `to` they disappear into it.
                          `linear-gradient(${posterAngle(seed)}deg, ${from} 0%, color-mix(in srgb, ${to} 55%, ${from}) 100%)`,
                        ].join(", "),
                        // The wall is a texture, not a slideshow. Alternating
                        // weights keep it from reading as a flat quilt.
                        opacity:
                          index % 3 === 0
                            ? 1
                            : index % 3 === 1
                              ? "var(--wall-dim-a)"
                              : "var(--wall-dim-b)",
                      }}
                    >
                      {poster && (
                        // Behind the wash rather than instead of it: the
                        // gradient stays as a tint, so one bright upload
                        // cannot blow a hole in the wall. Plain <img> — these
                        // are decorative, they must not hold up the page, and
                        // next/image would want a loader and a size for every
                        // creator's frame.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={poster.url}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="absolute inset-0 -z-10 h-full w-full object-cover"
                        />
                      )}
                    </div>
                  );
                }),
              )}
            </div>
          </div>
        ))}
      </div>

      {/*
        The scrim, and the reason any of this is legible. A column of the
        page's own ground down the middle, a floor under the doors, and a veil
        over the rest. Painted with the theme variable, so it inverts with
        everything else.
      */}
      <div
        className="absolute inset-0"
        style={{
          background: [
            // The core: solid ground under the wordmark, falling away by the
            // time it reaches the edges.
            "radial-gradient(var(--wall-core) at 50% 45%, var(--background) 0%, var(--background) 42%, color-mix(in srgb, var(--background) 55%, transparent) 80%, transparent 100%)",
            // A floor. The doors and the legal links sit at the bottom of the
            // screen, well outside the core, and on a tile they were
            // grey-on-grey; this gives them ground to stand on without
            // touching the two-thirds of wall above them.
            "linear-gradient(to top, var(--background) 0%, color-mix(in srgb, var(--background) 70%, transparent) 9%, transparent 24%)",
            // And a veil over everything else, so a tile never gets bright
            // enough to compete with the paragraph that runs over it.
            "linear-gradient(color-mix(in srgb, var(--background) var(--wall-veil), transparent), color-mix(in srgb, var(--background) var(--wall-veil), transparent))",
          ].join(", "),
        }}
      />
    </div>
  );
}
