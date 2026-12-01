import React, { useState, useEffect } from 'react';
import {
  type MealWindow,
  PREPOPULATED_FOODS,
  type FoodItem,
  searchFoodItems,
  type RecipeInput,
} from '@dieta-ai/core';
import {
  Plus,
  Trash2,
  Sparkles,
  UtensilsCrossed,
  Sun,
  Sunrise,
  Sunset,
  Moon,
  PlusCircle,
  ChefHat,
  Pencil,
  Check,
  X,
  ChevronDown,
  ChevronUp,
  Search,
} from 'lucide-react';
import { FoodRegistrationModal } from './FoodRegistrationModal.js';
import { BarcodeScannerModal } from './BarcodeScannerModal.js';
import { ProteinAutocompleteModal } from './ProteinAutocompleteModal.js';
import { RecipeListModal } from './RecipeListModal.js';
import { RecipeBuilderModal } from './RecipeBuilderModal.js';
import { LogRecipeModal } from './LogRecipeModal.js';
import { CronometerFoodSelector, type InjectedFoodSelection } from './CronometerFoodSelector.js';
import { MealLaunchModal } from './MealLaunchModal.js';
import type { AuthUser } from './LoginPage.js';

export interface LoggedFood {
  id: string;
  foodId: string;
  name: string;
  grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
}

export type MealMap = Record<MealWindow, LoggedFood[]>;

interface MealBuilderProps {
  meals: MealMap;
  availableFoods?: FoodItem[];
  recipes?: RecipeInput[];
  onAddFood: (window: MealWindow, item: LoggedFood) => void;
  onRemoveFood: (window: MealWindow, itemId: string) => void;
  onUpdateFood?: (window: MealWindow, item: LoggedFood) => void;
  onCopyMeal: (fromWindow: MealWindow, toWindow: MealWindow, copiedItems?: LoggedFood[]) => void;
  onAutoCompleteProtein?: (source: 'sassami' | 'whey_growth') => void;
  onRegisterFood?: (food: FoodItem) => void;
  onSaveRecipe?: (recipe: RecipeInput) => void;
  onDeleteRecipe?: (recipeId: string) => void;
  missingProtein: number;
  remainingCalories: number;
  currentUser?: AuthUser | null;
  selectedDate?: string;
  onLoadMealsForDate?: (date: string) => Promise<MealMap> | MealMap;
  availableHistoryDates?: string[];
}

const WINDOW_META: Record<
  MealWindow,
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  breakfast: { label: 'Café da Manhã / Pré-Treino', icon: Sunrise },
  lunch: { label: 'Almoço', icon: Sun },
  afternoon_snack: { label: 'Lanche da Tarde', icon: Sunset },
  dinner_event: { label: 'Jantar / Evento', icon: Moon },
};

const FREQUENT_PRESETS_BY_WINDOW: Record<MealWindow, string[]> = {
  breakfast: ['ovos_inteiros', 'claras_pasteurizadas', 'pao_integral', 'cafe_especial'],
  lunch: ['sassami', 'feijao_preto', 'arroz_branco', 'batata_doce'],
  afternoon_snack: ['whey_growth_30g', 'ovos_inteiros', 'pao_integral'],
  dinner_event: ['sassami', 'batata_doce', 'pizza_calabresa', 'salgadinho_festa'],
};

