import { useEffect, useState } from "react";
import { deployment } from "../lib/contract";
import { describeError } from "../lib/errors";
import { formatTimestamp, formatTimestampUtc } from "../lib/format";
import { verifyTarget } from "../lib/reads";
import type { VerifyTarget } from "../types";

interface VerifyModalProps {
  target: VerifyTarget;
  onClose: () => void;
}

type Verification = Awaited<ReturnType<typeof verifyTarget>>;

interface FieldRow {
  key: string;
  label: string;
  pageValue: string;
  chainValue: string;
}

function expectedJson(target: VerifyTarget): string {
  const base: Record<string, string> = {
    type: target.type,
    id: target.id.toString(),
    author: target.author,
    createdAt: target.createdAt.toString(),
    content: target.content,
    recordHash: target.recordHash,
  };

  if (target.type === "comment") {
    base.postId = target.postId.toString();
    return JSON.stringify(
      {
        type: base.type,
        id: base.id,
        postId: base.postId,
        author: base.author,
        createdAt: base.createdAt,
        content: base.content,
        recordHash: base.recordHash,
      },
      null,
      2,
    );
  }

  return JSON.stringify(
    {
      type: base.type,
      id: base.id,
      author: base.author,
      createdAt: base.createdAt,
      title: target.title,
      content: base.content,
      recordHash: base.recordHash,
    },
    null,
    2,
  );
}

