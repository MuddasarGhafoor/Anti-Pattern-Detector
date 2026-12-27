import traverse, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { keyName, memberChain, resolveConst, staticString, unwrap } from "@/lib/detector/ast";
import type { Rule, RuleHit } from "@/lib/detector/types";

export type WeakCrypto = {
  what: "hash" | "cipher" | "key" | "package";
  /** The names or numbers to replace, with what goes there. */
  replace: { node: t.Node; text: string }[];
  /** A package like md5: its import, and its calls. */
  pkg?: { declaration: t.Statement; calls: t.CallExpression[] };
  /** Whether the new cipher needs a key and an IV of another size than we can see. */
  checkSizes?: boolean;
};

const weakHash = /^(rsa-)?(md2|md4|md5|md6|sha-?1|ripemd-?\d*|rmd160|haval\S*)$/i;
const weakCipher = /^(des|rc2|rc4|bf|blowfish|3des)\b|-ecb$/i;
const cryptoJsHashes: Record<string, string> = { MD5: "SHA256", SHA1: "SHA256", RIPEMD160: "SHA256", HmacMD5: "HmacSHA256", HmacSHA1: "HmacSHA256", HmacRIPEMD160: "HmacSHA256" };
const cryptoJsCiphers = new Set(["DES", "TripleDES", "RC4", "RC4Drop", "Rabbit", "RabbitLegacy"]);
const hashPackages = new Set(["md5", "sha1", "js-md5", "js-sha1", "blueimp-md5"]);

/** The call that made a constant: `const key = randomBytes(8)` → its size argument. */
function randomSize(node: t.Node | undefined, path: NodePath): t.NumericLiteral | null {
  if (!node) return null;
  const made = resolveConst(path, node);
  if (!t.isCallExpression(made) || memberChain(made.callee)?.at(-1) !== "randomBytes") return null;
  const [size] = made.arguments;
  return t.isNumericLiteral(size) ? size : null;
}

/**
 * Use of Weak Cryptography (Kambhampati et al.): MD5, SHA-1, DES, RC4 and short RSA keys can be
 * broken. The paper recommends SHA-256, AES-128 and RSA-2048.
 */
export const weakCryptography: Rule<WeakCrypto> = {
  id: "weak-cryptography",
  detect({ ast, code, isReact }) {
    const hits: RuleHit<WeakCrypto>[] = [];
    const report = (message: string, node: t.Node, target: WeakCrypto) => hits.push({ message, from: node.start!, to: node.end!, target });
    const hashMessage = (name: string) => `${name} is broken: two different inputs can be made to give the same result. SHA-256 is safe.`;

    /** Reports a hash name given as a string, also when it comes from a constant. */
    function checkHash(argument: t.Node | undefined, path: NodePath, safe: (name: string) => string) {
      if (!argument) return;
      const literal = resolveConst(path, argument);
      const name = staticString(literal);
      if (name && weakHash.test(name)) report(hashMessage(name.toUpperCase()), argument, { what: "hash", replace: [{ node: literal, text: safe(name) }] });
    }

    const checkPackage = (path: NodePath, id: t.Node | null | undefined, source: string, declaration: t.Statement) => {
      // createHash is part of Node.js: code for the browser can't use it.
      if (!hashPackages.has(source) || !t.isIdentifier(id) || isReact || /\b(window|document)\./.test(code)) return;
      const references = path.scope.getBinding(id.name)?.referencePaths ?? [];
      const calls = references.map((reference) => reference.parent).filter((parent, index): parent is t.CallExpression => t.isCallExpression(parent) && references[index].key === "callee");
      if (calls.length === 0 || calls.length !== references.length || calls.some((call) => call.arguments.length !== 1)) return;
      report(hashMessage(source.replace(/^(js|blueimp)-/, "").toUpperCase()), declaration, { what: "package", replace: [], pkg: { declaration, calls } });
    };

    traverse(ast, {
      ImportDeclaration(path) {
        checkPackage(path, path.node.specifiers.length === 1 ? path.node.specifiers[0].local : null, path.node.source.value, path.node);
      },
      VariableDeclarator(path) {
        const { id, init } = path.node;
        if (!t.isCallExpression(init) || !t.isIdentifier(init.callee, { name: "require" }) || !t.isVariableDeclaration(path.parent) || path.parent.declarations.length !== 1) return;
        checkPackage(path, id, staticString(init.arguments[0]) ?? "", path.parent);
      },
      MemberExpression(path) {
        // CryptoJS.MD5(text), CryptoJS.DES.encrypt(…)
        const { object, property } = path.node;
        if (!t.isIdentifier(object, { name: "CryptoJS" }) || !t.isIdentifier(property)) return;
        if (cryptoJsHashes[property.name]) {
          report(hashMessage(property.name), path.node, { what: "hash", replace: [{ node: property, text: cryptoJsHashes[property.name] }] });
        } else if (cryptoJsCiphers.has(property.name)) {
          report(`${property.name} can be broken with today's computers. AES is safe.`, path.node, { what: "cipher", replace: [{ node: property, text: "AES" }] });
        }
      },
      CallExpression(path) {
        const { callee, arguments: args } = path.node;
        const chain = memberChain(callee);
        const name = chain?.at(-1);
        if (!chain || !name) return;
        const keepPrefix = (old: string) => (/^rsa-/i.test(old) ? "RSA-SHA256" : "sha256");
        if (/^(createHash|createHmac|createSign|createVerify)$/.test(name)) checkHash(args[0], path, keepPrefix);
        if (/^pbkdf2(Sync)?$/.test(name)) checkHash(args[4], path, keepPrefix);

        if (chain.at(-2) === "subtle") {
          for (const argument of args) {
            const value = unwrap(argument);
            if (name === "digest" && argument === args[0] && !t.isObjectExpression(value)) checkHash(argument, path, () => "SHA-256");
            if (!t.isObjectExpression(value)) continue;
            for (const property of value.properties) {
              if (t.isObjectProperty(property) && /^(hash|name)$/.test(keyName(property.key) ?? "")) checkHash(property.value, path, () => "SHA-256");
            }
          }
        }

        const [algorithm, key, iv] = args;
        const cipher = /^create(C|Dec)ipher(iv)?$/i.test(name) && algorithm ? resolveConst(path, algorithm) : null;
        const cipherName = staticString(cipher);
        if (cipher && cipherName && weakCipher.test(cipherName)) {
          const message = `${cipherName.toUpperCase()} can be broken with today's computers. AES-128 in CBC mode is safe.`;
          const replace = [{ node: cipher, text: "aes-128-cbc" }];
          if (!/iv$/i.test(name)) report(message, algorithm, { what: "cipher", replace });
          // Without an IV (ECB, RC4) the encrypted data would need another format: not something to change blindly.
          else if (iv && !t.isNullLiteral(iv) && staticString(iv) !== "") {
            const sizes = [randomSize(key, path), randomSize(iv, path)];
            for (const size of sizes) if (size && size.value !== 16) replace.push({ node: size, text: "16" });
            report(message, algorithm, { what: "cipher", replace, checkSizes: sizes.includes(null) });
          }
        }
      },
      ObjectProperty(path) {
        const { key, value } = path.node;
        if (keyName(key) === "modulusLength" && t.isNumericLiteral(value) && value.value < 2048) {
          report(`An RSA key of ${value.value} bits can be broken. Use at least 2048.`, path.node, { what: "key", replace: [{ node: value, text: "2048" }] });
        }
      },
    });
    return hits;
  },
};
