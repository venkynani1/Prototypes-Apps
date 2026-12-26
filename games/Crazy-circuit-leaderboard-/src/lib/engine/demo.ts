/**
 * Deterministic demo data: 20 teams, two completed qualifying rounds,
 * 5 finalists and final-round scores with a clear champion. Used by the
 * in-app "Create demo" button and by scripts/seed-demo.ts.
 */
export const DEMO_TEAMS: Array<{ name: string; r1: number; r2: number }> = [
  { name: "Team Voltage", r1: 82, r2: 91 },
  { name: "Circuit Breakers", r1: 95, r2: 78 },
  { name: "Neon Ninjas", r1: 74, r2: 96 },
  { name: "Quantum Sparks", r1: 88, r2: 84 },
  { name: "Byte Brigade", r1: 69, r2: 88 },
  { name: "Signal Surge", r1: 90, r2: 72 },
  { name: "Ohm Raiders", r1: 77, r2: 80 },
  { name: "Pixel Pilots", r1: 81, r2: 75 },
  { name: "Logic Lords", r1: 65, r2: 86 },
  { name: "Static Shockers", r1: 72, r2: 70 },
  { name: "Turbo Transistors", r1: 85, r2: 68 },
  { name: "Capacitor Crew", r1: 60, r2: 82 },
  { name: "Diode Dynamos", r1: 79, r2: 66 },
  { name: "Wired Wizards", r1: 70, r2: 74 },
  { name: "Resistor Rebels", r1: 58, r2: 79 },
  { name: "Fusion Force", r1: 76, r2: 62 },
  { name: "Amp Avengers", r1: 63, r2: 71 },
  { name: "Spark Syndicate", r1: 67, r2: 64 },
  { name: "Grid Guardians", r1: 55, r2: 69 },
  { name: "Volt Vikings", r1: 61, r2: 60 },
];

export const DEMO_FINALIST_COUNT = 5;

/** Final-round scores for the five demo finalists, keyed by team name. */
export const DEMO_FINAL_SCORES: Record<string, number> = {
  "Team Voltage": 97,
  "Circuit Breakers": 84,
  "Quantum Sparks": 72,
  "Neon Ninjas": 78,
  "Signal Surge": 91,
};
