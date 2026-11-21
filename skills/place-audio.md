Place audio in a HyperFrames composition and mix it: clips, levels, fades, ducking under a voice

This playbook condenses `hyperframes-core/references/variables-and-media.md`,
`media-use/references/mixing.md`, `hyperframes/references/sound.md` and `hyperframes-audio/SKILL.md`.
Read the sections with `hf.section` for exact attributes; a request to change the file must have
asked for it.

## Steps

1. Find the sections: `await scripts.run("how", { q: "<the audio question>" })`, with
   `skill: "media-use"` for getting or mixing media, `skill: "hyperframes-audio"` for voiceover
   carving, effect chains and buses, `skill: "hyperframes-core"` for placing clips.
2. Place music, voice and sound as separate `<audio>` elements. Each needs an `id`, or it is left out
   of the mix and the render is silent. No `crossorigin`. Never `play()`, `pause()` or seek media.
   A `<video>` keeps its own sound only with `data-has-audio="true"`; otherwise it is `muted`.
3. Time each element with `data-start` and `data-duration` in seconds; `data-media-start` is the
   offset into the file.
4. Level and fades are attributes on the element: `data-volume` (1 is 0 dB), `data-fade-in`,
   `data-fade-out`, `data-playback-rate`. A crossfade is two clips on different tracks that overlap,
   each with a fade.
5. Music under a voice: use a `volume` lane in `data-automation` (`t` is seconds from the clip's
   start; a lane holds its first value back to the clip's start, so a bed that starts before the
   voice needs an explicit full-level point at `t: 0`). A lane multiplies `data-volume`, so write the
   level in one of them. Do not also tween `volume` with GSAP on that track.
6. Check the placement: `await scripts.run("project", { path })` lists audio clips with their times
   and flags an `<audio>` without an id; `await scripts.run("checks", { path })` lists
   `audio_none`, `audio_src_not_found` and the other audio findings.
7. Report the files and lines you edited, and the audio findings left.
