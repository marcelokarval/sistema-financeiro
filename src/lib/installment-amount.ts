/** Principal positivo e quantidade inteira já validados pelo formulário ou pelo POST. */
export function automaticMonthlyValue(principal: number, count: number): number {
  // Voltar à unidade original antes de comparar distingue um subcentavo real
  // (aceito pela API) do resíduo binário de uma multiplicação por 100.
  const nearest = Math.round(principal * 100);
  const cents = nearest / 100 < principal ? nearest + 1 : nearest;
  return Math.ceil(cents / count) / 100;
}
