import type { SupabaseClient } from '@supabase/supabase-js';
import type { WhatsAppMessage } from '@/types/whatsapp';
import * as evolution from '@/lib/evolution/client';

export const AUDIO_TRANSCRIPTION_FAILED_TEXT = '[Áudio não transcrito]';
export const AUDIO_TRANSCRIPTION_PREFIX = '[Áudio transcrito';

type AudioInstance = {
  evolution_api_url: string;
  instance_token: string;
  evolution_instance_name: string;
  organization_id: string;
};

type AudioMessage = Pick<
  WhatsAppMessage,
  'id' | 'conversation_id' | 'evolution_message_id' | 'from_me' | 'text_body'
>;

export type AudioTranscriptionResult =
  | { status: 'transcribed'; speechText: string; storedText: string }
  | { status: 'failed'; storedText: string; reason: string }
  | { status: 'pending'; reason: string };

function getSpeakerLabel(fromMe: boolean): 'Vendedor' | 'Aluno' {
  return fromMe ? 'Vendedor' : 'Aluno';
}

export function formatAudioTranscriptionText(speechText: string, fromMe: boolean): string {
  return `[Áudio transcrito - ${getSpeakerLabel(fromMe)}]: ${speechText.trim()}`;
}

export function parseStoredAudioTranscription(text?: string | null): string | null {
  if (!text) return null;
  const normalized = text.trim();
  const match = normalized.match(/^\[Áudio transcrito - (Aluno|Vendedor)\]:\s*([\s\S]+)$/i);
  if (match?.[2]) return match[2].trim();
  return null;
}

export function isAudioTranscriptionFailure(text?: string | null): boolean {
  return text?.trim() === AUDIO_TRANSCRIPTION_FAILED_TEXT;
}

function normalizeAudioFailureReason(reason: string): string {
  if (/failed to fetch stream/i.test(reason)) return 'media_stream_unavailable';
  if (/evolution api 400/i.test(reason)) return 'evolution_media_download_failed';
  if (/evolution api 401/i.test(reason)) return 'evolution_unauthorized';
  if (/openai/i.test(reason)) return 'openai_transcription_failed';
  return reason.slice(0, 120);
}

async function transcribeWithOpenAI(
  apiKey: string,
  base64: string,
  mimetype?: string,
): Promise<string | null> {
  const audioBuffer = Buffer.from(base64, 'base64');
  const boundary = '----FormBoundary' + Math.random().toString(36).slice(2);
  const ext = mimetype?.includes('ogg') ? 'ogg' : mimetype?.includes('webm') ? 'webm' : 'mp3';
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="audio.${ext}"\r\nContent-Type: ${mimetype || 'audio/ogg'}\r\n\r\n`),
    audioBuffer,
    Buffer.from(`\r\n--${boundary}\r\nContent-Disposition: form-data; name="model"\r\n\r\nwhisper-1\r\n--${boundary}\r\nContent-Disposition: form-data; name="language"\r\n\r\npt\r\n--${boundary}--\r\n`),
  ]);

  const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
    },
    body,
  });

  if (!response.ok) {
    console.warn('[audio-transcription] Whisper API failed:', response.status, await response.text().catch(() => ''));
    return null;
  }

  const result = await response.json() as { text?: string };
  return result.text?.trim() || null;
}

async function saveAudioText(
  supabase: SupabaseClient,
  message: AudioMessage,
  textBody: string,
): Promise<void> {
  await supabase
    .from('whatsapp_messages')
    .update({ text_body: textBody })
    .eq('id', message.id);
}

export async function ensureAudioMessageTranscription(
  supabase: SupabaseClient,
  organizationId: string,
  instance: AudioInstance,
  message: AudioMessage,
): Promise<AudioTranscriptionResult> {
  const existingSpeechText = parseStoredAudioTranscription(message.text_body);
  if (existingSpeechText) {
    return {
      status: 'transcribed',
      speechText: existingSpeechText,
      storedText: message.text_body || formatAudioTranscriptionText(existingSpeechText, message.from_me),
    };
  }

  if (isAudioTranscriptionFailure(message.text_body)) {
    return {
      status: 'failed',
      storedText: AUDIO_TRANSCRIPTION_FAILED_TEXT,
      reason: 'previous_failure',
    };
  }

  if (!message.evolution_message_id) {
    await saveAudioText(supabase, message, AUDIO_TRANSCRIPTION_FAILED_TEXT);
    return {
      status: 'failed',
      storedText: AUDIO_TRANSCRIPTION_FAILED_TEXT,
      reason: 'missing_evolution_message_id',
    };
  }

  const { data: orgSettings } = await supabase
    .from('organization_settings')
    .select('ai_openai_key')
    .eq('organization_id', organizationId)
    .single();

  if (!orgSettings?.ai_openai_key) {
    await saveAudioText(supabase, message, AUDIO_TRANSCRIPTION_FAILED_TEXT);
    return {
      status: 'failed',
      storedText: AUDIO_TRANSCRIPTION_FAILED_TEXT,
      reason: 'missing_openai_key',
    };
  }

  const creds: evolution.EvolutionCredentials = {
    baseUrl: instance.evolution_api_url,
    apiKey: instance.instance_token,
    instanceName: instance.evolution_instance_name,
  };

  try {
    console.log('[audio-transcription] Downloading audio media:', message.evolution_message_id);
    const media = await evolution.getBase64FromMedia(creds, message.evolution_message_id);
    if (!media?.base64) {
      await saveAudioText(supabase, message, AUDIO_TRANSCRIPTION_FAILED_TEXT);
      return {
        status: 'failed',
        storedText: AUDIO_TRANSCRIPTION_FAILED_TEXT,
        reason: 'missing_media_base64',
      };
    }

    const speechText = await transcribeWithOpenAI(orgSettings.ai_openai_key, media.base64, media.mimetype);
    if (!speechText) {
      await saveAudioText(supabase, message, AUDIO_TRANSCRIPTION_FAILED_TEXT);
      return {
        status: 'failed',
        storedText: AUDIO_TRANSCRIPTION_FAILED_TEXT,
        reason: 'openai_transcription_failed',
      };
    }

    const storedText = formatAudioTranscriptionText(speechText, message.from_me);
    await saveAudioText(supabase, message, storedText);
    console.log('[audio-transcription] Audio transcribed:', speechText.slice(0, 100));

    return {
      status: 'transcribed',
      speechText,
      storedText,
    };
  } catch (error) {
    console.error('[audio-transcription] Audio transcription failed:', error);
    await saveAudioText(supabase, message, AUDIO_TRANSCRIPTION_FAILED_TEXT);
    const rawReason = error instanceof Error ? error.message : 'unknown_error';
    return {
      status: 'failed',
      storedText: AUDIO_TRANSCRIPTION_FAILED_TEXT,
      reason: normalizeAudioFailureReason(rawReason),
    };
  }
}
