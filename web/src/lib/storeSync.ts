// Only invalidate cached reads. No order data or authentication is shared.
export function notifyStore(storeId: string) {
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel("sales-store:" + storeId);
  channel.postMessage("refresh");
  channel.close();
}
