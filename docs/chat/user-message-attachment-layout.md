# User Message Attachment Layout

## Goal

Sent file or image attachments in the conversation timeline display above user message bubbles, no longer occupying bubble interior space. Desktop and mobile Web remote control share the same structure and display rules.

## Display structure

```text
User message row (right-aligned)
├─ Attachment area (when media, files, or context references exist)
│  ├─ Media card row: images + videos (mixed by add order)
│  └─ Pill row: files → comments → web elements → PPT elements → conversation references
├─ Conversation bubble (when visible prompts exist, auto-width by flex item, max width limited by the conversation container)
└─ Message actions
```

Display rules:

| Attachments or context references | Visible prompt | Result                                                                  |
| --------------------------------- | -------------- | ----------------------------------------------------------------------- |
| Yes                               | Yes            | All attachments/references side by side in one area, bubble below       |
| Yes                               | No             | Only the attachment area displays, no empty conversation bubble renders |
| No                                | Yes            | Only the conversation bubble displays                                   |
| No                                | No             | No conversation bubble renders                                          |

Images and videos share the media card row, first shown as `size-20` (80 CSS px) `rounded-xl` square cards mixed by add order; containers use no real box-model borders, drawing borders through non-interaction-intercepting `::after` overlays instead. Reference images are 2x, so screenshot physical pixel sizes are not used directly. Sent-state videos, after message rows enter the virtual list's visible mount range, resolve preview sources by stable row target: Desktop local prefers Main precisely-authorized local path URLs, other clients or unavailable local paths read bounded video Blobs; both show first-frame thumbnails with control-free, muted, `playsInline` `<video>`, falling back to video icons on read or decode failure. All grid video thumbnails overlay centered play badges through the shared preview component: circular, semi-transparent black backgrounds, background blur, and white play icons, with overlays never intercepting card clicks. Images and videos enter one media gallery whose navigation set contains only the current user message's previewable media in original attachment order; clicking any medium opens at its position, with previous/next and left/right arrow keys cycling between images and videos. Images keep shared preview zoom, drag, and download; videos use native `controls + playsInline` without inheriting image transforms. Non-media files and code comments, web elements, PPT elements, and conversation selection references sit in the next pill row, strictly ordered "files → comments → web elements → PPT elements → conversation references". Same-type content keeps original add order. Both layers use `flex-wrap`, wrapping naturally when space runs out while staying right-aligned. Copy and edit actions remain below the whole user message content.

Sent videos still authorize by stable row target: Desktop local artifact/local_ref paths must first have Hosts request Main `realpath` and join precise authorization sets before local media URLs generate; absolute paths and MIME declarations in Renderer URLs never constitute authorization themselves. Only when authorized local paths cannot be obtained do chunked Blobs apply, with URLs obtained at visible message-row mount shared by first-frame thumbnails and gallery playback, avoiding repeat reads on click. If thumbnail reads fail, galleries may re-read when first switching to that video. Switching to other media, closing Dialogs, or unmounting message rows must abort unfinished temporary reads, pause current videos, and release unused Blob URLs. Read failures belong only to the current video item, retaining previous/next navigation and close capability. Images whose thumbnails fail to read do not enter previewable galleries, avoiding contentless navigation items. Preview state belongs only to the renderer, never written to sessions, snapshots, queues, or protocols.

Attachment areas split by visual type only into media card rows and pill rows; files and the four context-reference kinds remain direct DOM children of one pill row, without extra layout containers by source or `display: contents` simulating flat layout. Attachment areas and prompt bubbles share the same right boundary.

Comments, web elements, PPT elements, and conversation selection references reuse one context-attachment pill shell. The shell uniformly handles icons, names, whole-group delete entries, focus styles, and detail popovers: `pl-3 pr-1.5` when close buttons exist in composers, symmetric `px-3` restored in conversation flow without close buttons; icon-and-name content layers handle only `flex min-w-0 items-center gap-1.5` layout, without stacked corner radii or horizontal padding. Second-layer whole-group delete entries keep original interaction: `size-5 rounded-full` ghost buttons hidden by default, shown on pill hover, text switching from `text-foreground-subtle` to `text-foreground`, inner X icons at `size-3.5`. Type components provide only their own labels, icons, and detail lists. Detail popovers display through Portals without adding layout nodes inside message attachment containers; popover backgrounds and borders reuse Tooltip `bg-tooltip` and `border border-border` tokens.

