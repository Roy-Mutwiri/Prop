/**
 * Tiny API client. Talks to the backend under /api/v1 (same-origin via Next rewrite,
 * so httpOnly session cookies flow automatically). Throws ApiError on the error envelope.
 */
export interface ApiErrorShape {
  code: string;
  message: string;
  details?: unknown;
}

export class ApiError extends Error {
  code: string;
  status: number;
  details?: unknown;
  constructor(status: number, body: ApiErrorShape) {
    super(body.message);
    this.name = 'ApiError';
    this.code = body.code;
    this.status = status;
    this.details = body.details;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/v1${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const isJson = res.headers.get('content-type')?.includes('application/json');
  const body = isJson ? await res.json() : null;
  if (!res.ok) {
    const err = (body?.error as ApiErrorShape) ?? { code: 'error', message: res.statusText };
    throw new ApiError(res.status, err);
  }
  return body as T;
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, data?: unknown) =>
    request<T>(path, { method: 'POST', body: data === undefined ? undefined : JSON.stringify(data) }),
  patch: <T>(path: string, data?: unknown) =>
    request<T>(path, { method: 'PATCH', body: data === undefined ? undefined : JSON.stringify(data) }),
  del: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
};

// ── Typed auth surface ──
export type Role = 'CLIENT' | 'SUPPORT' | 'RISK' | 'COMPLIANCE' | 'PAYMENTS' | 'ADMIN';
export interface AuthUser {
  id: string;
  email: string;
  role: Role;
  status: string;
  firstName: string | null;
  lastName: string | null;
  totpEnabled: boolean;
}

export const authApi = {
  register: (data: { email: string; password: string; firstName?: string; lastName?: string; phone?: string }) =>
    api.post<{ user: AuthUser }>('/auth/register', data),
  login: (data: { email: string; password: string }) =>
    api.post<{ mfaRequired: boolean; mfaToken?: string; user?: AuthUser }>('/auth/login', data),
  loginTotp: (data: { mfaToken: string; code: string }) => api.post<{ user: AuthUser }>('/auth/login/totp', data),
  logout: () => api.post<{ ok: true }>('/auth/logout'),
  me: () => api.get<{ user: AuthUser }>('/auth/me'),
  setup2fa: () => api.post<{ secret: string; otpauthUrl: string; qrDataUrl: string }>('/auth/2fa/setup'),
  enable2fa: (code: string) => api.post<{ ok: true }>('/auth/2fa/enable', { code }),
  sessions: () => api.get<SessionInfo[]>('/auth/sessions'),
  revokeSession: (id: string) => api.del<{ ok: true }>(`/auth/sessions/${id}`),
};

export interface SessionInfo {
  id: string;
  userAgent: string | null;
  ip: string | null;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
}

export interface PublicConfig {
  brand: string;
  simulatedTrading: boolean;
  livePayments: boolean;
  livePayouts: boolean;
  liveMarketData: boolean;
  demoMode: boolean;
}

export const metaApi = {
  config: () => api.get<PublicConfig>('/config'),
};

// ── Programs & rulebook (generated from rule data) ──
export type AssetClass = 'FX' | 'FUTURES';

export interface ProgramSummary {
  slug: string;
  name: string;
  assetClass: AssetClass;
  accountSize: number;
  currency: string;
  model: string;
  feeMinor: number;
  feeCurrency: string;
  profitSplitPct: number;
  dayBoundaryTz: string;
  phases: { index: number; kind: 'EVALUATION' | 'FUNDED'; label: string }[];
}

export interface RenderedRule {
  key: string;
  label: string;
  value: string;
  help?: string;
}

export interface RulebookPhase {
  index: number;
  kind: 'EVALUATION' | 'FUNDED';
  label: string;
  rules: RenderedRule[];
}

export interface RulebookProgram {
  slug: string;
  name: string;
  assetClass: AssetClass;
  accountSize: number;
  currency: string;
  feeMinor: number;
  feeCurrency: string;
  model: string;
  profitSplitPct: number;
  dayBoundaryTz: string;
  version: number;
  hash: string;
  phases: RulebookPhase[];
  funded: RenderedRule[];
}

export const programsApi = {
  list: () => api.get<{ programs: ProgramSummary[] }>('/programs'),
  rules: () => api.get<{ programs: RulebookProgram[] }>('/rules'),
  detail: (slug: string) => api.get<RulebookProgram>(`/programs/${slug}`),
};

// ── Market data (FX + futures) ──
export type InstrumentCategory = 'FX_MAJOR' | 'FX_MINOR' | 'METAL' | 'INDEX' | 'CRYPTO' | 'FUTURES';

export interface Instrument {
  symbol: string;
  displayName: string;
  category: InstrumentCategory;
  digits: number;
  contractSize: number;
  pipSize: number;
  pointSize: number;
  minLot: number;
  maxLot: number;
  lotStep: number;
  leverageCap: number;
  baseCurrency: string;
  quoteCurrency: string;
  spreadMarkupPoints: number;
  swapLong: number;
  swapShort: number;
  // Futures economics (null for FX/metals/indices/crypto).
  tickSize: number | null;
  tickValue: number | null;
  contractMultiplier: number | null;
  perContractMargin: number | null;
  microOfSymbol: string | null;
  sessionTz: string | null;
}

export const isFutures = (i: Instrument): boolean => i.category === 'FUTURES';

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type Timeframe = 'M1' | 'M5' | 'M15' | 'M30' | 'H1' | 'H4' | 'D1';

export const marketApi = {
  instruments: () => api.get<Instrument[]>('/instruments'),
  instrument: (symbol: string) => api.get<Instrument>(`/instruments/${symbol}`),
  candles: (symbol: string, tf: Timeframe, limit = 500) =>
    api.get<{ symbol: string; tf: Timeframe; tfMinutes: number; candles: Candle[] }>(
      `/candles?symbol=${encodeURIComponent(symbol)}&tf=${tf}&limit=${limit}`,
    ),
};

// ── Sim trading ──
export interface SimAccount {
  id: string;
  login: number;
  currency: string;
  leverage: number;
  status: string;
  startingBalance: number;
}

export interface PositionSnapshot {
  id: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  lots: number; // lots (FX) or contracts (futures)
  openPrice: number;
  markPrice: number;
  stopLoss: number | null;
  takeProfit: number | null;
  swap: number;
  margin: number;
  pnl: number;
}

export interface AccountSnapshot {
  accountId: string;
  currency: string;
  balance: number;
  equity: number;
  usedMargin: number;
  freeMargin: number;
  floatingPnl: number;
  marginLevel: number | null;
  marginCall: boolean;
  positions: PositionSnapshot[];
}

export interface PlaceOrderInput {
  accountId: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  kind?: 'MARKET' | 'LIMIT' | 'STOP';
  lots: number; // lots or contracts
  price?: number;
  stopLoss?: number;
  takeProfit?: number;
  slippagePoints?: number;
}

// ── Eval accounts / objectives (the trader dashboard) ──
export type RuleKind = 'target' | 'daily_loss' | 'max_drawdown' | 'consistency' | 'min_days' | 'position_limit' | 'news' | 'weekend' | 'flat_by_close' | 'inactivity';

export interface RuleResult {
  key: string;
  kind: RuleKind;
  label: string;
  satisfied: boolean | null;
  breached: boolean;
  observed: number;
  threshold: number;
  remaining: number;
  floor?: number;
  locked?: boolean;
  detail?: string;
}

export interface AccountObjectives {
  evalAccountId: string;
  status: string;
  scope: 'phase' | 'funded';
  phaseIndex: number;
  phaseLabel: string;
  program: { slug: string; name: string; assetClass: string; accountSize: number; currency: string; profitSplitPct: number; dayBoundaryTz: string; dayBoundaryTime: string; ruleSetVersion: number };
  initial: number;
  balance: number;
  equity: number;
  floatingPnl: number;
  tradedDays: number;
  results: RuleResult[];
  targetEquity: number | null;
  dailyLossFloor: number | null;
  drawdownFloor: number | null;
  watermark: number;
  equityCurve: { t: number; equity: number }[];
  payout: { net: number; split: number; payable: number } | null;
  canPass: boolean;
}

export interface EvalAccountSummary {
  id: string;
  status: string;
  phaseIndex: number;
  program: { slug: string; name: string; assetClass: string; accountSize: number; currency: string };
  equity: number;
  objectives: { target: RuleResult | null; dailyLoss: RuleResult | null; drawdown: RuleResult | null; canPass: boolean; payout: AccountObjectives['payout'] } | null;
}

export interface BreachEvidence {
  ruleType: string;
  threshold: number;
  observedValue: number;
  equitySnapshot: number;
  openPositions: unknown;
  evidence: Record<string, unknown>;
  occurredAt: string;
}

export interface TimelineEvent {
  from: string | null;
  to: string;
  reason: string | null;
  at: string;
}

export const evalApi = {
  accounts: () => api.get<{ accounts: EvalAccountSummary[] }>('/accounts'),
  account: (id: string) => api.get<{ objectives: AccountObjectives; breach: BreachEvidence | null; timeline: TimelineEvent[] }>(`/accounts/${id}`),
};

// ── Checkout (real-money intake) ──
export interface QuoteResult {
  programSlug: string;
  name: string;
  baseMinor: number;
  discountMinor: number;
  totalMinor: number;
  currency: string;
  coupon: { valid: boolean; code?: string; reason?: string } | null;
  affiliate: { code: string } | null;
}

export interface PurchaseStatusResult {
  purchaseId: string;
  status: 'INITIATED' | 'PENDING' | 'CONFIRMED' | 'FAILED' | 'CANCELLED' | 'REFUNDED';
  program: { slug: string; name: string; accountSize: number; currency: string };
  amountMinor: number;
  account: { id: string; login: string | null; server: string | null } | null;
}

// ── Payouts & KYC (trader) ──
export interface Eligibility {
  eligible: boolean;
  netProfitMinor: number;
  splitPct: number;
  payableMinor: number;
  minimumMinor: number;
  currency: string;
  reasons: string[];
}
export interface Payout {
  id: string;
  status: string;
  method: string;
  netProfitMinor: number;
  splitPct: number;
  payableMinor: number;
  currency: string;
  destination: string | null;
  rejectionNote: string | null;
  createdAt: string;
}
export interface KycStatus {
  status: 'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED';
  legalName: string | null;
  documents: { type: string; status: string }[];
}

export const payoutApi = {
  eligibility: (evalAccountId: string) => api.get<Eligibility>(`/payouts/eligibility/${evalAccountId}`),
  request: (data: { evalAccountId: string; method: 'MPESA' | 'CRYPTO'; destination: string }) => api.post<{ payoutId: string; status: string }>('/payouts', data),
  history: () => api.get<Payout[]>('/payouts'),
};
export const kycApi = {
  status: () => api.get<KycStatus>('/kyc'),
  submit: (data: { legalName: string; dateOfBirth?: string; documents: string[] }) => api.post<{ status: string }>('/kyc', data),
};

// ── Admin backoffice (staff) ──
export const adminApi = {
  payoutQueue: () => api.get<Record<string, unknown>[]>('/admin/payouts'),
  payoutPreview: (id: string) => api.get<{ description: string; lines: { code: string; debit?: string; credit?: string }[] }>(`/admin/payouts/${id}/preview`),
  payoutPrepare: (id: string) => api.post(`/admin/payouts/${id}/prepare`),
  payoutApprove: (id: string) => api.post(`/admin/payouts/${id}/approve`),
  payoutExecute: (id: string) => api.post(`/admin/payouts/${id}/execute`),
  payoutReject: (id: string, note: string) => api.post(`/admin/payouts/${id}/reject`, { note }),
  kycQueue: () => api.get<Record<string, unknown>[]>('/admin/kyc'),
  kycReview: (userId: string, decision: 'APPROVED' | 'REJECTED', note?: string) => api.post(`/admin/kyc/${userId}/review`, { decision, note }),
  breaches: () => api.get<Record<string, unknown>[]>('/admin/breaches'),
  requestOverride: (breachId: string, reason: string) => api.post(`/admin/breaches/${breachId}/override`, { reason }),
  overrides: () => api.get<Record<string, unknown>[]>('/admin/overrides'),
  approveOverride: (id: string) => api.post(`/admin/overrides/${id}/approve`),
  fraud: () => api.get<Record<string, unknown>[]>('/admin/fraud'),
  fraudScan: () => api.post<{ created: number }>('/admin/fraud/scan'),
  fraudReview: (id: string, decision: 'DISMISSED' | 'ACTIONED') => api.post(`/admin/fraud/${id}/review`, { decision }),
  financeAccounts: () => api.get<{ code: string; kind: string; balance: number }[]>('/admin/finance/accounts'),
  financeEntries: () => api.get<Record<string, unknown>[]>('/admin/finance/entries'),
  financeRevenue: () => api.get<{ fees: number; payoutsPaid: number; commissions: number; refundsPending: number; payoutPayable: number; affiliatePayable: number; net: number; invariant: { balanced: boolean; debits: string; credits: string } }>('/admin/finance/revenue'),
  audit: (action?: string) => api.get<Record<string, unknown>[]>(`/admin/audit${action ? `?action=${action}` : ''}`),
  evaluations: (q?: string) => api.get<Record<string, unknown>[]>(`/admin/evaluations${q ? `?q=${encodeURIComponent(q)}` : ''}`),
};

export const checkoutApi = {
  quote: (program: string, coupon?: string, ref?: string) => {
    const qs = new URLSearchParams({ program });
    if (coupon) qs.set('coupon', coupon);
    if (ref) qs.set('ref', ref);
    return api.get<QuoteResult>(`/checkout/quote?${qs.toString()}`);
  },
  purchase: (data: { programSlug: string; method: 'MPESA'; phone: string; couponCode?: string; affiliateRef?: string }) =>
    api.post<{ purchaseId: string; status: string; customerMessage: string }>('/checkout', data),
  status: (id: string) => api.get<PurchaseStatusResult>(`/checkout/${id}`),
};

export const tradingApi = {
  accounts: () => api.get<SimAccount[]>('/trading/accounts'),
  snapshot: (accountId: string) => api.get<AccountSnapshot>(`/trading/accounts/${accountId}/snapshot`),
  history: (accountId: string) => api.get<unknown[]>(`/trading/accounts/${accountId}/history`),
  placeOrder: (input: PlaceOrderInput) =>
    api.post<{ positionId?: string; orderId?: string; status: string; price?: number; margin?: number }>(
      '/trading/orders',
      input,
    ),
  closePosition: (accountId: string, positionId: string, lots?: number) =>
    api.post<{ closed: boolean; pnl: number }>(
      `/trading/positions/${positionId}/close?accountId=${accountId}`,
      lots ? { lots } : {},
    ),
  modifyPosition: (accountId: string, positionId: string, stopLoss: number | null, takeProfit: number | null) =>
    api.patch<{ positionId: string }>(`/trading/positions/${positionId}?accountId=${accountId}`, { stopLoss, takeProfit }),
};
