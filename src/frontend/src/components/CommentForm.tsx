import { useState, type FormEvent } from "react";
import { MAX_COMMENT_BYTES } from "../lib/constants";
import { getWriteForum } from "../lib/contract";
import { describeError } from "../lib/errors";
import { utf8ByteLength } from "../lib/format";
import type { WalletApi } from "../lib/wallet";

interface CommentFormProps {
  postId: bigint;
  wallet: WalletApi;
  onCreated: () => void;
}

type SubmitPhase = "idle" | "signing" | "pending";

export function CommentForm({ postId, wallet, onCreated }: CommentFormProps) {
  const [content, setContent] = useState("");
  const [phase, setPhase] = useState<SubmitPhase>("idle");
  const [error, setError] = useState<string | null>(null);

  const bytes = utf8ByteLength(content);
  const invalid = content.trim().length === 0 || bytes > MAX_COMMENT_BYTES;
  const canSubmit = phase === "idle" && !invalid && wallet.hasProvider;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;

    setError(null);
    setPhase("signing");

    try {
      const signer = await wallet.getSigner();
      const forum = getWriteForum(signer);
      const transaction = await forum.createComment(postId, content);
      setPhase("pending");
      await transaction.wait(1);
      setContent("");
      onCreated();
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setPhase("idle");
    }
  }

  return (
    <form className="panel comment-form" onSubmit={handleSubmit} aria-labelledby="comment-form-title">
      <div className="field-label-row">
        <label id="comment-form-title" htmlFor="comment-content">
          添加评论
        </label>
        <span className={bytes > MAX_COMMENT_BYTES ? "counter over" : "counter"}>
          {bytes} / {MAX_COMMENT_BYTES} 字节
        </span>
      </div>
      <textarea
        id="comment-content"
        value={content}
        onChange={(event) => setContent(event.target.value)}
        placeholder="评论同样会全文写入链上，发布后不可修改或删除。"
        rows={3}
        disabled={phase !== "idle"}
      />

      {!wallet.hasProvider && (
        <div className="form-notice info">
          未检测到 MetaMask。浏览与核验可用；评论需要连接钱包。
        </div>
      )}
      {error && (
        <div className="form-notice error" role="alert">
          {error}
        </div>
      )}

      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={!canSubmit}>
          {phase === "signing"
            ? "请在钱包中签名…"
            : phase === "pending"
              ? "等待链上确认…"
              : "发表评论"}
        </button>
        <span className="form-hint">评论会追加到该帖子下，且同样可以单独核验。</span>
      </div>
    </form>
  );
}
