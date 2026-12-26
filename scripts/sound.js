// 시연 영상의 소리를 만든다. 음악과 효과음을 모두 여기서 계산하므로 남의 음원을 쓰지 않는다.
//
// AI 화면이 나오는 동안에는 음악이 밋밋해지고, X를 치면 다시 신나게 돌아온다.
const RATE = 48000;
const TAU = Math.PI * 2;
const hz = (note) => 440 * 2 ** ((note - 69) / 12); // 60이 가온 도

/* ---------- 음악: 여덟 마디를 되풀이하고 마지막 마디에서 끝난다 ---------- */

const F = [41, 57, 60, 64]; // 베이스, 그 위의 화음
const G = [43, 59, 62, 65];
const E = [40, 55, 59, 62];
const A = [45, 55, 60, 64];
const C = [36, 55, 60, 64];
const CHORDS = [F, G, E, A, F, G, C, C];
// 한 마디를 여덟으로 나눈 가락. 0은 쉼
const TUNE = [
  [76, 0, 79, 0, 81, 79, 0, 76],
  [74, 0, 0, 76, 74, 0, 71, 0],
  [79, 0, 79, 0, 76, 74, 0, 76],
  [72, 0, 0, 0, 76, 0, 79, 0],
  [81, 0, 84, 0, 81, 79, 0, 76],
  [74, 0, 0, 79, 0, 0, 81, 83],
  [84, 0, 79, 0, 76, 0, 79, 0],
  [72, 0, 0, 0, 0, 0, 74, 0],
];

/** 소리를 얹는 두 줄(왼쪽, 오른쪽) */
class Track {
  constructor(seconds) {
    this.left = new Float32Array(Math.ceil(seconds * RATE));
    this.right = new Float32Array(this.left.length);
  }
  /** at초부터 length초 동안 wave(지난 시간)를 더한다. pan은 -1(왼쪽)부터 1(오른쪽) */
  add(at, length, gain, wave, pan = 0) {
    const from = Math.round(at * RATE);
    const l = gain * Math.sqrt((1 - pan) / 2);
    const r = gain * Math.sqrt((1 + pan) / 2);
    for (let i = 0; i < length * RATE && from + i < this.left.length; i++) {
      const t = i / RATE;
      const fade = Math.min(1, t * 700, (length - t) * 200); // 처음과 끝에서 딱 소리가 나지 않게
      const v = wave(t) * fade;
      this.left[from + i] += v * l;
      this.right[from + i] += v * r;
    }
  }
  /** 좌우로 번갈아 울리는 메아리 */
  echo(delay, amount) {
    const d = Math.round(delay * RATE);
    for (let i = d; i < this.left.length; i++) {
      this.left[i] += this.right[i - d] * amount;
      this.right[i] += this.left[i - d] * amount * 0.8;
    }
    return this;
  }
}

/** 늘 같은 소리가 나도록 순서가 정해진 잡음 */
function noise(seed = 1) {
  let a = seed;
  return () => {
    a = (Math.imul(a, 1664525) + 1013904223) | 0;
    return a / 2147483648;
  };
}
/** 잡음에서 한쪽 높이만 남긴다. tone은 시간에 따라 바뀌는 높이(Hz) */
function hiss(tone, width = 0.6, seed = 1) {
  const next = noise(seed);
  let low = 0;
  let band = 0;
  return (t) => {
    const f = 2 * Math.sin((Math.PI * Math.min(tone(t), 7000)) / RATE);
    low += f * band;
    band += f * (next() - low - width * band);
    return band;
  };
}
const bell = (note, decay = 6) => {
  const w = TAU * hz(note);
  return (t) => (Math.sin(w * t) + 0.35 * Math.sin(w * 4 * t) * Math.exp(-18 * t)) * Math.exp(-decay * t);
};
const piano = (note) => {
  const w = TAU * hz(note);
  return (t) => Math.sin(w * t + 1.1 * Math.exp(-5 * t) * Math.sin(w * t)) * Math.exp(-2.6 * t);
};
const bass = (note) => {
  const w = TAU * hz(note);
  return (t) => Math.tanh(1.6 * Math.sin(w * t) + 0.5 * Math.sin(2 * w * t)) * Math.exp(-3 * t);
};
/** 높이가 from에서 to로 빠르게 바뀌는 소리. 북, 캡슐 부딪는 소리, 뽁 소리에 쓴다 */
const thump = (from, to, speed, decay) => (t) =>
  Math.sin(TAU * (to * t + ((from - to) * (1 - Math.exp(-speed * t))) / speed)) * Math.exp(-decay * t);

