# Video attachments are stored as-is and played by the browser

Testers attach screen recordings as evidence, but video could only be uploaded
through the attachments panel and only ever rendered as a download chip. Video
is now accepted wherever images are, capped at 100 MB, and played inline with a
native `<video>` element. We store exactly the bytes that were uploaded: no
transcoding, no thumbnail generation, no streaming service.

## Considered options

**Transcode uploads to a web-safe format.** Correct, and rejected for now.
`packages/trigger` could run ffmpeg, but a job queue, a per-attachment
processing state and a "processing…" UI is a lot of machinery for a problem
that has not happened — the recordings people attach are already `video/mp4`.

**Serve video through an authenticated proxy.** Rejected. Convex storage URLs
are public capability URLs with no session check and no expiry, which is
already true of every screenshot in the system; making video the sole exception
would add complexity and change nothing for the rest. A proxy also puts HTTP range
requests — and therefore scrubbing — on an untested path.

**Reject formats the browser cannot play.** Rejected. Refusing a `.mov` at the
picker is a dead end for someone who has just recorded one; a download chip
still delivers the content.

## Consequences

Screen recordings live at permanent, unauthenticated URLs: whoever has the link
can open one. The URL is baked into the stored description or comment HTML, so
it travels wherever that body goes, notifications included.

A format the browser cannot decode falls back to a download chip. Nothing warns
the uploader at upload time, so the first person to hit it finds out on
playback.

Screen recordings often open on a blank or loading frame, so a player with no
generated poster shows a black rectangle until played.

Deleting an attachment deletes the underlying stored file, which breaks any
embed of it still in a body. A confirmation warns about this; it does not
prevent it. Fixing it properly means reference-counting stored files, or
resolving embeds from a stored id at read time instead of baking in a URL.
