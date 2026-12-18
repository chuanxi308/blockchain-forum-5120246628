import { forumInterface } from "./contract";

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | null {
  return value && typeof value === "object" ? (value as UnknownRecord) : null;
}

export function getErrorCode(error: unknown): string | number | undefined {
  const root = asRecord(error);
  if (!root) return undefined;
  const info = asRecord(root.info);
  const nested = asRecord(info?.error);
  const candidate = root.code ?? nested?.code ?? asRecord(root.error)?.code;
  if (typeof candidate === "string" || typeof candidate === "number") return candidate;
  return undefined;
}

function findRevertData(error: unknown): string | null {
  const root = asRecord(error);
  if (!root) return null;

  const candidates: unknown[] = [
    root.data,
    asRecord(root.error)?.data,
    asRecord(asRecord(root.info)?.error)?.data,
    asRecord(root.revert)?.data,
    asRecord(root.value)?.data,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === "string" && /^0x[0-9a-fA-F]{8,}$/.test(candidate)) {
      return candidate;
    }
    if (candidate && typeof candidate === "object") {
      const nested = asRecord(candidate)?.data;
      if (typeof nested === "string" && /^0x[0-9a-fA-F]{8,}$/.test(nested)) {
        return nested;
      }
    }
  }

  return null;
}

function customErrorMessage(name: string, args: ReadonlyArray<unknown>): string | null {
  const first = args[0] !== undefined ? String(args[0]) : "";
  const second = args[1] !== undefined ? String(args[1]) : "";

  switch (name) {
    case "EmptyTitle":
      return "标题不能为空，也不能只包含空白字符。";
    case "TitleTooLong":
      return `标题过长：${first} 字节，上限 ${second} 字节。`;
    case "EmptyContent":
      return "正文不能为空，也不能只包含空白字符。";
    case "ContentTooLong":
      return `正文过长：${first} 字节，上限 ${second} 字节。`;
    case "EmptyComment":
      return "评论不能为空，也不能只包含空白字符。";
    case "CommentTooLong":
      return `评论过长：${first} 字节，上限 ${second} 字节。`;
    case "PostNotFound":
      return `帖子不存在（ID ${first}）。`;
    case "CommentNotFound":
      return `评论不存在（ID ${first}）。`;
    case "InvalidPageLimit":
      return `分页数量无效：${first}，上限 ${second}。`;
    default:
      return null;
  }
}

function truncate(value: string, length = 360): string {
  return value.length > length ? `${value.slice(0, length)}…` : value;
}

export function describeError(error: unknown): string {
  const root = asRecord(error);
  const code = getErrorCode(error);
  const messageCandidates = [
    root?.shortMessage,
    root?.reason,
    root?.message,
    error instanceof Error ? error.message : undefined,
  ].filter((value): value is string => typeof value === "string" && value.length > 0);
  const message = messageCandidates[0] || "操作失败，请稍后重试。";

  if (
    code === 4001 ||
    code === "ACTION_REJECTED" ||
    /user (rejected|denied)|rejected the request|用户拒绝|拒绝签名/i.test(message)
  ) {
    return "你已在钱包中取消签名或连接。";
  }

  if (code === "INSUFFICIENT_FUNDS" || /insufficient funds/i.test(message)) {
    return "钱包余额不足，无法支付本地测试交易的 gas。请导入 Hardhat 测试账户。";
  }

  const revertData = findRevertData(error);
  if (revertData) {
    try {
      const parsed = forumInterface.parseError(revertData);
      if (parsed) {
        const mapped = customErrorMessage(parsed.name, parsed.args);
        if (mapped) return mapped;
        return `合约拒绝了该操作：${parsed.name}`;
      }
    } catch {
      // 继续使用通用错误文案。
    }
  }

  if (/METAMASK_NOT_FOUND/i.test(message)) {
    return "未检测到 MetaMask 钱包。安装后刷新页面；浏览和核验不需要钱包。";
  }
  if (/NO_DEPLOYMENT/i.test(message)) {
    return "当前页面还没有可用的 Forum 合约，请先部署合约并刷新页面。";
  }
  if (/does not exist on this deployment/i.test(message)) {
    return "该记录在当前部署中不存在，可能合约已重新部署或本地链已重置。";
  }
  if (/Event query failed/i.test(message)) {
    return `创建事件查询失败，无法完成核验：${truncate(message.replace(/^Event query failed:\s*/i, ""), 240)}`;
  }
  if (/failed to fetch|could not coalesce|ECONNREFUSED|network error|timeout|fetch failed/i.test(message)) {
    return "无法连接链上 RPC，请确认本地节点或测试网 RPC 正在运行。";
  }
  if (/execution reverted/i.test(message)) {
    return "交易被合约回滚，内容没有写入链上。";
  }

  return truncate(message);
}
