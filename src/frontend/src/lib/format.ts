export function formatTimestamp(value: bigint | string | number): string {
  const milliseconds = Number(value) * 1000;
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "short",
  }).format(new Date(milliseconds));
}

export function formatTimestampUtc(value: bigint | string | number): string {
  return new Date(Number(value) * 1000).toISOString();
}

export function shortAddress(address: string): string {
  if (!address) return "";
  if (address.length <= 12) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export function networkLabel(chainId: number, networkName?: string): string {
  if (chainId === 31337) return "Hardhat 本地链";
  if (chainId === 11155111) return "Sepolia 测试网";
  return networkName || `chainId ${chainId}`;
}