function music(seconds) {
  const bars = Math.round(seconds / 2.14);
  const bar = seconds / bars; // 영상 길이에 딱 맞게 끝난다
  const step = bar / 8;
  const drums = new Track(seconds);
  const full = new Track(seconds);
  const flat = new Track(seconds); // AI 화면의 밋밋한 음악
  const last = bars - 1;
  for (let b = 0; b < last; b++) {
    const at = b * bar;
    const loop = (b - 2 + 8) % 8;
    const chord = b === 0 || b === last - 2 ? F : b === 1 || b === last - 1 ? G : CHORDS[loop];
    const intro = b < 2;
    for (const [i, length] of [
      [0, 2],
      [3, 2],
      [6, 1.6],
    ])
      chord.slice(1).forEach((n, k) => full.add(at + i * step, length * step * 1.6, 0.075, piano(n), (k - 1) * 0.5));
    for (const i of [0, 2, 4, 6]) chord.slice(1, 3).forEach((n) => flat.add(at + i * step, step * 1.5, 0.06, piano(n)));
    TUNE[intro ? b : loop].forEach((n, i) => {
      if (n) full.add(at + i * step, 0.7, b >= 10 && b < 18 ? 0.15 : 0.13, bell(n), 0.25);
    });
    if (intro) continue;
    for (const [i, up] of [
      [0, 0],
      [3, 0],
      [4, 12],
      [6, 0],
      [7, 7],
    ])
      full.add(at + i * step, step * 1.5, 0.17, bass(chord[0] + up));
    flat.add(at, step * 6, 0.13, bass(chord[0]));
    for (const i of [0, 4, 5.5]) drums.add(at + i * step, 0.3, i === 5.5 ? 0.2 : 0.42, thump(130, 48, 28, 12));
    for (const i of [2, 6]) {
      const clap = hiss(() => 1500, 0.9, 7);
      drums.add(at + i * step, 0.16, 0.2, (t) => clap(t) * Math.exp(-26 * t));
    }
    for (let i = 0; i < 8; i++) {
      const hat = hiss(() => 6800, 1.2, 3 + i);
      drums.add(at + (i + (i % 2) * 0.12) * step, 0.06, i % 2 ? 0.1 : 0.06, (t) => hat(t) * Math.exp(-70 * t), 0.4);
    }
  }
  [36, 48, 60, 64, 67, 72, 76].forEach((n, i) => {
    full.add(last * bar + i * 0.035, bar, n < 50 ? 0.16 : 0.11, i < 2 ? bass(n) : bell(n, 1.8), (i - 3) * 0.2);
  });
  return { drums, full: full.echo(step * 3, 0.2), flat };
}

/* ---------- 효과음: 누른 순간(at)부터 화면의 움직임(style.css)에 맞춘다 ---------- */

