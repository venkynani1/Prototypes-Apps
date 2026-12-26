"use server";

import { createHost, findHostByCredentials, hostExists, startSession } from "@/lib/auth";

type Result = { ok: true } | { ok: false; error: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function signInAction(email: string, password: string): Promise<Result> {
  if (!EMAIL.test(String(email ?? "").trim()) || !password) return { ok: false, error: "Enter your email and password." };
  const user = await findHostByCredentials(String(email), String(password));
  if (!user) return { ok: false, error: "That email and password don't match a host account." };
  await startSession(user.id);
  return { ok: true };
}

/**
 * Creates the first host account on a fresh database and signs in. Only works
 * while no account exists at all, so it can't be used to add hosts later.
 */
export async function createFirstHostAction(email: string, password: string): Promise<Result> {
  const clean = String(email ?? "").trim().toLowerCase();
  if (!EMAIL.test(clean)) return { ok: false, error: "Enter a valid email address." };
  if (String(password ?? "").length < 10) return { ok: false, error: "Use a password of at least 10 characters." };
  if (await hostExists()) return { ok: false, error: "A host account already exists. Sign in instead." };
  try {
    const user = await createHost(clean, String(password));
    await startSession(user.id);
    return { ok: true };
  } catch {
    return { ok: false, error: "A host account already exists. Sign in instead." };
  }
}
