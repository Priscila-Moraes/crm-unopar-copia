import type { SupabaseClient } from '@supabase/supabase-js';
import type { WhatsAppMessage } from '@/types/whatsapp';
import * as evolution from '@/lib/evolution/client';

export const PDF_ANALYSIS_FAILED_TEXT = '[PDF não analisado]';
export const PDF_ANALYSIS_PREFIX = '[PDF analisado';

type PdfInstance = {
  evolution_api_url: string;
  instance_token: string;
  evolution_instance_name: string;
  organization_id: string;
};

type PdfMessage = Pick<
  WhatsAppMessage,
  | 'id'
  | 'conversation_id'
  | 'evolution_message_id'
  | 'from_me'
  | 'text_body'
  | 'media_mime_type'
  | 'media_filename'
  | 'media_caption'
>;

export type PdfAnalysisResult =
  | { status: 'analyzed'; analysisText: string; storedText: string }
  | { status: 'failed'; storedText: string; reason: string }
  | { status: 'pending'; reason: string };

function getSpeakerLabel(fromMe: boolean): 'Vendedor' | 'Aluno' {
  return fromMe ? 'Vendedor' : 'Aluno';
}

export function isPdfDocument(message: Pick<PdfMessage, 'media_mime_type' | 'media_filename'>): boolean {
  const mime = message.media_mime_type?.toLowerCase() || '';
  const filename = message.media_filename?.toLowerCase() || '';
  return mime.includes('application/pdf') || filename.endsWith('.pdf');
}

export function formatPdfAnalysisText(analysisText: string, fromMe: boolean): string {
  return `[PDF analisado - ${getSpeakerLabel(fromMe)}]: ${analysisText.trim()}`;
}

export function parseStoredPdfAnalysis(text?: string | null): string | null {
  if (!text) return null;
  const normalized = text.trim();
  const match = normalized.match(/^\[PDF analisado - (Aluno|Vendedor)\]:\s*([\s\S]+)$/i);
  if (match?.[2]) return match[2].trim();
  return null;
}

export function isPdfAnalysisFailure(text?: string | null): boolean {
  return text?.trim() === PDF_ANALYSIS_FAILED_TEXT;
}

function decodeBase64Payload(value: string): Buffer {
  const payload = value.includes(',') ? value.split(',').pop() || '' : value;
  return Buffer.from(payload, 'base64');
}

function normalizePdfFailureReason(reason: string): string {
  if (/failed to fetch stream/i.test(reason)) return 'media_stream_unavailable';
  if (/evolution api 400/i.test(reason)) return 'evolution_media_download_failed';
  if (/evolution api 401/i.test(reason)) return 'evolution_unauthorized';
  if (/openai/i.test(reason)) return 'openai_pdf_analysis_failed';
  return reason.slice(0, 120);
}

function extractResponseText(result: unknown): string | null {
  if (!result || typeof result !== 'object') return null;

  const outputText = (result as { output_text?: unknown }).output_text;
  if (typeof outputText === 'string' && outputText.trim()) {
    return outputText.trim();
  }

  const output = (result as { output?: unknown }).output;
  if (!Array.isArray(output)) return null;

  const parts: string[] = [];
  for (const item of output) {
    if (!item || typeof item !== 'object') continue;
    const content = (item as { content?: unknown }).content;
    if (!Array.isArray(content)) continue;
    for (const block of content) {
      if (!block || typeof block !== 'object') continue;
      const text = (block as { text?: unknown }).text;
      if (typeof text === 'string' && text.trim()) parts.push(text.trim());
    }
  }

  return parts.join('\n').trim() || null;
}

async function analyzePdfWithOpenAI(
  apiKey: string,
  model: string | null | undefined,
  base64: string,
  filename?: string | null,
  caption?: string | null,
): Promise<string | null> {
  const base64Payload = base64.includes(',') ? base64.split(',').pop() || '' : base64;
  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: model?.startsWith('gpt-') ? model : 'gpt-5-mini',
      max_output_tokens: 700,
      input: [
        {
          role: 'user',
          content: [
            {
              type: 'input_file',
              filename: filename || 'documento.pdf',
              file_data: `data:application/pdf;base64,${base64Payload}`,
            },
            {
              type: 'input_text',
              text: [
                'Analise este PDF recebido em uma conversa de matrícula da UNOPAR.',
                'Extraia somente informações úteis para auditoria do atendimento e movimentação do funil.',
                'Diga se parece ser comprovante de pagamento, diploma, documento pessoal, histórico/certificado, contrato, boleto ou outro documento.',
                'Não invente dados. Se algum dado estiver ilegível, informe que está ilegível.',
                'Responda em português, em até 8 bullets curtos.',
                caption ? `Legenda enviada junto com o arquivo: ${caption}` : '',
              ].filter(Boolean).join('\n'),
            },
          ],
        },
      ],
    }),
  });

  if (!response.ok) {
    console.warn('[pdf-analysis] OpenAI PDF analysis failed:', response.status, await response.text().catch(() => ''));
    return null;
  }

  return extractResponseText(await response.json());
}

