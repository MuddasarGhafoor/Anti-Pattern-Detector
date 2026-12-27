import type { Rule } from "@/lib/detector/types";
import { asyncFunctionNoAwait } from "@/lib/rules/muddasar/async-function-no-await";
import { asyncFunctionAwaitedReturn } from "@/lib/rules/muddasar/async-function-awaited-return";
import { loopOverArrayWithAwait } from "@/lib/rules/muddasar/loop-over-array-with-await";
import { promiseResolveThen } from "@/lib/rules/muddasar/promise-resolve-then";
import { executorOneArgUsed } from "@/lib/rules/muddasar/executor-one-arg-used";
import { controlledComponent } from "@/lib/rules/nafeesa/controlled-component";
import { stateNotAffectingUi } from "@/lib/rules/nafeesa/state-not-affecting-ui";
import { proplessChildComponent } from "@/lib/rules/nafeesa/propless-child-component";
import { childWithObjectOrArrayProp } from "@/lib/rules/nafeesa/child-with-object-or-array-prop";
import { childWithFunctionProp } from "@/lib/rules/nafeesa/child-with-function-prop";
import { hardCodedSensitiveInformation } from "@/lib/rules/abeera/hard-coded-sensitive-information";
import { insecureDomManipulation } from "@/lib/rules/abeera/insecure-dom-manipulation";
import { unverifiedCrossOriginCommunication } from "@/lib/rules/abeera/unverified-cross-origin-communication";
import { unprotectedCookies } from "@/lib/rules/abeera/unprotected-cookies";
import { loggingSensitiveInformation } from "@/lib/rules/abeera/logging-sensitive-information";
import { reactionReturnsPromise } from "@/lib/rules/daniyal/reaction-returns-promise";
import { customPromisification } from "@/lib/rules/daniyal/custom-promisification";
import { explicitPromiseConstructor } from "@/lib/rules/daniyal/explicit-promise-constructor";
import { jsonInjection } from "@/lib/rules/daniyal/json-injection";
import { weakCryptography } from "@/lib/rules/daniyal/weak-cryptography";

/** All rules, in the order of the course list. Each folder belongs to one member. */
export const rules: Rule[] = [
  // Muddasar
  asyncFunctionNoAwait,
  asyncFunctionAwaitedReturn,
  loopOverArrayWithAwait,
  promiseResolveThen,
  executorOneArgUsed,
  // Nafeesa
  controlledComponent,
  stateNotAffectingUi,
  proplessChildComponent,
  childWithObjectOrArrayProp,
  childWithFunctionProp,
  // Abeera
  hardCodedSensitiveInformation,
  insecureDomManipulation,
  unverifiedCrossOriginCommunication,
  unprotectedCookies,
  loggingSensitiveInformation,
  // Daniyal
  reactionReturnsPromise,
  customPromisification,
  explicitPromiseConstructor,
  jsonInjection,
  weakCryptography,
];
