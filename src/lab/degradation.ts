// First-order degradation network. Amounts in any consistent unit of moles.

import type { Reaction, StressAgent } from "./types.ts";
import { R_KJ, T0_K } from "../engine/tunables.ts";

export function rateAt(r: Reaction, tempC: number): number {
  return r.kRefPerH * Math.exp((-r.eaKJ / R_KJ) * (1 / (tempC + T0_K) - 1 / (r.tRefC + T0_K)));
}

/** Most steps the stepped solution takes. */
const MAX_STEPS = 20000;
/**
 * How closely the stepped amounts must match the exact ones to be kept, as a fraction of the
 * largest amount.
 */
const AGREEMENT = 1e-6;

interface Network {
  ids: string[];
  idx: Map<string, number>;
  active: Array<{ r: Reaction; k: number }>;
}

/** Evolve molar amounts for `hours` at `tempC` under one stress agent. */
export function degrade(amounts: ReadonlyMap<string, number>, reactions: readonly Reaction[], agent: StressAgent, hours: number, tempC: number): Map<string, number> {
  // Thermal reactions are applied only to a heat stress. Their rate constants were measured
  // well above room temperature, and carrying them down to storage conditions would be an
  // extrapolation the data does not support.
  const active = reactions.filter((r) => r.agent === agent).map((r) => ({ r, k: rateAt(r, tempC) }));
  const state = new Map(amounts);
  if (hours <= 0 || active.length === 0) return state;
  const ids = [...new Set([...state.keys(), ...active.flatMap((a) => [a.r.from, ...(a.r.to ? [a.r.to] : []), ...(a.r.coProduct ? [a.r.coProduct] : [])])])];
  const net: Network = { ids, idx: new Map(ids.map((id, i) => [id, i])), active };
  const y0 = ids.map((id) => state.get(id) ?? 0);
  const kMax = Math.max(...active.map((a) => a.k));
  const steps = Math.min(MAX_STEPS, Math.max(50, Math.ceil(kMax * hours * 20)));
  // The stepped solution has a ceiling on its number of steps. Fourth-order Runge-Kutta is stable
  // only while the fastest loss, times the step, stays under about 2.79; a stress so long or so hot
  // that it does not makes the stepped solution diverge, and the network is then solved exactly
  // instead. Below that the stepped solution is kept as it always was, so a notebook made with it
  // recomputes to the same numbers.
  const loss = new Map<string, number>();
  for (const { r, k } of active) loss.set(r.from, (loss.get(r.from) ?? 0) + k);
  const stable = (Math.max(...loss.values()) * hours) / steps <= 2.7;
  let y: number[];
  if (!stable) y = exact(net, y0, hours);
  else {
    y = stepped(net, y0, hours, steps);
    // Each loss being inside the limit does not make the stepped solution right. Two reactions that
    // run both ways are faster together than either is alone, and can outrun the step: the amounts
    // then grow without bound, and may stay finite. And where the step is too coarse for a chain of
    // reactions, an intermediate is driven below zero and clipped, which makes material. Both can
    // happen only at the ceiling on steps, so there the stepped amounts are held against the exact
    // ones and kept only where the two agree.
    if (steps === MAX_STEPS) {
      const ref = exact(net, y0, hours);
      const scale = Math.max(...y0, ...ref);
      if (!y.every((v, i) => Math.abs(v - ref[i]!) <= AGREEMENT * scale)) y = ref;
    } else if (!y.every(Number.isFinite)) y = exact(net, y0, hours);
  }
  return new Map(ids.map((id, i) => [id, y[i]!]));
}

/** Fourth-order Runge-Kutta in a fixed number of steps. */
function stepped({ idx, active }: Network, y0: number[], hours: number, steps: number): number[] {
  const dt = hours / steps;
  let y = y0;
  const f = (v: number[]): number[] => {
    const d = v.map(() => 0);
    for (const { r, k } of active) {
      const i = idx.get(r.from)!;
      const flux = k * v[i]!;
      d[i]! -= flux;
      if (r.to) d[idx.get(r.to)!]! += flux * r.yield;
      if (r.coProduct) d[idx.get(r.coProduct)!]! += flux * r.yield;
    }
    return d;
  };
  for (let s = 0; s < steps; s++) {
    const k1 = f(y);
    const k2 = f(y.map((v, i) => v + (dt / 2) * k1[i]!));
    const k3 = f(y.map((v, i) => v + (dt / 2) * k2[i]!));
    const k4 = f(y.map((v, i) => v + dt * k3[i]!));
    y = y.map((v, i) => Math.max(0, v + (dt / 6) * (k1[i]! + 2 * k2[i]! + 2 * k3[i]! + k4[i]!)));
  }
  return y;
}

/**
 * The same network solved as y(t) = exp(A t) y(0), which no stress can make unstable.
 * The matrix exponential is taken by scaling and squaring: a Taylor series for a step short
 * enough to converge at once, then squared back up to the full time. Exported for the tests,
 * which hold it against the stepped solution and against closed forms.
 */
export function exact({ ids, idx, active }: Network, y0: readonly number[], hours: number): number[] {
  const n = ids.length;
  const zero = (): number[][] => ids.map(() => ids.map(() => 0));
  const mul = (p: number[][], q: number[][]): number[][] => {
    const out = zero();
    for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) if (p[i]![k] !== 0) for (let j = 0; j < n; j++) out[i]![j]! += p[i]![k]! * q[k]![j]!;
    return out;
  };
  // dy/dt = A y: each reaction takes from its reactant and gives to its products.
  const a = zero();
  for (const { r, k } of active) {
    const i = idx.get(r.from)!;
    a[i]![i]! -= k;
    if (r.to) a[idx.get(r.to)!]![i]! += k * r.yield;
    if (r.coProduct) a[idx.get(r.coProduct)!]![i]! += k * r.yield;
  }
  let norm = 0;
  for (let j = 0; j < n; j++) norm = Math.max(norm, a.reduce((s, row) => s + Math.abs(row[j]!), 0) * hours);
  const halvings = Math.max(0, Math.ceil(Math.log2(norm / 0.5)));
  const scale = hours / 2 ** halvings;
  const b = a.map((row) => row.map((v) => v * scale));
  // exp(B) = I + B + B^2/2! + ... With the norm of B at most one half, 18 terms reach machine precision.
  let e = zero();
  for (let i = 0; i < n; i++) e[i]![i] = 1;
  let term = e.map((row) => [...row]);
  for (let m = 1; m <= 18; m++) {
    term = mul(term, b).map((row) => row.map((v) => v / m));
    e = e.map((row, i) => row.map((v, j) => v + term[i]![j]!));
  }
  for (let s = 0; s < halvings; s++) e = mul(e, e);
  // Amounts cannot be negative; rounding can leave one a hair below zero.
  return e.map((row) => Math.max(0, row.reduce((s, v, j) => s + v * y0[j]!, 0)));
}

/** The reaction network of one stress, in the form `exact` takes. For the tests. */
export function networkOf(ids: readonly string[], reactions: readonly Reaction[], agent: StressAgent, tempC: number): Network {
  return { ids: [...ids], idx: new Map(ids.map((id, i) => [id, i])), active: reactions.filter((r) => r.agent === agent).map((r) => ({ r, k: rateAt(r, tempC) })) };
}
