export const meta = {
  purpose:
    "One HyperFrames project in detail, from its files: the compositions (id, file, length, size, fps), the timeline of clips with their start, end, track and absolute time (sub-compositions followed through data-composition-src), every asset the HTML refers to with whether the file exists (missing ones listed first), registry blocks and components installed, and the CLI's state: current revision, last edit, last check, last render and whether each is of the current source, snapshots, and the history folder. Flags a clip that ends after the root's data-duration and an audio element without an id.",
  params: { path: "the project folder (default: the one project under the working folder)", clips: "clips to list, default 12 (the list is cut further to fit 4000 characters; `cut` says how many)", assets: "existing local assets to list, default 8 (missing ones are always listed)" },
  returns: "{name, path, pinnedCli, compositions:[{id, file:'file:line', seconds, size, hostedBy?}], timeline:{rootSeconds, lastClipEnds, clipCount, byTag, note?, clips:[{id, ref, track, abs:[from,to], in?, src?, compositionSrc?, warn?}]}, assets:{local, remote, missing, missingFiles:['ref (file:line)'], list:['ref bytes (kind)'], remote:[..]}, registryItems, state:{revision, pendingChanges, revisions, lastEdit, check, render, snapshots, history}, lastCheck:{errors, warnings, info, sections, layoutSamples, failedRuns}, renderFiles, editedAfterRender?, cut?}",
  example: 'await scripts.run("project", { path: "videos/river-map" })',
};

export default async function ({ hf }, { path, clips = 12, assets = 8 } = {}) {
  return hf.project(path, { maxClips: clips, maxAssets: assets });
}
