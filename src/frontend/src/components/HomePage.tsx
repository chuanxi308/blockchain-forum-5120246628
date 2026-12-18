import { useEffect, useState } from "react";
import { POSTS_PER_PAGE } from "../lib/constants";
import { describeError } from "../lib/errors";
import { formatTimestamp, shortAddress } from "../lib/format";
import { fetchPostCount, fetchPosts } from "../lib/reads";
import type { PostSummary } from "../types";
import type { WalletApi } from "../lib/wallet";
import { PostForm } from "./PostForm";

interface HomePageProps {
  wallet: WalletApi;
}

export function HomePage({ wallet }: HomePageProps) {
  const [posts, setPosts] = useState<PostSummary[]>([]);
  const [total, setTotal] = useState(0n);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [count, pagePosts] = await Promise.all([
          fetchPostCount(),
          fetchPosts(page * POSTS_PER_PAGE, POSTS_PER_PAGE),
        ]);
        if (!active) return;
        setTotal(count);
        setPosts(pagePosts);
      } catch (caught) {
        if (!active) return;
        setError(describeError(caught));
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [page, reloadToken]);

  const pageCount =
    total === 0n
      ? 1
      : Number((total + BigInt(POSTS_PER_PAGE) - 1n) / BigInt(POSTS_PER_PAGE));

  function refresh() {
    setReloadToken((value) => value + 1);
  }

  function handlePublished(postId: bigint) {
    setShowForm(false);
    window.location.hash = `#/post/${postId.toString()}`;
  }

  return (
    <div className="page-stack">
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">REQUIREMENTS F1–F7 · POC</p>
          <h1>
            把讨论留在链上，
            <br />
            而不是留给某个平台。
          </h1>
          <p className="hero-text">
            帖子与评论全文保存在智能合约中。没有管理员，没有内容数据库，也没有编辑或删除入口；浏览与核验不需要钱包，发布内容时由你的钱包签名。
          </p>
          <div className="hero-actions">
            <button type="button" className="btn btn-primary" onClick={() => setShowForm(true)}>
              ＋ 发布新帖
            </button>
            <button type="button" className="btn btn-secondary" onClick={refresh} disabled={loading}>
              {loading ? "读取中…" : "刷新列表"}
            </button>
          </div>
        </div>
        <div className="hero-facts" aria-label="系统关键特性">
          <div className="fact">
            <span className="fact-index">01</span>
            <strong>全文上链</strong>
            <small>标题、正文、评论与作者均来自合约</small>
          </div>
          <div className="fact">
            <span className="fact-index">02</span>
            <strong>只增不改</strong>
            <small>无管理员、无更新/删除、无升级代理</small>
          </div>
          <div className="fact">
            <span className="fact-index">03</span>
            <strong>独立核验</strong>
            <small>页面比对 + 独立 CLI + 可选区块浏览器</small>
          </div>
        </div>
      </section>

      {showForm && (
        <PostForm
          wallet={wallet}
          onPublished={handlePublished}
          onCancel={() => setShowForm(false)}
        />
      )}

      <section className="list-section" aria-labelledby="post-list-title">
        <div className="section-head">
          <div>
            <p className="eyebrow">LATEST ON CHAIN</p>
            <h2 id="post-list-title">全部帖子</h2>
          </div>
          <div className="section-meta">
            <span className="count-pill">共 {total.toString()} 篇</span>
            {pageCount > 1 && (
              <span className="page-indicator">
                第 {page + 1} / {pageCount} 页
              </span>
            )}
          </div>
        </div>

        {loading && (
          <div className="panel state-panel" role="status">
            <span className="loader" aria-hidden="true" />
            正在从链上读取帖子…
          </div>
        )}

        {!loading && error && (
          <div className="panel state-panel error-panel" role="alert">
            <strong>读取失败</strong>
            <p>{error}</p>
            <button type="button" className="btn btn-secondary btn-small" onClick={refresh}>
              重试
            </button>
          </div>
        )}

        {!loading && !error && posts.length === 0 && (
          <div className="panel state-panel empty-panel">
            <strong>链上还没有帖子</strong>
            <p>连接钱包并发布第一条帖子，或者先运行演示数据脚本。</p>
            <button type="button" className="btn btn-primary btn-small" onClick={() => setShowForm(true)}>
              发布第一条帖子
            </button>
          </div>
        )}

        {!loading && !error && posts.length > 0 && (
          <div className="post-list">
            {posts.map((post) => (
              <a className="post-card" href={`#/post/${post.id.toString()}`} key={post.id.toString()}>
                <div className="post-card-top">
                  <span className="post-number">POST #{post.id.toString()}</span>
                  <span className="post-time">{formatTimestamp(post.createdAt)}</span>
                </div>
                <h3>{post.title}</h3>
                <div className="post-card-footer">
                  <span className="author-line">
                    <span className="author-avatar" aria-hidden="true">{(post.author.slice(2, 4) || "0x").toUpperCase()}</span>
                    <span className="mono" title={post.author}>{shortAddress(post.author)}</span>
                  </span>
                  <span className="post-meta">
                    <span>{post.commentCount.toString()} 条评论</span>
                    <span className="read-more">查看详情 →</span>
                  </span>
                </div>
              </a>
            ))}
          </div>
        )}

        {!loading && !error && pageCount > 1 && (
          <div className="pagination">
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={() => setPage((value) => Math.max(0, value - 1))}
              disabled={page === 0}
            >
              ← 上一页
            </button>
            <span>第 {page + 1} / {pageCount} 页</span>
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={() => setPage((value) => Math.min(pageCount - 1, value + 1))}
              disabled={page >= pageCount - 1}
            >
              下一页 →
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
