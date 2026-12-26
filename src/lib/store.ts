import { create } from 'zustand';

export type ViewType = 'dashboard' | 'accounts' | 'cards' | 'purchases' | 'categories' | 'investments' | 'installments' | 'consortiums' | 'savings';

export interface QuietTarget {
  view: ViewType;
  id?: string;
  childId?: string;
  categoryId?: string;
  cardId?: string;
  tool?: 'calendar' | 'recurring' | 'reports' | 'receipts' | 'projection' | 'advisor' | 'budget' | 'activity' | 'agenda';
  receiptType?: 'transaction' | 'purchase';
}

interface RevealRequest {
  action: () => void;
  origin: HTMLElement | null;
}

interface AppState {
  currentView: ViewType;
  target: QuietTarget | null;
  navigateTo: (target: QuietTarget) => void;
  clearTarget: () => void;
  compact: boolean;
  setCompact: (compact: boolean) => void;
  refreshVersion: number;
  refresh: () => void;
  revealRequest: RevealRequest | null;
  guard: (action: () => void) => void;
  resolveReveal: (request: RevealRequest, reveal: boolean) => void;
  selectedAccountId: string | null;
  selectedCardId: string | null;
  selectedPurchaseId: string | null;
  selectedInvestmentId: string | null;
  selectedInstallmentPlanId: string | null;
  selectedConsortiumId: string | null;
  sidebarOpen: boolean;
  aiAssistantVisible: boolean;
  showValues: boolean;
  newTransactionRequested: boolean;
  newGoalRequested: boolean;

  setCurrentView: (view: ViewType) => void;
  requestNewTransaction: () => void;
  clearNewTransactionRequest: () => void;
  requestNewGoal: () => void;
  clearNewGoalRequest: () => void;
  setSelectedAccountId: (id: string | null) => void;
  setSelectedCardId: (id: string | null) => void;
  setSelectedPurchaseId: (id: string | null) => void;
  setSelectedInvestmentId: (id: string | null) => void;
  setSelectedInstallmentPlanId: (id: string | null) => void;
  setSelectedConsortiumId: (id: string | null) => void;
  toggleSidebar: () => void;
  setSidebarOpen: (open: boolean) => void;
  toggleAiAssistant: () => void;
  setAiAssistantVisible: (visible: boolean) => void;
  setShowValues: (show: boolean) => void;
  toggleShowValues: () => void;
}

const emptySelection = {
  selectedAccountId: null,
  selectedCardId: null,
  selectedPurchaseId: null,
  selectedInvestmentId: null,
  selectedInstallmentPlanId: null,
  selectedConsortiumId: null,
};

export const useAppStore = create<AppState>((set, get) => ({
  ...emptySelection,
  currentView: 'dashboard',
  target: null,
  navigateTo: (target) => set({
    ...emptySelection,
    currentView: target.view,
    target: { ...target },
    newTransactionRequested: false,
    newGoalRequested: false,
    revealRequest: null,
  }),
  clearTarget: () => set({ target: null }),
  compact: false,
  setCompact: (compact) => set({ compact }),
  refreshVersion: 0,
  refresh: () => set(state => ({ refreshVersion: state.refreshVersion + 1 })),
  revealRequest: null,
  guard: (action) => {
    if (get().showValues) return action();
    if (get().revealRequest) return;
    const origin = typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
      ? document.activeElement : null;
    set({ revealRequest: { action, origin } });
  },
  resolveReveal: (request, reveal) => {
    if (!request || request !== get().revealRequest) return;
    set({ revealRequest: null, showValues: reveal });
    if (reveal && get().showValues) request.action();
  },
  sidebarOpen: false,
  aiAssistantVisible: false,
  showValues: true,
  newTransactionRequested: false,
  newGoalRequested: false,

  setCurrentView: (view) => set({ currentView: view, target: null, revealRequest: null, newTransactionRequested: false, newGoalRequested: false }),
  requestNewTransaction: () => set({ currentView: 'accounts', target: null, revealRequest: null, newTransactionRequested: true, newGoalRequested: false }),
  clearNewTransactionRequest: () => set({ newTransactionRequested: false }),
  requestNewGoal: () => set({ currentView: 'savings', target: null, revealRequest: null, newGoalRequested: true, newTransactionRequested: false }),
  clearNewGoalRequest: () => set({ newGoalRequested: false }),
  setSelectedAccountId: (id) => set({ selectedAccountId: id }),
  setSelectedCardId: (id) => set({ selectedCardId: id }),
  setSelectedPurchaseId: (id) => set({ selectedPurchaseId: id }),
  setSelectedInvestmentId: (id) => set({ selectedInvestmentId: id }),
  setSelectedInstallmentPlanId: (id) => set({ selectedInstallmentPlanId: id }),
  setSelectedConsortiumId: (id) => set({ selectedConsortiumId: id }),
  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  toggleAiAssistant: () => set((state) => ({ aiAssistantVisible: !state.aiAssistantVisible })),
  setAiAssistantVisible: (visible) => set({ aiAssistantVisible: visible }),
  setShowValues: (show) => set({ showValues: show, revealRequest: null }),
  toggleShowValues: () => get().setShowValues(!get().showValues),
}));
