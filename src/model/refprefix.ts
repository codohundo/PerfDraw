/**
 * Reference designators (Story 5.4): the short per-instance name like U0,
 * R1, C2 that labels a component on the design.
 *
 * The prefix comes from, in order of preference:
 *  1. an explicit `refPrefix` override in the component library entry;
 *  2. a keyword in the component's name (the usual schematic symbol
 *     letters — U for ICs, R resistors, C capacitors, …);
 *  3. a keyword in any of its category path segments;
 *  4. "X" (the EDA convention for unassigned) as a last resort.
 *
 * The instance number increments per prefix within a design, starting at 0:
 * the first IC is U0, the next U1, and so on.
 */

/** [pattern, prefix] rules matched against the lowercased component name. */
const NAME_RULES: Array<[RegExp, string]> = [
  [/\bres\b|resistor/i, 'R'], // word-bounded: "reset" is a switch, not R
  [/\bcap\b|capacitor|condenser/i, 'C'],
  [/\bind\b|inductor|choke/i, 'L'],
  [/\bled\b|lamp/i, 'LED'],
  [/zener/i, 'D'],
  [/\bdiode\b|rectifier/i, 'D'],
  [/transistor|\bfet\b|mosfet|\bbjt\b/i, 'Q'],
  [/crystal|xtal|resonator|oscillator/i, 'Y'],
  [/switch|\bsw\b|button|tact|reset|key/i, 'SW'],
  [/relay/i, 'K'],
  [/transformer|\bxfo\b/i, 'T'],
  [/fuse/i, 'F'],
  [/connector|header|socket|edge card/i, 'J'],
  [/potentiometer|\bpot\b|trimmer/i, 'RV'],
  [/buzzer|speaker|sounder/i, 'BZ'],
  [/battery|cell/i, 'BT'],
  [/test ?point|\btp\b/i, 'TP'],
]

/** Keyword → prefix matched against lowercased category path segments. */
const CATEGORY_RULES: Array<[RegExp, string]> = [
  [/\bics?\b|integrated|dip|soic|qfp|sop/i, 'U'],
  [/resistor/i, 'R'],
  [/capacitor|condenser/i, 'C'],
  [/inductor|choke/i, 'L'],
  [/diode|rectifier/i, 'D'],
  [/led|lamp/i, 'LED'],
  [/transistor|\bfet\b/i, 'Q'],
  [/crystal|oscillator/i, 'Y'],
  [/switch|button/i, 'SW'],
  [/relay/i, 'K'],
  [/transformer/i, 'T'],
  [/fuse/i, 'F'],
  [/connector|header|socket/i, 'J'],
  [/potentiometer|trimmer/i, 'RV'],
]

export interface RefPrefixSource {
  name: string
  category: string[]
  /** Explicit library override, when the part sets one. */
  refPrefix?: string
}

/** The schematic symbol prefix for a library component. */
export function defaultRefPrefix(comp: RefPrefixSource): string {
  const override = comp.refPrefix?.trim().toUpperCase()
  if (override) return override
  for (const [pattern, prefix] of NAME_RULES) {
    if (pattern.test(comp.name)) return prefix
  }
  for (const segment of comp.category) {
    for (const [pattern, prefix] of CATEGORY_RULES) {
      if (pattern.test(segment)) return prefix
    }
  }
  return 'X'
}

/**
 * The next free reference for a prefix: the highest existing number plus
 * one, starting at 0 (U0, U1, …). Existing refs not matching the prefix are
 * ignored.
 */
export function nextRef(existing: Iterable<string>, prefix: string): string {
  let max = -1
  const re = new RegExp(`^${prefix}(\\d+)$`)
  for (const ref of existing) {
    const m = re.exec(ref)
    if (m) max = Math.max(max, Number(m[1]))
  }
  return `${prefix}${max + 1}`
}