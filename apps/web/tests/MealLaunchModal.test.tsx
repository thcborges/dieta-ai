import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { PREPOPULATED_FOODS } from '@dieta-ai/core';
import { MealLaunchModal } from '../src/components/MealLaunchModal.js';

describe('MealLaunchModal (Modal Unificado Travado na Refeição)', () => {
  const mockMeals = {
    breakfast: [
      { id: 'b1', foodId: 'ovos_inteiros', name: 'Ovos Inteiros', grams: 100, calories: 143, protein: 13, carbs: 1, fat: 10, fiber: 0 },
    ],
    lunch: [],
    afternoon_snack: [],
    dinner_event: [],
  };

  it('deve exibir a refeição alvo no cabeçalho e abrir na aba "Itens" por padrão com 5 abas roláveis na ordem correta', () => {
    render(
      <MealLaunchModal
        isOpen={true}
        windowKey="lunch"
        onClose={vi.fn()}
        meals={mockMeals}
        availableFoods={PREPOPULATED_FOODS}
        recipes={[]}
        onAddFood={vi.fn()}
        onCopyMeal={vi.fn()}
        onOpenScanner={vi.fn()}
        onOpenRegisterFood={vi.fn()}
        onOpenLogRecipe={vi.fn()}
      />
    );

    expect(screen.getByText(/Lançar em Almoço/i)).toBeInTheDocument();

    const tabList = screen.getByRole('tablist');
    const tabs = within(tabList).getAllByRole('tab');
    expect(tabs.map(t => t.textContent?.trim())).toEqual([
      'Itens',
      'Texto / Voz (IA)',
      'Foto (IA)',
      'Resumo Macros',
      'Copiar',
    ]);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
  });

  it('deve lançar alimento na aba Itens (estilo Cronometer) exclusivamente na janela travada do modal', () => {
    const onAddFood = vi.fn();

    render(
      <MealLaunchModal
        isOpen={true}
        windowKey="breakfast"
        onClose={vi.fn()}
        meals={mockMeals}
        availableFoods={PREPOPULATED_FOODS}
        recipes={[]}
        onAddFood={onAddFood}
        onCopyMeal={vi.fn()}
        onOpenScanner={vi.fn()}
        onOpenRegisterFood={vi.fn()}
        onOpenLogRecipe={vi.fn()}
      />
    );

    const gramInput = screen.getByLabelText(/Porção \(Gramas\)/i);
    fireEvent.change(gramInput, { target: { value: '180' } });

    const launchBtn = screen.getByRole('button', { name: /^Lançar$/i });
    fireEvent.click(launchBtn);

    expect(onAddFood).toHaveBeenCalledWith(
      'breakfast',
      expect.objectContaining({
        grams: 180,
      })
    );
  });

  it('deve navegar entre as 5 abas (Texto/Voz, Foto, Resumo Macros e Copiar) e lançar Resumo Macros direto na janela alvo', () => {
    const onAddFood = vi.fn();
    const onClose = vi.fn();

    render(
      <MealLaunchModal
        isOpen={true}
        windowKey="afternoon_snack"
        onClose={onClose}
        meals={mockMeals}
        availableFoods={PREPOPULATED_FOODS}
        recipes={[]}
        onAddFood={onAddFood}
        onCopyMeal={vi.fn()}
        onOpenScanner={vi.fn()}
        onOpenRegisterFood={vi.fn()}
        onOpenLogRecipe={vi.fn()}
      />
    );

    // Texto / Voz (IA)
    fireEvent.click(screen.getByRole('tab', { name: /Texto \/ Voz \(IA\)/i }));
    expect(screen.getByLabelText(/Descreva os alimentos e quantidades/i)).toBeInTheDocument();

    // Foto (IA)
    fireEvent.click(screen.getByRole('tab', { name: /Foto \(IA\)/i }));
    expect(screen.getByText(/Escolher da Galeria/i)).toBeInTheDocument();

    // Resumo Macros
    fireEvent.click(screen.getByRole('tab', { name: /Resumo Macros/i }));
    fireEvent.change(screen.getByLabelText(/Calorias \(kcal\)/i), { target: { value: '450' } });
    fireEvent.change(screen.getByLabelText(/Proteínas \(g\)/i), { target: { value: '35' } });
    fireEvent.click(screen.getByRole('button', { name: /Lançar na Refeição/i }));

    expect(onAddFood).toHaveBeenCalledWith(
      'afternoon_snack',
      expect.objectContaining({
        calories: 450,
        protein: 35,
      })
    );

    // Copiar
    fireEvent.click(screen.getByRole('tab', { name: /Copiar/i }));
    expect(screen.getByText(/Confirmar Cópia/i)).toBeInTheDocument();
  });
});
