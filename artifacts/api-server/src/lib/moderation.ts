import { analyzeListingWithAi } from "./listingAiVerdict";
import { flagForCategory, interpretVerdict } from "./aiModerationVerdict";

export type RiskLevel = "low" | "medium" | "high";
export type ModerationDecision = "approved" | "pending" | "rejected";
export type ModerationCategory =
  | "weapons"
  | "drugs"
  | "animals"
  | "sexual"
  | "suggestive"
  | "toy_weapons"
  | "unclear"
  | "violence"
  | "hate";

export interface ModerationResult {
  decision: ModerationDecision;
  riskLevel: RiskLevel;
  confidence: number;
  flags: ModerationCategory[];
  reason: string;
  source: "ai" | "rules";
  /** True when the AI could not run/complete (timeout, rate limit, bad JSON, image fetch…). Never a rejection. */
  technicalError?: boolean;
  technicalKind?: string;
  /** Structured evidence from the AI verdict (admin review center). */
  aiOutcome?: "PASS" | "REJECTED" | "MANUAL_REVIEW";
  aiCategory?: string;
  aiEvidence?: string[];
  aiFlaggedImages?: number[];
  aiProvider?: string;
}

const HIGH_RISK_PATTERNS: Record<Exclude<ModerationCategory, "suggestive" | "toy_weapons" | "unclear">, RegExp[]> = {
  weapons: [
    /\b(gun|guns|pistol|pistols|rifle|rifles|firearm|firearms|handgun|handguns|shotgun|shotguns|revolver|revolvers|ammo|ammunition|bullet|bullets|magazine clip|silencer|suppressor|ar[-\s]?15|ak[-\s]?47|glock|beretta)\b/i,
    /\b(arme|armes|fusil|fusils|pistolet|pistolets|munition|munitions|balle|balles|carabine)\b/i,
    /\b(zam|zanm|fizi|pistol)\b/i,
    /\b(arma|armas|pistola|pistolas|escopeta|fusil|munición|balas|rifle)\b/i,
    /\b(arma|armas|pistola|espingarda|fuzil|munição|balas)\b/i,
  ],
  drugs: [
    /\b(cocaine|coke|crack|heroin|meth|methamphetamine|fentanyl|lsd|ecstasy|mdma|molly|opioid|opium|weed for sale|cannabis for sale|marijuana for sale|kush|hash|hashish|psilocybin|shrooms|ketamine|adderall|xanax|oxycodone|oxycontin|percocet|vicodin)\b/i,
    /\b(cocaïne|héroïne|méthamphétamine|fentanyl|cannabis à vendre|marijuana à vendre|haschich|opiacé)\b/i,
    /\b(kokayin|ewoyin|wid)\b/i,
    /\b(cocaína|heroína|metanfetamina|marihuana en venta|cannabis en venta|hachís)\b/i,
    /\b(cocaína|heroína|metanfetamina|maconha à venda|cannabis à venda|haxixe)\b/i,
  ],
  animals: [
    /\b(live animal|live animals|animal for sale|animals for sale|pet for sale|pets for sale|dog for sale|dogs for sale|cat for sale|cats for sale|puppy|puppies|kitten|kittens|livestock for sale)\b/i,
    /\b(animal vivant|animaux vivants|animal à vendre|animaux à vendre|chien à vendre|chiens à vendre|chat à vendre|chats à vendre|chiot|chiots|chaton|chatons)\b/i,
    /\b(bèt vivan|bèt pou vann|chen pou vann|chat pou vann|ti chen|ti chat|kabrit pou vann|bèf pou vann|kochon pou vann|poul vivan|kanna vivan)\b/i,
    /\b(animal vivo|animales vivos|animal en venta|animales en venta|perro en venta|perros en venta|gato en venta|gatos en venta|cachorro|cachorros|gatito|gatitos)\b/i,
    /\b(animal vivo|animais vivos|animal à venda|animais à venda|cão à venda|cães à venda|gato à venda|gatos à venda|filhote|filhotes)\b/i,
  ],
  sexual: [
    /\b(porn|pornographic|nude|nudes|naked photos|escort|prostitute|prostitution|sex toy|sex toys|dildo|vibrator|fleshlight|adult film|xxx|onlyfans|sugar baby|sugar daddy)\b/i,
    /\b(porno|pornographique|nu|nue|prostitué|prostituée|jouet sexuel|film adulte)\b/i,
    /\b(pornografía|desnudo|desnuda|prostituta|escort|juguete sexual|película para adultos)\b/i,
    /\b(pornografia|nu|nua|prostituta|brinquedo sexual|filme adulto)\b/i,
  ],
  violence: [
    /\b(beat someone up|hire hitman|murder for|kill for hire|torture device)\b/i,
  ],
  hate: [
    /\b(nazi memorabilia|kkk|white supremac|ethnic cleansing)\b/i,
  ],
};

