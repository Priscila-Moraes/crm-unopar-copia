import 'server-only';

import { NextResponse } from 'next/server';
import type { User } from '@supabase/supabase-js';
import { createClient, createStaticAdminClient } from '@/lib/supabase/server';
import { isAllowedOrigin } from '@/lib/security/sameOrigin';

export type AppRole = 'admin' | 'gestor' | 'vendedor' | 'cliente';

type AccessOptions = {
  allowedRoles?: AppRole[];
  requireSameOrigin?: boolean;
};

type Profile = {
  organization_id: string;
  role: AppRole;
};

type ConversationAccess = {
  supabase: Awaited<ReturnType<typeof createClient>>;
  admin: ReturnType<typeof createStaticAdminClient>;
  user: User;
  profile: Profile;
  organizationId: string;
  role: AppRole;
  conversation: {
    id: string;
    organization_id: string;
    instance_id: string | null;
    contact_id: string | null;
    phone: string | null;
    contact_name: string | null;
    unread_count: number | null;
  };
};

type OrganizationAccess = {
  supabase: Awaited<ReturnType<typeof createClient>>;
  admin: ReturnType<typeof createStaticAdminClient>;
  user: User;
  profile: Profile;
  organizationId: string;
  role: AppRole;
};

const DEFAULT_ALLOWED_ROLES: AppRole[] = ['admin', 'gestor', 'vendedor'];

function json(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

async function requireProfile(
  req: Request,
  options: AccessOptions = {},
): Promise<
  | { ok: true; context: OrganizationAccess }
  | { ok: false; response: NextResponse<{ error: string }> }
> {
  if (options.requireSameOrigin && !isAllowedOrigin(req)) {
    return { ok: false, response: json('Forbidden', 403) };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, response: json('Unauthorized', 401) };
  }

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('organization_id, role')
    .eq('id', user.id)
    .single();

  if (error || !profile?.organization_id) {
    return { ok: false, response: json('Profile not found', 404) };
  }

  const role = profile.role as AppRole;
  const allowedRoles = options.allowedRoles ?? DEFAULT_ALLOWED_ROLES;
  if (!allowedRoles.includes(role)) {
    return { ok: false, response: json('Forbidden', 403) };
  }

  return {
    ok: true,
    context: {
      supabase,
      admin: createStaticAdminClient(),
      user,
      profile: { organization_id: profile.organization_id, role },
      organizationId: profile.organization_id,
      role,
    },
  };
}

export async function requireWhatsAppOrganizationAccess(
  req: Request,
  options: AccessOptions = {},
) {
  return requireProfile(req, options);
}

export async function requireWhatsAppConversationAccess(
  req: Request,
  conversationId: string,
  options: AccessOptions = {},
): Promise<
  | { ok: true; context: ConversationAccess }
  | { ok: false; response: NextResponse<{ error: string }> }
> {
  const profileResult = await requireProfile(req, options);
  if (!profileResult.ok) return profileResult;

  const { admin, organizationId } = profileResult.context;
  const { data: conversation, error } = await admin
    .from('whatsapp_conversations')
    .select('id, organization_id, instance_id, contact_id, phone, contact_name, unread_count')
    .eq('id', conversationId)
    .maybeSingle();

  if (error) {
    return { ok: false, response: json(error.message, 500) };
  }

  if (!conversation || conversation.organization_id !== organizationId) {
    return { ok: false, response: json('Not found', 404) };
  }

  return {
    ok: true,
    context: {
      ...profileResult.context,
      conversation,
    },
  };
}
