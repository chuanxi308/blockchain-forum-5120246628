import {
  Contract,
  Interface,
  JsonRpcProvider,
  type ContractTransactionReceipt,
  type InterfaceAbi,
  type LogDescription,
  type Signer,
} from "ethers";
import abiJson from "../../../shared/Forum.abi.json";
import deploymentJson from "../../../shared/deployment.json";
import type { DeploymentConfig } from "../types";

export const deployment = deploymentJson as DeploymentConfig;
export const forumAbi = abiJson as InterfaceAbi;
export const forumInterface = new Interface(forumAbi);

export const rpcUrl =
  (import.meta.env.VITE_RPC_URL as string | undefined) ||
  deployment.rpcUrl ||
  "http://127.0.0.1:8545";

export const hasDeployment = /^0x[a-fA-F0-9]{40}$/.test(deployment.contractAddress);

export const readProvider = new JsonRpcProvider(rpcUrl);
export const readForum = hasDeployment
  ? new Contract(deployment.contractAddress, forumAbi, readProvider)
  : null;

export function requireReadForum(): Contract {
  if (!readForum) {
    throw new Error(
      "NO_DEPLOYMENT: 还没有可用的 Forum 合约，请先运行部署脚本并刷新页面。",
    );
  }
  return readForum;
}

export function getWriteForum(signer: Signer): Contract {
  if (!hasDeployment) {
    throw new Error(
      "NO_DEPLOYMENT: 还没有可用的 Forum 合约，请先运行部署脚本并刷新页面。",
    );
  }
  return new Contract(deployment.contractAddress, forumAbi, signer);
}

export function extractEvent(
  receipt: ContractTransactionReceipt,
  eventName: string,
): LogDescription | null {
  for (const log of receipt.logs) {
    try {
      const parsed = forumInterface.parseLog(log);
      if (parsed && parsed.name === eventName) return parsed;
    } catch {
      // 不属于当前合约的日志，继续查找。
    }
  }
  return null;
}
