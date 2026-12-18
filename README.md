# Clear Form

A contact form for a made-up bicycle shop that checks each field, shows each problem next to its field in words a screen reader reads out, and works with the keyboard alone.

**Built for:** Workora Web Development, Task 5 (Accessible Contact Form with Validation)

**See it live:** https://saikowshtubvemula117-art.github.io/clear-form/

![Clear Form in a browser](screenshot.png)

## What it does

- Four fields (name, email, subject and message), each with a label, and a hint where it helps
- Each field checked when the visitor leaves it, with the message right next to the field
- Messages joined to their field with aria-describedby, marked with aria-invalid, and read out through an aria-live region
- On Send, a summary of every problem at the top, with a link to each field
- A counter under the message box, and a thank-you panel that gets the focus
- Tested with the keyboard alone and with a Lighthouse accessibility check

## Running it locally

You need Node.js 20 or newer for the small web server and the checks. There is nothing to install with npm.

1. In this folder, run `node serve.mjs`.
2. Open http://localhost:8080 in your browser.
3. Run the checks: `node check.mjs`.

## How I checked it

- `node check.mjs` runs the checks that came with the task.
- By hand: WRITE WHAT YOU TESTED (KEYBOARD ONLY, SCREEN READER, SEND WITH EMPTY FIELDS).
- Lighthouse Accessibility score: WRITE THE SCORE, AND WHAT YOU FIXED.

![Lighthouse accessibility report](lighthouse.png)

## What this project taught me

WRITE TWO OR THREE SENTENCES IN YOUR OWN WORDS: WHAT WAS NEW, WHAT WAS HARD, WHAT YOU WOULD DO NEXT.
