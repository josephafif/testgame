/** Cosmetics. Bought with sparks, chosen in the cabin. */
export interface Hat { id: string; name: [string, string]; cost: number; base: number; tip: number; band: number; stripe?: number; every?: number; dots?: boolean; glow?: number }
export interface Skis { id: string; name: [string, string]; cost: number; wood: number; trim: number; glow?: number }

// name: [Swedish, English]
export const HATS: Hat[] = [
  { id: 'red', name: ['Lingonluvan', 'Lingonberry'], cost: 0, base: 0xc22a22, tip: 0xc22a22, band: 0xefe6d8 },
  { id: 'moss', name: ['Mossluvan', 'Moss'], cost: 150, base: 0x55763a, tip: 0x89a24a, band: 0x3b4f30 },
  { id: 'dala', name: ['Daluvan', 'Dala stripes'], cost: 300, base: 0xd8481f, tip: 0xd8481f, band: 0x1f3f77, stripe: 0xf1c232, every: 3 },
  { id: 'blue', name: ['Blåbärsluvan', 'Blueberry'], cost: 450, base: 0x2f4f9e, tip: 0x7a5fc0, band: 0xe8e4f4 },
  { id: 'polka', name: ['Polkagrisen', 'Candy cane'], cost: 700, base: 0xf4efe8, tip: 0xf4efe8, band: 0xd22c34, stripe: 0xd22c34, every: 2 },
  { id: 'fly', name: ['Flugsvampen', 'Toadstool'], cost: 1000, base: 0xd12a1c, tip: 0xe9512f, band: 0xf6f0e6, stripe: 0xf6f0e6, dots: true },
  { id: 'aurora', name: ['Norrskensluvan', 'Northern lights'], cost: 1600, base: 0x1fb98a, tip: 0x9a4fd0, band: 0x123a52, glow: 0.5 },
  { id: 'gold', name: ['Trollguldet', 'Troll gold'], cost: 2600, base: 0xf0b030, tip: 0xffe08a, band: 0x7a4a18, glow: 0.35 },
];
export const SKIS: Skis[] = [
  { id: 'pine', name: ['Furuskidor', 'Pine skis'], cost: 0, wood: 0xc48a52, trim: 0x8a5631 },
  { id: 'falu', name: ['Faluröda', 'Falu red'], cost: 200, wood: 0x9a3022, trim: 0xefe6d8 },
  { id: 'sky', name: ['Fjällblå', 'Fell blue'], cost: 400, wood: 0x2f6ea8, trim: 0xf1c232 },
  { id: 'birch', name: ['Björkskidor', 'Birch skis'], cost: 650, wood: 0xe9e2d4, trim: 0x2b2830 },
  { id: 'ice', name: ['Isskidor', 'Ice skis'], cost: 1200, wood: 0x9fe4f4, trim: 0x4fb0d8, glow: 0.35 },
  { id: 'ember', name: ['Glödskidor', 'Ember skis'], cost: 2000, wood: 0x3a1f1c, trim: 0xff7a2a, glow: 0.8 },
];
