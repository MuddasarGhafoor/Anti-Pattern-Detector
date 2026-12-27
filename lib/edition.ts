/**
 * One codebase, two versions:
 * - "detect" (Assignment 3) only finds anti-patterns.
 * - "refactor" (Assignment 4, the default) also fixes them.
 * Set NEXT_PUBLIC_EDITION=detect to build the Assignment 3 version.
 */
export type Edition = "detect" | "refactor";

export const edition: Edition = process.env.NEXT_PUBLIC_EDITION === "detect" ? "detect" : "refactor";

/** Whether this version offers automatic fixes. */
export const canFix = edition === "refactor";
