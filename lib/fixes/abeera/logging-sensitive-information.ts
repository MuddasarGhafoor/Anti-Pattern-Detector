import { quoteFor } from "@/lib/detector/imports";
import type { Fixer } from "@/lib/detector/types";
import type { LoggedSecret } from "@/lib/rules/abeera/logging-sensitive-information";

/** Masks the value: the message stays, the secret doesn't. */
export const fixLoggingSensitiveInformation: Fixer<LoggedSecret> = ({ from, to, place, name }, { code }) => {
  const quote = quoteFor(code);
  const mask = place === "template" ? "****" : `${quote}****${quote}`;
  return { label: "Mask the value", edits: [{ from, to, insert: place === "shorthand" ? `${name}: ${mask}` : mask }] };
};
