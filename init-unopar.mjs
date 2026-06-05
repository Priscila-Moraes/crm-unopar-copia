import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';

const envPath = path.join(process.cwd(), '.env.local');
const envContent = fs.readFileSync(envPath, 'utf8');

const getEnv = (key) => {
  const match = envContent.match(new RegExp(`${key}=(.*)`));
  return match ? match[1].trim() : null;
};

const supabaseAdmin = createClient(getEnv('NEXT_PUBLIC_SUPABASE_URL'), getEnv('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { autoRefreshToken: false, persistSession: false }
});

async function initUnopar() {
  console.log('1. Criando a Organização UNOPAR...');
  const { data: orgData, error: orgError } = await supabaseAdmin
    .from('organizations')
    .insert({ name: 'UNOPAR', slug: 'unopar' })
    .select('id')
    .single();

  let orgId = orgData?.id;
  if (orgError) {
    const { data: listOrg } = await supabaseAdmin.from('organizations').select('id').limit(1);
    if (listOrg && listOrg.length > 0) {
      orgId = listOrg[0].id;
    } else {
      console.error('Falha ao criar organização:', orgError);
      return;
    }
  }

  console.log('2. Criando usuário de administrador...');
  const email = 'admin@zapcrm.com';
  const password = 'senha-segura-123';
  
  const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
       organization_id: orgId
    }
  });

  let userId;
  if (authError && authError.message.includes('already registered')) {
    const { data: usersData } = await supabaseAdmin.auth.admin.listUsers();
    userId = usersData.users.find(u => u.email === email)?.id;
  } else if (authData?.user) {
    userId = authData.user.id;
  }

  if (!userId) {
    console.error('Falha ao obter o ID do usuário:', authError);
    return;
  }

  console.log('3. Configurando a Identidade Visual da UNOPAR...');
  await supabaseAdmin
    .from('organization_settings')
    .upsert({
       organization_id: orgId,
       brand_name: 'UNOPAR',
       brand_logo_url: '/logo-unopar.png',
       brand_primary_color: '#002E6D', // Azul Escuro Unopar
       brand_accent_color: '#E3000F', // Vermelho Unopar
       tenant_profile: 'whitelabel',
       onboarding_completed: true
    }, { onConflict: 'organization_id' });

  console.log('4. Atualizando o Perfil com permissões de dono de agência...');
  await supabaseAdmin
    .from('profiles')
    .update({
      first_name: 'Gestor',
      last_name: 'UNOPAR',
      role: 'admin',
      is_agency_owner: true
    })
    .eq('id', userId);

  console.log('\\n====================================');
  console.log('✅ BANCO DA UNOPAR CONFIGURADO E PRONTO!');
  console.log('====================================');
}

initUnopar();