User attachments in message flow sit on the right, with the four context attachments' detail popovers uniformly using `align="end"`, aligning popover right edges with pill right edges and expanding left; editor attachments keep default `align="start"`, avoiding changes to input areas' existing expansion direction.

## Acceptance conditions

- Attachment areas and bubbles both right-align within user message rows.
- Files, images, and context references are no longer bubble child nodes.
- Image and video attachments use clickable `size-20 rounded-xl` media cards, with `::after` overlays drawing borders without occupying card size; failed image loads show static image placeholders marked non-previewable.
- Sent videos in visible message rows resolve local URLs or chunked Blobs by stable row target, showing real first frames with control-free `<video>`; the same sources reuse with galleries, unmounting message rows releases only self-built Blob URLs, and read or decode failures fall back to static video placeholders.
- Clicking image or video cards enters one media gallery; previewable images and videos within one message support previous/next, left/right arrow keys, and head-tail cycling in original attachment order, without cross-message navigation.
- Image items keep zoom, drag, and download; video items use native `controls + playsInline`, pausing playback and resetting image transforms when switching away from videos.
- Sent videos authorize by stable row target (`entityId` + original attachment index); Desktop local plays only Main precisely-registered canonical paths, other clients read in chunks on demand. Read failures retain gallery navigation and retry capability, with close, switch, or unmount aborting unfinished reads and releasing Blob URLs.
- Each sent non-image file or reference uses `bg-surface`, `rounded-full`, borderless pill containers.
- File pill content displays as "FileDisplay file icon + filename"; no file sizes or MIME types show.
- Attachment-only messages produce no empty bubbles with backgrounds, borders, and padding.
- With visible prompts, user message bubbles set neither `w-fit` nor `w-full` explicitly, keeping right-aligned flex items' auto width. By default `max-w-full` limits them to host available width; after named `conversation` containers reach `624px` (`max-w-xl`'s `576px` plus `48px` margin), `max-w-xl` caps them.
- Desktop hover/focus action bars and mobile remote-control always-visible action bars keep unchanged behavior.

## Composer attachments

Composer attachment areas split explicitly into two layers: the first layer is "media (images/videos) → files", with media groups mixed by add order, and the second layer is "comments → web elements → PPT elements → conversation references"; both layers use `flex-wrap` separately, never letting context pills share layout rows with media or files. Image and video cards use `size-12` (48 CSS px) and `rounded-lg`; with local `objectUrl`s, both enter one pre-send media gallery, clicking any medium opens at its position with mixed image/video previous, next, left/right arrow keys, and head-tail cycling in original add order. Video cards show first frames through local `objectUrl`s and reuse sent-state circular semi-transparent black blurred play badges; galleries use native players, with images keeping zoom, drag, and download tools. Non-media files use `h-12 w-fit max-w-full rounded-lg` content-driven cards, file icon backplates use `rounded-md`, showing file icons, filenames, and extensions, with `pr-6` reserving space for top-right close buttons. Text areas limit long names with `max-w-40`; filenames stay single-line truncated with ellipses, full names viewable through native titles on hover. Each type keeps add order internally. Images and files share one `size-3.5 rounded-full bg-primary text-primary-foreground` primary-color close-button structure, uniformly at `top-0.5 right-0.5` in the top-right corner; desktop hides them by default, showing on attachment hover or button keyboard focus, while hover-incapable touch clients keep them always visible.

User messages' inline editors reuse the two-layer attachment rules above: the first layer displays "media (images/videos) → files" even when historical messages' original attachment order puts files first, media groups keeping original order while retaining original attachment indexes as deletion and submission bases; the second layer parses comments, web elements, PPT elements, and conversation references from prompt-tail protocols into context pills consistent with the main composer, displayed in fixed order. Edit bodies show only visible prompts, never context-protocol originals; after context deletion, submission re-serializes only remaining context. Edit states must not fall back to sent messages' `size-20` image thumbnails or file pills; sent messages' read-only styles are unaffected by edit-state rules.
