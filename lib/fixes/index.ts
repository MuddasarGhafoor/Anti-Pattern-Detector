import type { AntiPatternId } from "@/content/anti-patterns";
import type { Fix, Fixer, RuleContext } from "@/lib/detector/types";
import { fixAsyncFunctionNoAwait } from "@/lib/fixes/muddasar/async-function-no-await";
import { fixAsyncFunctionAwaitedReturn } from "@/lib/fixes/muddasar/async-function-awaited-return";
import { fixLoopOverArrayWithAwait } from "@/lib/fixes/muddasar/loop-over-array-with-await";
import { fixPromiseResolveThen } from "@/lib/fixes/muddasar/promise-resolve-then";
import { fixExecutorOneArgUsed } from "@/lib/fixes/muddasar/executor-one-arg-used";
import { fixControlledComponent } from "@/lib/fixes/nafeesa/controlled-component";
import { fixStateNotAffectingUi } from "@/lib/fixes/nafeesa/state-not-affecting-ui";
import { fixProplessChildComponent } from "@/lib/fixes/nafeesa/propless-child-component";
import { fixChildWithObjectOrArrayProp } from "@/lib/fixes/nafeesa/child-with-object-or-array-prop";
import { fixChildWithFunctionProp } from "@/lib/fixes/nafeesa/child-with-function-prop";
import { fixHardCodedSensitiveInformation } from "@/lib/fixes/abeera/hard-coded-sensitive-information";
import { fixInsecureDomManipulation } from "@/lib/fixes/abeera/insecure-dom-manipulation";
import { fixUnverifiedCrossOriginCommunication } from "@/lib/fixes/abeera/unverified-cross-origin-communication";
import { fixUnprotectedCookies } from "@/lib/fixes/abeera/unprotected-cookies";
import { fixLoggingSensitiveInformation } from "@/lib/fixes/abeera/logging-sensitive-information";
import { fixReactionReturnsPromise } from "@/lib/fixes/daniyal/reaction-returns-promise";
import { fixCustomPromisification } from "@/lib/fixes/daniyal/custom-promisification";
import { fixExplicitPromiseConstructor } from "@/lib/fixes/daniyal/explicit-promise-constructor";
import { fixJsonInjection } from "@/lib/fixes/daniyal/json-injection";
import { fixWeakCryptography } from "@/lib/fixes/daniyal/weak-cryptography";

/**
 * The refactoring for each anti-pattern (Assignment 4). TypeScript checks that none is missing:
 * everything the rules in lib/rules find has an automatic fix.
 */
export const fixers: Record<AntiPatternId, Fixer<never>> = {
  // Muddasar
  "async-function-no-await": fixAsyncFunctionNoAwait,
  "async-function-awaited-return": fixAsyncFunctionAwaitedReturn,
  "loop-over-array-with-await": fixLoopOverArrayWithAwait,
  "promise-resolve-then": fixPromiseResolveThen,
  "executor-one-arg-used": fixExecutorOneArgUsed,
  // Nafeesa
  "controlled-component": fixControlledComponent,
  "state-not-affecting-ui": fixStateNotAffectingUi,
  "propless-child-component": fixProplessChildComponent,
  "child-with-object-or-array-prop": fixChildWithObjectOrArrayProp,
  "child-with-function-prop": fixChildWithFunctionProp,
  // Abeera
  "hard-coded-sensitive-information": fixHardCodedSensitiveInformation,
  "insecure-dom-manipulation": fixInsecureDomManipulation,
  "unverified-cross-origin-communication": fixUnverifiedCrossOriginCommunication,
  "unprotected-cookies": fixUnprotectedCookies,
  "logging-sensitive-information": fixLoggingSensitiveInformation,
  // Daniyal
  "reaction-returns-promise": fixReactionReturnsPromise,
  "custom-promisification": fixCustomPromisification,
  "explicit-promise-constructor": fixExplicitPromiseConstructor,
  "json-injection": fixJsonInjection,
  "weak-cryptography": fixWeakCryptography,
};

/** The fix for something a rule found. */
export function fixFor(id: AntiPatternId, target: unknown, context: RuleContext): Fix {
  // Each rule and its fixer share one target type, so the pair always matches.
  return (fixers[id] as Fixer<unknown>)(target, context);
}
