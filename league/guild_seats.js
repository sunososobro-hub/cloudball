/* Guild roster size (#1046, owner 2026-11-29 「就改26人統一」): every guild, fan guild and 系統工會 alike, has GUILD_SEATS member seats,
 * split like a real 26-man roster: 13 fielders (9 starters + 4 bench) and 13 pitchers (5 starters, 7 middle relievers, 1 closer).
 * Pure constants: functions/lib/guild.js (seat checks, autofill), ui/guild.js (texts) and league/tools/guild_night.mjs (系統工會 seats) read them. */
export const STARTER_SEATS = 9;                 /* the nine lineup spots (FIELD_POSITIONS + DH) */
export const BENCH_SEATS = 4;
export const FIELDER_SEATS = STARTER_SEATS + BENCH_SEATS;
export const SP_SEATS = 5;                      /* the rotation (the engine's ROTATION_SIZE, functions/lib/guild.js ROTATION_SLOTS) */
export const RELIEF_SEATS = 7;                  /* middle relief: roles MR and RP */
export const CLOSER_SEATS = 1;                  /* role CL */
export const PITCHER_SEATS = SP_SEATS + RELIEF_SEATS + CLOSER_SEATS;
export const GUILD_SEATS = FIELDER_SEATS + PITCHER_SEATS;
/* pitcher role -> seat group, in the order autofill fills them */
export const PITCHER_GROUPS = [{ roles: ['SP'], seats: SP_SEATS }, { roles: ['MR', 'RP'], seats: RELIEF_SEATS }, { roles: ['CL'], seats: CLOSER_SEATS }];
