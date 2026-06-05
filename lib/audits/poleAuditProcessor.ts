import 'server-only';

import { generateText, Output } from 'ai';
import { z } from 'zod';
import { getModel, type AIProvider } from '@/lib/ai/config';
import { UNIVERSITY_AUDIT_PROMPT } from '@/lib/ai/prompts/university-audit';
import { createStaticAdminClient } from '@/lib/supabase/server';

export const PoleAuditOutputSchema = z.object({
  quality_score: z.number().min(0).max(100),
  avg_response_time_minutes: z.number().min(0),
  main_bottlenecks: z.array(z.string()),
  positive_points: z.array(z.string()),
  conversion_opportunities: z.array(z.string()),
  summary_report: z.string(),
  action_plan: z.string(),
});

export class PoleAuditError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type AuditModel = ReturnType<typeof getModel>;

type ProcessPoleAuditParams = {
  model: AuditModel;
  instanceId: string;
  organizationId: string;
  messageLimit?: number;
};

export async function resolveOrganizationAuditModel(organizationId: string) {
  const admin = createStaticAdminClient();

  const { data: orgSettings, error: orgError } = await admin
    .from('organization_settings')
    .select('ai_enabled, ai_provider, ai_model, ai_google_key, ai_openai_key, ai_anthropic_key')
    .eq('organization_id', organizationId)
    .maybeSingle();

  const aiEnabled = typeof orgSettings?.ai_enabled === 'boolean' ? orgSettings.ai_enabled : true;
  if (!aiEnabled) {
    throw new PoleAuditError(
      403,
      'AI_DISABLED',
      'IA desativada pela organização. Um admin pode ativar em Configurações → Central de I.A.',
    );
  }

  const provider: AIProvider = (orgSettings?.ai_provider ?? 'google') as AIProvider;
  const apiKey: string | null =
    provider === 'google'
      ? (orgSettings?.ai_google_key ?? null)
      : provider === 'openai'
        ? (orgSettings?.ai_openai_key ?? null)
        : (orgSettings?.ai_anthropic_key ?? null);

  if (orgError || !apiKey) {
    const providerLabel = provider === 'google' ? 'Google Gemini' : provider === 'openai' ? 'OpenAI' : 'Anthropic';
    throw new PoleAuditError(
      400,
      'AI_KEY_NOT_CONFIGURED',
      `API key não configurada para ${providerLabel}. Configure em Configurações → Inteligência Artificial.`,
    );
  }

  const modelId = orgSettings?.ai_model || '';

  return {
    provider,
    modelId,
    model: getModel(provider, apiKey, modelId),
  };
}

export async function processPoleAudit({
  model,
  instanceId,
  organizationId,
  messageLimit = 100,
}: ProcessPoleAuditParams) {
  const admin = createStaticAdminClient();

  const { data: instance, error: instanceError } = await admin
    .from('whatsapp_instances')
    .select('id, organization_id, name, phone')
    .eq('id', instanceId)
    .eq('organization_id', organizationId)
    .maybeSingle();

  if (instanceError) throw instanceError;
  if (!instance) {
    throw new PoleAuditError(404, 'INSTANCE_NOT_FOUND', 'WhatsApp do polo não encontrado para esta organização.');
  }

  const { data: messages, error: messagesError } = await admin
    .from('whatsapp_messages')
    .select(`
      text_body,
      from_me,
      created_at,
      whatsapp_conversations!inner(instance_id)
    `)
    .eq('whatsapp_conversations.instance_id', instanceId)
    .not('text_body', 'is', null)
    .order('created_at', { ascending: false })
    .limit(messageLimit);

  if (messagesError) throw messagesError;

  const usableMessages = (messages || []).filter((message) => String(message.text_body || '').trim().length > 0);
  if (usableMessages.length === 0) {
    throw new PoleAuditError(
      400,
      'NO_MESSAGES',
      'Ainda não existem mensagens desse WhatsApp para auditar. Conecte o polo e aguarde as conversas entrarem no CRM.',
    );
  }

  const conversationContext = usableMessages
    .map((message) => {
      const date = message.created_at ? new Date(message.created_at).toLocaleString('pt-BR') : 'sem data';
      return `[${date}] ${message.from_me ? 'ATENDENTE' : 'ALUNO'}: ${message.text_body}`;
    })
    .reverse()
    .join('\n');

  const result = await generateText({
    model,
    maxRetries: 3,
    output: Output.object({ schema: PoleAuditOutputSchema }),
    prompt: UNIVERSITY_AUDIT_PROMPT
      .replace('{{poleName}}', instance.name || 'Polo sem nome')
      .replace('{{conversationContext}}', conversationContext),
  });

  const auditResult = result.output;

  const { data: audit, error: auditError } = await admin
    .from('whatsapp_pole_audits')
    .insert({
      instance_id: instanceId,
      organization_id: organizationId,
      quality_score: Math.round(auditResult.quality_score),
      avg_response_time_minutes: Math.round(auditResult.avg_response_time_minutes),
      main_bottlenecks: auditResult.main_bottlenecks,
      positive_points: auditResult.positive_points,
      conversion_opportunities: auditResult.conversion_opportunities,
      summary_report: auditResult.summary_report,
      action_plan: auditResult.action_plan,
      analyzed_messages_count: usableMessages.length,
    })
    .select()
    .single();

  if (auditError) throw auditError;

  return audit;
}
