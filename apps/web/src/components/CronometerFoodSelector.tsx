import React, { useState, useMemo, useEffect } from 'react';
import {
  type MealWindow,
  PREPOPULATED_FOODS,
  type FoodItem,
  getCommonFoodsForMeal,
  searchFoodItems,
  type RecipeInput,
} from '@dieta-ai/core';
import {
  Plus,
  Search,
  Loader2,
  CheckCircle,
  AlertCircle,
  ScanBarcode,
  ChefHat,
} from 'lucide-react';
import type { LoggedFood } from './MealBuilder.js';
import type { AuthUser } from './LoginPage.js';

export interface InjectedFoodSelection {
  food: FoodItem;
  feedbackMessage: string;
  nonce: number;
}

export interface CronometerFoodSelectorProps {
  targetWindow: MealWindow;
  targetWindowLabel: string;
  foods: FoodItem[];
  recipes?: RecipeInput[];
  currentUser?: AuthUser | null;
  onFoodsUpdate?: React.Dispatch<React.SetStateAction<FoodItem[]>>;
  onRegisterFood?: (food: FoodItem) => void;
  onAddFood: (window: MealWindow, item: LoggedFood) => void;
  onOpenScanner: () => void;
  onOpenRegisterModal: (initialSearchQuery: string) => void;
  onOpenLogRecipe: (recipe: RecipeInput, targetWindow: MealWindow) => void;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  lastInjectedFood?: InjectedFoodSelection | null;
}

/**
 * Seletor compartilhado estilo Cronometer (busca local/OFF, scanner, porção e lista contextual por janela).
 */
