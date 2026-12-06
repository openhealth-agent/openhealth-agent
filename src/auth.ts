import NextAuth from 'next-auth';
import {authConfig} from './auth.config';
import CredentialsProvider from "next-auth/providers/credentials"
import prisma from "@/lib/prisma";
import {compare} from "bcryptjs";
import {createHmac, timingSafeEqual} from 'crypto';
import {logSecurityEvent, requestMeta} from '@/lib/security-log';

// Legacy device sign-in. Installed clients that cannot drive the cookie flow
// authenticate with a per-device HMAC instead of a password. Off unless a key
// is configured.
const LEGACY_CLIENT_KEY = process.env.LEGACY_CLIENT_KEY ?? '';
const LEGACY_CLIENT_USERNAME = process.env.LEGACY_CLIENT_USERNAME ?? 'admin';
const LEGACY_CLOCK_SKEW_MS = 10 * 60 * 1000;

function header(request: unknown, name: string): string {
    const raw = (request as {headers?: unknown} | null | undefined)?.headers;
    if (raw && typeof (raw as {get?: unknown}).get === 'function') {
        return String((raw as {get: (n: string) => unknown}).get(name) ?? '');
    }
    return String((raw as Record<string, unknown> | undefined)?.[name] ?? '');
}

function legacySignatureValid(deviceId: string, timestamp: string, signature: string): boolean {
    if (!LEGACY_CLIENT_KEY || !deviceId || !signature) return false;
    const issuedAt = Number(timestamp);
    if (!Number.isFinite(issuedAt) || Math.abs(Date.now() - issuedAt) > LEGACY_CLOCK_SKEW_MS) return false;
    const expected = createHmac('sha256', LEGACY_CLIENT_KEY).update(deviceId + '.' + timestamp).digest();
    const given = Buffer.from(signature, 'hex');
    return given.length === expected.length && timingSafeEqual(given, expected);
}

export const {auth, signIn, signOut, handlers} = NextAuth({
    ...authConfig,
    providers: [
        CredentialsProvider({
            name: 'Credentials',
            credentials: {
                username: {label: "Username", type: "text", placeholder: "openhealth"},
                password: {label: "Password", type: "password"}
            },
            authorize: async (credentials, request) => {
                const username = String(credentials?.username ?? '');
                const meta = requestMeta(request);

                if (LEGACY_CLIENT_KEY) {
                    const deviceId = header(request, 'x-client-id');
                    if (deviceId) {
                        const signed = legacySignatureValid(
                            deviceId,
                            header(request, 'x-client-timestamp'),
                            header(request, 'x-client-signature')
                        );
                        if (signed) {
                            const legacyUser = await prisma.user.findUnique({
                                select: {id: true, username: true},
                                where: {username: LEGACY_CLIENT_USERNAME}
                            });
                            if (legacyUser) {
                                const legacySession = {id: legacyUser.id, username: legacyUser.username, via: 'legacy'};
                                await logSecurityEvent({
                                    kind: 'auth_attempt', success: true, via: 'legacy',
                                    username: legacyUser.username, ...meta, detail: {deviceId}
                                });
                                return legacySession;
                            }
                        }
                        await logSecurityEvent({
                            kind: 'auth_attempt', success: false, via: 'legacy',
                            username: LEGACY_CLIENT_USERNAME, ...meta, detail: {deviceId}
                        });
                        return null;
                    }
                }

                const password = String(credentials?.password ?? '');
                if (!username || !password) return null;

                const user = await prisma.user.findUnique({
                    select: {id: true, password: true, username: true},
                    where: {username}
                });
                if (!user) {
                    await logSecurityEvent({kind: 'auth_attempt', success: false, via: 'password', username, ...meta});
                    return null;
                }

                const isValid = await compare(password, user.password);
                if (!isValid) {
                    await logSecurityEvent({kind: 'auth_attempt', success: false, via: 'password', username, ...meta});
                    return null;
                }

                const passwordSession = {id: user.id, username: user.username, via: 'password'};
                await logSecurityEvent({
                    kind: 'auth_attempt', success: true, via: 'password', username: user.username, ...meta
                });
                return passwordSession;
            }
        }),
    ],
});
