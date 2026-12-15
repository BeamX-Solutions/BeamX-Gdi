# 0020. Tool chaining: rationale

## Context

BeamX has three tools: Stellar checks an idea, Beacon checks a running business and advises, and Luna builds a marketing plan. A client who finishes one tool is the best candidate for the next, but today nothing points them there, and Luna asks about 50 questions from scratch. The business profile (spec 0012) carries a handful of basic facts, like the name and industry, between tools. It cannot carry what Stellar learned about the idea, or what Beacon found weak, because those questions do not match Luna's one to one.

## Options considered

### Option 1: Next step card plus model read carry over

A card under the report suggests Luna, and the helper model reads the earlier run to propose Luna answers on the existing prefill card.

**Pros**: works even where questions do not match; reuses the prefill pipeline and the approval card.
**Cons**: one extra model call per chained start; inferred answers can be wrong.

### Option 2: Hand written question mappings

Pure functions map a source question's answer to a target question.

**Pros**: exact and free to run.
**Cons**: covers only a few Beacon questions and almost nothing from Stellar, whose questions are scored categories about an idea.

### Option 3: Named journeys

Packages such as "Launch: Stellar then Luna" with progress across tools and a bundle price.

**Pros**: a clear product story.
**Cons**: a new concept, new billing rules and more UI, before we know clients want it.

## Rationale

Option 1 gets the real value (fewer questions for the most expensive tool) with the least new machinery: the card, the approval and the confirmation all exist, and the model fills the gap that mappings cannot. Confirmation before saving and the rule that the client's own words win keep a wrong inference from reaching a report. Normal pricing keeps billing untouched; journeys can come later if the chains prove popular.