const tock = (s, at, tone, gain) => s.add(at, 0.12, gain, thump(tone * 1.5, tone, 90, 45));
const SOUND = {
  /** 손잡이가 드르륵 돌고 캡슐이 떨어진다 */
  start(s, at) {
    for (let i = 0; i < 9; i++) {
      const click = hiss(() => 2600, 0.5, 20 + i);
      s.add(at + i * 0.055, 0.03, 0.4, (t) => click(t) * Math.exp(-140 * t));
      tock(s, at + i * 0.055, 330, 0.12);
    }
    tock(s, at + 0.66, 520, 0.5);
    tock(s, at + 0.78, 610, 0.3);
    tock(s, at + 0.86, 660, 0.18);
  },
  /** AI가 답하는 삑삑삑 */
  ai(s, at) {
    for (let i = 0; i < 3; i++)
      s.add(at + i * 0.1, 0.06, 0.06, (t) => Math.sign(Math.sin(TAU * hz(i === 2 ? 91 : 88) * t)), -0.2);
  },
  /** 붓으로 두 번 긋고 캡슐이 굴러 온다 */
  cross(s, at) {
    [0, 0.24].forEach((late, i) => {
      const brush = hiss((t) => (i ? 2300 - 5500 * t : 700 + 6000 * t), 0.7, 40 + i);
      s.add(at + late, 0.26, 0.6, (t) => brush(t) * Math.sin((Math.PI * t) / 0.26), i ? 0.35 : -0.35);
      s.add(at + late + 0.2, 0.2, 0.4, thump(200, 80, 40, 20));
    });
    [0.62, 0.78, 0.9, 0.99, 1.06].forEach((late, i) => tock(s, at + late, 430 + 35 * i, 0.32 - 0.05 * i));
  },
  /** 뽁, 하고 열린 뒤 번호판이 놓인다 */
  hint(s, at) {
    s.add(at, 0.12, 0.6, thump(260, 980, 45, 26));
    s.add(at + 0.13, 0.4, 0.1, (t) => (Math.sin(TAU * 1180 * t) + 0.6 * Math.sin(TAU * 2790 * t)) * Math.exp(-14 * t));
  },
  /** 짠, 이름이 열린다 */
  open(s, at) {
    [67, 72, 76, 79, 84].forEach((n, i) => s.add(at + i * 0.05, 0.9, 0.2, bell(n, i === 4 ? 4 : 7), (i - 2) * 0.25));
  },
  /** 대박 */
  good(s, at) {
    s.add(at, 0.2, 0.16, bell(79, 9));
    s.add(at + 0.08, 0.7, 0.2, bell(88, 5), 0.2);
  },
  /** 지도에 길이 그려지며 네 곳을 지난다 */
  walk(s, at) {
    [72, 74, 76, 79].forEach((n, i) => s.add(at + 0.75 + i * 0.36, 0.7, 0.2, bell(n + 12, 5), (i - 1.5) * 0.4));
    for (let i = 0; i < 9; i++) tock(s, at + 0.5 + i * 0.17, i % 2 ? 250 : 210, 0.16);
  },
  /** 종이 넘기는 소리 */
  list(s, at) {
    const paper = hiss((t) => 2200 + 9000 * t, 0.7, 60);
    s.add(at, 0.18, 0.4, (t) => paper(t) * Math.sin((Math.PI * t) / 0.18));
  },
};

/**
 * 영상에 넣을 소리(WAV)를 만든다.
 * @param cues [이름, 초]의 목록. 이름은 SOUND에 있는 것
 */
export function soundtrack(cues, seconds) {
  const { drums, full, flat } = music(seconds);
  const effects = new Track(seconds);
  for (const [name, at] of cues) SOUND[name](effects, at);
  effects.echo(0.09, 0.12);

  // AI 화면이 나와서 X를 칠 때까지는 밋밋한 음악으로 바꾼다
  const times = (name) => cues.filter((c) => c[0] === name).map((c) => c[1]);
  const crosses = times("cross");
  const dull = times("ai").map((at) => [at, crosses.find((c) => c > at) ?? seconds]);

  const out = Buffer.alloc(44 + full.left.length * 4);
  out.write("RIFF", 0);
  out.writeUInt32LE(out.length - 8, 4);
  out.write("WAVEfmt ", 8);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20); // PCM
  out.writeUInt16LE(2, 22);
  out.writeUInt32LE(RATE, 24);
  out.writeUInt32LE(RATE * 4, 28);
  out.writeUInt16LE(4, 32);
  out.writeUInt16LE(16, 34);
  out.write("data", 36);
  out.writeUInt32LE(out.length - 44, 40);

  let mix = 0; // 0이면 신나는 음악, 1이면 밋밋한 음악
  let loud = 0; // 효과음이 크면 음악을 잠깐 줄인다
  for (let i = 0; i < full.left.length; i++) {
    const t = i / RATE;
    mix += ((dull.some(([a, b]) => t >= a && t < b) ? 1 : 0) - mix) * 0.0006;
    loud = Math.max(loud * 0.9999, Math.abs(effects.left[i]), Math.abs(effects.right[i]));
    const music = 1 - Math.min(0.45, loud * 1.6);
    const end = Math.min(1, (seconds - t) / 0.6);
    ["left", "right"].forEach((side, k) => {
      const song = full[side][i] * (1 - mix) + flat[side][i] * mix + drums[side][i] * (1 - 0.8 * mix);
      const v = Math.tanh((song * music + effects[side][i]) * 1.5) * end;
      out.writeInt16LE(Math.round(v * 30000), 44 + i * 4 + k * 2);
    });
  }
  return out;
}
