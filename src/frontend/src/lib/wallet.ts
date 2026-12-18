import { useEffect, useState } from "react";
import { BrowserProvider, type JsonRpcSigner } from "ethers";
import { deployment, rpcUrl } from "./contract";
import { describeError, getErrorCode } from "./errors";

export interface WalletApi {
  hasProvider: boolean;
  account: string | null;
  chainId: number | null;
  connecting: boolean;
  error: string | null;
  connect: () => Promise<void>;
  ensureNetwork: () => Promise<void>;
  switchNetwork: () => Promise<void>;
  getSigner: () => Promise<JsonRpcSigner>;
  clearError: () => void;
}

function parseChainId(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const parsed = Number.parseInt(value, 16);
  return Number.isFinite(parsed) ? parsed : null;
}

function addChainParams() {
  const params: {
    chainId: string;
    chainName: string;
    rpcUrls: string[];
    nativeCurrency: { name: string; symbol: string; decimals: number };
    blockExplorerUrls?: string[];
  } = {
    chainId: `0x${deployment.chainId.toString(16)}`,
    chainName:
      deployment.chainId === 31337
        ? "Hardhat Local 31337"
        : deployment.chainId === 11155111
          ? "Sepolia"
          : deployment.network || `Chain ${deployment.chainId}`,
    rpcUrls: [rpcUrl],
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  };

  if (deployment.chainId === 11155111) {
    params.blockExplorerUrls = ["https://sepolia.etherscan.io"];
  }

  return params;
}

export function useWallet(): WalletApi {
  const [hasProvider, setHasProvider] = useState<boolean>(
    () => typeof window !== "undefined" && Boolean(window.ethereum),
  );
  const [account, setAccount] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ethereum = window.ethereum;
    if (!ethereum) {
      setHasProvider(false);
      return;
    }

    setHasProvider(true);
    let active = true;

    const readInitialState = async () => {
      try {
        const accounts = (await ethereum.request({ method: "eth_accounts" })) as string[];
        if (active) setAccount(accounts[0] ?? null);
      } catch {
        // 钱包暂不可用时不阻塞只读浏览。
      }
      try {
        const hexChainId = (await ethereum.request({ method: "eth_chainId" })) as string;
        if (active) setChainId(parseChainId(hexChainId));
      } catch {
        // 忽略初始链查询失败，后续连接时还会重新校验。
      }
    };

    const handleAccountsChanged = (...args: unknown[]) => {
      const accounts = Array.isArray(args[0]) ? (args[0] as string[]) : [];
      setAccount(accounts[0] ?? null);
      setError(null);
    };

    const handleChainChanged = (...args: unknown[]) => {
      setChainId(parseChainId(args[0]));
      setError(null);
    };

    void readInitialState();
    ethereum.on("accountsChanged", handleAccountsChanged);
    ethereum.on("chainChanged", handleChainChanged);

    return () => {
      active = false;
      ethereum.removeListener("accountsChanged", handleAccountsChanged);
      ethereum.removeListener("chainChanged", handleChainChanged);
    };
  }, []);

  async function connect(): Promise<void> {
    const ethereum = window.ethereum;
    if (!ethereum) {
      setError("未检测到 MetaMask 钱包。安装后刷新页面；浏览和核验不需要钱包。");
      return;
    }

    setConnecting(true);
    setError(null);
    try {
      const accounts = (await ethereum.request({ method: "eth_requestAccounts" })) as string[];
      if (!accounts || accounts.length === 0) {
        throw new Error("钱包没有返回可用账户。");
      }
      setAccount(accounts[0]);
      const hexChainId = (await ethereum.request({ method: "eth_chainId" })) as string;
      setChainId(parseChainId(hexChainId));
      setError(null);
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setConnecting(false);
    }
  }

  async function ensureNetwork(): Promise<void> {
    const ethereum = window.ethereum;
    if (!ethereum) throw new Error("METAMASK_NOT_FOUND");

    let currentChainId = parseChainId(await ethereum.request({ method: "eth_chainId" }));
    if (currentChainId === deployment.chainId) {
      setChainId(currentChainId);
      return;
    }

    try {
      await ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: `0x${deployment.chainId.toString(16)}` }],
      });
    } catch (caught) {
      if (getErrorCode(caught) === 4902) {
        await ethereum.request({
          method: "wallet_addEthereumChain",
          params: [addChainParams()],
        });
      } else {
        throw caught;
      }
    }

    currentChainId = parseChainId(await ethereum.request({ method: "eth_chainId" }));
    setChainId(currentChainId);
    if (currentChainId !== deployment.chainId) {
      throw new Error(
        `切换网络失败：钱包当前 chainId 为 ${currentChainId ?? "未知"}，目标是 ${deployment.chainId}。`,
      );
    }
    setError(null);
  }

  async function switchNetwork(): Promise<void> {
    setError(null);
    try {
      await ensureNetwork();
    } catch (caught) {
      setError(describeError(caught));
    }
  }

  async function getSigner(): Promise<JsonRpcSigner> {
    const ethereum = window.ethereum;
    if (!ethereum) throw new Error("METAMASK_NOT_FOUND");

    const accounts = (await ethereum.request({ method: "eth_requestAccounts" })) as string[];
    if (!accounts || accounts.length === 0) {
      throw new Error("钱包没有返回可用账户。");
    }
    setAccount(accounts[0]);

    await ensureNetwork();

    const browserProvider = new BrowserProvider(ethereum);
    const signer = await browserProvider.getSigner();
    const address = await signer.getAddress();
    setAccount(address);
    return signer;
  }

  return {
    hasProvider,
    account,
    chainId,
    connecting,
    error,
    connect,
    ensureNetwork,
    switchNetwork,
    getSigner,
    clearError: () => setError(null),
  };
}
