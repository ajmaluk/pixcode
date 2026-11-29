# CUA Final image and pixel coordinate integrity contract

Status: contract achieved

Freezing baseline: `3ee0eadbe3dfda41a65bf2ac1a0d4ab761311060` (`origin/feat/cua-merge`)

Upstream design: CUA Design document, review 75 (V3).

Programucer Achieved: Workspace Package `packages/pixcode-cua`(import baseline) `pixcode-cua@4a3c507dd16f3ed840e87bc92e709ce339e6a4f3`; Organisation image-first, transport internal frame binding and raster-only Reactivate the guidelines.

%1 also contains 0.5.7 producer surface simplified, final grid/Zoom authority, WindowsServer screenshot clicks, window-event Ghost Cursor Feedback, Helper Change of Name and `PERMISSION_REQUIRED` Mandate guidance, and 0.5.8 CUA Target should be shown metadata and not retreat to any fork SHA.

## Objective

Official CUA When the image is handed over to the model, the model returns only:

```json
{ "type": "coordinate", "x": 496, "y": 331 }
```

`x/y` It's the integer pixels of the picture that the model actually received. Models do not select Retina, DPI, Logical points, physical pixels, crop, zooming, window origin or monitor coordinates; All of these differences are due to... `@pixcode/pixcode-cua` and Helper's in-house processing.

This constraint defines only the path of the Model from the Image Point. Models directly using the accessible tree `state_id/index` It's still available. Element target does not carry the image coordinates, nor does it serve as a proxy code for the image selection point. Two paths maintain a prominent distinction in open schema.

## Cross-process time series

```text
Helper capture
    │ original raster + capture/pointer/topology provenance
    ▼
pixcode-cua final crop/resize/encode
    │ Register immutable internal frame and return image + image_ref + hint
    ▼
PixCode MCP bridge
    │ Official CUA images must maintain bytes, dimensions, orientation, and block adjacencies
    ▼
model provider request
    │ The model selects only integers x/y based on the received raster
    ▼
pixcode-cua transport synchronously binds the current frame → registry → pixel center projection
    → Helper secondary provenance verification → Native input
```

(a) The coordinates must be rejected if any layer cannot prove the link; No return. `screen`, `normalized`,`state_image`,`screenshot` Or "update image" extrapolation.

## Last kilometre limit.

Universal MCP Bridge currently omits, omits or compresss from specific sources pictures that exceed inline Buildt. It's normal. MCP Reasonable, but issued `frame_id` Official CUA raster will destroy the coordinates: the picture that the model sees may no longer be the one to which the description points.

So, officially, CUA Independent integrity doors are required:

1. raster has to be the first piece of the tol result, `image_ref` Text blocks immediately behind them; Bridge, don't take anything. diagnostic/hook The text should not be reset or disassembled before the raster.
2. Raster's here. pixcode-cua Has been coded by 190 KiB budget, PixCode Reze, Crop, Rotate, recode or replace the text with the artifact text.
3. If the raster still exceeds the specific ceiling of the provider, the result is the whole fail-closed Can't just keep `image_ref` , and then continue to allow the Africa action.
4. Only one final result is allowed for each result; The model is visible in the block where the image bytes must be maintained as they are. MIME..and must be wide. `image_ref` Unanimously. The byte digests used internally by producer are not expanded `image_ref`, Bridge undertakes the last kilometre certificate independently of the original byte and the raster header. Validation of boundary statement: bytes/shapeds verified MCP Bridge (entry) and executor observation (departure, exit)fail-closed(c) Completed; The downstream projecter projector does not repeat the verification of the attestation, but is guaranteed by the common "neighboring text" structure rules (postponed media projection, media budget, compressed position). `image_ref` Accompanies the raster to reach the model or is removed together.
5. These special paths are allowed only in non-falsible cases. CUA Enables when a system date is created; Same third party MCP No such exemption could be granted. Host Internal only `modelContentProtection=official_cua_frame_v1` Expressing this mandate; No more maintenance of the second preserve boolean that needs to be synchronized. Without the structured media of this project, the general budget is always used.
6. `PostToolUse` HOK can only be added to the protected media; may not replace, reset, delete or image with `image_ref` , and inserts between.
7. Any reference, MIME, base64, header, size, budget or duplication `frame_id` When verification failed, Bridge must atom remove all of this result CUA image/image_ref and mark the result as an error; The missing media must not continue to be sent to the model.
8. `structuredContent` It's not supposed to be real. JSON `image_ref` Authority-authority belongs only to the center of the raster, which binds to the picture that the model actually received. Producer Side Derivative `structuredContent`(e.g. to `nodeRepl.write(state.text)` If the same authority appears in two places, article 7 will reject every observation with a screenshot.
9. Refusing to divide and not merge: the model only gets one sentence without `frame_id`, a generic "reconstruction" hint that does not contain the route of the landing (the rejected frame cannot in turn be used authority); Specific findings are in the end. `_meta` It's... `pixcode.cua/frame-integrity-rejections-v1` Go on. Host `formatMcpToolResult` Read-only One Specific `_meta` Keys, never sequenced `_meta`, so the sentence can be diagnosed without the context of the model. The decision must not be limited to the local variable of the function: Article 8 was violated on the real machine, and the sentence was rejected, and the entire channel, "each observation with a screenshot was rejected by its own door," was silently broken all day.

## Helper policy compact

Helper has to make a manifest statement. `frame_pixel_projection_v1`, capture returns the authoritative field used to construct FrameDescriptor: capturer size/ crop, pointer rect/unit, apply owner, window_id/bounds I'm not sure if I'm going to be able to do this.

Actions RPC Carrying post projection point with the projectivance when captured. Helper Reread Current Before Original Input owner/window/display/topology; Unconsistent returns `stale_frame` and `actuated=false`. Old Helper, missing field, Wayland or unable to prove one: one root Grid X11 The environment only rejects rame codeline; element/AX Paths remain available.

## Receiving and Inspection

- Official CUA Small charts and maps close to/over the generic 200 KiB threshold remain the same;
- Next door. `image_ref` With image block MCP Bridge is still in the vicinity;
- Unofficial MCP Still following generics. inline/artifact Budget;
- `returnedBytes` It's the only aggregate that can see text and make it real. No exposure or dependence. Second. `mediaBytes` Status. Add Hook Only Actual Added UTF-8 Add bytes to existing aggregate;
- capture capability/provenance Coordinate action zero when missing;
- macOS Retina, Windows DPI-aware physical pixels, Linux X11 There is a margin of proof. marker-grid Evidence; Wayland and Unsatisfied X11 fail-closed;
- `pnpm typecheck`,`pnpm lint` And associated package testes are green.
- Producer pin must be passed frame-contract Exporting a connection with the realization of the existential door ban and recording the lowest baseline in the candidate for program; Version numbers are consistent, but the lack of a pixel contract must be judged as packaging fraud.
