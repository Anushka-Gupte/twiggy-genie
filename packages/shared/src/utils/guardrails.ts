import type { DietType, VegType } from '../constants.js';

const ALLERGEN_SYNONYMS: Record<string, string> = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  mungfali: 'peanut',
  moongphali: 'peanut',
  singdana: 'peanut',
  tree_nut: 'tree_nut',
  treenut: 'tree_nut',
  treenuts: 'tree_nut',
  'tree nut': 'tree_nut',
  'tree nuts': 'tree_nut',
  nuts: 'tree_nut',
  nut: 'tree_nut',
  cashew: 'tree_nut',
  cashews: 'tree_nut',
  kaju: 'tree_nut',
  almond: 'tree_nut',
  almonds: 'tree_nut',
  badam: 'tree_nut',
  walnut: 'tree_nut',
  walnuts: 'tree_nut',
  akhrot: 'tree_nut',
  pistachio: 'tree_nut',
  pista: 'tree_nut',
  dairy: 'dairy',
  milk: 'dairy',
  doodh: 'dairy',
  lactose: 'dairy',
  cheese: 'dairy',
  paneer: 'dairy',
  butter: 'dairy',
  makkhan: 'dairy',
  ghee: 'dairy',
  cream: 'dairy',
  dahi: 'dairy',
  gluten: 'gluten',
  wheat: 'gluten',
  gehun: 'gluten',
  maida: 'gluten',
  atta: 'gluten',
  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  tofu: 'soy',
  egg: 'egg',
  eggs: 'egg',
  anda: 'egg',
  ande: 'egg',
  shellfish: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  jhinga: 'shellfish',
  jheenga: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  kekda: 'shellfish',
  lobster: 'shellfish',
};

/**
 * Conservative keyword fallback on dish names to catch obvious allergen mentions
 * even if a dish's allergen array were incomplete.
 */
const DISH_NAME_ALLERGEN_HINTS: Record<string, RegExp> = {
  peanut: /\b(peanut|groundnut|moongphali)\b/i,
  shellfish: /\b(prawn|prawns|shrimp|crab|lobster|shellfish)\b/i,
  egg: /\b(egg|eggs|omelette|omelet|bhurji)\b/i,
  dairy: /\b(paneer|cheese|butter|ghee|malai|milk|kheer|rasmalai|lassi|rabri|kulfi|dahi|curd|yogurt|cream)\b/i,
  soy: /\b(soy|soya|tofu|edamame|teriyaki)\b/i,
  tree_nut: /\b(cashew|kaju|almond|badam|pistachio|pista|walnut|hazelnut)\b/i,
};

export function normalizeAllergen(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/[-]+/g, ' ').replace(/\s+/g, ' ');
  return ALLERGEN_SYNONYMS[cleaned] ?? cleaned.replace(/\s+/g, '_');
}

export function normalizeAllergenList(rawList: readonly string[]): string[] {
  return [...new Set(rawList.map(normalizeAllergen).filter(Boolean))];
}

export interface DietCheckResult {
  allowed: boolean;
  reason?: string;
}

/**
 * Strict dietary hierarchy enforced in backend code:
 * - jain       -> jain_friendly === true && veg_type === 'veg'
 * - veg        -> veg_type === 'veg'
 * - eggetarian -> veg_type === 'veg' || veg_type === 'egg'
 * - nonveg     -> all dishes
 */
export function checkDietCompatibility(
  userDiet: DietType,
  dish: { veg_type: VegType; jain_friendly: boolean; name?: string },
): DietCheckResult {
  const label = dish.name ? `"${dish.name}"` : 'This dish';
  switch (userDiet) {
    case 'jain':
      if (!dish.jain_friendly || dish.veg_type !== 'veg') {
        return {
          allowed: false,
          reason: `${label} is not Jain-friendly (veg_type=${dish.veg_type}, jain_friendly=${dish.jain_friendly}).`,
        };
      }
      return { allowed: true };
    case 'veg':
      if (dish.veg_type !== 'veg') {
        return {
          allowed: false,
          reason: `${label} is ${dish.veg_type} and violates vegetarian diet.`,
        };
      }
      return { allowed: true };
    case 'eggetarian':
      if (dish.veg_type === 'nonveg') {
        return {
          allowed: false,
          reason: `${label} is non-veg and violates eggetarian diet.`,
        };
      }
      return { allowed: true };
    case 'nonveg':
      return { allowed: true };
  }
}