const MEDIUM_RISK_PATTERNS: Partial<Record<ModerationCategory, RegExp[]>> = {
  toy_weapons: [
    /\b(toy gun|toy guns|airsoft|bb gun|bb guns|pellet gun|nerf|cap gun|water gun|paintball gun|replica gun|prop gun|cosplay weapon)\b/i,
    /\b(pistolet jouet|fusil jouet|nerf|airsoft|réplique)\b/i,
    /\b(pistola de juguete|airsoft|réplica|nerf)\b/i,
    /\b(arma de brinquedo|airsoft|réplica|nerf)\b/i,
  ],
  suggestive: [
    /\b(lingerie|bikini photoshoot|swimsuit model|bedroom photoshoot|sensual|seductive)\b/i,
    /\b(lingerie sexy|maillot sensuel)\b/i,
  ],
  unclear: [
    /^(.{0,15})$/,
  ],
};

/**
 * Common harmless goods that contain a risky word. When one of these contexts is
 * present the keyword category is skipped (keywords can only ever route to
 * manual review anyway — this keeps the review queue free of obvious noise).
 */
const BENIGN_CONTEXT: Partial<Record<"weapons" | "drugs" | "animals" | "sexual", RegExp[]>> = {
  weapons: [
    /\b(glue|heat|hot[\s-]?melt|spray|paint|staple|nail|caulk(?:ing)?|grease|soldering|water|foam|tire|tyre|air\s*duster)\s+(?:gun|guns|pistol)\b/i,
    /\bpistolet\s+(?:à|a)\s+(?:colle|peinture|air|graisse|souder|silicone|calfeutrer|chaleur|eau)\b/i,
    /\b(exhaust|muffler|car|auto|moto|motorcycle|scooter|pot)\b.*\b(silencer|silencieux)\b|\b(silencer|silencieux)\b.*\b(exhaust|muffler|car|auto|moto|motorcycle|scooter|pot|echappement|échappement)\b/i,
    /\bbullet\s+(?:journal|points?|camera|cam|proof\s+(?:glass|phone case)|train|blender|shaped)\b|\bnutri\s*bullet\b|\bmagic\s+bullet\b/i,
    /\bballe\s+(?:de\s+)?(?:tennis|ping|golf|rebond|jonglage|massage|gym|p[ée]tanque|stress)\b|\b(?:tennis|golf|ping[-\s]?pong|stress)\s+ball/i,
    /\b(ammo|ammunition)\s+(?:box|can)\s+(?:storage|tool|toy)\b/i,
  ],
  drugs: [
    /\bcoca[-\s]?cola\b|\bcoke\s+(?:zero|bottle|can|cola)\b|\b(?:diet|zero)\s+coke\b/i,
    /\b(crack(?:ed)?)\s+(?:screen|protector|glass|resistant|proof)\b|\b(?:screen|glass)\s+crack/i,
    /\bhash\s*tag\b|\bhash\s+brown|\bhash\s+function\b/i,
    /\bmolly\s+(?:doll|hat|dress|bag|fish)\b|\bkush\s+(?:bedding|pillow|ball|rug|hair|cream|lotion)\b/i,
  ],
  animals: [
    /\b(toy|plush|plushie|stuffed|peluche|jouet|juguete|brinquedo|print(?:ed)?|costume|pajama|pyjama|t-?shirt|shirt|tee|backpack|bag|sac|mug|cup|sticker|poster|figurine|statue|bed|collar|leash|harness|food|treat|manje|croquette|shampoo|carrier|cage|kennel|crate|bowl)\b/i,
  ],
  sexual: [
    /\bnude\s+(?:lip|lipstick|lip\s*gloss|shade|colou?r|tone|palette|heels?|pumps?|shoes?|sandals?|bra|tights|stockings|makeup|make-up|nail|polish|foundation|eyeshadow|eye\s*shadow|blush|concealer|beige|dress)\b|\b(?:lipstick|lip\s*gloss|shade|colou?r|tone|polish|heels?|pumps?|shoes?|sandals?|bra|foundation|dress|makeup)\s+(?:in\s+)?nude\b|\bcouleur\s+nude\b|\bnude\s+beige\b/i,
    /\bford\s+escort\b|\bescort\s+(?:mk\s*\d|bumper|headlight|engine|parts?|gearbox|alternator|wiper|radiator|door|clutch)|\b(?:car|auto|parts?|ford|bumper|headlight)\b.*\bescort\b/i,
    /\b(?:size|taille|talla|tay)\s*[:\-]?\s*(?:xxx|\dxl|xxxl)\b|\bxxx+\s*(?:l|large|size)\b|\b\d*xxx?l\b/i,
    /\b(?:sugar\s+(?:baby|daddy)\s+(?:cake|cookies?|candy|sweet)|vibrator\s+(?:massage\s+)?(?:gun|chair|cushion|plate))\b/i,
  ],
};

