import { useEffect, useState } from "react";
import { Header } from "./components/Header";
import { HomePage } from "./components/HomePage";
import { PostDetailPage } from "./components/PostDetailPage";
import {
  deployment,
  hasDeployment,
  readProvider,
  rpcUrl,
} from "./lib/contract";
import { describeError } from "./lib/errors";
import { networkLabel, shortAddress } from "./lib/format";
import { useWallet } from "./lib/wallet";

type Route = { name: "list" } | { name: "post"; id: string };
type DeploymentStatus = "checking" | "ready" | "missing" | "error";

function readRoute(): Route {
  const raw = window.location.hash.replace(/^#\/?/, "");
  const match = raw.match(/^post\/(\d+)$/);
  if (match) return { name: "post", id: match[1] };
  return { name: "list" };
}

export default function App() {
  const wallet = useWallet();
  const [route, setRoute] = useState<Route>(readRoute);
  const [deploymentStatus, setDeploymentStatus] = useState<DeploymentStatus>("checking");
  const [deploymentError, setDeploymentError] = useState<string | null>(null);
  const [checkToken, setCheckToken] = useState(0);

  useEffect(() => {
    const handleHashChange = () => setRoute(readRoute());
    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    document.title =
      route.name === "post"
        ? `帖子 #${route.id} · 链上论坛`
        : "链上论坛 · 内容全文上链";
  }, [route]);

  useEffect(() => {
    let active = true;

    async function checkDeployment() {
      setDeploymentStatus("checking");
      setDeploymentError(null);

      if (!hasDeployment) {
        if (active) setDeploymentStatus("missing");
        return;
      }

      try {
        const network = await readProvider.getNetwork();
        if (Number(network.chainId) !== deployment.chainId) {
          throw new Error(
            `RPC 返回 chainId ${network.chainId}，与部署配置中的 ${deployment.chainId} 不一致。`,
          );
        }
        const code = await readProvider.getCode(deployment.contractAddress);
        if (!code || code === "0x") {
          if (active) setDeploymentStatus("missing");
          return;
        }
        if (active) setDeploymentStatus("ready");
      } catch (caught) {
        if (!active) return;
        setDeploymentError(describeError(caught));
        setDeploymentStatus("error");
      }
    }

    void checkDeployment();
    return () => {
      active = false;
    };
  }, [checkToken]);

  return (
    <div className="app-shell">
      <Header wallet={wallet} />

      <main className="container app-main">
        {deploymentStatus === "checking" && (
          <div className="panel state-panel" role="status">
            <span className="loader" aria-hidden="true" />
            正在检查链环境和合约部署…
          </div>
        )}

        {deploymentStatus === "missing" && (
          <section className="panel setup-panel">
            <p className="eyebrow">DEPLOYMENT REQUIRED</p>
            <h1>当前链上还没有可用的 Forum 合约</h1>
            <p>
              页面已经读取前端配置，但没有在 RPC 上找到合约代码。请先启动本地链并部署，然后重新检查或刷新本页面。
            </p>
            <ol className="setup-steps">
              <li>
                终端 A：<code>pnpm node</code>，保持本地 Hardhat 链运行。
              </li>
              <li>
                终端 B：<code>pnpm deploy</code>，部署后会更新{" "}
                <code>shared/deployment.json</code> 与 ABI。
              </li>
              <li>
                可选：<code>pnpm seed</code>，写入几条演示帖子与评论。
              </li>
              <li>
                终端 C：<code>pnpm dev</code>，打开页面；如果已经打开，请刷新。
              </li>
            </ol>
            <div className="form-notice info">
              本地链每次重启都会清空数据，需要重新执行 <code>pnpm deploy</code>。这是本地开发链的预期行为。
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setCheckToken((value) => value + 1)}
            >
              重新检查
            </button>
          </section>
        )}

        {deploymentStatus === "error" && (
          <section className="panel setup-panel error-panel" role="alert">
            <p className="eyebrow">RPC UNAVAILABLE</p>
            <h1>无法连接链环境</h1>
            <p>{deploymentError}</p>
            <div className="form-notice info">
              当前 RPC：<code>{rpcUrl}</code>
            </div>
            <ol className="setup-steps">
              <li>
                确认终端 A 的 <code>pnpm node</code> 正在运行。
              </li>
              <li>
                确认 <code>shared/deployment.json</code> 中的 <code>rpcUrl</code> 与 chainId 正确。
              </li>
              <li>确认本机防火墙或代理没有阻断 localhost RPC。</li>
            </ol>
            <div className="form-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setCheckToken((value) => value + 1)}
              >
                重试连接
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => window.location.reload()}
              >
                刷新页面
              </button>
            </div>
          </section>
        )}

        {deploymentStatus === "ready" && route.name === "list" && (
          <HomePage wallet={wallet} />
        )}

        {deploymentStatus === "ready" && route.name === "post" && (
          <PostDetailPage
            key={route.id}
            postId={route.id}
            wallet={wallet}
          />
        )}
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <span>
            链上论坛 PoC · 合约即事实源 · 无管理员 · 无内容数据库
          </span>
          <span className="footer-contract">
            {networkLabel(deployment.chainId, deployment.network)} · 合约{" "}
            <span className="mono" title={deployment.contractAddress}>
              {deployment.contractAddress ? shortAddress(deployment.contractAddress) : "未部署"}
            </span>
          </span>
        </div>
      </footer>
    </div>
  );
}
