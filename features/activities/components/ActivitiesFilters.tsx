import React from 'react';
import { Search, Filter, MapPin } from 'lucide-react';
import { Activity } from '@/types';
import { WhatsAppInstance } from '@/types/whatsapp';

interface ActivitiesFiltersProps {
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  filterType: Activity['type'] | 'ALL';
  setFilterType: (type: Activity['type'] | 'ALL') => void;
  instances: WhatsAppInstance[];
  selectedInstanceId: string;
  setSelectedInstanceId: (instanceId: string) => void;
}

/**
 * Componente React `ActivitiesFilters`.
 *
 * @param {ActivitiesFiltersProps} {
  searchTerm,
  setSearchTerm,
  filterType,
  setFilterType,
} - Parâmetro `{
  searchTerm,
  setSearchTerm,
  filterType,
  setFilterType,
}`.
 * @returns {Element} Retorna um valor do tipo `Element`.
 */
export const ActivitiesFilters: React.FC<ActivitiesFiltersProps> = ({
  searchTerm,
  setSearchTerm,
  filterType,
  setFilterType,
  instances,
  selectedInstanceId,
  setSelectedInstanceId,
}) => {
  return (
    <div className="mb-6 grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_260px_240px]">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={20} />
        <input
          type="text"
          placeholder="Buscar tarefas, contatos ou movimentações..."
          className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-dark-card border border-slate-200 dark:border-white/10 rounded-xl outline-none focus:ring-2 focus:ring-primary-500 text-slate-900 dark:text-white"
          value={searchTerm}
          onChange={e => setSearchTerm(e.target.value)}
        />
      </div>
      <div className="relative">
        <MapPin className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
        <select
          className="w-full appearance-none rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-slate-900 outline-none focus:ring-2 focus:ring-primary-500 dark:border-white/10 dark:bg-dark-card dark:text-white"
          value={selectedInstanceId}
          onChange={e => setSelectedInstanceId(e.target.value)}
        >
          <option value="ALL">Todos os polos</option>
          {instances.map((instance) => (
            <option key={instance.id} value={instance.id}>
              {instance.name}
            </option>
          ))}
        </select>
      </div>
      <div className="relative">
        <Filter className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
        <select
          className="w-full appearance-none rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-slate-900 outline-none focus:ring-2 focus:ring-primary-500 dark:border-white/10 dark:bg-dark-card dark:text-white"
          value={filterType}
          onChange={e => setFilterType(e.target.value as Activity['type'] | 'ALL')}
        >
          <option value="ALL">Tudo</option>
          <option value="TASK">Tarefas manuais</option>
          <option value="NOTE">Notas internas</option>
          <option value="STATUS_CHANGE">Histórico da I.A./CRM</option>
        </select>
      </div>
    </div>
  );
};
