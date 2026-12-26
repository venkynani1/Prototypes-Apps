import "server-only";
import { cookies } from "next/headers";
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { sql } from "@/lib/db/server";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export const SESSION_COOKIE = "ccl_session";
const SESSION_DAYS = 14;

export interface HostUser {
  id: string;
  email: string;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, saltB64, hashB64] = stored.split("$");
  if (algo !== "scrypt" || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, "base64");
  const actual = await scrypt(password, Buffer.from(saltB64, "base64"), expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

export async function hostExists(): Promise<boolean> {
  const rows = await sql()`select exists (select 1 from auth.users) as present`;
  return !!rows[0]?.present;
}

export async function createHost(email: string, password: string): Promise<HostUser> {
  const rows = await sql()`
    insert into auth.users (email, password_hash)
    values (${email.trim().toLowerCase()}, ${await hashPassword(password)})
    returning id, email`;
  return rows[0] as unknown as HostUser;
}

export async function findHostByCredentials(email: string, password: string): Promise<HostUser | null> {
  const rows = await sql()`select id, email, password_hash from auth.users where email = ${email.trim().toLowerCase()}`;
  const row = rows[0];
  // Always run scrypt so response time doesn't reveal whether the email exists.
  const ok = await verifyPassword(password, (row?.password_hash as string) ?? "scrypt$AAAAAAAAAAAAAAAAAAAAAA==$AAAA");
  return row && ok ? { id: row.id as string, email: row.email as string } : null;
}

export async function startSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await sql()`delete from auth.sessions where expires_at < now()`;
  await sql()`insert into auth.sessions (token_hash, user_id, expires_at) values (${tokenHash(token)}, ${userId}, ${expires})`;
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires,
  });
}

export async function endSession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await sql()`delete from auth.sessions where token_hash = ${tokenHash(token)}`;
  store.delete(SESSION_COOKIE);
}

/** The signed-in host for this request, or null. */
export async function currentHost(): Promise<HostUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token || token.length > 200) return null;
  const rows = await sql()`
    select u.id, u.email from auth.sessions s
    join auth.users u on u.id = s.user_id
    where s.token_hash = ${tokenHash(token)} and s.expires_at > now()`;
  return rows[0] ? { id: rows[0].id as string, email: rows[0].email as string } : null;
}
