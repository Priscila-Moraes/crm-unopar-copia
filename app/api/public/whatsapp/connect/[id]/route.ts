import { NextResponse } from 'next/server';
import { createStaticAdminClient } from '@/lib/supabase/server';
import { getInstance } from '@/lib/supabase/whatsapp';
import { getEvolutionCredentials } from '@/lib/evolution/helpers';
import * as evolution from '@/lib/evolution/client';

type Params = { params: Promise<{ id: string }> };

/** Public API to get QR code for a specific instance without CRM login */
export async function GET(_request: Request, { params }: Params) {
  const { id } = await params;
  
  // Use static admin client to bypass RLS and auth check
  const supabase = createStaticAdminClient();
  
  const instance = await getInstance(supabase, id);
  if (!instance) {
    return NextResponse.json({ error: 'Instância não encontrada' }, { status: 404 });
  }

  // Security check: Only allow if not connected
  if (instance.status === 'connected') {
    return NextResponse.json({ 
      data: { 
        connected: true,
        message: 'Esta instância já está conectada.' 
      } 
    });
  }

  try {
    const creds = await getEvolutionCredentials(supabase, instance);
    const result = await evolution.connectInstance(creds);

    return NextResponse.json({
      data: {
        value: result.base64 || result.code || '',
        connected: false,
        name: instance.name
      },
    });
  } catch (error) {
    console.error('[Public Connect API] Error:', error);
    return NextResponse.json(
      { error: 'Não foi possível obter o QR Code. A instância pode estar offline ou ocupada.' },
      { status: 502 },
    );
  }
}
