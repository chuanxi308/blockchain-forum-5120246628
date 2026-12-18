import { useState, type FormEvent } from "react";
import { MAX_CONTENT_BYTES, MAX_TITLE_BYTES } from "../lib/constants";
import { extractEvent, getWriteForum } from "../lib/contract";
import { describeError } from "../lib/errors";
import { utf8ByteLength } from "../lib/format";
import type { WalletApi } from "../lib/wallet";

interface PostFormProps {
  wallet: WalletApi;
  onPublished: (postId: bigint) => void;
  onCancel?: () => void;
}

type SubmitPhase = "idle" | "signing" | "pending";

export function PostForm({ wallet, onPublished, onCancel }: PostFormProps) {
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [phase, setPhase] = useState<SubmitPhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [pendingHash, setPendingHash] = useState<string | null>(null);

  const titleBytes = utf8ByteLength(title);
  const contentBytes = utf8ByteLength(content);
  const titleInvalid = title.trim().length === 0 || titleBytes > MAX_TITLE_BYTES;
  const contentInvalid = content.trim().length === 0 || contentBytes > MAX_CONTENT_BYTES;
  const canSubmit =
    phase === "idle" && !titleInvalid && !contentInvalid && wallet.hasProvider;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;

    setError(null);
    setPendingHash(null);
    setPhase("signing");

    try {
      const signer = await wallet.getSigner();
      const forum = getWriteForum(signer);
      const transaction = await forum.createPost(title, content);
      setPendingHash(transaction.hash);
      setPhase("pending");

      const receipt = await transaction.wait(1);
      const created = extractEvent(receipt, "PostCreated");
      if (!created) {
        throw new Error("交易已上链，但未找到 PostCreated 事件，无法确定帖子 ID。");
      }

      const postId = BigInt(created.args[0]);
      setTitle("");
      setContent("");
      onPublished(postId);
    } catch (caught) {
      setError(describeError(caught));
    } finally {
      setPhase("idle");
      setPendingHash(null);
    }
  }

  return (
    <form className="panel form-panel" onSubmit={handleSubmit} aria-labelledby="new-post-title">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">CREATE POST</p>
          <h2 id="new-post-title">发布新帖</h2>
        </div>
        {onCancel && (
          <button type="button" className="link-button" onClick={onCancel}>
            收起
          </button>
        )}
      </div>

      <div className="field">
        <div className="field-label-row">
          <label htmlFor="post-title">标题</label>
          <span className={titleBytes > MAX_TITLE_BYTES ? "counter over" : "counter"}>
            {titleBytes} / {MAX_TITLE_BYTES} 字节
          </span>
        </div>
        <input
          id="post-title"
          type="text"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="给这条帖子起一个清晰、可核验的标题"
          autoComplete="off"
          disabled={phase !== "idle"}
        />
      </div>

      <div className="field">
        <div className="field-label-row">
          <label htmlFor="post-content">正文</label>
          <span className={contentBytes > MAX_CONTENT_BYTES ? "counter over" : "counter"}>
            {contentBytes} / {MAX_CONTENT_BYTES} 字节
          </span>
        </div>
        <textarea
          id="post-content"
          value={content}
          onChange={(event) => setContent(event.target.value)}
          placeholder="正文全文会直接写入智能合约，发布后不可修改或删除。"
          rows={8}
          disabled={phase !== "idle"}
        />
      </div>

      <div className="form-notice warning">
        发布后不可修改或删除。作者地址与区块时间会由交易和区块自动记录，不能手工指定。
      </div>

      {!wallet.hasProvider && (
        <div className="form-notice info">
          未检测到 MetaMask。当前可以浏览与核验；发帖需要在安装了钱包的浏览器中进行。
        </div>
      )}

      {error && (
        <div className="form-notice error" role="alert">
          {error}
        </div>
      )}

      {pendingHash && (
        <div className="form-notice info">
          交易已提交，等待确认：<code>{pendingHash}</code>
        </div>
      )}

      <div className="form-actions">
        <button
          type="submit"
          className="btn btn-primary"
          disabled={!canSubmit}
        >
          {phase === "signing"
            ? "请在钱包中签名…"
            : phase === "pending"
              ? "等待链上确认…"
              : "发布到链上"}
        </button>
        {onCancel && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onCancel}
            disabled={phase !== "idle"}
          >
            取消
          </button>
        )}
      </div>
    </form>
  );
}
