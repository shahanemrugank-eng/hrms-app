/**
 * Statutory rules: stored as rows of `statutory_rules` (type + values jsonb), turned into the `Rules` the
 * calculation takes. The seeded values are the spec's, as of November 2026, and are UNVERIFIED until an
 * accountant confirms them in the app (approval is refused while a rule in use is unverified).
 */
import { z } from "zod";

import type { PtSlab, Rules } from "./calc";

const rate = z.coerce.number().min(0).max(1);
const amount = z.coerce.number().min(0);

export const wageRuleValues = z.object({ max_excluded_share: rate });
export const pfRuleValues = z.object({
  employee_rate: rate,
  employer_rate: rate,
  eps_rate: rate,
  ceiling: amount,
  eps_ceiling: amount,
  edli_rate: rate,
  edli_ceiling: amount,
  admin_rate: rate,
  admin_minimum: amount,
});
export const esiRuleValues = z.object({ employee_rate: rate, employer_rate: rate, threshold: amount });
const slab = z.object({ up_to: amount.nullable(), amount, february: amount.optional() });
export const ptRuleValues = z.object({ standard: z.array(slab).min(1), women: z.array(slab).optional() });

export const RULE_SCHEMAS = {
  wage_rule: wageRuleValues,
  pf: pfRuleValues,
  esi: esiRuleValues,
  pt: ptRuleValues,
} as const;
export type RuleType = keyof typeof RULE_SCHEMAS;

const toSlabs = (s: z.infer<typeof slab>[]): PtSlab[] =>
  s.map((x) => ({ upTo: x.up_to, amount: x.amount, ...(x.february !== undefined ? { february: x.february } : {}) }));

export function toRules(values: { wage_rule: unknown; pf: unknown; esi: unknown; pt: unknown | null }): Rules {
  const w = wageRuleValues.parse(values.wage_rule);
  const pf = pfRuleValues.parse(values.pf);
  const esi = esiRuleValues.parse(values.esi);
  const pt = values.pt ? ptRuleValues.parse(values.pt) : null;
  return {
    wage: { maxExcludedShare: String(w.max_excluded_share) },
    pf: {
      employeeRate: String(pf.employee_rate),
      employerRate: String(pf.employer_rate),
      epsRate: String(pf.eps_rate),
      ceiling: String(pf.ceiling),
      epsCeiling: String(pf.eps_ceiling),
      edliRate: String(pf.edli_rate),
      edliCeiling: String(pf.edli_ceiling),
      adminRate: String(pf.admin_rate),
    },
    esi: {
      employeeRate: String(esi.employee_rate),
      employerRate: String(esi.employer_rate),
      threshold: String(esi.threshold),
    },
    pt: pt ? { standard: toSlabs(pt.standard), ...(pt.women ? { women: toSlabs(pt.women) } : {}) } : null,
  };
}

/** The seeded platform defaults (also in the migration). */
export const DEFAULT_RULE_VALUES = {
  wage_rule: { max_excluded_share: 0.5 },
  pf_before: {
    employee_rate: 0.12,
    employer_rate: 0.12,
    eps_rate: 0.0833,
    ceiling: 15000,
    eps_ceiling: 15000,
    edli_rate: 0.005,
    edli_ceiling: 15000,
    admin_rate: 0.005,
    admin_minimum: 500,
  },
  pf: {
    employee_rate: 0.12,
    employer_rate: 0.12,
    eps_rate: 0.0833,
    ceiling: 25000,
    eps_ceiling: 25000,
    edli_rate: 0.005,
    edli_ceiling: 15000,
    admin_rate: 0.005,
    admin_minimum: 500,
  },
  esi: { employee_rate: 0.0075, employer_rate: 0.0325, threshold: 21000 },
  pt_mh: {
    standard: [
      { up_to: 7500, amount: 0 },
      { up_to: 10000, amount: 175 },
      { up_to: null, amount: 200, february: 300 },
    ],
    women: [
      { up_to: 25000, amount: 0 },
      { up_to: null, amount: 200, february: 300 },
    ],
  },
} as const;
