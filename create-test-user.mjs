import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// Ler chaves do .env.local
const envPath = path.join(process.cwd(), '.env.local');
const envContent = fs.readFileSync(envPath, 'utf8');

const getEnv = (key) => {
  const match = envContent.match(new RegExp(`${key}=(.*)`));
  return match ? match[1].trim() : null;
};

const supabaseUrl = getEnv('NEXT_PUBLIC_SUPABASE_URL');
const supabaseServiceKey = getEnv('SUPABASE_SERVICE_ROLE_KEY');

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
});

async function createAdminUser() {
  const email = 'admin@zapcrm.com';
  const password = 'senha-segura-123';

  console.log('Criando usuário na autenticação...');
  const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
    email,
    password,
    email_confirm: true
  });

  if (authError && authError.message !== 'User already registered') {
    console.error('Erro ao criar usuário Auth:', authError);
    return;
  }

  // Buscar ID do usuário recém criado (ou existente)
  let userId;
  if (authData?.user) {
    userId = authData.user.id;
  } else {
    // Se já existia, vamos buscar pelo ID
    const { data: usersData } = await supabaseAdmin.auth.admin.listUsers();
    const user = usersData.users.find(u => u.email === email);
    if (user) userId = user.id;
  }

  if (!userId) {
    console.error('Não foi possível encontrar/criar o ID do usuário.');
    return;
  }

  console.log('Criando Organização...');
  const { data: orgData, error: orgError } = await supabaseAdmin
    .from('organizations')
    .upsert({ name: 'Minha Universidade' }, { onConflict: 'name' })
    .select('id')
    .single();

  if (orgError && orgError.code !== '23505') {
    console.log('Aviso ao criar org (pode já existir):', orgError.message);
  }

  const orgId = orgData?.id;

  console.log('Criando Perfil de Admin...');
  await supabaseAdmin
    .from('profiles')
    .upsert({
      id: userId,
      email: email,
      role: 'admin',
      organization_id: orgId,
      first_name: 'Gestor',
      last_name: 'Universidade',
      is_agency_owner: true
    });

  console.log('\\n====================================');
  console.log('✅ CONTA DE TESTE CRIADA COM SUCESSO!');
  console.log('====================================');
  console.log(`Email: ${email}`);
  console.log(`Senha: ${password}`);
  console.log('====================================');
}

createAdminUser();
