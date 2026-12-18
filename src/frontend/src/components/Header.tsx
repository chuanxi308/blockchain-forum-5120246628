import { deployment } from "../lib/contract";
import { networkLabel, shortAddress } from "../lib/format";
import type { WalletApi } from "../lib/wallet";

interface HeaderProps {
  wallet: WalletApi;
}

export function Header({ wallet }: HeaderProps) {
  const wrongNetwork =
    wallet.account !== null &&
    wallet.chainId !== null &&
    wallet.chainId !== deployment.chainId;

  return (
    <header className="site-header">
      <div className="container header-inner">
        <a className="brand" href="#/" aria-label="返回帖子列表">
          <span className="brand-mark" aria-hidden="true">链</span>
          <span className="brand-text">
            <strong>链上论坛</strong>
            <small>On-chain Forum</small>
          </span>
        </a>

        <nav className="top-nav" aria-label="主导航">
          <a className="nav-link" href="#/">帖子列表</a>
        </nav>

        <div className="header-actions">
          <span className="chain-pill" title={`合约 ${deployment.contractAddress}`}>
            <span className="chain-dot" aria-hidden="true" />
            {networkLabel(deployment.chainId, deployment.network)}
            <span className="chain-id">#{deployment.chainId}</span>
          </span>

          {wallet.hasProvider ? (
            wallet.account ? (
              <div className="wallet-box">
                <span className="wallet-address" title={wallet.account}>
                  {shortAddress(wallet.account)}
                </span>
                {wrongNetwork ? (
                  <button
                    type="button"
                    className="btn btn-warning btn-small"
                    onClick={() => void wallet.switchNetwork()}
                  >
                    切换网络
                  </button>
                ) : (
                  <span className="wallet-ok">已连接</span>
                )}
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-small"
                onClick={() => void wallet.connect()}
                disabled={wallet.connecting}
              >
                {wallet.connecting ? "连接中…" : "连接钱包"}
              </button>
            )
          ) : (
            <span className="readonly-pill" title="浏览与核验仍可用，发帖/评论需要钱包">
              只读模式
            </span>
          )}
        </div>
      </div>

      {wallet.error && (
        <div className="container wallet-error-bar" role="alert">
          <span>{wallet.error}</span>
          <button
            type="button"
            className="link-button"
            onClick={wallet.clearError}
            aria-label="关闭钱包提示"
          >
            关闭
          </button>
        </div>
      )}
    </header>
  );
}
