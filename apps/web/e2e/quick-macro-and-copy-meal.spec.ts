import { test, expect } from '@playwright/test';

test.describe('Lançamento Rápido por Macros e Cópia Customizada de Refeição', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    try {
      await page.getByRole('button', { name: /Entrar com Google/i }).click({ timeout: 4000 });
    } catch {
      // Usuário já autenticado na sessão
    }
    await expect(page.getByRole('heading', { name: 'Café da Manhã / Pré-Treino' })).toBeVisible({ timeout: 20000 });
  });

  test('deve permitir realizar lançamento rápido de macros totais via aba Resumo Macros', async ({ page }) => {
    // 1. Abre o modal de lançamento do Almoço e seleciona a aba Resumo Macros
    await page.getByRole('button', { name: /Lançar em Almoço/i }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('tab', { name: /Resumo Macros/i }).click();

    // 3. Preenche os campos do formulário
    await dialog.getByLabel(/Descrição/i).fill('Prato Feito Foto Gemini');
    await dialog.getByLabel(/Proteínas/i).fill('45');
    await dialog.getByLabel(/Carboidratos/i).fill('70');
    await dialog.getByLabel(/Gorduras/i).fill('18');
    await dialog.getByLabel(/Fibras/i).fill('6');

    // 4. Utiliza o botão de cálculo automático de calorias (45*4 + 70*4 + 18*9 = 180 + 280 + 162 = 622 kcal)
    const autoCalcBtn = dialog.getByRole('button', { name: /Calcular Calorias pelos Macros/i });
    await autoCalcBtn.click();

    const caloriesInput = dialog.getByLabel(/Calorias/i);
    await expect(caloriesInput).toHaveValue('622');

    // 5. Salva o lançamento rápido
    await dialog.getByRole('button', { name: /Lançar na Refeição/i }).click();

    // 6. Modal fecha e o item é exibido no diário da refeição
    await expect(dialog).not.toBeVisible();
    await expect(page.getByText('Prato Feito Foto Gemini')).toBeVisible();
    await expect(page.getByText(/622 kcal • 45g P • 70g C • 18g G/i).first()).toBeVisible();
  });

  test('deve permitir abrir modal de cópia de refeição, ajustar porção e replicar para outra janela', async ({ page }) => {
    // 1. Garante que há ao menos um alimento no almoço fazendo lançamento via Resumo Macros
    await page.getByRole('button', { name: /Lançar em Almoço/i }).click();
    const quickDialog = page.getByRole('dialog');
    await quickDialog.getByRole('tab', { name: /Resumo Macros/i }).click();
    await quickDialog.getByLabel(/Descrição/i).fill('Sassami Grelhado com Arroz');
    await quickDialog.getByLabel(/Calorias/i).fill('400');
    await quickDialog.getByLabel(/Proteínas/i).fill('40');
    await quickDialog.getByLabel(/Carboidratos/i).fill('45');
    await quickDialog.getByLabel(/Gorduras/i).fill('5');
    await quickDialog.getByRole('button', { name: /Lançar na Refeição/i }).click();
    await expect(quickDialog).not.toBeVisible();
    await expect(page.getByText('Sassami Grelhado com Arroz')).toBeVisible();

    // 2. Abre o modal de lançamento do Jantar e alterna para aba Copiar (com origem Almoço)
    await page.getByRole('button', { name: /Lançar em Jantar \/ Evento/i }).click();
    const copyDialog = page.getByRole('dialog');
    await copyDialog.getByRole('tab', { name: /^Copiar$/i }).click();
    await copyDialog.getByLabel(/Refeição de Origem/i).selectOption('lunch');
    await expect(copyDialog).toBeVisible();
    await expect(copyDialog.getByText('Sassami Grelhado com Arroz')).toBeVisible();

    // 3. Altera a porção para 150g (de 100g base)
    const portionInput = copyDialog.getByLabel(/Porção de Sassami Grelhado com Arroz/i);
    await portionInput.fill('150');

    // Total de calorias e proteínas deve ser recalculado proporcionalmente no modal (400 * 1.5 = 600 kcal, 40 * 1.5 = 60g P)
    await expect(copyDialog.getByText('Total: 600 kcal • 60g P')).toBeVisible();

    // 4. Confirma a cópia (destino travado em Jantar / Evento)
    await copyDialog.getByRole('button', { name: /Confirmar Cópia/i }).click();
    await expect(copyDialog).not.toBeVisible();

    // 5. O item deve agora constar na listagem do diário com 600 kcal
    await expect(page.getByText(/600 kcal • 60g P • 67\.5g C • 7\.5g G/i).first()).toBeVisible();
  });
});
