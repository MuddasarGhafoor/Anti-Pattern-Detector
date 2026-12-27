import * as t from "@babel/types";
import { removeNode } from "@/lib/detector/edits";
import { importAccess, quoteFor } from "@/lib/detector/imports";
import type { Fixer, TextEdit } from "@/lib/detector/types";
import type { WeakCrypto } from "@/lib/rules/daniyal/weak-cryptography";

const hashNote = "Hashes that are already saved won't match the new ones. For passwords, use a slow hash such as scrypt or bcrypt.";

/** Switches to the algorithms the paper recommends: SHA-256, AES-128 and RSA-2048. */
export const fixWeakCryptography: Fixer<WeakCrypto> = ({ what, replace, pkg, checkSizes }, { ast, code }) => {
  if (pkg) {
    // md5(text) → createHash("sha256").update(text).digest("hex")
    const crypto = importAccess(ast, code, ["node:crypto", "crypto"], ["createHash"]);
    const q = quoteFor(code);
    const edits: TextEdit[] = [
      ...crypto.edits,
      removeNode(code, pkg.declaration),
      ...pkg.calls.flatMap((call) => [
        { from: call.start!, to: call.arguments[0].start!, insert: `${crypto.local("createHash")}(${q}sha256${q}).update(` },
        { from: call.arguments[0].end!, to: call.end!, insert: `).digest(${q}hex${q})` },
      ]),
    ];
    return { label: "Use SHA-256", edits, caution: hashNote };
  }

  const edits = replace.map(({ node, text }): TextEdit => {
    // Strings keep their quotes. A constant can be used in several places: the same edit counts once.
    const isString = t.isStringLiteral(node) || t.isTemplateLiteral(node);
    return { from: node.start! + (isString ? 1 : 0), to: node.end! - (isString ? 1 : 0), insert: text, shared: true };
  });
  if (what === "hash") return { label: `Use ${replace[0].text.replace(/^sha-?256$/i, "SHA-256")}`, edits, caution: hashNote };
  if (what === "key") return { label: "Use 2048 bits", edits };
  return {
    label: "Use AES",
    edits,
    caution: `Data encrypted with the old cipher can't be read with the new one${checkSizes ? ", and aes-128-cbc needs a key and an IV of 16 bytes each" : ""}.`,
  };
};
