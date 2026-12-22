export type Lang = 'sv' | 'en';
let lang: Lang = 'sv';
export const setLang = (l: Lang) => { lang = l; document.documentElement.lang = l; };
export const getLang = () => lang;
export const pick = (p: readonly [string, string]) => p[lang === 'sv' ? 0 : 1];
export const num = (n: number) => Math.round(n).toLocaleString(lang === 'sv' ? 'sv-SE' : 'en-GB').replace(/\u00a0|\u202f/g, '\u2009');

const T = {
  tagline: ['Du väckte trollet. Åk!', 'You woke the troll. Ski!'],
  play: ['Åk', 'Ski'], daily: ['Dagens berg', 'Daily mountain'], dailySub: ['Samma berg för alla, nytt varje dag', 'Same mountain for everyone, new each day'],
  cabin: ['Stugan', 'The cabin'], goals: ['Uppdrag', 'Quests'], settings: ['Inställningar', 'Settings'], back: ['Tillbaka', 'Back'], how: ['Så åker du', 'How to ski'],
  best: ['Rekord', 'Best'], again: ['Igen', 'Again'], menu: ['Till toppen', 'To the summit'], share: ['Dela', 'Share'], copied: ['Kopierat!', 'Copied!'], copyFail: ['Markera och kopiera:', 'Select and copy:'],
  paused: ['Paus', 'Paused'], resume: ['Fortsätt', 'Resume'], quit: ['Avsluta åket', 'End run'],
  caught: ['Tagen!', 'Caught!'], newBest: ['Nytt rekord!', 'New best!'], score: ['Poäng', 'Score'], distance: ['Sträcka', 'Distance'], bestCombo: ['Bästa kedja', 'Best chain'], topSpeed: ['Toppfart', 'Top speed'], sparks: ['Ljus', 'Light'],
  music: ['Musik', 'Music'], sfx: ['Ljudeffekter', 'Sound effects'], shake: ['Kameraskak', 'Camera shake'], quality: ['Grafik', 'Graphics'], language: ['Språk', 'Language'], low: ['Låg', 'Low'], medium: ['Mellan', 'Medium'], high: ['Hög', 'High'], reloadNote: ['Grafikvalet gäller efter omladdning.', 'Graphics changes apply after a reload.'], reload: ['Ladda om nu', 'Reload now'],
  hats: ['Luvor', 'Hats'], skis: ['Skidor', 'Skis'], wear: ['På', 'On'], reward: ['Belöning', 'Reward'], done: ['Klart!', 'Done!'], allDone: ['Alla uppdrag är klara. Trollet bugar.', 'Every quest is done. The troll bows.'],
  chained: ['Kedjan sprack', 'Chain broken'], record: ['Förbi rekordet!', 'Past your best!'], questDone: ['Uppdrag klart', 'Quest done'], beat: ['Du slog din skugga', 'You beat your ghost'],
  perfect: ['Perfekt', 'Perfect'], sketchy: ['Vingligt', 'Wobbly'], near: ['Nära ögat', 'Close call'], smash: ['Snögubbe!', 'Snowman!'], herd: ['Ren träff', 'Oh, deer'], gates: ['Alla facklor', 'All torches'], log: ['Stockglid', 'Log slide'], fence: ['Gärdsgårdsglid', 'Fence slide'], air: ['Luftfärd', 'Big air'],
  back1: ['Bakåtvolt', 'Backflip'], front1: ['Framåtvolt', 'Frontflip'], x2: ['Dubbel', 'Double'], x3: ['Trippel', 'Triple'], x4: ['Fyrdubbel', 'Quad'], grab: ['Grepp', 'Grab'],
  hSteer: ['Sväng med {l} {r}', 'Turn with {l} {r}'], hSteerT: ['Dra med vänster tumme för att svänga', 'Drag with your left thumb to turn'],
  hJump: ['Håll {sp}, släpp vid kanten', 'Hold {sp}, let go at the lip'], hJumpT: ['Håll höger tumme, släpp vid kanten', 'Hold your right thumb, let go at the lip'],
  hAir: ['I luften: {d} volt, {l} {r} snurr. Släpp för att landa', 'In the air: {d} flips, {l} {r} spins. Let go to land'], hAirT: ['I luften: dra nedåt för volt, åt sidan för snurr. Släpp för att landa', 'In the air: drag down to flip, sideways to spin. Let go to land'],
  hBoost: ['{sh} bränner lyktan för fart', '{sh} burns the lantern for speed'], hBoostT: ['Ljuset nere till höger ger fart', 'The candle on the right gives you speed'],
  hLook: ['Håll {c} för att titta bakåt', 'Hold {c} to look back'], hLookT: ['Håll fingret på trollmätaren för att titta bakåt', 'Hold your finger on the troll meter to look back'],
  hTroll: ['Trick ger ljus, ljus ger fart, fart håller dig fri', 'Tricks make light, light makes speed, speed keeps you free'],
  space: ['mellanslag', 'space'], shift: ['skift', 'shift'],
  k1: ['Sväng', 'Turn'], k2: ['Huka och hoppa', 'Crouch and jump'], k3: ['Volt i luften, bromsa på marken', 'Flip in the air, brake on snow'], k4: ['Framåtvolt', 'Frontflip'], k5: ['Bränn lyktan', 'Burn the lantern'], k6: ['Titta bakåt', 'Look back'], k7: ['Paus', 'Pause'], k8: ['Grepp: håll hoppknappen i luften', 'Grab: hold jump in the air'],
  mute: ['Ljud av och på', 'Sound on and off'], buy: ['Köp för {n}', 'Buy for {n}'], short: ['{n} ljus till', '{n} more light'], todayBest: ['Din bästa i dag: {m} m', 'Your best today: {m} m'], full: ['Helskärm', 'Full screen'], on: ['På', 'On'], off: ['Av', 'Off'], auto: ['Auto', 'Auto'], metres: ['{n} m', '{n} m'], close: ['Stäng', 'Close'], grabWith: ['med grepp', 'grab'],
  c1: ['Trollet ville bara ha sällskap.', 'The troll only wanted company.'], c2: ['Luvan gick först.', 'The hat went first.'], c3: ['Du smakar visst barr.', 'Apparently you taste of pine needles.'], c4: ['Så nära. Fråga trollet.', 'So close. Ask the troll.'], c5: ['Skidorna hittas till våren.', 'They will find the skis in spring.'],
  noGl: ['Spelet behöver WebGL 2, som den här webbläsaren inte kan starta.', 'The game needs WebGL 2, which this browser could not start.'], waking: ['Snön lägger sig', 'Snow is settling'], 
  dailyLine: ['TROLLSKRED, dagens berg {date}: {m} m, {p} poäng', 'TROLLSKRED, daily mountain {date}: {m} m, {p} points'], freeLine: ['TROLLSKRED: {m} m, {p} poäng innan trollet tog mig', 'TROLLSKRED: {m} m, {p} points before the troll got me'],
} as const satisfies Record<string, readonly [string, string]>;
export type Key = keyof typeof T;
export const t = (k: Key, v?: Record<string, string | number>) => { let s: string = pick(T[k]); if (v) for (const q in v) s = s.replace(`{${q}}`, String(v[q])); return s; };

export const BIOME_NAMES = { fell: ['Kalfjället', 'The Bare Fell'], forest: ['Granskogen', 'The Spruce Wood'], river: ['Frusna forsen', 'The Frozen Rapids'], village: ['Fäboden', 'The Old Farms'], trollwood: ['Trollskogen', 'The Trollwood'], ravine: ['Isklyftan', 'The Ice Ravine'] } as const;