function downloadExpected(target: VerifyTarget) {
  const blob = new Blob([expectedJson(target)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `verify-${target.type}-${target.id.toString()}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function VerifyModal({ target, onClose }: VerifyModalProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Verification | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setResult(null);
    setError(null);

    verifyTarget(target)
      .then((verification) => {
        if (active) setResult(verification);
      })
      .catch((caught) => {
        if (active) setError(describeError(caught));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [target, retryToken]);

  const recordName = target.type === "post" ? "帖子" : "评论";
  const explorerTx =
    deployment.chainId === 11155111 && result?.event
      ? `https://sepolia.etherscan.io/tx/${result.event.transactionHash}`
      : null;

  const differentFields = new Set(
    result?.differences.map((difference) => difference.field) ?? [],
  );

  let fieldRows: FieldRow[] = [];
  if (result) {
    fieldRows =
      target.type === "post"
        ? [
            {
              key: "id",
              label: "记录 ID",
              pageValue: `#${target.id.toString()}`,
              chainValue: `#${result.chain.id}`,
            },
            {
              key: "author",
              label: "作者地址",
              pageValue: target.author,
              chainValue: result.chain.author,
            },
            {
              key: "createdAt",
              label: "创建时间",
              pageValue: `${formatTimestamp(target.createdAt)} · ${formatTimestampUtc(target.createdAt)}`,
              chainValue: `${formatTimestamp(result.chain.createdAt)} · ${formatTimestampUtc(result.chain.createdAt)}`,
            },
            {
              key: "title",
              label: "标题",
              pageValue: target.title,
              chainValue: result.chain.title ?? "",
            },
            {
              key: "content",
              label: "正文",
              pageValue: target.content,
              chainValue: result.chain.content,
            },
            {
              key: "recordHash",
              label: "记录摘要",
              pageValue: target.recordHash,
              chainValue: result.chain.recordHash,
            },
          ]
        : [
            {
              key: "id",
              label: "评论 ID",
              pageValue: `#${target.id.toString()}`,
              chainValue: `#${result.chain.id}`,
            },
            {
              key: "postId",
              label: "所属帖子",
              pageValue: `#${target.postId.toString()}`,
              chainValue: `#${result.chain.postId ?? "?"}`,
            },
            {
              key: "author",
              label: "作者地址",
              pageValue: target.author,
              chainValue: result.chain.author,
            },
            {
              key: "createdAt",
              label: "创建时间",
              pageValue: `${formatTimestamp(target.createdAt)} · ${formatTimestampUtc(target.createdAt)}`,
              chainValue: `${formatTimestamp(result.chain.createdAt)} · ${formatTimestampUtc(result.chain.createdAt)}`,
            },
            {
              key: "content",
              label: "正文",
              pageValue: target.content,
              chainValue: result.chain.content,
            },
            {
              key: "recordHash",
              label: "记录摘要",
              pageValue: target.recordHash,
              chainValue: result.chain.recordHash,
            },
          ];
  }

  const checkItems = result
    ? [
        { label: "链上摘要与字段重算一致", ok: result.checks.storedHashMatches },
        { label: "找到创建事件", ok: result.checks.eventFound },
        { label: "事件作者与记录作者一致", ok: result.checks.eventAuthorMatches },
        { label: "事件时间与记录时间一致", ok: result.checks.eventTimestampMatches },
        { label: "事件摘要与记录摘要一致", ok: result.checks.eventHashMatches },
        { label: "区块时间与记录时间一致", ok: result.checks.blockTimestampMatches },
        {
          label: "页面展示值与链上值一致",
          ok: result.checks.expectedMatches === true,
        },
      ]
    : [];

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="verify-modal-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <p className="eyebrow">F7 · ON-CHAIN CHECK</p>
            <h2 id="verify-modal-title">
              链上核验 · {recordName} #{target.id.toString()}
            </h2>
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label="关闭核验窗口"
          >
            ×
          </button>
        </div>

        <div className="modal-body">
          {loading && (
            <div className="panel state-panel" role="status">
              <span className="loader" aria-hidden="true" />
              正在重新从链上读取并比对…
            </div>
          )}

          {!loading && error && (
            <>
              <div className="verify-banner failure">
                <strong>无法核验</strong>
                <p>{error}</p>
              </div>
              <div className="form-notice error">
                核验失败关闭：没有足够证据确认记录与显示一致，不会显示为通过。
              </div>
            </>
          )}

          {!loading && result && (
            <>
              <div className={`verify-banner ${result.passed ? "success" : "failure"}`}>
                <strong>{result.passed ? "核验通过" : "核验未通过"}</strong>
                <p>
                  {result.passed
                    ? "链上记录存在，摘要、创建事件、区块时间与页面展示值均通过比对。"
                    : "至少一项检查未通过。请查看下方“未通过项”和字段差异，并使用独立 CLI 复核。"}
                </p>
              </div>

              <dl className="evidence-grid">
                <div>
                  <dt>网络</dt>
                  <dd>{result.network.name} / chainId {result.network.chainId}</dd>
                </div>
                <div>
                  <dt>合约地址</dt>
                  <dd className="mono">{result.contractAddress}</dd>
                </div>
                <div>
                  <dt>创建交易</dt>
                  <dd className="mono">
                    {result.event ? (
                      explorerTx ? (
                        <a href={explorerTx} target="_blank" rel="noreferrer">
                          {result.event.transactionHash}
                        </a>
                      ) : (
                        result.event.transactionHash
                      )
                    ) : (
                      "未找到"
                    )}
                  </dd>
                </div>
                <div>
                  <dt>创建区块</dt>
                  <dd>
                    {result.event
                      ? `#${result.event.blockNumber} · ${formatTimestamp(result.event.blockTimestamp ?? result.chain.createdAt)}`
                      : "未找到"}
                  </dd>
                </div>
                <div>
                  <dt>合约内摘要</dt>
                  <dd className="mono">{result.chain.recordHash}</dd>
                </div>
                <div>
                  <dt>按字段重算摘要</dt>
                  <dd className="mono">{result.computedHash}</dd>
                </div>
              </dl>

              <section className="verify-section" aria-labelledby="verify-fields-title">
                <h3 id="verify-fields-title">字段比对</h3>
                <div className="verify-fields">
                  {fieldRows.map((row) => {
                    const mismatch = differentFields.has(row.key);
                    return (
                      <div className={`verify-field ${mismatch ? "mismatch" : ""}`} key={row.key}>
                        <div className="verify-field-head">
                          <strong>{row.label}</strong>
                          <span className={mismatch ? "status-chip bad" : "status-chip good"}>
                            {mismatch ? "不一致" : "一致"}
                          </span>
                        </div>
                        <div className="verify-field-values">
                          <div>
                            <span className="value-label">页面显示</span>
                            <pre>{row.pageValue}</pre>
                          </div>
                          <div>
                            <span className="value-label">链上读取</span>
                            <pre>{row.chainValue}</pre>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="verify-section" aria-labelledby="verify-checks-title">
                <h3 id="verify-checks-title">检查项</h3>
                <ul className="check-list">
                  {checkItems.map((item) => (
                    <li className={item.ok ? "ok" : "bad"} key={item.label}>
                      <span aria-hidden="true">{item.ok ? "✓" : "×"}</span>
                      {item.label}
                    </li>
                  ))}
                </ul>
              </section>

              {result.differences.length > 0 && (
                <div className="form-notice error">
                  发现 {result.differences.length} 个字段不一致，请以链上读取值为准，或运行独立 CLI 复核。
                </div>
              )}
            </>
          )}
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={() => setRetryToken((value) => value + 1)}
            disabled={loading}
          >
            重新核验
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={() => downloadExpected(target)}
          >
            下载待比对 JSON
          </button>
          <button type="button" className="btn btn-primary btn-small" onClick={onClose}>
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}
