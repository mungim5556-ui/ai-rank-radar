// 시연 영상의 소리
import assert from "node:assert/strict";
import { test } from "node:test";
import { soundtrack } from "../scripts/sound.js";

test("소리는 영상과 길이가 같고, 효과음마다 들리고, 찢어지지 않는다", () => {
  const names = ["start", "ai", "cross", "hint", "open", "good", "walk", "list"];
  const seconds = 10;
  const plain = soundtrack([], seconds);
  assert.equal(plain.length, 44 + seconds * 48000 * 4);
  for (const name of names) {
    const wav = soundtrack([[name, 5]], seconds);
    const louder = (from, to) => {
      for (let i = 44 + from * 192000; i < 44 + to * 192000; i += 2)
        if (Math.abs(wav.readInt16LE(i) - plain.readInt16LE(i)) > 500) return true;
      return false;
    };
    assert.ok(!louder(0, 5), `${name}: 누르기 전에 소리가 난다`);
    assert.ok(louder(5, 6), `${name}: 소리가 나지 않는다`);
  }
  const all = soundtrack(
    names.map((name) => [name, 5]),
    seconds,
  );
  for (let i = 44; i < all.length; i += 2) assert.ok(Math.abs(all.readInt16LE(i)) < 32000);
});
