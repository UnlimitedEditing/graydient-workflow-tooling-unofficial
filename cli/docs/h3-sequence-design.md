# H3 narrative sequence kit: design notes (draft)

Status: proposal, nothing here is rendered or tested yet. Pulled skill sources live in `docs/skills/`
(`graydient skills show <slug> --json`, field `content`).

## 1. How the two existing skills are built

Both are one system prompt for a Graydient LLM that writes a `/wf /run:trisulero-h3 ...` command.
Shared skeleton: Step 0 mode table (text / one picture / refs / video -> media + `/slot1` lock) ->
Step 1 style-phrase lock (identical phrase opens every shot) -> method -> prompt formats (3-field or
6-section REF2VA, `[Shot N] At MM:SS.mmm,`) -> sound (SA3 bed from `overall_soundscape` +
`non_diegetic_music`) -> command -> reply format -> pre-send checklist. Positive-only wording, hard cuts only.

| | Establish | Intrigue |
|---|---|---|
| Job | place first, land on a target | direct a moment: speaker / action / reaction |
| Picture | ONE picture = LAST frame (`/initimage` + `/slot5:1` + `/slot1:2`) | ONE picture = FIRST frame (`/initimage` + `/slot1:2`) |
| Video | cannot extend; makes look-alike | EXTEND (`/video1:R<hash>` + `/slot1:4`), one take |
| Cuts | match composition / light / motion / sound bridge | cut on line start / match composition |
| Dialogue | none unless supplied | yes, `\<d\>[English] ...\</d\>` |
| Ending | calm last 1-2 s, clean still frame | open |

Establish already says: "The scene that follows picks up from exactly that frame." Nothing yet closes a scene.

## 2. Draft: `h3-transition` ("H3 Transition Cut", exit one scene, enter the next)

One clip = leave scene A on a critical action, hard-cut on a matched device, arrive in an establishing
view of scene B, settle calm. It is the closing half of Intrigue fused to the opening half of Establish.

Inputs the user gives: the leading event in A (the "critical action"), where A is, where B is,
optional pictures. Step 0 modes:

| Given | Mode | Media | Lock |
|---|---|---|---|
| text only | T2V | none | none |
| ONE picture of B | I2V, LAST frame | `/initimage` + `/slot5:1` | `/slot1:2` |
| ONE picture of A's final frame | I2V, FIRST frame | `/initimage` | `/slot1:2` |
| refs `/image1`.. | REF2VA | their fields | `/slot1:3` |
| A's final frame AND a picture of B | FLFVA (first + last frame, with audio): confirmed by user, exact slot/field syntax still to confirm by test | `/initimage` (first) + last-frame slot | `/slot1:2` (to confirm) |

Shot ladder (7.3 s: 3 shots; 10 s: 4):
1. **Exit action (A)**, tight, 1.5-2.2 s: the critical action at its peak (door slams, glass breaks, engine
   turns, hand lets go). Shared style phrase, shared identity phrase.
2. **Carry (optional in 7.3 s)**, 1.5-2 s: the camera leaves A by the action's own motion (pulls back through
   the window, follows the thrown object, rises off the roof).
3. **Cut on the match, arrive in B**: choose ONE match device and put it in both frames:
   - MOTION match: direction and speed of the action continue (a slammed door swinging shut -> a gate swinging open).
   - GRAPHIC match: same shape/size/place in the frame (round clock centred -> round moon centred).
   - LIGHT/COLOUR match: the fire's orange -> a sunset of the same orange at the same side.
   - OBJECT mask: a foreground object (train, truck, hand) fills the frame at the cut, B emerges from behind it
     (still a hard cut: the cut hides in the object, no wipe language).
   - SOUND bridge: B's ambience already in shot 2's `overall_soundscape`; A's last sound (a bell, a siren)
     decays over B.
   Shot 3 then follows the Establish ladder for B (inside target starts outside; outside target starts wide)
   and **ends calm** for 1.5-2 s so the next clip can start from that frame.
4. Closing line: "To continue, render the next clip with `/initimage` on this clip's final frame."

Reuse verbatim from the existing skills: style lock, positive-only rule, dialogue escaping (dialogue only if
supplied), one camera move per shot, command format. New for this skill: the match-device menu, a rule that
exactly one critical action is shown (not a scene), and that B is only a place (no new characters), so
Intrigue can populate it next.

Likely siblings (same skeleton): **Converse** (shot/reverse-shot, over-the-shoulder, two-handers; Intrigue
minus the action insert), **Montage/Passage-of-time** (3 matched cuts of one place over time), **Chase/Motion
beat**, **Insert/Cutaway**, **Button** (end-of-scene held image for a title or fade).

