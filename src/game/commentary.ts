/**
 * Playful commentary for the live feed. The game log stays plain and exact; this only dresses the
 * same facts up for the live feed, so nothing about the rules or the log changes.
 * `n` picks which wording to use, so a line never changes once it is shown.
 */
type Rule = { match: RegExp; say: (m: RegExpMatchArray) => string[] };

const RULES: Rule[] = [
  {
    match: /^(.+) killed (.+)'s coin (\d)(?:\. It goes home)?\.$/,
    say: (m) => [
      `💥 ${m[1]} sends ${m[2]}'s coin packing!`,
      `😈 ${m[1]} kills ${m[2]}'s coin. Ouch!`,
      `🎯 Direct hit! ${m[2]}'s coin goes home.`,
      `🔥 ${m[1]} strikes! ${m[2]} starts again.`,
    ],
  },
  {
    match: /^(.+) brought a coin to the centre\.$/,
    say: (m) => [
      `🏆 ${m[1]}'s coin makes it to the centre!`,
      `🎉 Home run! ${m[1]} scores a coin.`,
      `🌟 What a finish by ${m[1]}!`,
    ],
  },
  {
    match: /^(.+) threw (\d+) \(power\)\.$/,
    say: (m) => [
      `🔥 ${m[1]} throws a ${m[2]}! Another go.`,
      `⚡ A power ${m[2]} for ${m[1]}!`,
      `🎲 ${m[1]} rolls a big ${m[2]}.`,
    ],
  },
  {
    match: /^(.+)'s (\d+) has no move, so it is cancelled\.$/,
    say: (m) => [
      `🙈 ${m[1]}'s ${m[2]} has nowhere to go.`,
      `😅 ${m[1]} can't use that ${m[2]}.`,
      `🚫 No room for ${m[1]}'s ${m[2]}.`,
    ],
  },
  {
    match: /^(.+) draws all (\d+) coins with 5 and 11\.$/,
    say: (m) => [`🚀 ${m[1]} brings out all ${m[2]} coins at once!`, `🤩 Jackpot! ${m[1]} opens with everything.`],
  },
  {
    match: /^(.+) wins the game!$/,
    say: (m) => [`👑 ${m[1]} wins the game!`, `🥳 Champion: ${m[1]}!`],
  },
  {
    match: /^(.+) finished (\w+)\.$/,
    say: (m) => [`🏁 ${m[1]} finishes ${m[2]}.`, `🎖️ ${m[1]} takes ${m[2]} place.`],
  },
];

/** The live-feed wording for a log line. Lines with no playful version come back unchanged. */
export function commentate(text: string, n: number): string {
  for (const rule of RULES) {
    const m = text.match(rule.match);
    if (m) {
      const lines = rule.say(m);
      return lines[Math.abs(n) % lines.length];
    }
  }
  return text;
}
