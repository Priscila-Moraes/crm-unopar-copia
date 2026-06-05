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

async function fixTestUser() {
  const email = 'admin@zapcrm.com';
  
  console.log('1. Criando Organização Exclusiva para Universidade...');
  // Tenta inserir uma nova organização
  const { data: orgData } = await supabaseAdmin
    .from('organizations')
    .insert({ name: 'Educa CRM (Universidade)' })
    .select('id')
    .single();
    
  let orgId = orgData?.id;
  
  // Se falhar (talvez já exista com esse nome), busca pelo nome
  if (!orgId) {
    const { data: existingOrgs } = await supabaseAdmin
      .from('organizations')
      .select('id')
      .eq('name', 'Educa CRM (Universidade)')
      .limit(1);
    if (existingOrgs && existingOrgs.length > 0) {
      orgId = existingOrgs[0].id;
    }
  }

  if (!orgId) {
    console.error('Falha ao criar/obter ID da organização.');
    return;
  }

  console.log('2. Configurando o Branding Visual (Cores e Nome)...');
  await supabaseAdmin
    .from('organization_settings')
    .upsert({
       organization_id: orgId,
       brand_name: 'Universidade CRM',
       primary_color: '#2563eb',
       accent_color: '#1d4ed8'
    });
      
  console.log('3. Vinculando o Gestor à nova Universidade...');
  const { data: usersData } = await supabaseAdmin.auth.admin.listUsers();
  const user = usersData.users.find(u => u.email === email);
  
  if (user) {
    const { error } = await supabaseAdmin
      .from('profiles')
      .update({ organization_id: orgId })
      .eq('id', user.id);
      
    if (error) {
      console.error('Erro ao atualizar perfil:', error);
    } else {
      console.log('✅ Tudo Pronto! Acesso isolado criado com sucesso.');
    }
  } else {
    console.log('Usuário não encontrado.');
  }
}

fixTestUser();