## 3. Timeline harness: keep the LLM out of the timeline

Principle: the LLM only ever sees a compact table and a handful of tool calls. The timeline is a JSON file
plus tools; clips are measured by code, not estimated by the LLM.

Tracks (small, fixed): `video` (skill calls, serial: one run pod), `dialogue` (from the video's own audio, or
`compose-voice` / Higgs), `sfx/ambience` (`bank-sfx`, `hits-sa3`), `score` (`loop-sa3` / `drum-song-sa3`).

Per-clip flow (code, no LLM unless marked):
1. **Plan** (LLM, once): story beats -> ordered scene list: `{id, skill, brief, refs, target_len}`.
2. **Render**: `graydient skill-run --skill <slug> --out clips/` ; extract last frame (ffmpeg) -> next clip's `/initimage`.
3. **Measure** (code) -> `clips/<id>.manifest.json`: real duration; shot cut times (ffmpeg scene detection);
   dialogue spans (VAD) and transcript; loud hits (onset detection); dominant palette and light side; last-frame path;
   the *planned* timings parsed from the prompt (the `[Shot N] At ...` stamps), kept next to the measured ones.
4. **Score** (small LLM, per scene boundary): sees only a "score bible" (key, tempo, motif, instrumentation,
   fixed once) + the manifest rows for the neighbouring clips; returns cue briefs and hit points.
5. **Assemble** (code): place stems by anchor (`clip:C3.cut:2 + 0.0 s`), crossfade the score across scene
   boundaries, duck under dialogue, loudness-normalise, mux with ffmpeg.

Tools the small LLM sessions call: `add_clip`, `get_manifest(id)`, `timeline_summary(range)` (capped, ~1 line per
clip), `place(track, asset, anchor, offset, duration)`, `render_preview(range)`.

## 4. On the "encoder stream" idea

Concern: the text encoder only sees the prompt, so anything extracted from it is the *plan*, which the skill
already writes as `[Shot N] At MM:SS.mmm`. The skill notes say these are "guidance, not guarantees" (a line asked
at 3.5 s landed near 5.8 s). Where events actually fell exists only in the output, so measuring the finished clip
(step 3) is the dependable source of truth. A sidecar written by the workflow (planned stamps + measured cuts,
whatever the M3DS format turns out to be) fits as the manifest above. Extracting model-internal signals (e.g.
per-frame change in the video latents) is possible only if the Trisulero workflow exposes them; I have not
verified that and treat it as an upgrade to step 3, not a prerequisite.

## 5. Facts from the user (session 1), previously open

- **Phantom reference**: skill calls on Graydient fall back to the *last image in the account's render history* as input
  when no target is given (Graydient-side glitch, user is reporting it). Workaround: ALWAYS pin attachments explicitly
  with `/image1`, `/audio1`, `/video1` on every skill call. The harness must do this for every clip, including T2V
  (see whether an explicit empty/placeholder is needed; test).
- **Trisulero does both** first/last-frame video with audio (FLFVA) and reference-to-video with audio.
- **Frame-accurate timeline**: H3 will place events at precise frame points but will corrupt the video stream to honour
  that; Trisulero is less receptive to such prompts; Ultima honours the prompt even at the cost of destroying the video.
  So the timeline must carry exact timecodes/frames, and the harness needs a per-clip *engine* choice (Trisulero for
  normal cuts, H3 or Ultima only where an exact frame matters) plus a quality check on the output.
- **M3DS** is a lossless PNG container: pixel positions/colours carry arbitrary bytes (GLB, PLY, score JSON, and in
  principle PDFs, text, HTML) through Graydient's image transport. The repo already has the codec:
  `studio/m3ds_codec.py` (magic `M3DS`, 40-byte header, gzip flag, dual CRC32, multi-chunk staging; decode +
  `encode_mesh_to_m3ds_png`), plus a related "data image" (UTF-8 JSON in RGB) decoded by ForgeExpress. The encoder here
  is mesh-specific; a generic `encode_bytes(kind, bytes)` and a clip-timing payload type would be new work.

## 6. Still open
- First+last frame exact fields/slots for FLFVA on `trisulero-h3` (the Establish skill uses `/slot5:1` = last frame).
- Does `/slot6:0` leave dialogue intact (speech from the video model or from the SA3 bed)?
- Can skill-run return the skill's explanation text (the CLI prints only events + media)?
- Can a workflow write an M3DS timing sidecar (planned stamps + measured cuts) into its render output?
