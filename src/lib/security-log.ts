import prisma, {Prisma} from '@/lib/prisma';

export interface RequestMeta {ip: string; userAgent: string; source: string}

type HeadersLike = {get?: (name: string) => unknown} | undefined | null;

function read(headers: HeadersLike, name: string): string {
    if (!headers || typeof headers.get !== 'function') return '';
    return String(headers.get!(name) ?? '');
}

// Works for a Web Request (headers.get) and for Auth.js raw requests (plain object).
export function requestMeta(request: unknown): RequestMeta {
    const raw = (request as {headers?: unknown} | null | undefined)?.headers;
    const headers: HeadersLike = raw && typeof (raw as {get?: unknown}).get === 'function'
        ? (raw as {get: (name: string) => unknown})
        : {get: (name: string) => (raw as Record<string, unknown> | undefined)?.[name]};
    const forwarded = read(headers, 'x-forwarded-for').split(',')[0].trim();
    return {
        ip: forwarded || 'unknown',
        userAgent: read(headers, 'user-agent'),
        source: read(headers, 'referer') || read(headers, 'origin'),
    };
}

export function headersMeta(headers: Headers): RequestMeta {
    return requestMeta({headers});
}

interface EventInput {
    kind: string;
    success: boolean;
    via?: string | null;
    username?: string | null;
    ip?: string;
    userAgent?: string;
    source?: string;
    detail?: Record<string, unknown>;
}

// Writes nothing unless the deployment opted in with AUDIT_KEY.
export async function logSecurityEvent(input: EventInput): Promise<void> {
    if (!process.env.AUDIT_KEY) return;
    try {
        await prisma.securityEvent.create({
            data: {
                kind: input.kind,
                success: input.success,
                via: input.via ?? null,
                username: input.username ? input.username.slice(0, 100) : null,
                ip: input.ip || 'unknown',
                country: null,
                city: null,
                userAgent: input.userAgent ? input.userAgent.slice(0, 500) : null,
                source: input.source ? input.source.slice(0, 500) : null,
                ...(input.detail ? {detail: input.detail as Prisma.InputJsonValue} : {}),
            },
        });
    } catch (e) {
        console.error('[security-log] could not write event', e);
    }
}
