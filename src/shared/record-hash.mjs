/**
 * 链上 recordHash 的 JavaScript 实现。
 * 必须与 contracts/Forum.sol 中的 abi.encode 类型和顺序完全一致。
 */
import { AbiCoder, keccak256 } from "ethers";

const coder = AbiCoder.defaultAbiCoder();

function toBigInt(value, field) {
  try {
    return typeof value === "bigint" ? value : BigInt(value);
  } catch {
    throw new Error(`Invalid numeric value for ${field}: ${String(value)}`);
  }
}

/**
 * 帖子摘要：keccak256(abi.encode(postId, author, createdAt, title, content))
 */
export function computePostRecordHash({ postId, author, createdAt, title, content }) {
  const encoded = coder.encode(
    ["uint256", "address", "uint64", "string", "string"],
    [
      toBigInt(postId, "postId"),
      author,
      toBigInt(createdAt, "createdAt"),
      title,
      content,
    ],
  );
  return keccak256(encoded);
}

/**
 * 评论摘要：keccak256(abi.encode(postId, commentId, author, createdAt, content))
 */
export function computeCommentRecordHash({ postId, commentId, author, createdAt, content }) {
  const encoded = coder.encode(
    ["uint256", "uint256", "address", "uint64", "string"],
    [
      toBigInt(postId, "postId"),
      toBigInt(commentId, "commentId"),
      author,
      toBigInt(createdAt, "createdAt"),
      content,
    ],
  );
  return keccak256(encoded);
}
