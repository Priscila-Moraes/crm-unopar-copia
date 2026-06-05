import React, { useMemo, useState } from 'react';
import { useInboxController } from './hooks/useInboxController';
import { ViewModeToggle } from './components/ViewModeToggle';
import { InboxOverviewView } from './components/InboxOverviewView';
import { InboxListView } from './components/InboxListView';
import { InboxFocusView } from './components/InboxFocusView';
import { DebugFillButton } from '@/components/debug/DebugFillButton';

/**
 * Componente React `InboxPage`.
 * @returns {Element} Retorna um valor do tipo `Element`.
 */
export const InboxPage: React.FC = () => {
  // Controla “intenção” ao abrir a Lista (ex.: abrir já com sugestões expandidas)
  const [listPreset, setListPreset] = useState<'default' | 'suggestions-expanded'>('default');

  const {
    // View Mode
    viewMode,
    setViewMode,

    // Escopo por polo
    instances,
    selectedInstanceId,
    selectedInstanceName,
    setSelectedInstanceId,

    // Atividades
    overdueActivities,
    todayMeetings,
    todayTasks,
    upcomingActivities,

    // Sugestões IA
    aiSuggestions,

    // Filtros rápidos
    activeFilter,
    inboxQuickFilterCounts,
    filteredInboxConversations,
    toggleQuickFilter,
    clearQuickFilter,

    // Focus Mode
    focusQueue,
    focusIndex,
    setFocusIndex,
    currentFocusItem,
    handleFocusNext,
    handleFocusPrev,
    handleFocusSkip,
    handleFocusDone,
    handleFocusSnooze,

    // Handlers Atividades
    handleCompleteActivity,
    handleSnoozeActivity,
    handleDiscardActivity,

    // Handlers Sugestões
    handleAcceptSuggestion,
    handleDismissSuggestion,
    handleSnoozeSuggestion,
    seedInboxDebug,
  } = useInboxController();

  const listDefaults = useMemo(
    () => ({
      suggestionsDefaultOpen: true,
      suggestionsDefaultShowAll: listPreset === 'suggestions-expanded',
    }),
    [listPreset]
  );

  return (
    <div className="max-w-6xl mx-auto py-8 px-6">
      {/* Header */}
      <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white font-display tracking-tight">
            Tarefas e histórico
          </h1>
          <p className="text-slate-500 dark:text-slate-400">
            Pendências manuais e movimentações da I.A./CRM por polo.
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-500">
            Escopo atual: {selectedInstanceName}
          </p>
          <div className="mt-4 flex gap-2">
            <DebugFillButton onClick={seedInboxDebug} label="Seed Inbox" variant="secondary" />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-start gap-3 md:justify-end">
          <label htmlFor="inbox-instance-filter" className="sr-only">
            Filtrar tarefas e histórico por polo
          </label>
          <select
            id="inbox-instance-filter"
            value={selectedInstanceId}
            onChange={(event) => setSelectedInstanceId(event.target.value)}
            className="h-11 min-w-[230px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none transition focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 dark:border-white/10 dark:bg-slate-950 dark:text-white"
          >
            <option value="ALL">Todos os polos</option>
            {instances.map(instance => (
              <option key={instance.id} value={instance.id}>
                {instance.name}
              </option>
            ))}
          </select>
          <ViewModeToggle mode={viewMode} onChange={setViewMode} />
        </div>
      </div>

      {/* Views */}
      {viewMode === 'overview' ? (
        <InboxOverviewView
          selectedInstanceName={selectedInstanceName}
          overdueActivities={overdueActivities}
          todayMeetings={todayMeetings}
          todayTasks={todayTasks}
          upcomingActivities={upcomingActivities}
          aiSuggestions={aiSuggestions}
          activeFilter={activeFilter}
          quickFilterCounts={inboxQuickFilterCounts}
          onGoToList={() => {
            clearQuickFilter();
            setListPreset('default');
            setViewMode('list');
          }}
          onStartFocus={() => {
            setFocusIndex(0);
            setViewMode('focus');
          }}
          onAcceptSuggestion={handleAcceptSuggestion}

          onOpenOverdue={() => {
            toggleQuickFilter('atrasados');
            setListPreset('default');
            setViewMode('list');
          }}
          onOpenToday={() => {
            toggleQuickFilter('hoje');
            setListPreset('default');
            setViewMode('list');
          }}
          onOpenCriticalSuggestions={() => {
            toggleQuickFilter('criticos');
            setListPreset('suggestions-expanded');
            setViewMode('list');
          }}
          onOpenPending={() => {
            toggleQuickFilter('pendencias');
            setListPreset('default');
            setViewMode('list');
          }}
        />
      ) : viewMode === 'list' ? (
        <InboxListView
          overdueActivities={overdueActivities}
          todayMeetings={todayMeetings}
          todayTasks={todayTasks}
          upcomingActivities={upcomingActivities}
          aiSuggestions={aiSuggestions}
          activeFilter={activeFilter}
          filteredConversations={filteredInboxConversations}
          onClearFilter={clearQuickFilter}
          onCompleteActivity={handleCompleteActivity}
          onSnoozeActivity={handleSnoozeActivity}
          onDiscardActivity={handleDiscardActivity}
          onAcceptSuggestion={handleAcceptSuggestion}
          onDismissSuggestion={handleDismissSuggestion}
          onSnoozeSuggestion={handleSnoozeSuggestion}
          suggestionsDefaultOpen={listDefaults.suggestionsDefaultOpen}
          suggestionsDefaultShowAll={listDefaults.suggestionsDefaultShowAll}
          onSelectActivity={(id) => {
            const index = focusQueue.findIndex(item => item.id === id);
            if (index !== -1) {
              setFocusIndex(index);
              setViewMode('focus');
            }
          }}
        />
      ) : (
        <InboxFocusView
          currentItem={currentFocusItem}
          currentIndex={focusIndex}
          totalItems={focusQueue.length}
          onDone={handleFocusDone}
          onSnooze={handleFocusSnooze}
          onSkip={handleFocusSkip}
          onPrev={handleFocusPrev}
          onNext={handleFocusNext}
        />
      )}
    </div>
  );
};
