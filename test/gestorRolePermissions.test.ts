import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('gestor role permissions', () => {
  it('keeps operational actions available while restricting admin-only controls', () => {
    const contactsSource = readFileSync(
      join(process.cwd(), 'features/contacts/components/ContactsList.tsx'),
      'utf8',
    );
    const pipelineSource = readFileSync(
      join(process.cwd(), 'features/boards/components/PipelineView.tsx'),
      'utf8',
    );
    const messageThreadSource = readFileSync(
      join(process.cwd(), 'features/whatsapp/components/MessageThread.tsx'),
      'utf8',
    );
    const dealDetailSource = readFileSync(
      join(process.cwd(), 'features/boards/components/Modals/DealDetailModal.tsx'),
      'utf8',
    );
    const settingsSource = readFileSync(
      join(process.cwd(), 'features/settings/SettingsPage.tsx'),
      'utf8',
    );
    const usersRouteSource = readFileSync(
      join(process.cwd(), 'app/api/admin/users/route.ts'),
      'utf8',
    );
    const evolutionRouteSource = readFileSync(
      join(process.cwd(), 'app/api/settings/evolution/route.ts'),
      'utf8',
    );

    expect(contactsSource).toContain("profile?.role === 'admin'");
    expect(contactsSource).toContain('Trash2');
    expect(contactsSource).toContain('nextStatus');

    expect(pipelineSource).toContain('isAdmin ? handleEditBoard : undefined');
    expect(pipelineSource).toContain('isAdmin ? handleDeleteBoard : undefined');
    expect(pipelineSource).toContain('isAdmin ? () => setIsWizardOpen(true) : undefined');

    expect(dealDetailSource).toContain("const isAdmin = profile?.role === 'admin'");
    expect(dealDetailSource).toContain('{isAdmin && (');
    expect(dealDetailSource).toContain('Excluir Negócio');

    expect(messageThreadSource).toContain("profile?.role === 'admin'");

    expect(settingsSource).toContain("...(isAdmin ? [{ id: 'data'");
    expect(settingsSource).toContain("...(isAdmin ? [{ id: 'users'");

    expect(usersRouteSource).toContain("me.role !== 'admin'");
    expect(usersRouteSource).not.toContain("me.role !== 'admin' && me.role !== 'gestor'");

    expect(evolutionRouteSource).toContain("return json({ error: 'Unauthorized' }, 401)");
    expect(evolutionRouteSource).not.toContain('FALLBACK_ORG_ID');
    expect(evolutionRouteSource).not.toContain('createStaticAdminClient');
  });
});
