import { useEffect, useState } from "react";
import { COMMENTS_PER_PAGE } from "../lib/constants";
import { describeError } from "../lib/errors";
import { formatTimestamp, formatTimestampUtc } from "../lib/format";
import {
  fetchCommentCount,
  fetchComments,
  fetchPost,
} from "../lib/reads";
import type { CommentRecord, PostRecord, VerifyTarget } from "../types";
import type { WalletApi } from "../lib/wallet";
import { CommentForm } from "./CommentForm";
import { VerifyModal } from "./VerifyModal";

interface PostDetailPageProps {
  postId: string;
  wallet: WalletApi;
}

function parsePostId(value: string): bigint {
  if (!/^\d+$/.test(value)) throw new Error("无效的帖子 ID。");
  const parsed = BigInt(value);
  if (parsed < 1n) throw new Error("无效的帖子 ID。");
  return parsed;
}

export function PostDetailPage({ postId, wallet }: PostDetailPageProps) {
  const [post, setPost] = useState<PostRecord | null>(null);
  const [comments, setComments] = useState<CommentRecord[]>([]);
  const [commentCount, setCommentCount] = useState(0n);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [commentsError, setCommentsError] = useState<string | null>(null);
  const [verifyTarget, setVerifyTarget] = useState<VerifyTarget | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError(null);
      setCommentsError(null);
      try {
        const id = parsePostId(postId);
        const [postRecord, total] = await Promise.all([
          fetchPost(id),
          fetchCommentCount(id),
        ]);
        const firstComments =
          total > 0n
            ? await fetchComments(id, 0, COMMENTS_PER_PAGE)
            : [];
        if (!active) return;
        setPost(postRecord);
        setCommentCount(total);
        setComments(firstComments);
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
  }, [postId]);

  async function reloadComments() {
    if (!post) return;
    setCommentsLoading(true);
    setCommentsError(null);
    try {
      const total = await fetchCommentCount(post.id);
      const firstComments =
        total > 0n
          ? await fetchComments(post.id, 0, COMMENTS_PER_PAGE)
          : [];
      setCommentCount(total);
      setComments(firstComments);
    } catch (caught) {
      setCommentsError(describeError(caught));
    } finally {
      setCommentsLoading(false);
    }
  }

  async function loadMoreComments() {
    if (!post || loadingMore) return;
    setLoadingMore(true);
    setCommentsError(null);
    try {
      const more = await fetchComments(post.id, comments.length, COMMENTS_PER_PAGE);
      setComments((previous) => [...previous, ...more]);
      setCommentCount(await fetchCommentCount(post.id));
    } catch (caught) {
      setCommentsError(describeError(caught));
    } finally {
      setLoadingMore(false);
    }
  }

  if (loading) {
    return (
      <div className="page-stack">
        <a className="back-link" href="#/">← 返回帖子列表</a>
        <div className="panel state-panel" role="status">
          <span className="loader" aria-hidden="true" />
          正在从链上读取帖子与评论…
        </div>
      </div>
    );
  }

  if (error || !post) {
    return (
      <div className="page-stack">
        <a className="back-link" href="#/">← 返回帖子列表</a>
        <div className="panel state-panel error-panel" role="alert">
          <strong>无法读取帖子</strong>
          <p>{error || "该帖子在当前部署中不存在。"}</p>
          <a className="btn btn-secondary btn-small" href="#/">返回列表</a>
        </div>
      </div>
    );
  }

  return (
    <div className="page-stack">
      <a className="back-link" href="#/">← 返回帖子列表</a>

      <article className="panel post-detail">
        <div className="post-detail-meta">
          <span className="post-number">POST #{post.id.toString()}</span>
          <span>{formatTimestamp(post.createdAt)}</span>
          <span className="mono timestamp-utc">{formatTimestampUtc(post.createdAt)}</span>
        </div>
        <h1>{post.title}</h1>
        <div className="post-content">{post.content}</div>
        <div className="post-detail-footer">
          <div>
            <span className="meta-label">作者</span>
            <span className="mono full-address">{post.author}</span>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={() => setVerifyTarget(post)}
          >
            核验此帖
          </button>
        </div>
        <p className="content-note">正文与作者来自链上；核验不需要连接钱包。</p>
      </article>

      <section className="comments-section" aria-labelledby="comments-title">
        <div className="section-head">
          <div>
            <p className="eyebrow">COMMENTS ON CHAIN</p>
            <h2 id="comments-title">评论</h2>
          </div>
          <span className="count-pill">{commentCount.toString()} 条</span>
        </div>

        {commentsLoading && (
          <div className="panel state-panel" role="status">
            <span className="loader" aria-hidden="true" />
            正在刷新评论…
          </div>
        )}

        {!commentsLoading && comments.length === 0 && (
          <div className="panel state-panel empty-panel compact">
            <strong>还没有评论</strong>
            <p>在下方发表第一条评论。</p>
          </div>
        )}

        {!commentsLoading && comments.length > 0 && (
          <div className="comment-list">
            {comments.map((comment) => (
              <article className="comment-card" key={comment.id.toString()}>
                <div className="comment-meta">
                  <span className="post-number">COMMENT #{comment.id.toString()}</span>
                  <span>{formatTimestamp(comment.createdAt)}</span>
                </div>
                <div className="comment-content">{comment.content}</div>
                <div className="comment-footer">
                  <span className="mono full-address comment-author" title={comment.author}>
                    {comment.author}
                  </span>
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => setVerifyTarget(comment)}
                  >
                    核验评论
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}

        {comments.length > 0 && comments.length < Number(commentCount) && (
          <div className="load-more-row">
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={() => void loadMoreComments()}
              disabled={loadingMore}
            >
              {loadingMore ? "读取中…" : `加载更多评论（还有 ${Number(commentCount) - comments.length} 条）`}
            </button>
          </div>
        )}

        {commentsError && (
          <div className="form-notice error" role="alert">
            {commentsError}
          </div>
        )}

        <CommentForm
          postId={post.id}
          wallet={wallet}
          onCreated={() => {
            void reloadComments();
          }}
        />
      </section>

      {verifyTarget && (
        <VerifyModal target={verifyTarget} onClose={() => setVerifyTarget(null)} />
      )}
    </div>
  );
}
