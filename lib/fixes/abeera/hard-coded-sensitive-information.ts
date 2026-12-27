import { hasTypes } from "@/lib/detector/ast";
import type { Fixer } from "@/lib/detector/types";
import type { HardCodedSecret } from "@/lib/rules/abeera/hard-coded-sensitive-information";

/** Reads the value from an environment variable. */
export const fixHardCodedSensitiveInformation: Fixer<HardCodedSecret> = ({ value, variable, inJsx }, { ast, code, isReact }) => {
  const isVite = /\bimport\.meta\.env\b/.test(code);
  const name = isVite ? `VITE_${variable}` : variable;
  const read = `${isVite ? "import.meta.env" : "process.env"}.${name}${hasTypes(ast) ? "!" : ""}`;
  return {
    label: `Move to ${name}`,
    edits: [{ from: value.start!, to: value.end!, insert: inJsx ? `{${read}}` : read }],
    caution: `Add ${name} to your .env file, keep that file out of Git, and replace the old value: it has been in the code.${
      isReact ? " Code that runs in the browser can't keep a secret, so use it on the server." : ""
    }`,
  };
};
