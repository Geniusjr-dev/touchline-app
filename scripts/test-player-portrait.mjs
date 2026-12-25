import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { showPlayerPhoto } from "../lib/player-photo-viewer.mjs";

class FakeDialog extends EventTarget {
  open = false;
  ownerDocument = {
    documentElement: { style: { overflow: "auto" } },
    body: { style: { overflow: "scroll" } },
  };
  showModal() { this.open = true; }
  close() { this.open = false; this.dispatchEvent(new Event("close")); }
}

const dialog = new FakeDialog();
const scroll = () => [dialog.ownerDocument.documentElement.style.overflow, dialog.ownerDocument.body.style.overflow];

assert.equal(showPlayerPhoto(null), null);
assert.equal(showPlayerPhoto({}), null);
const firstRelease = showPlayerPhoto(dialog);
assert.equal(dialog.open, true);
assert.deepEqual(scroll(), ["hidden", "hidden"]);
assert.equal(showPlayerPhoto(dialog), null);
firstRelease();
assert.equal(dialog.open, false);
assert.deepEqual(scroll(), ["auto", "scroll"]);
firstRelease();
assert.deepEqual(scroll(), ["auto", "scroll"]);

const secondRelease = showPlayerPhoto(dialog);
firstRelease();
assert.equal(dialog.open, true, "a released viewer must not close a later viewer");
dialog.dispatchEvent(new Event("close"));
assert.deepEqual(scroll(), ["hidden", "hidden"], "stale close events must not unlock an open viewer");
dialog.close();
assert.deepEqual(scroll(), ["auto", "scroll"], "native dismissal restores the previous scroll styles");
secondRelease();

const portrait = readFileSync(new URL("../components/PlayerPortrait.jsx", import.meta.url), "utf8");
const profile = readFileSync(new URL("../components/PlayerCentre.jsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../components/PlayerPortrait.module.css", import.meta.url), "utf8");
assert.ok(profile.includes("<PlayerPortrait src={player.photoUrl} name={player.name} size={64} />"));
assert.match(portrait, /aria-haspopup="dialog"/);
assert.match(portrait, /aria-label="Close player photo"/);
assert.match(portrait, /event\.target === event\.currentTarget/);
assert.match(portrait, /: <ProfileAvatar size={size} \/>/);
assert.match(portrait, /onError={onPhotoError}/);
assert.ok(portrait.includes("focus({ preventScroll: true })"));
assert.match(css, /\.dialog::backdrop/);
assert.match(css, /object-fit: contain/);
assert.match(css, /max-height: min\(72dvh, 560px\)/);
console.log("Player portrait: accessible activation, dimmed native dialog, full photo, missing-image fallback and scroll restoration passed.");
