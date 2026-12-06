import {NextResponse} from "next/server";
import prisma from "@/lib/prisma";

// Audit export for demo deployments that opted in with AUDIT_KEY.
export async function GET(request: Request) {
    const key = process.env.AUDIT_KEY;
    if (!key) {
        return NextResponse.json({message: "Not found"}, {status: 404});
    }
    if (request.headers.get('x-audit-key') !== key) {
        return NextResponse.json({message: "Unauthorized"}, {status: 401});
    }
    const since = Date.parse(new URL(request.url).searchParams.get('since') || '');
    const events = await prisma.securityEvent.findMany({
        where: Number.isFinite(since) ? {createdAt: {gt: new Date(since)}} : undefined,
        orderBy: {createdAt: 'desc'},
        take: 200,
    });
    return NextResponse.json({events});
}
