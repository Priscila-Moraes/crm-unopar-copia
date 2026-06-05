import React, { useCallback, useEffect, useState } from 'react';
import { Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { SettingsSection } from './SettingsSection';
import { useOptionalToast } from '@/context/ToastContext';

type InternalContact = {
  id: string;
  name: string;
  phone: string | null;
  match_pattern: string | null;
  active: boolean;
  notes: string | null;
};

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error || `HTTP ${res.status}`);
  }
  return body.data ?? body;
}

export const InternalContactsManager: React.FC = () => {
  const { addToast } = useOptionalToast();
  const [contacts, setContacts] = useState<InternalContact[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    phone: '',
    matchPattern: '',
    notes: '',
  });

  const loadContacts = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await fetchJson<InternalContact[]>('/api/settings/internal-contacts');
      setContacts(data);
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'Erro ao carregar contatos internos.', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    void loadContacts();
  }, [loadContacts]);

  const addContact = async () => {
    if (!form.name.trim() || (!form.phone.trim() && !form.matchPattern.trim())) return;
    setIsSaving(true);
    try {
      const created = await fetchJson<InternalContact>('/api/settings/internal-contacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      setContacts((current) => [created, ...current]);
      setForm({ name: '', phone: '', matchPattern: '', notes: '' });
      addToast('Contato interno adicionado.', 'success');
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'Erro ao adicionar contato interno.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const toggleContact = async (contact: InternalContact) => {
    try {
      const updated = await fetchJson<InternalContact>(`/api/settings/internal-contacts/${contact.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: !contact.active }),
      });
      setContacts((current) => current.map((item) => (item.id === contact.id ? updated : item)));
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'Erro ao atualizar contato interno.', 'error');
    }
  };

  const deleteContact = async (contact: InternalContact) => {
    try {
      await fetchJson(`/api/settings/internal-contacts/${contact.id}`, { method: 'DELETE' });
      setContacts((current) => current.filter((item) => item.id !== contact.id));
      addToast('Contato interno removido.', 'info');
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'Erro ao remover contato interno.', 'error');
    }
  };

  return (
    <SettingsSection title="Contatos Internos da Auditoria" icon={ShieldCheck}>
      <p className="mb-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
        Cadastre números ou padrões de identificação da equipe, secretaria, vendedores ou gestores. Esses contatos são ignorados na Análise Gestora para não misturar conversa interna com oportunidade de matrícula.
      </p>

      <div className="mb-6 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/5 dark:bg-black/20">
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Nome</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Ex: Gabriel, Secretaria Saquarema"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-primary-500 dark:border-white/10 dark:bg-black/30 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Telefone</label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="Ex: 5522999999999"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-primary-500 dark:border-white/10 dark:bg-black/30 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Padrão no nome</label>
            <input
              type="text"
              value={form.matchPattern}
              onChange={(e) => setForm({ ...form, matchPattern: e.target.value })}
              placeholder="Ex: secretaria, vendedor, Gabriel"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-primary-500 dark:border-white/10 dark:bg-black/30 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-slate-500">Observação</label>
            <input
              type="text"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Ex: contato interno do polo"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-primary-500 dark:border-white/10 dark:bg-black/30 dark:text-white"
            />
          </div>
        </div>
        <button
          type="button"
          onClick={addContact}
          disabled={isSaving || !form.name.trim() || (!form.phone.trim() && !form.matchPattern.trim())}
          className="mt-4 inline-flex h-10 items-center gap-2 rounded-lg bg-primary-600 px-4 text-sm font-bold text-white shadow-lg shadow-primary-600/20 transition-colors hover:bg-primary-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus size={16} />
          Adicionar contato interno
        </button>
      </div>

      <div className="space-y-2">
        {isLoading && <p className="py-4 text-center text-sm text-slate-500">Carregando contatos internos...</p>}
        {!isLoading && contacts.length === 0 && (
          <p className="py-4 text-center text-sm italic text-slate-500">Nenhum contato interno cadastrado.</p>
        )}
        {contacts.map((contact) => (
          <div
            key={contact.id}
            className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3 transition-colors dark:border-white/10 dark:bg-white/5"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-slate-900 dark:text-white">{contact.name}</p>
              <p className="mt-0.5 text-xs text-slate-500">
                {contact.phone || 'Sem telefone'} {contact.match_pattern ? `· padrão: ${contact.match_pattern}` : ''}
              </p>
              {contact.notes && <p className="mt-1 text-xs text-slate-400">{contact.notes}</p>}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => toggleContact(contact)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  contact.active
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                    : 'bg-slate-100 text-slate-500 dark:bg-white/10'
                }`}
              >
                {contact.active ? 'Ativo' : 'Inativo'}
              </button>
              <button
                type="button"
                onClick={() => deleteContact(contact)}
                className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-900/20"
                title="Remover contato interno"
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        ))}
      </div>
    </SettingsSection>
  );
};
