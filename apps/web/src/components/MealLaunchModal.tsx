import React, { useState, useRef, useEffect } from 'react';
import type { MealWindow, FoodItem, RecipeInput } from '@dieta-ai/core';
import {
  UtensilsCrossed,
  Mic,
  Camera,
  Zap,
  Copy,
  X,
  ChevronRight,
  Lock,
} from 'lucide-react';
import type { LoggedFood, MealMap } from './MealBuilder.js';
import type { AuthUser } from './LoginPage.js';
import { CronometerFoodSelector, type InjectedFoodSelection } from './CronometerFoodSelector.js';
import { TextVoiceMealTab } from './TextVoiceMealTab.js';
import { PhotoMealModal } from './PhotoMealModal.js';
import { QuickMacroModal } from './QuickMacroModal.js';
import { CopyMealModal } from './CopyMealModal.js';

export type MealLaunchTabKey = 'items' | 'text_voice' | 'photo' | 'quick_macro' | 'copy';

const WINDOW_LABELS: Record<MealWindow, string> = {
  breakfast: 'Café da Manhã / Pré-Treino',
  lunch: 'Almoço',
  afternoon_snack: 'Lanche da Tarde',
  dinner_event: 'Jantar / Evento',
};

const TABS: Array<{
  key: MealLaunchTabKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'items', label: 'Itens', icon: UtensilsCrossed },
  { key: 'text_voice', label: 'Texto / Voz (IA)', icon: Mic },
  { key: 'photo', label: 'Foto (IA)', icon: Camera },
  { key: 'quick_macro', label: 'Resumo Macros', icon: Zap },
  { key: 'copy', label: 'Copiar', icon: Copy },
];

export interface MealLaunchModalProps {
  isOpen: boolean;
  windowKey: MealWindow;
  initialTab?: MealLaunchTabKey;
  onClose: () => void;
  meals: MealMap;
  availableFoods: FoodItem[];
  recipes: RecipeInput[];
  onFoodsUpdate?: React.Dispatch<React.SetStateAction<FoodItem[]>>;
  onRegisterFood?: (food: FoodItem) => void;
  onAddFood: (window: MealWindow, item: LoggedFood) => void;
  onCopyMeal: (fromWindow: MealWindow, toWindow: MealWindow, copiedItems?: LoggedFood[]) => void;
  onOpenScanner: () => void;
  onOpenRegisterFood: (initialSearchQuery: string) => void;
  onOpenLogRecipe: (recipe: RecipeInput, targetWindow: MealWindow) => void;
  onLoadMealsForDate?: (date: string) => Promise<MealMap> | MealMap;
  currentUser?: AuthUser | null;
  selectedDate?: string;
  availableHistoryDates?: string[];
  lastInjectedFood?: InjectedFoodSelection | null;
}

/**
 * Modal unificado de lançamento travado em uma janela de refeição específica.
 * Inclui barra de abas horizontal rolável com indicador visual de rolagem para dispositivos móveis.
 */
