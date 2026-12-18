import { catalogFeature } from "./features/discord-shop-catalog/v1.0.0.js";
import { messageSetsFeatureV11 } from "./features/message-sets/v1.1.0.js";
import { welcomeMessageFeature } from "./features/welcome-message.js";
import { voiceKeeperFeature } from "./features/voice-keeper/index.js";
import { botPresenceFeature } from "./features/bot-presence/index.js";
import { reviewCreditFeature, reviewCreditFeatureV11 } from "./features/review-credit/index.js";
import { walletTopupFeature, walletTopupFeatureV2, walletTopupFeatureV21 } from "./features/wallet-topup/index.js";
import { robloxRobuxPayoutFeature, robloxRobuxPayoutFeatureV2, robloxRobuxPayoutFeatureV201, robloxRobuxPayoutFeatureV21, robloxRobuxPayoutFeatureV22, robloxRobuxPayoutFeatureV3 } from "./features/roblox-robux-payout/index.js";
import { priceReaderFeature, priceReaderFeatureV2, priceReaderFeatureV3, priceReaderFeatureV31, priceReaderFeatureV32 } from "./features/price-reader/index.js";
import { adminMessageToolsFeature } from "./features/admin-message-tools/index.js";
import { runtimeExpiryAlertFeature } from "./features/runtime-expiry-alert/index.js";
import { memberSpendingFeature } from "./features/member-spending/index.js";
import { botPermissionsFeature } from "./features/bot-permissions/index.js";
import { channelMessageTriggersFeature } from "./features/channel-message-triggers/index.js";
import { paymentTriggerFeature, paymentTriggerFeatureV11 } from "./features/payment-trigger/index.js";
import { robloxPayoutTestFeature } from "./features/roblox-payout-test/index.js";
import type { FeatureModule } from "./types.js";

import { messageSetsFeature } from "./features/message-sets/v1.0.0.js";
import { shopStatusFeature } from "./features/shop-status/v1.0.0.js";

import { roleShopFeature } from "./features/role-shop/v1.0.0.js";
import { ticketFeature } from "./features/ticket/v1.0.0.js";

const modules = new Map<string, FeatureModule>([
  [moduleKey(catalogFeature.runtimeKey, catalogFeature.version), catalogFeature],
  [moduleKey(ticketFeature.runtimeKey, ticketFeature.version), ticketFeature],
  [moduleKey(roleShopFeature.runtimeKey, roleShopFeature.version), roleShopFeature],
  [moduleKey(shopStatusFeature.runtimeKey, shopStatusFeature.version), shopStatusFeature],
  [moduleKey(messageSetsFeatureV11.runtimeKey, messageSetsFeatureV11.version), messageSetsFeatureV11],
  [moduleKey(messageSetsFeature.runtimeKey, messageSetsFeature.version), messageSetsFeature],
  [moduleKey(welcomeMessageFeature.runtimeKey, welcomeMessageFeature.version), welcomeMessageFeature],
  [moduleKey(voiceKeeperFeature.runtimeKey, voiceKeeperFeature.version), voiceKeeperFeature],
  [moduleKey(botPresenceFeature.runtimeKey, botPresenceFeature.version), botPresenceFeature],
  [moduleKey(reviewCreditFeature.runtimeKey, reviewCreditFeature.version), reviewCreditFeature],
  [moduleKey(reviewCreditFeatureV11.runtimeKey, reviewCreditFeatureV11.version), reviewCreditFeatureV11],
  [moduleKey(walletTopupFeature.runtimeKey, walletTopupFeature.version), walletTopupFeature],
  [moduleKey(walletTopupFeatureV2.runtimeKey, walletTopupFeatureV2.version), walletTopupFeatureV2],
  [moduleKey(walletTopupFeatureV21.runtimeKey, walletTopupFeatureV21.version), walletTopupFeatureV21],
  [moduleKey(robloxRobuxPayoutFeature.runtimeKey, robloxRobuxPayoutFeature.version), robloxRobuxPayoutFeature],
  [moduleKey(robloxRobuxPayoutFeatureV2.runtimeKey, robloxRobuxPayoutFeatureV2.version), robloxRobuxPayoutFeatureV2],
  [moduleKey(robloxRobuxPayoutFeatureV201.runtimeKey, robloxRobuxPayoutFeatureV201.version), robloxRobuxPayoutFeatureV201],
  [moduleKey(robloxRobuxPayoutFeatureV21.runtimeKey, robloxRobuxPayoutFeatureV21.version), robloxRobuxPayoutFeatureV21],
  [moduleKey(robloxRobuxPayoutFeatureV22.runtimeKey, robloxRobuxPayoutFeatureV22.version), robloxRobuxPayoutFeatureV22],
  [moduleKey(robloxRobuxPayoutFeatureV3.runtimeKey, robloxRobuxPayoutFeatureV3.version), robloxRobuxPayoutFeatureV3],
  [moduleKey(priceReaderFeature.runtimeKey, priceReaderFeature.version), priceReaderFeature],
  [moduleKey(priceReaderFeatureV2.runtimeKey, priceReaderFeatureV2.version), priceReaderFeatureV2],
  [moduleKey(priceReaderFeatureV3.runtimeKey, priceReaderFeatureV3.version), priceReaderFeatureV3],
  [moduleKey(priceReaderFeatureV31.runtimeKey, priceReaderFeatureV31.version), priceReaderFeatureV31],
  [moduleKey(priceReaderFeatureV32.runtimeKey, priceReaderFeatureV32.version), priceReaderFeatureV32],
  [moduleKey(adminMessageToolsFeature.runtimeKey, adminMessageToolsFeature.version), adminMessageToolsFeature],
  [moduleKey(runtimeExpiryAlertFeature.runtimeKey, runtimeExpiryAlertFeature.version), runtimeExpiryAlertFeature],
  [moduleKey(memberSpendingFeature.runtimeKey, memberSpendingFeature.version), memberSpendingFeature],
  [moduleKey(botPermissionsFeature.runtimeKey, botPermissionsFeature.version), botPermissionsFeature],
  [moduleKey(channelMessageTriggersFeature.runtimeKey, channelMessageTriggersFeature.version), channelMessageTriggersFeature],
  [moduleKey(paymentTriggerFeatureV11.runtimeKey, paymentTriggerFeatureV11.version), paymentTriggerFeatureV11],
  [moduleKey(paymentTriggerFeature.runtimeKey, paymentTriggerFeature.version), paymentTriggerFeature],
  [moduleKey(robloxPayoutTestFeature.runtimeKey, robloxPayoutTestFeature.version), robloxPayoutTestFeature],
]);

export function getFeature(runtimeKey: string, version: string): FeatureModule | undefined {
  return modules.get(moduleKey(runtimeKey, version));
}

function moduleKey(runtimeKey: string, version: string): string {
  return `${runtimeKey}@${version}`;
}
