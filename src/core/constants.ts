/** Model domain: the whole Mediterranean and Black Sea, as packed in data/fields. */
export const DOMAIN = { lon0: -6, lon1: 42, lat0: 30, lat1: 47 } as const;

/** Mean Earth radius used for converting metres to degrees (m). */
export const R_EARTH = 6_371_000;

export const DEG = 180 / Math.PI;

/** Day 0 of every day index in the app: 1993-01-01, the first day of ARCO-OCEAN. */
export const EPOCH_MS = Date.UTC(1993, 0, 1);

/** Integration step (s). The tests and the reference model use the same value. */
export const STEP_SECONDS = 3600;

/** Bisection steps used to place a bottle on the coast once a step crosses it. */
export const BEACH_BISECTIONS = 12;