export const MealBuilder: React.FC<MealBuilderProps> = ({
  meals,
  availableFoods,
  recipes = [],
  onAddFood,
  onRemoveFood,
  onUpdateFood,
  onCopyMeal,
  onAutoCompleteProtein,
  onRegisterFood,
  onSaveRecipe,
  onDeleteRecipe,
  missingProtein,
  remainingCalories,
  currentUser,
  selectedDate,
  onLoadMealsForDate,
  availableHistoryDates,
}) => {
  const [internalFoods, setInternalFoods] = useState<FoodItem[]>(() => {
    return availableFoods && availableFoods.length > 0 ? availableFoods : PREPOPULATED_FOODS;
  });

  const [activeWindow, setActiveWindow] = useState<MealWindow>('lunch');
  const [isGlobalLauncherExpanded, setIsGlobalLauncherExpanded] = useState<boolean>(false);
  const [launchModalWindow, setLaunchModalWindow] = useState<MealWindow | null>(null);
  const [logRecipeTargetWindow, setLogRecipeTargetWindow] = useState<MealWindow>('lunch');

  // Gestão de Receitas Compostas (Módulo 3)
  const [isRecipeListOpen, setIsRecipeListOpen] = useState<boolean>(false);
  const [isRecipeBuilderOpen, setIsRecipeBuilderOpen] = useState<boolean>(false);
  const [isLogRecipeOpen, setIsLogRecipeOpen] = useState<boolean>(false);
  const [editingRecipe, setEditingRecipe] = useState<RecipeInput | null>(null);
  const [recipeToLog, setRecipeToLog] = useState<RecipeInput | null>(null);

  // Cadastro, Scanner e Auto-Completar Proteína
  const [registerInitialName, setRegisterInitialName] = useState<string>('');
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState<boolean>(false);
  const [isScannerOpen, setIsScannerOpen] = useState<boolean>(false);
  const [isProteinModalOpen, setIsProteinModalOpen] = useState<boolean>(false);
  const [prefillBarcode, setPrefillBarcode] = useState<string>('');
  const [lastInjectedFood, setLastInjectedFood] = useState<InjectedFoodSelection | null>(null);

  // Edição de porção de itens já lançados
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editingGrams, setEditingGrams] = useState<string>('');

  const handleStartEditItem = (item: LoggedFood) => {
    setEditingItemId(item.id);
    setEditingGrams(String(item.grams));
  };

  const handleCancelEditItem = () => {
    setEditingItemId(null);
    setEditingGrams('');
  };

  const handleSaveEditItem = (windowKey: MealWindow, item: LoggedFood) => {
    const newGrams = Math.max(1, Number(editingGrams) || item.grams);
    const food =
      internalFoods.find(f => f.id === item.foodId) ||
      PREPOPULATED_FOODS.find(f => f.id === item.foodId);

    let updatedFood: LoggedFood;
    if (food) {
      const factor = newGrams / 100;
      updatedFood = {
        ...item,
        grams: newGrams,
        calories: Math.round(food.caloriesPer100g * factor),
        protein: Math.round(food.proteinPer100g * factor * 10) / 10,
        carbs: Math.round(food.carbsPer100g * factor * 10) / 10,
        fat: Math.round(food.fatPer100g * factor * 10) / 10,
        fiber: Math.round((food.fiberPer100g ?? 0) * factor * 10) / 10,
      };
    } else {
      const ratio = item.grams > 0 ? newGrams / item.grams : 1;
      updatedFood = {
        ...item,
        grams: newGrams,
        calories: Math.round(item.calories * ratio),
        protein: Math.round(item.protein * ratio * 10) / 10,
        carbs: Math.round(item.carbs * ratio * 10) / 10,
        fat: Math.round(item.fat * ratio * 10) / 10,
        fiber: Math.round((item.fiber ?? 0) * ratio * 10) / 10,
      };
    }

    onUpdateFood?.(windowKey, updatedFood);
    setEditingItemId(null);
    setEditingGrams('');
  };

  useEffect(() => {
    if (availableFoods && availableFoods.length > 0) {
      setInternalFoods(availableFoods);
    }
  }, [availableFoods]);

  const handleBarcodeScanned = async (code: string) => {
    // 1. Consulta em primeiro lugar o nosso banco de dados local
    const localMatches = searchFoodItems(internalFoods, code, currentUser?.id);
    if (localMatches.length > 0) {
      const found = localMatches[0]!;
      setLastInjectedFood({
        food: found,
        feedbackMessage: `Alimento encontrado no banco local: ${found.name}`,
        nonce: Date.now(),
      });
      return;
    }

    // 2. Não encontrado localmente: consulta a API (cache do Firestore / Open Food Facts)
    try {
      let offFood: FoodItem | null = null;
      const headers: Record<string, string> = {};
      if (currentUser?.id) headers['x-user-id'] = currentUser.id;
      if (currentUser?.sessionToken) headers['authorization'] = `Bearer ${currentUser.sessionToken}`;

      const barcodeRes = await fetch(`/api/v1/foods/barcode/${encodeURIComponent(code)}`, { headers });
      if (barcodeRes.ok) {
        const barcodeData = await barcodeRes.json();
        if (barcodeData.food) {
          offFood = barcodeData.food;
        }
      }

      if (!offFood) {
        const searchRes = await fetch(`/api/v1/foods/search?q=${encodeURIComponent(code)}`, { headers });
        if (searchRes.ok) {
          const searchData = await searchRes.json();
          if (searchData.foods && searchData.foods.length > 0) {
            offFood = searchData.foods[0];
          }
        }
      }

      if (offFood) {
        setInternalFoods(prev => {
          if (prev.some(f => f.id === offFood!.id)) return prev;
          return [offFood!, ...prev];
        });
        onRegisterFood?.(offFood);
        setLastInjectedFood({
          food: offFood,
          feedbackMessage: `Alimento encontrado e salvo no banco de dados: ${offFood.name}`,
          nonce: Date.now(),
        });
      } else {
        setPrefillBarcode(code);
        setIsRegisterModalOpen(true);
      }
    } catch {
      setPrefillBarcode(code);
      setIsRegisterModalOpen(true);
    }
  };

  const handleSaveCustomFood = (newFood: FoodItem) => {
    const foodWithUser: FoodItem = {
      ...newFood,
      userId: newFood.userId || currentUser?.id,
      isValidated: newFood.isValidated ?? false,
    };
    setInternalFoods(prev => [foodWithUser, ...prev]);
    onRegisterFood?.(foodWithUser);
    setLastInjectedFood({
      food: foodWithUser,
      feedbackMessage: `Alimento "${foodWithUser.name}" cadastrado com sucesso!`,
      nonce: Date.now(),
    });
  };

  const handleAddFrequentChip = (window: MealWindow, foodId: string) => {
    const food =
      internalFoods.find(f => f.id === foodId) || PREPOPULATED_FOODS.find(f => f.id === foodId);
    if (!food) return;

    const grams = food.servingSizeGrams || 100;
    const factor = grams / 100;
    const newFood: LoggedFood = {
      id: `${food.id}_${Date.now()}`,
      foodId: food.id,
      name: food.name,
      grams,
      calories: Math.round(food.caloriesPer100g * factor),
      protein: Math.round(food.proteinPer100g * factor * 10) / 10,
      carbs: Math.round(food.carbsPer100g * factor * 10) / 10,
      fat: Math.round(food.fatPer100g * factor * 10) / 10,
      fiber: Math.round((food.fiberPer100g ?? 0) * factor * 10) / 10,
    };
    onAddFood(window, newFood);
  };

  return (
    <div className="space-y-6">
      {/* Barra Superior Compacta de Atalhos Globais + Lançamento Rápido Colapsável (Fechado por Padrão) */}
      <div className="bg-m3-surface-container rounded-2xl p-4 border border-m3-outline-variant shadow-md">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <UtensilsCrossed className="w-4 h-4 text-m3-primary shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-m3-on-surface">
                Diário Alimentar & Atalhos
              </h3>
              <p className="text-[11px] text-m3-outline">
                Toque em &quot;+ Lançar&quot; dentro de cada refeição para registrar sem erro de janela.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Botão Colapsável do Lançamento Rápido Global */}
            <button
              type="button"
              aria-expanded={isGlobalLauncherExpanded}
              onClick={() => setIsGlobalLauncherExpanded(prev => !prev)}
              className="flex items-center gap-1.5 bg-m3-surface-container-high hover:bg-m3-surface-variant border border-m3-outline-variant text-xs text-m3-on-surface font-medium px-3 py-1.5 rounded-xl transition-all shadow-sm"
            >
              <Search className="w-3.5 h-3.5 text-m3-primary" />
              <span>Busca Rápida Global</span>
              {isGlobalLauncherExpanded ? (
                <ChevronUp className="w-3.5 h-3.5 text-m3-outline" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-m3-outline" />
              )}
            </button>

            {/* Botão Gerenciar Receitas */}
            <button
              type="button"
              onClick={() => setIsRecipeListOpen(true)}
              className="flex items-center gap-1.5 bg-m3-surface-container-high hover:bg-m3-surface-variant border border-m3-outline-variant text-xs text-amber-300 font-medium px-3 py-1.5 rounded-xl transition-all shadow-sm"
              aria-label="Minhas Receitas"
            >
              <ChefHat className="w-3.5 h-3.5 text-amber-400" />
              <span>Receitas ({recipes.length})</span>
            </button>

            {/* Botão Cadastrar Novo Alimento */}
            <button
              type="button"
              onClick={() => {
                setRegisterInitialName('');
                setIsRegisterModalOpen(true);
              }}
              className="flex items-center gap-1.5 bg-m3-surface-container-high hover:bg-m3-surface-variant border border-m3-outline-variant text-xs text-m3-primary font-medium px-3 py-1.5 rounded-xl transition-all shadow-sm"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>+ Novo Alimento</span>
            </button>

            {/* Botão Auto-Completar Proteína */}
            <button
              type="button"
              onClick={() => setIsProteinModalOpen(true)}
              className="flex items-center gap-1.5 bg-m3-primary text-m3-on-primary font-medium text-xs px-3 py-1.5 rounded-xl hover:bg-m3-primary/90 shadow transition-all"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Auto-Completar Proteína
              {missingProtein > 0 && (
                <span className="font-mono text-[11px] opacity-90">
                  ({missingProtein}g / {remainingCalories} kcal)
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Painel Colapsável Global (Fechado por Padrão) */}
        {isGlobalLauncherExpanded && (
          <div className="mt-4 pt-4 border-t border-m3-outline-variant/50 space-y-4">
            <div className="p-3 bg-m3-surface-container-low border border-m3-outline-variant/60 rounded-xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="window-select"
                    className="text-xs font-mono text-m3-primary uppercase font-bold tracking-wider"
                  >
                    Janela de Refeição:
                  </label>
                  <select
                    id="window-select"
                    aria-label="Janela de Refeição"
                    value={activeWindow}
                    onChange={e => setActiveWindow(e.target.value as MealWindow)}
                    className="bg-m3-surface-container-high border border-m3-outline-variant rounded-xl px-3 py-1.5 text-xs text-m3-on-surface font-semibold focus:outline-none focus:border-m3-primary"
                  >
                    {Object.entries(WINDOW_META).map(([key, meta]) => (
                      <option key={key} value={key}>
                        {meta.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="text-[11px] text-m3-outline font-mono">
                  Alimentos sugeridos atualizados para:{' '}
                  <span className="text-m3-on-surface font-medium">{WINDOW_META[activeWindow].label}</span>
                </div>
              </div>
            </div>

            <CronometerFoodSelector
              targetWindow={activeWindow}
              targetWindowLabel={WINDOW_META[activeWindow].label}
              foods={internalFoods}
              recipes={recipes}
              currentUser={currentUser}
              onFoodsUpdate={setInternalFoods}
              onRegisterFood={onRegisterFood}
              onAddFood={onAddFood}
              onOpenScanner={() => setIsScannerOpen(true)}
              onOpenRegisterModal={initialName => {
                setRegisterInitialName(initialName);
                setIsRegisterModalOpen(true);
              }}
              onOpenLogRecipe={(rec, targetW) => {
                setRecipeToLog(rec);
                setLogRecipeTargetWindow(targetW);
                setIsLogRecipeOpen(true);
              }}
              lastInjectedFood={lastInjectedFood}
            />
          </div>
        )}
      </div>

      {/* Grade com as 4 Janelas Práticas */}
      <div className="space-y-4">
        {(Object.keys(WINDOW_META) as MealWindow[]).map(windowKey => {
          const meta = WINDOW_META[windowKey];
          const Icon = meta.icon;
          const items = (meals && meals[windowKey]) || [];

          const totalCalories = items.reduce((acc, i) => acc + i.calories, 0);
          const totalProtein = Math.round(items.reduce((acc, i) => acc + i.protein, 0) * 10) / 10;
          const totalCarbs = Math.round(items.reduce((acc, i) => acc + i.carbs, 0) * 10) / 10;
          const totalFat = Math.round(items.reduce((acc, i) => acc + i.fat, 0) * 10) / 10;

          const frequentFoodIds = FREQUENT_PRESETS_BY_WINDOW[windowKey];

          return (
            <div
              key={windowKey}
              className="bg-m3-surface-container rounded-2xl p-4 border border-m3-outline-variant shadow"
            >
              {/* Header da Janela */}
              <div
                data-testid={`meal-window-header-${windowKey}`}
                className="flex items-center justify-between gap-2 pb-3 border-b border-m3-outline-variant/50"
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="p-2 sm:p-2.5 rounded-xl bg-m3-surface-container-high text-m3-primary shrink-0">
                    <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h4 className="text-sm sm:text-base font-semibold text-m3-on-surface truncate">
                      {meta.label}
                    </h4>
                    <div className="text-xs font-mono text-m3-outline truncate">
                      {totalCalories} kcal • {totalProtein}g P • {totalCarbs}g C • {totalFat}g G
                    </div>
                  </div>
                </div>

                {/* Botão Único de Lançamento da Refeição */}
                <button
                  type="button"
                  onClick={() => setLaunchModalWindow(windowKey)}
                  aria-label={`Lançar em ${meta.label}`}
                  title={`Lançar em ${meta.label}`}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-m3-primary text-m3-on-primary hover:bg-m3-primary/90 text-xs font-semibold shadow-sm transition-all shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Lançar</span>
                </button>
              </div>

              {/* Sugestões Contextuais (Alimentos Frequentes da Janela) */}
              <div className="flex flex-wrap items-center gap-1.5 mt-3 mb-2">
                <span className="text-xs text-m3-outline font-mono uppercase mr-1">
                  Frequentes:
                </span>
                {frequentFoodIds.map(fId => {
                  const food =
                    internalFoods.find(f => f.id === fId) ||
                    PREPOPULATED_FOODS.find(f => f.id === fId);
                  if (!food) return null;
                  return (
                    <button
                      key={fId}
                      type="button"
                      onClick={() => handleAddFrequentChip(windowKey, fId)}
                      className="text-xs bg-m3-surface-container-low hover:bg-m3-surface-container-high border border-m3-outline-variant/60 text-m3-on-surface px-2.5 py-1 rounded-full transition-colors flex items-center gap-1"
                    >
                      <span>+ {food.name.split(' ')[0]}</span>
                      <span className="text-m3-outline text-xs font-mono">
                        ({food.proteinPer100g}g P)
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Itens Lançados */}
              {items.length === 0 ? (
                <p className="text-xs text-m3-outline/60 italic py-2">
                  Nenhum alimento lançado nesta janela.
                </p>
              ) : (
                <div className="divide-y divide-m3-outline-variant/30">
                  {items.map(item => {
                    const isEditing = editingItemId === item.id;
                    return (
                      <div
                        key={item.id}
                        className="py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        {isEditing ? (
                          <div className="flex-1 flex flex-wrap items-center gap-2">
                            <span className="font-medium text-m3-on-surface truncate max-w-[140px] sm:max-w-[200px]">
                              {item.name}:
                            </span>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min="1"
                                max="5000"
                                autoFocus
                                aria-label="Editar gramas"
                                value={editingGrams}
                                onFocus={e => e.currentTarget.select()}
                                onChange={e => setEditingGrams(e.target.value)}
                                className="w-20 bg-m3-surface border border-m3-primary rounded-lg px-2 py-1 text-xs font-mono text-m3-on-surface focus:outline-none"
                              />
                              <span className="text-[11px] text-m3-outline font-mono">g</span>
                              <button
                                type="button"
                                aria-label="Salvar porção"
                                title="Salvar porção"
                                onClick={() => handleSaveEditItem(windowKey, item)}
                                className="p-1 rounded-lg bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30 transition-colors"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label="Cancelar edição"
                                title="Cancelar edição"
                                onClick={handleCancelEditItem}
                                className="p-1 rounded-lg text-m3-outline hover:text-m3-on-surface hover:bg-m3-surface-variant transition-colors"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="min-w-0 flex-1">
                            <div className="font-medium text-m3-on-surface truncate">
                              {item.name}{' '}
                              <span className="font-mono text-m3-outline font-normal">
                                ({item.grams}g)
                              </span>
                            </div>
                            <div className="font-mono text-xs text-m3-outline truncate">
                              {item.calories} kcal • {item.protein}g P • {item.carbs}g C • {item.fat}g G
                              • {item.fiber ?? 0}g Fibra
                            </div>
                          </div>
                        )}

                        {!isEditing && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleStartEditItem(item)}
                              className="text-m3-outline hover:text-m3-primary p-1 rounded-lg transition-colors"
                              title="Editar Porção"
                              aria-label={`Editar item ${item.name}`}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onRemoveFood(windowKey, item.id)}
                              className="text-m3-outline hover:text-m3-error p-1 rounded-lg transition-colors"
                              title="Remover Item"
                              aria-label={`Remover ${item.name}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Modal Unificado de Lançamento da Refeição (5 Abas Travadas na Refeição) */}
      {launchModalWindow && (
        <MealLaunchModal
          isOpen={true}
          windowKey={launchModalWindow}
          onClose={() => setLaunchModalWindow(null)}
          meals={meals}
          availableFoods={internalFoods}
          recipes={recipes}
          onFoodsUpdate={setInternalFoods}
          onRegisterFood={onRegisterFood}
          onAddFood={onAddFood}
          onCopyMeal={onCopyMeal}
          onOpenScanner={() => setIsScannerOpen(true)}
          onOpenRegisterFood={initialName => {
            setRegisterInitialName(initialName);
            setIsRegisterModalOpen(true);
          }}
          onOpenLogRecipe={(rec, targetW) => {
            setRecipeToLog(rec);
            setLogRecipeTargetWindow(targetW);
            setIsLogRecipeOpen(true);
          }}
          onLoadMealsForDate={onLoadMealsForDate}
          currentUser={currentUser}
          selectedDate={selectedDate}
          availableHistoryDates={availableHistoryDates}
          lastInjectedFood={lastInjectedFood}
        />
      )}

      {/* Modal de Scanner de Código de Barras / QR Code */}
      <BarcodeScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onScan={handleBarcodeScanned}
      />

      {/* Modal de Cadastro de Novo Alimento */}
      <FoodRegistrationModal
        isOpen={isRegisterModalOpen}
        onClose={() => {
          setIsRegisterModalOpen(false);
          setPrefillBarcode('');
        }}
        onSave={handleSaveCustomFood}
        initialName={registerInitialName}
        initialBarcode={prefillBarcode}
        token={currentUser?.sessionToken}
        userId={currentUser?.id}
      />

      {/* Modal de Auto-Completar Proteína Interativo */}
      <ProteinAutocompleteModal
        isOpen={isProteinModalOpen}
        onClose={() => setIsProteinModalOpen(false)}
        missingProtein={missingProtein}
        remainingCalories={remainingCalories}
        activeWindow={launchModalWindow ?? activeWindow}
        availableFoods={internalFoods}
        onConfirm={(items, targetWindow) => {
          items.forEach(item => {
            onAddFood(targetWindow, {
              id: `autocomplete_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
              foodId: item.sourceId,
              name: item.name,
              grams: item.grams,
              calories: item.calories,
              protein: item.protein,
              carbs: item.carbs,
              fat: item.fat,
              fiber: item.fiber,
            });
          });
          const primarySource = items[0]?.sourceId === 'whey_growth' ? 'whey_growth' : 'sassami';
          onAutoCompleteProtein?.(primarySource);
        }}
      />

      {/* Modal de Gestão / Lista de Receitas */}
      <RecipeListModal
        isOpen={isRecipeListOpen}
        onClose={() => setIsRecipeListOpen(false)}
        recipes={recipes}
        availableFoods={internalFoods}
        onOpenCreate={() => {
          setEditingRecipe(null);
          setIsRecipeBuilderOpen(true);
        }}
        onOpenEdit={rec => {
          setEditingRecipe(rec);
          setIsRecipeBuilderOpen(true);
        }}
        onOpenLog={rec => {
          setRecipeToLog(rec);
          setLogRecipeTargetWindow(launchModalWindow ?? activeWindow);
          setIsLogRecipeOpen(true);
        }}
        onDeleteRecipe={id => onDeleteRecipe?.(id)}
      />

      {/* Modal de Criação e Edição de Receitas */}
      <RecipeBuilderModal
        isOpen={isRecipeBuilderOpen}
        onClose={() => {
          setIsRecipeBuilderOpen(false);
          setEditingRecipe(null);
        }}
        onSaveRecipe={rec => {
          onSaveRecipe?.(rec);
          setIsRecipeBuilderOpen(false);
          setEditingRecipe(null);
        }}
        availableFoods={internalFoods}
        editingRecipe={editingRecipe}
      />

      {/* Modal de Lançamento de Porção / Fração de Receita no Diário */}
      <LogRecipeModal
        isOpen={isLogRecipeOpen}
        onClose={() => {
          setIsLogRecipeOpen(false);
          setRecipeToLog(null);
        }}
        recipe={recipeToLog}
        availableFoods={internalFoods}
        defaultWindow={logRecipeTargetWindow}
        onLogPortion={(targetWindow, item) => {
          onAddFood(targetWindow, item);
        }}
      />
    </div>
  );
};
