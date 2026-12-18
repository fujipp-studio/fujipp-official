import { randomUUID } from "node:crypto";
import type { BootstrapResponse, PromptPaySession, WalletAdjustmentOperation, WalletAdjustmentResult, WalletTopupResult, VoucherRedemption, FeatureContext } from "./types.js";

export interface RuntimeApi {
  catalog: RuntimeApiClient["catalog"];
  reportStatus(input: Parameters<RuntimeApiClient["reportStatus"]>[0]): Promise<void>;
  saveFeatureState(input: Parameters<RuntimeApiClient["saveFeatureState"]>[0]): Promise<void>;
  walletBalance: RuntimeApiClient["walletBalance"];
  walletVoucher: RuntimeApiClient["walletVoucher"];
  paymentVoucher: RuntimeApiClient["paymentVoucher"];
  createPromptPay: RuntimeApiClient["createPromptPay"];
  verifySlip: RuntimeApiClient["verifySlip"];
  adjustWallet: RuntimeApiClient["adjustWallet"];
  walletHistory: RuntimeApiClient["walletHistory"];
  walletMonthlySummary: RuntimeApiClient["walletMonthlySummary"];
  walletLeaderboard: RuntimeApiClient["walletLeaderboard"];
  beginRobuxPayout: RuntimeApiClient["beginRobuxPayout"];
  claimRobuxPayout: RuntimeApiClient["claimRobuxPayout"];
  finishRobuxPayout: RuntimeApiClient["finishRobuxPayout"];
  refundRobuxPayout: RuntimeApiClient["refundRobuxPayout"];
  recoverableRobuxPayouts: RuntimeApiClient["recoverableRobuxPayouts"];
  beginRoleShopPurchase: RuntimeApiClient["beginRoleShopPurchase"];
  claimRoleShopPurchase: RuntimeApiClient["claimRoleShopPurchase"];
  completeRoleShopPurchase: RuntimeApiClient["completeRoleShopPurchase"];
  refundRoleShopPurchase: RuntimeApiClient["refundRoleShopPurchase"];
  recoverableRoleShopPurchases: RuntimeApiClient["recoverableRoleShopPurchases"];
  addMemberSpending: RuntimeApiClient["addMemberSpending"];
  setMemberSpending: RuntimeApiClient["setMemberSpending"];
  getMemberSpending: RuntimeApiClient["getMemberSpending"];
  removeMemberSpending: RuntimeApiClient["removeMemberSpending"];
  memberSpendingLeaderboard: RuntimeApiClient["memberSpendingLeaderboard"];
  memberSpendingTotals: RuntimeApiClient["memberSpendingTotals"];
  ticketList: RuntimeApiClient["ticketList"];
  ticketSave: RuntimeApiClient["ticketSave"];
  ticketArchive: RuntimeApiClient["ticketArchive"];
  ticketNextNumber: RuntimeApiClient["ticketNextNumber"];
}

export class RuntimeApiClient implements RuntimeApi {
  private static readonly REQUEST_TIMEOUT_MS = 15_000;
  private bootstrapEtag: string | undefined;
  public constructor(
    private readonly baseUrl: string,
    private readonly token: string,
  ) {}

  public catalog(_botId: string, refresh = false) {
    return this.request<{products: unknown; checkedAt: number; configured: boolean}>("/internal/v1/runtime/catalog", { method: refresh ? "POST" : "GET" });
  }

