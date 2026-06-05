import { NextResponse } from 'next/server';
import { requireWhatsAppOrganizationAccess } from '@/lib/api/whatsappAuth';
import { getLabels, createLabel, ensureDefaultLabels } from '@/lib/supabase/whatsappIntelligence';

/**
 * GET /api/whatsapp/labels - List all labels for the organization
 * POST /api/whatsapp/labels - Create a new label
 */
export async function GET(request: Request) {
  const access = await requireWhatsAppOrganizationAccess(request);
  if (!access.ok) return access.response;

  // Ensure default labels exist
  await ensureDefaultLabels(access.context.admin, access.context.organizationId);

  const labels = await getLabels(access.context.admin, access.context.organizationId);
  return NextResponse.json({ data: labels });
}

export async function POST(request: Request) {
  const access = await requireWhatsAppOrganizationAccess(request, {
    requireSameOrigin: true,
  });
  if (!access.ok) return access.response;

  const body = await request.json();
  const { name, color, icon, description } = body;

  if (!name) return NextResponse.json({ error: 'Name is required' }, { status: 400 });

  const label = await createLabel(access.context.admin, {
    organization_id: access.context.organizationId,
    name,
    color: color || '#6366f1',
    icon,
    description,
  });

  return NextResponse.json({ data: label });
}
