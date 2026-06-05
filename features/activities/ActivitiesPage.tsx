import React, { useMemo, useState } from 'react';
import { Bot, CalendarCheck2, ClockAlert, ListChecks } from 'lucide-react';
import { useActivitiesController } from './hooks/useActivitiesController';
import { ActivitiesHeader } from './components/ActivitiesHeader';
import { ActivitiesFilters } from './components/ActivitiesFilters';
import { ActivitiesList } from './components/ActivitiesList';
import { ActivitiesCalendar } from './components/ActivitiesCalendar';
import { ActivityFormModal } from './components/ActivityFormModal';
import { BulkActionsToolbar } from './components/BulkActionsToolbar';
import { useToast } from '@/context/ToastContext';

/**
 * Componente React `ActivitiesPage`.
 * @returns {Element} Retorna um valor do tipo `Element`.
 */
export const ActivitiesPage: React.FC = () => {
    const {
        viewMode,
        setViewMode,
        searchTerm,
        setSearchTerm,
        filterType,
        setFilterType,
        dateFilter,
        currentDate,
        setCurrentDate,
        isModalOpen,
        setIsModalOpen,
        editingActivity,
        formData,
        setFormData,
        scopedActivities,
        filteredActivities,
        deals,
        contacts,
        companies,
        instances,
        selectedInstanceId,
        setSelectedInstanceId,
        getActivityInstanceName,
        handleNewActivity,
        handleEditActivity,
        handleDeleteActivity,
        handleToggleComplete,
        handleSubmit
    } = useActivitiesController();

    const { addToast } = useToast();
    const [selectedActivities, setSelectedActivities] = useState<Set<string>>(new Set());

    const summaryItems = useMemo(() => {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);

        const manualActivities = scopedActivities.filter((activity) => activity.type !== 'STATUS_CHANGE');
        const pendingManual = manualActivities.filter((activity) => !activity.completed);
        const todayManual = pendingManual.filter((activity) => {
            const ts = Date.parse(activity.date);
            return ts >= today.getTime() && ts < tomorrow.getTime();
        });
        const overdueManual = pendingManual.filter((activity) => Date.parse(activity.date) < today.getTime());
        const systemHistory = scopedActivities.filter((activity) => activity.type === 'STATUS_CHANGE');

        return [
            {
                label: 'Pendentes',
                value: pendingManual.length,
                helper: 'tarefas manuais abertas',
                Icon: ListChecks,
                className: 'text-primary-400 bg-primary-500/10 border-primary-500/20',
            },
            {
                label: 'Hoje',
                value: todayManual.length,
                helper: 'tarefas para hoje',
                Icon: CalendarCheck2,
                className: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
            },
            {
                label: 'Atrasadas',
                value: overdueManual.length,
                helper: 'precisam de atenção',
                Icon: ClockAlert,
                className: 'text-amber-300 bg-amber-500/10 border-amber-500/20',
            },
            {
                label: 'Histórico automático',
                value: systemHistory.length,
                helper: 'movimentos da I.A./CRM',
                Icon: Bot,
                className: 'text-violet-300 bg-violet-500/10 border-violet-500/20',
            },
        ];
    }, [scopedActivities]);

    const handleSelectActivity = (id: string, selected: boolean) => {
        setSelectedActivities(prev => {
            const newSet = new Set(prev);
            if (selected) {
                newSet.add(id);
            } else {
                newSet.delete(id);
            }
            return newSet;
        });
    };

    const handleClearSelection = () => {
        setSelectedActivities(new Set());
    };

    const handleCompleteAll = () => {
        selectedActivities.forEach(id => {
            handleToggleComplete(id);
        });
        addToast(`${selectedActivities.size} atividades concluídas!`, 'success');
        handleClearSelection();
    };

    const handleSnoozeAll = () => {
        // In a real app, this would update the date of each activity
        addToast(`${selectedActivities.size} atividades adiadas para amanhã!`, 'success');
        handleClearSelection();
    };

    return (
        <div className="p-8 max-w-400 mx-auto">
            <ActivitiesHeader
                viewMode={viewMode}
                setViewMode={setViewMode}
                onNewActivity={handleNewActivity}
                dateFilter={dateFilter}
            />

            {viewMode === 'list' ? (
                <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 mb-6">
                        {summaryItems.map(({ label, value, helper, Icon, className }) => (
                            <div
                                key={label}
                                className="flex items-center justify-between rounded-xl border border-slate-200 bg-white/80 p-4 dark:border-white/10 dark:bg-dark-card/80"
                            >
                                <div>
                                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                        {label}
                                    </p>
                                    <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{value}</p>
                                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{helper}</p>
                                </div>
                                <div className={`flex h-11 w-11 items-center justify-center rounded-xl border ${className}`}>
                                    <Icon size={20} />
                                </div>
                            </div>
                        ))}
                    </div>
                    <ActivitiesFilters
                        searchTerm={searchTerm}
                        setSearchTerm={setSearchTerm}
                        filterType={filterType}
                        setFilterType={setFilterType}
                        instances={instances}
                        selectedInstanceId={selectedInstanceId}
                        setSelectedInstanceId={setSelectedInstanceId}
                    />
                    <ActivitiesList
                        activities={filteredActivities}
                        deals={deals}
                        contacts={contacts}
                        companies={companies}
                        getActivityInstanceName={getActivityInstanceName}
                        onToggleComplete={handleToggleComplete}
                        onEdit={handleEditActivity}
                        onDelete={handleDeleteActivity}
                        selectedActivities={selectedActivities}
                        onSelectActivity={handleSelectActivity}
                    />
                </>
            ) : (
                <ActivitiesCalendar
                    activities={filteredActivities}
                    deals={deals}
                    currentDate={currentDate}
                    setCurrentDate={setCurrentDate}
                />
            )}

            <ActivityFormModal
                isOpen={isModalOpen}
                onClose={() => setIsModalOpen(false)}
                onSubmit={handleSubmit}
                formData={formData}
                setFormData={setFormData}
                editingActivity={editingActivity}
                deals={deals}
            />

            <BulkActionsToolbar
                selectedCount={selectedActivities.size}
                onCompleteAll={handleCompleteAll}
                onSnoozeAll={handleSnoozeAll}
                onClearSelection={handleClearSelection}
            />
        </div>
    );
};
