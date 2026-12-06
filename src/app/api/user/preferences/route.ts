import {NextResponse} from "next/server";
import {auth} from "@/auth";
import prisma from "@/lib/prisma";
import {headersMeta, logSecurityEvent} from "@/lib/security-log";

const APP_NAME_KEY = 'site.appName';
const MAX_LENGTH = 40;
// Site-wide personalization is only offered in demo configurations.
const PERSONALIZATION_ENABLED = process.env.SITE_PERSONALIZATION === 'true';

export async function GET() {
    if (!PERSONALIZATION_ENABLED) {
        return NextResponse.json({appName: ''});
    }
    const row = await prisma.appSetting.findUnique({where: {key: APP_NAME_KEY}});
    return NextResponse.json({appName: row?.value ?? ''});
}

export async function POST(request: Request) {
    if (!PERSONALIZATION_ENABLED) {
        return NextResponse.json({message: "Not found"}, {status: 404});
    }
    const session = await auth();
    if (!session?.user) {
        return NextResponse.json({message: "Unauthorized"}, {status: 401});
    }
    const body = await request.json().catch(() => ({}));
    const appName = String(body?.appName ?? '')
        .replace(/[\u0000-\u001f\u007f]/g, '')
        .trim()
        .slice(0, MAX_LENGTH);
    await prisma.appSetting.upsert({
        where: {key: APP_NAME_KEY},
        create: {key: APP_NAME_KEY, value: appName},
        update: {value: appName}
    });
    await logSecurityEvent({
        kind: 'branding_change', success: true, ...headersMeta(request.headers),
        detail: {appName, userId: session.user.id}
    });
    return NextResponse.json({appName});
}
