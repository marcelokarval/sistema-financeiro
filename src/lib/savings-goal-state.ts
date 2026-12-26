export function savingsGoalState(currentAmount: number, targetAmount: number) {
  return {
    isCompleted: currentAmount >= targetAmount,
    remainingAmount: Math.max(targetAmount - currentAmount, 0),
  };
}

export function withSavingsGoalState<T extends { currentAmount: number; targetAmount: number }>(goal: T) {
  const { isCompleted } = savingsGoalState(goal.currentAmount, goal.targetAmount);
  return { ...goal, isCompleted };
}

export function savingsGoalProgress(currentAmount: number, targetAmount: number) {
  return targetAmount > 0 ? Math.min((currentAmount / targetAmount) * 100, 100) : 0;
}

export function savingsGoalDisplayPercent(goal: { currentAmount: number; targetAmount: number; isCompleted: boolean }) {
  const rounded = Math.round(savingsGoalProgress(goal.currentAmount, goal.targetAmount));
  return !goal.isCompleted && rounded === 100 ? 99.9 : rounded;
}

function decimalParts(amount: number) {
  const [mantissa, exponent = '0'] = amount.toString().split('e');
  const [whole, fraction = ''] = mantissa.split('.');
  return { integer: BigInt(whole + fraction), scale: fraction.length - Number(exponent) };
}

export function savingsGoalRemaining(currentAmount: number, targetAmount: number) {
  const { remainingAmount } = savingsGoalState(currentAmount, targetAmount);
  if (!remainingAmount || remainingAmount >= 0.02) return { amount: remainingAmount, subcent: false };

  // Compare os decimais carregados: 0.29 - 0.28 pode ficar abaixo de 0.01 em binário.
  const current = decimalParts(currentAmount);
  const target = decimalParts(targetAmount);
  const scale = Math.max(2, current.scale, target.scale);
  const unit = (places: number) => BigInt(10) ** BigInt(scale - places);
  const units = target.integer * unit(target.scale) - current.integer * unit(current.scale);
  return { amount: remainingAmount, subcent: units < unit(2) };
}