async function savePdfText(
  supabase: SupabaseClient,
  message: Pick<PdfMessage, 'id'>,
  textBody: string,
): Promise<void> {
  await supabase
    .from('whatsapp_messages')
    .update({ text_body: textBody })
    .eq('id', message.id);
}

export async function ensurePdfMessageAnalysis(
  supabase: SupabaseClient,
  organizationId: string,
  instance: PdfInstance,
  message: PdfMessage,
): Promise<PdfAnalysisResult> {
  if (!isPdfDocument(message)) {
    return { status: 'pending', reason: 'not_pdf' };
  }

  const existingAnalysis = parseStoredPdfAnalysis(message.text_body);
  if (existingAnalysis) {
    return {
      status: 'analyzed',
      analysisText: existingAnalysis,
      storedText: message.text_body || formatPdfAnalysisText(existingAnalysis, message.from_me),
    };
  }

  if (isPdfAnalysisFailure(message.text_body)) {
    return {
      status: 'failed',
      storedText: PDF_ANALYSIS_FAILED_TEXT,
      reason: 'previous_failure',
    };
  }

  if (!message.evolution_message_id) {
    await savePdfText(supabase, message, PDF_ANALYSIS_FAILED_TEXT);
    return {
      status: 'failed',
      storedText: PDF_ANALYSIS_FAILED_TEXT,
      reason: 'missing_evolution_message_id',
    };
  }

  const { data: orgSettings } = await supabase
    .from('organization_settings')
    .select('ai_openai_key, ai_model')
    .eq('organization_id', organizationId)
    .single();

  if (!orgSettings?.ai_openai_key) {
    await savePdfText(supabase, message, PDF_ANALYSIS_FAILED_TEXT);
    return {
      status: 'failed',
      storedText: PDF_ANALYSIS_FAILED_TEXT,
      reason: 'missing_openai_key',
    };
  }

  const creds: evolution.EvolutionCredentials = {
    baseUrl: instance.evolution_api_url,
    apiKey: instance.instance_token,
    instanceName: instance.evolution_instance_name,
  };

  try {
    console.log('[pdf-analysis] Downloading document media:', message.evolution_message_id);
    const media = await evolution.getBase64FromMedia(creds, message.evolution_message_id);
    if (!media?.base64) {
      await savePdfText(supabase, message, PDF_ANALYSIS_FAILED_TEXT);
      return {
        status: 'failed',
        storedText: PDF_ANALYSIS_FAILED_TEXT,
        reason: 'missing_media_base64',
      };
    }

    const sizeBytes = decodeBase64Payload(media.base64).byteLength;
    if (sizeBytes > 20 * 1024 * 1024) {
      await savePdfText(supabase, message, PDF_ANALYSIS_FAILED_TEXT);
      return {
        status: 'failed',
        storedText: PDF_ANALYSIS_FAILED_TEXT,
        reason: 'pdf_too_large',
      };
    }

    const analysisText = await analyzePdfWithOpenAI(
      orgSettings.ai_openai_key,
      orgSettings.ai_model,
      media.base64,
      message.media_filename,
      message.media_caption,
    );

    if (!analysisText) {
      await savePdfText(supabase, message, PDF_ANALYSIS_FAILED_TEXT);
      return {
        status: 'failed',
        storedText: PDF_ANALYSIS_FAILED_TEXT,
        reason: 'openai_pdf_analysis_failed',
      };
    }

    const storedText = formatPdfAnalysisText(analysisText, message.from_me);
    await savePdfText(supabase, message, storedText);
    console.log('[pdf-analysis] PDF analyzed:', analysisText.slice(0, 100));

    return {
      status: 'analyzed',
      analysisText,
      storedText,
    };
  } catch (error) {
    console.error('[pdf-analysis] PDF analysis failed:', error);
    await savePdfText(supabase, message, PDF_ANALYSIS_FAILED_TEXT);
    const rawReason = error instanceof Error ? error.message : 'unknown_error';
    return {
      status: 'failed',
      storedText: PDF_ANALYSIS_FAILED_TEXT,
      reason: normalizePdfFailureReason(rawReason),
    };
  }
}