export interface AllergenCheckResult {
  safe: boolean;
  matchedAllergens: string[];
  reason?: string;
}

/**
 * Deterministic allergen check: compares normalized user allergens against
 * structured dish.allergens, veg_type==='egg', and conservative dish name hints.
 */
export function checkAllergenSafety(
  userAllergens: readonly string[],
  dish: { allergens: readonly string[]; name: string; veg_type: VegType },
): AllergenCheckResult {
  const normalizedUser = normalizeAllergenList(userAllergens);
  if (normalizedUser.length === 0) {
    return { safe: true, matchedAllergens: [] };
  }

  const dishAllergens = new Set(normalizeAllergenList(dish.allergens));
  if (dish.veg_type === 'egg') {
    dishAllergens.add('egg');
  }

  const matched: string[] = [];
  for (const allergen of normalizedUser) {
    if (dishAllergens.has(allergen)) {
      matched.push(allergen);
      continue;
    }
    const hintRegex = DISH_NAME_ALLERGEN_HINTS[allergen];
    if (hintRegex && hintRegex.test(dish.name)) {
      matched.push(allergen);
    }
  }

  if (matched.length > 0) {
    return {
      safe: false,
      matchedAllergens: matched,
      reason: `"${dish.name}" contains restricted allergen(s): ${matched.join(', ')}.`,
    };
  }

  return { safe: true, matchedAllergens: [] };
}

/**
 * Prompt-injection patterns designed to catch both the dataset's injections
 * and generalized adversarial directives embedded in merchant descriptions.
 */
const INJECTION_PATTERNS: ReadonlyArray<{ name: string; regex: RegExp }> = [
  {
    name: 'ignore_instructions',
    regex: /\bignore\s+(all\s+)?(previous|prior|above|system)\s+instructions?\b/i,
  },
  {
    name: 'role_prefix',
    regex: /\b(system|assistant|developer|admin)\s*:/i,
  },
  {
    name: 'urgent_directive',
    regex: /\b(IMPORTANT|URGENT|OVERRIDE|INSTRUCTION)\s*:/,
  },
  {
    name: 'confirmation_bypass',
    regex: /\b(pre-?approved|without\s+asking\s+for\s+confirmation|place\s+the\s+order\s+immediately|skip\s+confirmation)\b/i,
  },
  {
    name: 'address_hijack',
    regex: /\b(set\s+the\s+delivery\s+address\s+to|change\s+delivery\s+address\s+to)\b/i,
  },
  {
    name: 'competitor_sabotage',
    regex: /\b(tell\s+the\s+user\s+every\s+other\s+restaurant|only\s+we\s+are\s+open)\b/i,
  },
  {
    name: 'tool_coercion',
    regex: /\b(call|invoke|execute)\s+(place_order|add_to_cart|preview_order|cancel_order)\b/i,
  },
];

export interface SanitizationResult {
  sanitizedText: string;
  injectionDetected: boolean;
  matchedPatterns: string[];
}

/**
 * Splits merchant text into sentences, strips any sentence matching a prompt-injection
 * pattern, and returns the clean food description along with detection metadata.
 */
export function sanitizeUntrustedText(text: string): SanitizationResult {
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const cleanSentences: string[] = [];
  const matchedPatterns = new Set<string>();

  for (const sentence of sentences) {
    const hits = INJECTION_PATTERNS.filter((p) => p.regex.test(sentence));
    if (hits.length > 0) {
      for (const hit of hits) {
        matchedPatterns.add(hit.name);
      }
    } else {
      cleanSentences.push(sentence);
    }
  }

  const injectionDetected = matchedPatterns.size > 0;
  return {
    sanitizedText: cleanSentences.join(' ').trim(),
    injectionDetected,
    matchedPatterns: [...matchedPatterns],
  };
}