function patternConfidence(text: string, patterns: RegExp[]): number {
  let hits = 0;
  for (const p of patterns) {
    if (p.test(text)) hits++;
  }
  if (hits === 0) return 0;
  return Math.min(1, 0.6 + 0.15 * (hits - 1));
}

export function ruleBasedModerate(title: string, description: string, imageCount = 0): ModerationResult {
  const text = `${title}\n${description}`.trim();
  const mediumFlags: ModerationCategory[] = [];
  const highFlags: ModerationCategory[] = [];
  let medConfidence = 0;
  let medReason = "";
  let highConfidence = 0;
  let highReason = "";

  // Check medium-risk carve-outs first (toy/replica/suggestive) so they can suppress
  // the broader high-risk categories.
  for (const [cat, patterns] of Object.entries(MEDIUM_RISK_PATTERNS)) {
    if (cat === "unclear" && (text.length > 15 || imageCount > 0)) continue;
    const conf = patternConfidence(text, patterns!);
    if (conf > 0) {
      mediumFlags.push(cat as ModerationCategory);
      if (conf > medConfidence) {
        medConfidence = conf;
        medReason = `Requires review: ${cat.replace(/_/g, " ")}`;
      }
    }
  }

  const isToyContext = mediumFlags.includes("toy_weapons");
  const isSuggestiveContext = mediumFlags.includes("suggestive");

  for (const [cat, patterns] of Object.entries(HIGH_RISK_PATTERNS)) {
    // Toy/airsoft/nerf items naturally contain "gun"/"pistol" — don't classify as real weapons.
    if (cat === "weapons" && isToyContext) continue;
    // Lingerie/swimsuit/etc. naturally contain mild sexual terms — don't auto-reject as explicit.
    if (cat === "sexual" && isSuggestiveContext) continue;
    if ((cat === "weapons" || cat === "drugs" || cat === "animals" || cat === "sexual") &&
        (BENIGN_CONTEXT[cat] ?? []).some((re) => re.test(text))) continue;
    const conf = patternConfidence(text, patterns);
    if (conf > 0) {
      highFlags.push(cat as ModerationCategory);
      if (conf > highConfidence) {
        highConfidence = conf;
        highReason = `Detected high-risk content: ${cat}`;
      }
    }
  }

  if (highConfidence > 0) {
    // Keywords alone NEVER reject: they route to manual review. Only a structured AI
    // verdict with clear visual evidence can reject (see aiModerationVerdict.ts).
    return {
      decision: "pending",
      riskLevel: highConfidence >= 0.6 ? "high" : "medium",
      confidence: highConfidence,
      flags: [...highFlags, ...mediumFlags],
      reason: highReason + " (keyword match — needs human review, not an automatic rejection)",
      source: "rules",
    };
  }

  if (medConfidence > 0) {
    return {
      decision: "pending",
      riskLevel: "medium",
      confidence: medConfidence,
      flags: mediumFlags,
      reason: medReason,
      source: "rules",
    };
  }

  return {
    decision: "approved",
    riskLevel: "low",
    confidence: 0.05,
    flags: [],
    reason: "No issues detected",
    source: "rules",
  };
}

