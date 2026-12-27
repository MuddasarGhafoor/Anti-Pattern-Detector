/** Names that hold something secret, like `dbPassword`, `API_KEY` or `authToken`. */
const sensitiveName =
  /(password|passwd|pwd|passphrase|passcode|secret|apikey|accesskey|accesskeyid|secretkey|privatekey|encryptionkey|signingkey|masterkey|token|credentials?)$/;
const personalName = /(creditcard|creditcardnumber|cardnumber|cvv|cvc|ssn|socialsecuritynumber|authorization|iban|otp|pincode)$/;

const plain = (name: string) => name.replace(/[^a-zA-Z0-9]/g, "").toLowerCase();

export const isSecretName = (name: string) => sensitiveName.test(plain(name));
/** Secrets, and personal details that don't belong in a log either. */
export const isPrivateName = (name: string) => isSecretName(name) || personalName.test(plain(name));
export const isPasswordName = (name: string) => /(password|passwd|pwd|passphrase|passcode)$/.test(plain(name));

/** Keys that are recognizable by their format, with the environment variable they usually go in. */
const knownFormats: [RegExp, string][] = [
  [/^sk_(live|test)_[0-9a-zA-Z]{8,}/, "STRIPE_SECRET_KEY"],
  [/^AKIA[0-9A-Z]{16}$/, "AWS_ACCESS_KEY_ID"],
  [/^gh[pousr]_[0-9a-zA-Z]{20,}$/, "GITHUB_TOKEN"],
  [/^AIza[0-9A-Za-z_-]{30,}$/, "GOOGLE_API_KEY"],
  [/^xox[abprs]-[0-9a-zA-Z-]{10,}/, "SLACK_TOKEN"],
  [/^eyJ[\w-]{8,}\.eyJ[\w-]{8,}\.[\w-]+$/, "AUTH_TOKEN"],
  [/^-----BEGIN [A-Z ]*PRIVATE KEY-----/, "PRIVATE_KEY"],
];

/** `mongodb://admin:hunter2@host/db`: an address with a user name and password in it. */
const credentialUrl = /^([a-z][a-z0-9+.-]*):\/\/[^\s:/@]+:[^\s/@]+@/i;

/** The environment variable a value belongs in, if the value itself gives it away as a secret. */
export function secretFormat(value: string): string | null {
  const url = credentialUrl.exec(value);
  if (url) return /^https?$/i.test(url[1]) ? "SERVICE_URL" : "DATABASE_URL";
  return knownFormats.find(([format]) => format.test(value))?.[1] ?? null;
}

const placeholders = /^(password|passwd|pwd|secret|token|api-?key|current-password|new-password|one-time-code|required|optional|string|text|hidden|bearer|basic|csrf|jwt|none|null|undefined|\*+|x+)$/i;

/** Whether a string given to a secret name looks like a real secret, not a label or a type. */
export function looksSecret(name: string, value: string): boolean {
  if (value.length < 4 || /\s/.test(value) || placeholders.test(value) || /^(https?:)?\//.test(value)) return false;
  if (isPasswordName(name)) return true;
  // `tokenType = "refresh"` or `secret = "settings.secret"` are names of things, not secrets.
  return /\d/.test(value) || value.length >= 16 || /[^a-zA-Z.:_-]/.test(value) || (plain(name).endsWith("secret") && /[-_]/.test(value));
}

/** `dbPassword` → "DB_PASSWORD". */
export function envName(...parts: string[]) {
  return parts
    .filter(Boolean)
    .map((part) => part.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2").replace(/[^a-zA-Z0-9]+/g, "_").toUpperCase())
    .join("_");
}
