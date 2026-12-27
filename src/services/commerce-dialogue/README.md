# Commerce dialogue in Studio

The reference is the approved OpenTV-script-to-ad-multirole.zip. Its director.py has SHA-256 `82b2e310feca51b1af8f1e64c7a299e597d28d7e106c720aa9e55dc17a139ba5`. Keep cast.txt and finish.py byte-identical to the approved package. Studio adapts the director Skill to check the storyboard before output and separate shared continuity from the visible state of each scene.

## Production path

* The API runs bridge.py with isolated Python 3.11 and JSON on stdin. Director planning is split around the Studio Pilot call. No Vela credentials, file uploads or networking enter Python. Actor identity, grants, billing, task ownership and clip recovery remain in Studio.
* The exact example with no direction uses the authored six scenes. Other Chinese dialogue scripts use the original timeline and planner. Structured short scripts and user-specified timings pass a Studio timeline through the same director and compiler. Other languages and free-form briefs use the existing planner. Saved plans retain their own planner version.
* Studio mirrors the quote in shared/drama-ad-template.ts. The two arithmetic expressions in director.py use explicit ordered addition and multiplication to match JS on tied costs across Python versions. The bridge compares the compiled line times and text to the preview before image submission.
* The product photo can guide the turnaround. Video takes only the approved sheet as a reference. AMR models must preserve shot duration and fixed portrait geometry. The worker blocks lossy parameter retries, checks all delivered clips, and returns failed indices for explicit retry.
* The media worker runs finish_adapter.py in a fresh directory. It supplies local files and CJK fonts to finish.assemble. Hand-timed captions, alternate voices and picture edits belong to the exact recordings they were reviewed against. Never attach the demo edit lists to new video.
* For new directed plans Studio estimates speech density from the script. The planner and native video model receive the same clause timing and continuity directions. Each beat retains its delivery guide for individual retries. User-specified durations, the authored example and previously saved template prompts remain intact.
* Both finishing paths use drama_caption_sync.py on each shot's normalized audio before music. Subtitle boundaries follow sustained speech-band activity with room for consonants and gaps for longer pauses. The estimated timecodes remain the fallback for quiet, noisy or ambiguous tracks. This is acoustic alignment without transcription. It never changes the source audio or video speed. The template adapter also protects literal product and offer names across line breaks.

## Updating the template

Compare the package against the director and preview together. Keep the original dialogue, cast, camera and compiled prompt fixtures in sync. The sample golden digest is over the compact UTF-8 JSON array containing the cast followed by all six original video prompts. Generate the expected digest from the approved package. Run `node --experimental-strip-types --test tests/cloud/workflow-apps*.test.ts` with Python, NumPy, FFmpeg, ffprobe and libass installed for full coverage. On the same toolchain, compare the clean cut and audio with the original pass. Check aligned SRT and burned text against audible speech in each clip.