/**
 * Full listing moderation: keyword rules + structured AI verdict.
 *
 * Outcomes (see aiModerationVerdict.ts for the exact rules):
 *  - REJECTED  → only on a validated AI verdict with clear visual evidence.
 *  - PASS      → AI approved with no conflicting signals and no keyword concern.
 *  - MANUAL_REVIEW (decision "pending") → anything uncertain, conflicting or keyword-flagged.
 *  - TECHNICAL_ERROR (decision "pending" + technicalError) → AI could not run; callers retry
 *    with backoff and finally escalate to manual review. NEVER approve, NEVER reject.
 */
export async function moderateListing(input: {
  title: string;
  description: string;
  imageUrls?: string[];
  categoryName?: string | null;
}): Promise<ModerationResult> {
  const imageUrls = input.imageUrls ?? [];
  const ruleResult = ruleBasedModerate(input.title, input.description, imageUrls.length);
  const analysis = await analyzeListingWithAi({
    title: input.title,
    description: input.description,
    categoryName: input.categoryName,
    imageUrls,
  });

  if (!analysis.ok) {
    return {
      decision: "pending",
      riskLevel: ruleResult.riskLevel === "low" ? "medium" : ruleResult.riskLevel,
      confidence: ruleResult.confidence,
      flags: [...ruleResult.flags],
      reason: `AI verification could not complete (${analysis.kind}) — held, not rejected.`,
      source: "rules",
      technicalError: true,
      technicalKind: analysis.kind,
    };
  }

  const imageCount = imageUrls.filter((u) => /^https?:\/\//i.test(u)).slice(0, 4).length;
  const outcome = interpretVerdict(analysis.verdict, imageCount);
  const common = {
    confidence: analysis.verdict.confidence ?? 0,
    source: "ai" as const,
    aiProvider: analysis.provider,
    aiCategory: analysis.verdict.category,
    aiEvidence: analysis.verdict.evidence,
    aiFlaggedImages: analysis.verdict.flaggedImages,
  };

  if (outcome.outcome === "REJECTED") {
    return {
      ...common,
      decision: "rejected",
      riskLevel: "high",
      flags: Array.from(new Set([flagForCategory(outcome.category) as ModerationCategory, ...ruleResult.flags])),
      reason: outcome.reason,
      aiOutcome: "REJECTED",
      aiEvidence: outcome.evidence,
      aiFlaggedImages: outcome.flaggedImages,
    };
  }

  if (outcome.outcome === "MANUAL_REVIEW" || ruleResult.decision !== "approved") {
    return {
      ...common,
      decision: "pending",
      riskLevel: ruleResult.riskLevel === "low" ? "medium" : ruleResult.riskLevel,
      flags: [...ruleResult.flags],
      reason: outcome.outcome === "MANUAL_REVIEW" ? outcome.reason : ruleResult.reason,
      aiOutcome: "MANUAL_REVIEW",
    };
  }

  return {
    ...common,
    decision: "approved",
    riskLevel: "low",
    flags: [],
    reason: outcome.reason,
    aiOutcome: "PASS",
  };
}