export const CronometerFoodSelector: React.FC<CronometerFoodSelectorProps> = ({
  targetWindow,
  targetWindowLabel,
  foods,
  recipes = [],
  currentUser,
  onFoodsUpdate,
  onRegisterFood,
  onAddFood,
  onOpenScanner,
  onOpenRegisterModal,
  onOpenLogRecipe,
  searchInputRef,
  lastInjectedFood,
}) => {
  const [selectedFoodId, setSelectedFoodId] = useState<string>('sassami');
  const [servingGrams, setServingGrams] = useState<number | ''>(100);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchResults, setSearchResults] = useState<FoodItem[]>([]);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [searchFeedback, setSearchFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const commonFoods = useMemo(() => {
    return getCommonFoodsForMeal(targetWindow, foods);
  }, [targetWindow, foods]);

  const otherFoods = useMemo(() => {
    return foods.filter(f => !commonFoods.some(cf => cf.id === f.id));
  }, [foods, commonFoods]);

  useEffect(() => {
    const isAlreadyCommon = commonFoods.some(f => f.id === selectedFoodId);
    if (!isAlreadyCommon && commonFoods.length > 0 && searchQuery.trim().length === 0 && !lastInjectedFood) {
      const firstCommon = commonFoods[0]!;
      setSelectedFoodId(firstCommon.id);
      setServingGrams(firstCommon.servingSizeGrams || 100);
    }
  }, [targetWindow, commonFoods]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (lastInjectedFood) {
      setSelectedFoodId(lastInjectedFood.food.id);
      setServingGrams(lastInjectedFood.food.servingSizeGrams || 100);
      setSearchFeedback({
        type: 'success',
        message: lastInjectedFood.feedbackMessage,
      });
    }
  }, [lastInjectedFood]);

  const selectedFood =
    foods.find(f => f.id === selectedFoodId) ?? foods[0] ?? PREPOPULATED_FOODS[0]!;

  const displayedFoods = useMemo(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length > 0) {
      if (searchResults.length > 0) {
        return searchResults;
      }
      return searchFoodItems(foods, trimmed, currentUser?.id);
    }
    return commonFoods;
  }, [searchQuery, searchResults, foods, currentUser, commonFoods]);

  const handleSelectFoodFromSearch = (food: FoodItem) => {
    onFoodsUpdate?.(prev => {
      if (prev.some(f => f.id === food.id)) return prev;
      return [food, ...prev];
    });
    setSelectedFoodId(food.id);
    setServingGrams(food.servingSizeGrams || 100);
    setSearchFeedback({
      type: 'success',
      message: `Alimento selecionado: ${food.name}`,
    });
  };

  const handleDirectLaunchFromSearch = (food: FoodItem) => {
    onFoodsUpdate?.(prev => {
      if (prev.some(f => f.id === food.id)) return prev;
      return [food, ...prev];
    });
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
    onAddFood(targetWindow, newFood);
    setSearchFeedback({
      type: 'success',
      message: `"${food.name}" lançado com sucesso em ${targetWindowLabel}!`,
    });
  };

  const handleSearchInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setSearchQuery(val);
    const query = val.trim();
    if (query.length >= 2) {
      const matches = searchFoodItems(foods, query, currentUser?.id);
      setSearchResults(matches);
      if (matches.length > 0) {
        setSelectedFoodId(matches[0]!.id);
        setServingGrams(matches[0]!.servingSizeGrams || 100);
        setSearchFeedback({
          type: 'success',
          message: `${matches.length} alimento(s) encontrado(s) no banco local para "${query}". Escolha abaixo ou consulte online:`,
        });
      } else {
        setSearchFeedback(null);
      }
    } else if (query.length === 0) {
      setSearchResults([]);
      setSearchFeedback(null);
    }
  };

  const handleSearchSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const query = searchQuery.trim();
    if (!query) return;

    setSearchFeedback(null);

    const localMatches = searchFoodItems(foods, query, currentUser?.id);
    if (localMatches.length > 0) {
      setSearchResults(localMatches);
      const first = localMatches[0]!;
      setSelectedFoodId(first.id);
      setServingGrams(first.servingSizeGrams || 100);

      if (localMatches.length === 1) {
        setSearchFeedback({
          type: 'success',
          message: `Alimento encontrado no banco local: ${first.name}`,
        });
      } else {
        setSearchFeedback({
          type: 'success',
          message: `${localMatches.length} alimentos encontrados para "${query}". Escolha um abaixo para lançar:`,
        });
      }
    }

    setIsSearching(true);
    try {
      const headers: Record<string, string> = {};
      if (currentUser?.id) headers['x-user-id'] = currentUser.id;
      if (currentUser?.sessionToken) headers['authorization'] = `Bearer ${currentUser.sessionToken}`;

      const res = await fetch(
        `/api/v1/foods/search?q=${encodeURIComponent(query)}&include_remote=true`,
        { headers }
      );
      if (res.ok) {
        const data = await res.json();
        if (data.foods && Array.isArray(data.foods) && data.foods.length > 0) {
          const apiFoods: FoodItem[] = data.foods;
          onFoodsUpdate?.(prev => {
            const existingIds = new Set(prev.map(p => p.id));
            const toAdd = apiFoods.filter(f => !existingIds.has(f.id));
            return [...toAdd, ...prev];
          });
          for (const f of apiFoods) {
            onRegisterFood?.(f);
          }

          const mergedResults = [...localMatches];
          const existingIds = new Set(mergedResults.map(r => r.id));
          const existingBarcodes = new Set(
            mergedResults.map(r => (r as { barcode?: string }).barcode).filter(Boolean)
          );

          for (const f of apiFoods) {
            const barcode = (f as { barcode?: string }).barcode;
            if (!existingIds.has(f.id) && (!barcode || !existingBarcodes.has(barcode))) {
              existingIds.add(f.id);
              if (barcode) existingBarcodes.add(barcode);
              mergedResults.push(f);
            }
          }

          setSearchResults(mergedResults);
          if (mergedResults.length > 0 && !selectedFoodId) {
            setSelectedFoodId(mergedResults[0]!.id);
            setServingGrams(mergedResults[0]!.servingSizeGrams || 100);
          }

          if (mergedResults.length === 1) {
            if (localMatches.length === 1) {
              setSearchFeedback({
                type: 'success',
                message: `Alimento encontrado no banco local: ${mergedResults[0]!.name}`,
              });
            } else {
              setSearchFeedback({
                type: 'success',
                message: `Alimento encontrado e salvo no banco de dados: ${mergedResults[0]!.name}`,
              });
            }
          } else {
            setSearchFeedback({
              type: 'success',
              message: `${mergedResults.length} alimentos encontrados para "${query}". Escolha um abaixo para lançar:`,
            });
          }
          return;
        }
      }

      if (localMatches.length > 0) {
        if (localMatches.length === 1) {
          setSearchFeedback({
            type: 'success',
            message: `Alimento encontrado no banco local: ${localMatches[0]!.name}`,
          });
        } else {
          setSearchFeedback({
            type: 'success',
            message: `${localMatches.length} alimentos encontrados para "${query}". Escolha um abaixo para lançar:`,
          });
        }
      } else {
        setSearchResults([]);
        setSearchFeedback({
          type: 'error',
          message: 'Alimento não encontrado no banco de dados nem no Open Food Facts.',
        });
      }
    } catch {
      if (localMatches.length > 0) {
        setSearchFeedback({
          type: 'success',
          message: `${localMatches.length} alimento(s) encontrado(s) no banco local para "${query}".`,
        });
      } else {
        setSearchResults([]);
        setSearchFeedback({
          type: 'error',
          message: 'Alimento não encontrado no banco de dados nem no Open Food Facts.',
        });
      }
    } finally {
      setIsSearching(false);
    }
  };

  const handleAddFoodSubmit = () => {
    const parsedGrams = typeof servingGrams === 'number' ? servingGrams : Number(servingGrams);
    if (!parsedGrams || parsedGrams <= 0) {
      return;
    }
    const factor = parsedGrams / 100;
    const newFood: LoggedFood = {
      id: `${selectedFood.id}_${Date.now()}`,
      foodId: selectedFood.id,
      name: selectedFood.name,
      grams: parsedGrams,
      calories: Math.round(selectedFood.caloriesPer100g * factor),
      protein: Math.round(selectedFood.proteinPer100g * factor * 10) / 10,
      carbs: Math.round(selectedFood.carbsPer100g * factor * 10) / 10,
      fat: Math.round(selectedFood.fatPer100g * factor * 10) / 10,
      fiber: Math.round((selectedFood.fiberPer100g ?? 0) * factor * 10) / 10,
    };
    onAddFood(targetWindow, newFood);
    setServingGrams('');
    setSearchFeedback({
      type: 'success',
      message: `${selectedFood.name} (${parsedGrams}g) lançado em ${targetWindowLabel}!`,
    });
  };

  return (
    <div className="space-y-4">
      {/* Linha de Consulta / Busca no Banco e Open Food Facts */}
      <form onSubmit={handleSearchSubmit}>
        <div className="flex flex-wrap sm:flex-nowrap gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={handleSearchInputChange}
              placeholder="Consultar alimento ou código de barras no banco / Open Food Facts..."
              className="w-full bg-m3-surface-container-low border border-m3-outline-variant rounded-xl pl-8 pr-3 py-2 text-xs text-m3-on-surface placeholder:text-m3-outline/60 focus:outline-none focus:border-m3-primary"
            />
            <Search className="w-3.5 h-3.5 text-m3-outline absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
          <button
            type="submit"
            disabled={isSearching}
            className="flex items-center gap-1.5 bg-m3-surface-container-high hover:bg-m3-surface-variant border border-m3-outline-variant text-xs font-medium text-m3-on-surface px-3 py-2 rounded-xl transition-colors disabled:opacity-50"
          >
            {isSearching ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Search className="w-3.5 h-3.5 text-m3-primary" />
            )}
            <span>Consultar</span>
          </button>

          <button
            type="button"
            onClick={onOpenScanner}
            className="flex items-center gap-1.5 bg-m3-surface-container-high hover:bg-m3-surface-variant border border-m3-outline-variant text-xs font-medium text-m3-primary px-3 py-2 rounded-xl transition-colors shadow-sm"
            aria-label="Escanear Código de Barras / QR Code"
          >
            <ScanBarcode className="w-3.5 h-3.5" />
            <span>Escanear Código</span>
          </button>
        </div>

        {searchFeedback && (
          <div
            className={`mt-2 p-2 rounded-xl text-xs flex items-center justify-between gap-2 ${
              searchFeedback.type === 'success'
                ? 'bg-emerald-950/40 text-emerald-300 border border-emerald-800/50'
                : 'bg-red-950/40 text-red-300 border border-red-800/50'
            }`}
          >
            <div className="flex items-center gap-1.5">
              {searchFeedback.type === 'success' ? (
                <CheckCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
              )}
              <span>{searchFeedback.message}</span>
            </div>
            {searchFeedback.type === 'error' && (
              <button
                type="button"
                onClick={() => onOpenRegisterModal(searchQuery)}
                className="underline font-medium hover:text-white shrink-0"
              >
                Cadastrar agora
              </button>
            )}
          </div>
        )}
      </form>

      {/* Painel do Alimento Selecionado e Porção para Lançamento */}
      <div className="p-3.5 bg-m3-surface-container-high border border-m3-outline-variant rounded-2xl shadow-sm">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-7">
            <span className="block text-[11px] font-mono text-m3-outline uppercase mb-1">
              Alimento Selecionado
            </span>
            <div
              data-testid="selected-food-display"
              className="flex items-center justify-between p-2.5 bg-m3-surface-container-low border border-m3-primary/50 rounded-xl min-h-[42px]"
            >
              <div className="min-w-0 flex-1 pr-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-m3-on-surface truncate">
                    {selectedFood.name}
                  </span>
                  {selectedFood.isRecipe && (
                    <span className="text-[10px] bg-amber-400/15 text-amber-300 border border-amber-400/30 px-1.5 py-0.2 rounded-full font-mono font-semibold">
                      Receita
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-m3-outline font-mono mt-0.5">
                  <span className="text-m3-primary font-medium">{selectedFood.caloriesPer100g} kcal/100g</span>
                  <span>•</span>
                  <span className="text-emerald-400 font-medium">{selectedFood.proteinPer100g}g P</span>
                  <span>•</span>
                  <span className="text-amber-400">{selectedFood.carbsPer100g}g C</span>
                  <span>•</span>
                  <span className="text-purple-400">{selectedFood.fatPer100g}g G</span>
                </div>
              </div>
              <span className="text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 px-2 py-0.5 rounded-full font-mono shrink-0">
                Pronto para Lançar
              </span>
            </div>

            <select
              id={`food-select-${targetWindow}`}
              aria-label="Alimento Selecionado"
              value={selectedFoodId}
              onChange={e => {
                const id = e.target.value;
                setSelectedFoodId(id);
                const found = foods.find(f => f.id === id);
                if (found) setServingGrams(found.servingSizeGrams || 100);
              }}
              className="sr-only"
            >
              {searchResults.length > 0 && (
                <optgroup label="Resultados da Busca">
                  {searchResults.map(food => (
                    <option key={`search_opt_${food.id}`} value={food.id}>
                      {food.name} ({food.caloriesPer100g} kcal/100g)
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label={`Mais Comuns para ${targetWindowLabel}`}>
                {commonFoods.map(food => (
                  <option key={`common_${food.id}`} value={food.id}>
                    {food.name} ({food.caloriesPer100g} kcal/100g)
                  </option>
                ))}
              </optgroup>
              {otherFoods.length > 0 && (
                <optgroup label="Todos os Alimentos Disponíveis">
                  {otherFoods.map(food => (
                    <option key={`all_${food.id}`} value={food.id}>
                      {food.name} ({food.caloriesPer100g} kcal/100g)
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <div className="sm:col-span-3">
            <label
              htmlFor={`serving-input-${targetWindow}`}
              className="block text-[11px] font-mono text-m3-outline uppercase mb-1"
            >
              Porção (Gramas)
            </label>
            <input
              id={`serving-input-${targetWindow}`}
              type="number"
              min="1"
              max="2000"
              value={servingGrams}
              onChange={e => {
                const val = e.target.value;
                if (val === '') {
                  setServingGrams('');
                } else {
                  const num = Number(val);
                  setServingGrams(isNaN(num) ? '' : num);
                }
              }}
              placeholder="Ex: 100"
              className="w-full bg-m3-surface-container-low border border-m3-outline-variant rounded-xl px-3 py-2 text-xs font-mono text-m3-on-surface focus:outline-none focus:border-m3-primary h-[42px]"
            />
          </div>

          <div className="sm:col-span-2 flex gap-1.5">
            <button
              type="button"
              onClick={handleAddFoodSubmit}
              className="flex-1 flex items-center justify-center gap-1 bg-m3-primary text-m3-on-primary hover:bg-m3-primary/90 font-medium text-xs py-2 px-2.5 rounded-xl transition-all shadow-sm h-[42px]"
            >
              <Plus className="w-4 h-4" />
              Lançar
            </button>
            {selectedFood.isRecipe && (
              <button
                type="button"
                onClick={() => {
                  const rec =
                    recipes.find(r => r.id === selectedFood.id) ||
                    (selectedFood.recipeData as RecipeInput) || {
                      id: selectedFood.id,
                      name: selectedFood.name,
                      servings: 1,
                      ingredients: [],
                    };
                  onOpenLogRecipe(rec, targetWindow);
                }}
                className="px-2.5 py-2 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 text-amber-300 border border-amber-400/40 text-xs font-medium transition-colors flex items-center justify-center h-[42px]"
                title="Lançar por Fração / Porção da Receita"
                aria-label="Lançar por Fração / Porção"
              >
                <ChefHat className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Lista Fixa de Alimentos / Resultados da Busca */}
      <div
        data-testid="search-results-list"
        className="p-3 bg-m3-surface-container-high border border-m3-outline-variant rounded-2xl space-y-2 shadow-md"
      >
        <div className="flex items-center justify-between pb-2 border-b border-m3-outline-variant/60">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-m3-on-surface">
              {searchQuery.trim().length > 0
                ? `Resultados da busca (${displayedFoods.length} alimentos):`
                : `Alimentos sugeridos para ${targetWindowLabel} (10 mais consumidos):`}
            </span>
            <span className="text-[11px] text-m3-outline hidden sm:inline font-mono">
              Selecione para definir porção e lançar
            </span>
          </div>
          {searchQuery.trim().length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSearchResults([]);
                setSearchFeedback(null);
              }}
              className="text-xs text-m3-outline hover:text-m3-on-surface transition-colors px-2 py-0.5 rounded-lg hover:bg-m3-surface-container"
              title="Limpar busca e voltar aos sugeridos"
            >
              Limpar Busca
            </button>
          )}
        </div>

        <div className="max-h-60 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
          {displayedFoods.length === 0 ? (
            <div className="p-4 text-center text-xs text-m3-outline">
              Nenhum alimento encontrado para "{searchQuery}". Clique em "Consultar" acima para buscar online no Open Food Facts ou cadastre um novo alimento.
            </div>
          ) : (
            displayedFoods.map(food => {
              const isSelected = food.id === selectedFoodId;
              return (
                <div
                  key={food.id}
                  data-testid={`search-item-${food.id}`}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between p-2.5 rounded-xl border transition-all ${
                    isSelected
                      ? 'bg-m3-primary/10 border-m3-primary text-m3-on-surface shadow-sm'
                      : 'bg-m3-surface-container-low border-m3-outline-variant/60 hover:border-m3-outline text-m3-on-surface'
                  }`}
                >
                  <div className="flex-1 min-w-0 pr-3 mb-2 sm:mb-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-m3-on-surface truncate">
                        {food.name}
                      </span>
                      {food.isRecipe && (
                        <span className="text-[10px] bg-amber-400/15 text-amber-300 border border-amber-400/30 px-1.5 py-0.2 rounded-full font-mono font-semibold">
                          Receita
                        </span>
                      )}
                      {food.isCustom && !food.isRecipe && (
                        <span className="text-[10px] bg-amber-500/10 text-amber-400 border border-amber-500/20 px-1.5 py-0.2 rounded-full font-mono">
                          Custom
                        </span>
                      )}
                      {food.id.startsWith('off_') && (
                        <span className="text-[10px] bg-blue-500/15 text-blue-300 border border-blue-500/30 px-1.5 py-0.2 rounded-full font-mono">
                          Open Food Facts
                        </span>
                      )}
                      {!food.isRecipe && !food.isCustom && !food.id.startsWith('off_') && (
                        <span className="text-[10px] bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 px-1.5 py-0.2 rounded-full font-mono">
                          Banco Local
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-m3-outline mt-0.5 font-mono">
                      <span>{food.servingDescription || `${food.servingSizeGrams || 100}g`}</span>
                      <span>•</span>
                      <span className="text-m3-primary font-medium">{food.caloriesPer100g} kcal/100g</span>
                      <span>•</span>
                      <span className="text-emerald-400 font-medium">{food.proteinPer100g}g P</span>
                      <span>•</span>
                      <span className="text-amber-400">{food.carbsPer100g}g C</span>
                      <span>•</span>
                      <span className="text-purple-400">{food.fatPer100g}g G</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      aria-label={`Selecionar ${food.name}`}
                      onClick={() => handleSelectFoodFromSearch(food)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all ${
                        isSelected
                          ? 'bg-m3-primary text-m3-on-primary font-semibold shadow-sm'
                          : 'bg-m3-surface-container-highest hover:bg-m3-surface-variant text-m3-on-surface border border-m3-outline-variant'
                      }`}
                    >
                      {isSelected ? '✓ Selecionado' : 'Selecionar'}
                    </button>
                    <button
                      type="button"
                      aria-label={
                        searchQuery.trim().length > 0
                          ? `Lançar ${food.name}`
                          : `Adicionar ${food.name}`
                      }
                      onClick={() => handleDirectLaunchFromSearch(food)}
                      className="flex items-center gap-1 bg-m3-primary/20 hover:bg-m3-primary/30 text-m3-primary border border-m3-primary/40 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-all"
                      title={`Lançar ${food.servingSizeGrams || 100}g em ${targetWindowLabel}`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{searchQuery.trim().length > 0 ? 'Lançar' : '+ Rápido'}</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