export const MealLaunchModal: React.FC<MealLaunchModalProps> = ({
  isOpen,
  windowKey,
  initialTab = 'items',
  onClose,
  meals,
  availableFoods,
  recipes,
  onFoodsUpdate,
  onRegisterFood,
  onAddFood,
  onCopyMeal,
  onOpenScanner,
  onOpenRegisterFood,
  onOpenLogRecipe,
  onLoadMealsForDate,
  currentUser,
  selectedDate,
  availableHistoryDates,
  lastInjectedFood,
}) => {
  const [activeTab, setActiveTab] = useState<MealLaunchTabKey>(initialTab);
  const tabListRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, windowKey, initialTab]);

  if (!isOpen) return null;

  const targetLabel = WINDOW_LABELS[windowKey];

  const handleScrollTabsRight = () => {
    if (tabListRef.current) {
      tabListRef.current.scrollBy({ left: 160, behavior: 'smooth' });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="meal-launch-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto"
    >
      <div className="relative w-full max-w-2xl bg-m3-surface-container-high border border-m3-outline-variant rounded-3xl shadow-2xl p-4 sm:p-6 text-m3-on-surface max-h-[92vh] flex flex-col animate-in fade-in zoom-in-95 duration-150">
        {/* Cabeçalho travado na refeição */}
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-m3-outline-variant/50 shrink-0">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2
                id="meal-launch-modal-title"
                className="text-base sm:text-lg font-semibold text-m3-on-surface truncate"
              >
                Lançar em {targetLabel}
              </h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono bg-m3-primary/15 text-m3-primary border border-m3-primary/30 shrink-0">
                <Lock className="w-2.5 h-2.5" />
                Refeição Fixa
              </span>
            </div>
            <p className="text-[11px] text-m3-outline mt-0.5 truncate">
              Todos os itens adicionados neste modal vão direto para {targetLabel}.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="p-1.5 rounded-full text-m3-outline hover:text-m3-on-surface hover:bg-m3-surface-container transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Barra de abas horizontal rolável com indicador explícito de rolagem no mobile */}
        <div className="relative py-3 shrink-0 border-b border-m3-outline-variant/30">
          <div
            ref={tabListRef}
            role="tablist"
            aria-label="Modos de lançamento"
            className="flex items-center gap-1.5 overflow-x-auto scroll-smooth snap-x pr-9 no-scrollbar"
          >
            {TABS.map(tab => {
              const Icon = tab.icon;
              const isSelected = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setActiveTab(tab.key)}
                  className={`shrink-0 snap-start flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-all ${
                    isSelected
                      ? 'bg-m3-primary text-m3-on-primary border-m3-primary shadow-sm'
                      : 'bg-m3-surface-container-low text-m3-on-surface-variant hover:text-m3-on-surface border-m3-outline-variant/60 hover:bg-m3-surface-container'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Fade lateral + botão seta como pista visual de rolagem horizontal */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-7 top-3 bottom-3 w-8 bg-gradient-to-l from-m3-surface-container-high to-transparent sm:hidden"
          />
          <button
            type="button"
            onClick={handleScrollTabsRight}
            aria-label="Rolar abas para a direita"
            title="Mais opções de lançamento"
            className="sm:hidden absolute right-0 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-m3-surface-container border border-m3-outline-variant text-m3-primary shadow-md"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Conteúdo da Aba Selecionada */}
        <div className="flex-1 overflow-y-auto pt-4 pr-0.5">
          {activeTab === 'items' && (
            <CronometerFoodSelector
              targetWindow={windowKey}
              targetWindowLabel={targetLabel}
              foods={availableFoods}
              recipes={recipes}
              currentUser={currentUser}
              onFoodsUpdate={onFoodsUpdate}
              onRegisterFood={onRegisterFood}
              onAddFood={onAddFood}
              onOpenScanner={onOpenScanner}
              onOpenRegisterModal={onOpenRegisterFood}
              onOpenLogRecipe={onOpenLogRecipe}
              lastInjectedFood={lastInjectedFood}
            />
          )}

          {activeTab === 'text_voice' && (
            <TextVoiceMealTab
              windowKey={windowKey}
              onAddFood={onAddFood}
              onSuccessComplete={onClose}
              token={currentUser?.sessionToken}
            />
          )}

          {activeTab === 'photo' && (
            <PhotoMealModal
              isOpen={true}
              embedded={true}
              windowKey={windowKey}
              onClose={onClose}
              onAddFood={onAddFood}
              token={currentUser?.sessionToken}
              userId={currentUser?.id}
            />
          )}

          {activeTab === 'quick_macro' && (
            <QuickMacroModal
              isOpen={true}
              embedded={true}
              windowKey={windowKey}
              onClose={onClose}
              onSave={food => {
                onAddFood(windowKey, food);
                onClose();
              }}
            />
          )}

          {activeTab === 'copy' && (
            <CopyMealModal
              isOpen={true}
              embedded={true}
              lockTargetWindow={true}
              initialSourceWindow={windowKey}
              initialTargetWindow={windowKey}
              currentDate={selectedDate || new Date().toISOString().slice(0, 10)}
              meals={meals}
              onClose={onClose}
              onConfirm={(targetW, copiedItems) => {
                onCopyMeal(windowKey, targetW, copiedItems);
                onClose();
              }}
              onLoadMealsForDate={onLoadMealsForDate}
              currentUser={currentUser}
              availableHistoryDates={availableHistoryDates}
            />
          )}
        </div>
      </div>
    </div>
  );
};