  public ticketList(botId: string, installationId: string) {
    return this.request<Awaited<ReturnType<FeatureContext['tickets']['list']>>>(`/internal/v1/runtime/bots/${encodeURIComponent(botId)}/tickets?installationId=${encodeURIComponent(installationId)}`, { method: 'GET' });
  }
  public ticketNextNumber(botId: string, installationId: string) {
    return this.request<number>(`/internal/v1/runtime/bots/${encodeURIComponent(botId)}/tickets/next-number?installationId=${encodeURIComponent(installationId)}`, { method: 'POST' });
  }
  public ticketSave(botId: string, installationId: string, channelId: string, name: string, state: import('./features/ticket/config.js').TicketState) {
    return this.request<void>(`/internal/v1/runtime/bots/${encodeURIComponent(botId)}/tickets/${encodeURIComponent(channelId)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ installationId, name, state }) });
  }
  public ticketArchive(botId: string, installationId: string, channelId: string, messages: unknown[]) {
    return this.request<void>(`/internal/v1/runtime/bots/${encodeURIComponent(botId)}/tickets/${encodeURIComponent(channelId)}/archive`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ installationId, messages }) });
  }

  public async bootstrap(signal?: AbortSignal): Promise<BootstrapResponse | null> {
    const response = await this.fetch("/internal/v1/runtime/bootstrap", {
      method: "GET",
      headers: this.bootstrapEtag ? { "If-None-Match": this.bootstrapEtag } : {},
      ...(signal ? { signal } : {}),
    });
    if (response.status === 304) return null;
    await this.assertOk(response);
    this.bootstrapEtag = response.headers.get("ETag") ?? undefined;
    return (await response.json()) as BootstrapResponse;
  }

  public async reportStatus(input: {
    botId: string;
    installationId?: string;
    status: string;
    errorCode?: string;
    errorMessage?: string;
    discordUsername?: string;
    discordAvatarUrl?: string;
    errorCategory?: import('./feature-diagnostics.js').FeatureErrorCategory;
  }): Promise<void> {
    await this.request<void>("/internal/v1/runtime/status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  }

  public async saveFeatureState(input: {
    botId: string;
    installationId: string;
    state: Record<string, unknown>;
  }): Promise<void> {
    await this.request<void>("/internal/v1/runtime/state", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  }

  public walletBalance(botId: string, memberDiscordId: string) {
    const query = new URLSearchParams({ botId, memberDiscordId });
    return this.request<{ balanceSatang: number; currency: string }>(`/internal/v1/wallet/balance?${query}`, { method: "GET" });
  }

  public walletVoucher(botId: string, input: { memberDiscordId: string; giftUrl: string; idempotencyKey: string }) {
    return this.request<WalletTopupResult>("/internal/v1/wallet/topups/truemoney", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ botId, ...input }) });
  }

  public paymentVoucher(botId: string, input: Parameters<NonNullable<FeatureContext["paymentVoucher"]>>[0]) {
    const { giftUrl, ...payment } = input;
    return this.request<VoucherRedemption>("/internal/v1/vouchers/truemoney/redeem", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payment, botId, gift_url: giftUrl }),
    });
  }

  public createPromptPay(botId: string, memberDiscordId: string, amountSatang: number) {
    return this.request<PromptPaySession>("/internal/v1/wallet/topups/promptpay", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ botId, memberDiscordId, amountSatang }) });
  }

  public verifySlip(botId: string, input: { sessionId?: string; memberDiscordId: string; slipImageUrl: string; idempotencyKey: string }) {
    return this.request<WalletTopupResult>("/internal/v1/wallet/topups/slip", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ botId, ...input }) });
  }

  public adjustWallet(botId: string, input: { memberDiscordId: string; actorDiscordId: string; operation: WalletAdjustmentOperation; amountSatang: number; reason: string; idempotencyKey: string }) {
    return this.request<WalletAdjustmentResult>("/internal/v1/wallet/adjustments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ botId, ...input }) });
  }

  public walletHistory(botId:string,memberDiscordId:string,limit:number){const query=new URLSearchParams({botId,memberDiscordId,limit:String(limit)});return this.request<import("./types.js").WalletHistory>(`/internal/v1/wallet/history?${query}`,{method:"GET"});}
  public walletMonthlySummary(botId:string,memberDiscordId?:string){const query=new URLSearchParams({botId});if(memberDiscordId)query.set("memberDiscordId",memberDiscordId);return this.request<import("./types.js").WalletMonthlySummary>(`/internal/v1/wallet/monthly-summary?${query}`,{method:"GET"});}
  public walletLeaderboard(botId:string,limit:number){const query=new URLSearchParams({botId,limit:String(limit)});return this.request<import("./types.js").WalletLeaderboard>(`/internal/v1/wallet/leaderboard?${query}`,{method:"GET"});}
  public beginRobuxPayout(botId:string,input:import("./types.js").RobuxPayoutInput){return this.request<import("./types.js").RobuxPayoutJob>("/internal/v1/robux/jobs",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({botId,...input})});}
  public claimRobuxPayout(botId:string,jobId:string){const query=new URLSearchParams({botId});return this.request<import("./types.js").RobuxPayoutJob>(`/internal/v1/robux/jobs/${jobId}/claim?${query}`,{method:"POST"});}
  public finishRobuxPayout(botId:string,jobId:string,input:import("./types.js").RobuxPayoutOutcome){const query=new URLSearchParams({botId});return this.request<{jobId:string;status:string;result:Record<string,unknown>}>(`/internal/v1/robux/jobs/${jobId}/outcome?${query}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(input)});}
  public refundRobuxPayout(botId:string,jobId:string,input:{errorCode:string;errorMessage:string}){const query=new URLSearchParams({botId});return this.request<import("./types.js").RobuxPayoutRefund>(`/internal/v1/robux/jobs/${jobId}/refund?${query}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(input)});}
  public recoverableRobuxPayouts(botId:string){const query=new URLSearchParams({botId});return this.request<{jobs:import("./types.js").RobuxPayoutJob[]}>(`/internal/v1/robux/jobs/recoverable?${query}`,{method:"GET"});}

  public beginRoleShopPurchase(botId: string, input: import("./types.js").RoleShopPurchaseInput) {
    return this.request<import("./types.js").RoleShopPurchase>("/internal/v1/role-shop/purchases", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ botId, ...input }) });
  }
  public claimRoleShopPurchase(botId: string, id: string) { return this.roleShopOperation(botId,id,"claim"); }
  public completeRoleShopPurchase(botId: string, id: string, claimToken: string) { return this.roleShopOperation(botId,id,"complete",{ claimToken }); }
  public refundRoleShopPurchase(botId: string, id: string, claimToken: string, reason: string) { return this.roleShopOperation(botId,id,"refund",{ claimToken, reason }); }
  public recoverableRoleShopPurchases(botId: string) {
    return this.request<import("./types.js").RoleShopPurchase[]>(`/internal/v1/role-shop/purchases/recoverable?${new URLSearchParams({botId})}`, {method:"GET"});
  }
  private roleShopOperation(botId: string, id: string, operation: string, body?: Record<string,string>) {
    return this.request<import("./types.js").RoleShopPurchase>(`/internal/v1/role-shop/purchases/${id}/${operation}?${new URLSearchParams({botId})}`, { method: "POST", headers: { "Content-Type": "application/json" }, ...(body ? {body: JSON.stringify(body)} : {}) });
  }

  public addMemberSpending(botId:string,memberDiscordId:string,deltaSatang:number,operationKey:string=randomUUID()){return this.request<import("./types.js").MemberSpendingEntry>("/internal/v1/member-spending/add",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({botId,memberDiscordId,deltaSatang,operationKey})});}
  public setMemberSpending(botId:string,memberDiscordId:string,input:{amountSatang?:number;txCount?:number},operationKey:string=randomUUID()){return this.request<import("./types.js").MemberSpendingEntry>("/internal/v1/member-spending",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({botId,memberDiscordId,...input,operationKey})});}
  public getMemberSpending(botId:string,memberDiscordId:string,month?:string){const query=new URLSearchParams({botId,memberDiscordId,...(month?{month}:{})});return this.request<import("./types.js").MemberSpendingEntry|null>(`/internal/v1/member-spending?${query}`,{method:"GET"});}
  public removeMemberSpending(botId:string,memberDiscordId:string,operationKey:string=randomUUID()){const query=new URLSearchParams({botId,memberDiscordId,operationKey});return this.request<boolean>(`/internal/v1/member-spending?${query}`,{method:"DELETE"});}
  public memberSpendingLeaderboard(botId:string,limit:number,month?:string){const query=new URLSearchParams({botId,limit:String(limit),...(month?{month}:{})});return this.request<import("./types.js").MemberSpendingEntry[]>(`/internal/v1/member-spending/leaderboard?${query}`,{method:"GET"});}
  public memberSpendingTotals(botId:string,month?:string){const query=new URLSearchParams({botId,...(month?{month}:{})});return this.request<{amountSatang:number;txCount:number}>(`/internal/v1/member-spending/totals?${query}`,{method:"GET"});}

  private async request<T>(path: string, init: RequestInit): Promise<T> {
    const response = await this.fetch(path, init);
    await this.assertOk(response);
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }

  private async fetch(path: string, init: RequestInit): Promise<Response> {
    const timeoutSignal = AbortSignal.timeout(RuntimeApiClient.REQUEST_TIMEOUT_MS);
    const signal = init.signal ? AbortSignal.any([init.signal, timeoutSignal]) : timeoutSignal;
    return fetch(new URL(path, this.baseUrl), {
      ...init,
      signal,
      headers: {
        ...init.headers,
        "X-Runner-Token": this.token,
      },
    });
  }

  private async assertOk(response: Response): Promise<void> {
    if (!response.ok) {
      const detail = await response.text();
      let message=`ระบบ Backend ตอบกลับ ${response.status}`;
      let code="RUNTIME_API_ERROR";
      try{const problem=JSON.parse(detail) as {detail?:unknown;code?:unknown};if(typeof problem.detail==="string")message=problem.detail;if(typeof problem.code==="string")code=problem.code;}catch{/* non-JSON response */}
      throw new RuntimeApiError(response.status,code,message);
    }
  }
}

export class RuntimeApiError extends Error {
  public constructor(public readonly status:number,public readonly code:string,message:string){super(message);this.name="RuntimeApiError";}
}
