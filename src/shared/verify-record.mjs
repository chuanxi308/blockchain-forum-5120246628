/**
 * F7 核验逻辑：从链上读取记录、重算摘要、核对创建事件和区块，
 * 并在提供 expectedRecord 时与待比对记录逐字段比较。
 *
 * 该模块同时被前端与独立 CLI 使用，因此不依赖任何业务后端或 Node 专有 API。
 */
import { computeCommentRecordHash, computePostRecordHash } from "./record-hash.mjs";

function toBigInt(value, field) {
  try {
    return typeof value === "bigint" ? value : BigInt(value);
  } catch {
    throw new Error(`Invalid numeric value for ${field}: ${String(value)}`);
  }
}

function serializeRecord(record) {
  const output = {
    type: record.type,
    id: String(record.id),
    author: record.author,
    createdAt: String(record.createdAt),
    recordHash: record.recordHash,
  };
  if (record.type === "comment") output.postId = String(record.postId);
  if (record.type === "post") output.title = record.title;
  output.content = record.content;
  return output;
}

function fieldDefinitions(type) {
  if (type === "post") {
    return [
      ["id", "big"],
      ["author", "address"],
      ["createdAt", "big"],
      ["title", "string"],
      ["content", "string"],
      ["recordHash", "hex"],
    ];
  }
  return [
    ["postId", "big"],
    ["id", "big"],
    ["author", "address"],
    ["createdAt", "big"],
    ["content", "string"],
    ["recordHash", "hex"],
  ];
}

function normalizeForCompare(value, kind) {
  if (kind === "big") return toBigInt(value, "expected").toString();
  if (kind === "address") return String(value).toLowerCase();
  if (kind === "hex") return String(value).toLowerCase();
  return String(value);
}

function displayValue(value) {
  if (typeof value === "string") return value;
  return String(value);
}

/**
 * 比较页面待比对对象与链上对象。
 * 只比较 expectedRecord 中提供的字段；下载的待比对 JSON 会包含完整字段。
 */
function compareExpected(expectedRecord, chainRecord, type) {
  if (!expectedRecord) {
    return { differences: [], expectedMatches: null };
  }

  const differences = [];
  if (expectedRecord.type && expectedRecord.type !== type) {
    differences.push({
      field: "type",
      expected: expectedRecord.type,
      actual: type,
    });
  }

  for (const [field, kind] of fieldDefinitions(type)) {
    if (!(field in expectedRecord) || expectedRecord[field] === undefined || expectedRecord[field] === null) {
      continue;
    }
    const expectedValue = normalizeForCompare(expectedRecord[field], kind);
    const actualValue = normalizeForCompare(chainRecord[field], kind);
    if (expectedValue !== actualValue) {
      differences.push({
        field,
        expected: displayValue(expectedRecord[field]),
        actual: displayValue(chainRecord[field]),
      });
    }
  }

  return { differences, expectedMatches: differences.length === 0 };
}

/**
 * @param {object} params
 * @param {import("ethers").Contract} params.contract 只读 Forum 合约
 * @param {import("ethers").Provider} params.provider
 * @param {"post"|"comment"} params.type
 * @param {bigint|string|number} params.id
 * @param {object|null} [params.expectedRecord] 页面当前展示的记录（可选）
 * @param {number|string} [params.fromBlock=0] 部署区块
 */
export async function verifyRecord({
  contract,
  provider,
  type,
  id,
  expectedRecord = null,
  fromBlock = 0,
}) {
  if (type !== "post" && type !== "comment") {
    throw new Error(`Unsupported record type: ${type}`);
  }

  const idBig = toBigInt(id, "id");
  if (idBig < 1n) {
    throw new Error("Record ID must be greater than 0");
  }

  const network = await provider.getNetwork();
  const total = type === "post" ? await contract.postCount() : await contract.commentCount();
  if (idBig > BigInt(total)) {
    throw new Error(`Record #${idBig} does not exist on this deployment`);
  }

  let chainRecord;
  let filter;

  if (type === "post") {
    const result = await contract.getPost(idBig);
    chainRecord = {
      type: "post",
      id: idBig,
      author: result[0],
      createdAt: BigInt(result[1]),
      title: result[2],
      content: result[3],
      recordHash: result[4],
    };
    filter = contract.filters.PostCreated(idBig);
  } else {
    const result = await contract.getComment(idBig);
    chainRecord = {
      type: "comment",
      postId: BigInt(result[0]),
      id: idBig,
      author: result[1],
      createdAt: BigInt(result[2]),
      content: result[3],
      recordHash: result[4],
    };
    filter = contract.filters.CommentCreated(chainRecord.postId, idBig);
  }

  const computedHash = type === "post"
    ? computePostRecordHash({
        postId: chainRecord.id,
        author: chainRecord.author,
        createdAt: chainRecord.createdAt,
        title: chainRecord.title,
        content: chainRecord.content,
      })
    : computeCommentRecordHash({
        postId: chainRecord.postId,
        commentId: chainRecord.id,
        author: chainRecord.author,
        createdAt: chainRecord.createdAt,
        content: chainRecord.content,
      });

  const storedHashMatches =
    chainRecord.recordHash.toLowerCase() === computedHash.toLowerCase();

  const from = Number(fromBlock ?? 0);
  let logs = [];
  try {
    logs = await contract.queryFilter(filter, Number.isFinite(from) ? from : 0, "latest");
  } catch (error) {
    // 事件查询失败不能当作核验通过；将错误信息留给调用方展示。
    throw new Error(`Event query failed: ${error.shortMessage || error.message || String(error)}`);
  }

  const creationLog = logs.length > 0 ? logs[logs.length - 1] : null;
  const block = creationLog ? await provider.getBlock(creationLog.blockNumber) : null;

  const event = creationLog
    ? {
        found: true,
        transactionHash: creationLog.transactionHash,
        blockNumber: creationLog.blockNumber,
        blockTimestamp: block ? String(block.timestamp) : null,
        author: String(creationLog.args[type === "post" ? 1 : 2]),
        createdAt: String(creationLog.args[type === "post" ? 2 : 3]),
        recordHash: String(creationLog.args[type === "post" ? 3 : 4]),
      }
    : null;

  const expected = expectedRecord
    ? serializeRecord({ ...chainRecord, ...expectedRecord })
    : null;

  const { differences, expectedMatches } = compareExpected(
    expectedRecord,
    serializeRecord(chainRecord),
    type,
  );

  const eventAuthorMatches = Boolean(
    event && event.author.toLowerCase() === chainRecord.author.toLowerCase(),
  );
  const eventTimestampMatches = Boolean(
    event && BigInt(event.createdAt) === chainRecord.createdAt,
  );
  const eventHashMatches = Boolean(
    event && event.recordHash.toLowerCase() === chainRecord.recordHash.toLowerCase(),
  );
  const blockTimestampMatches = Boolean(
    block && BigInt(block.timestamp) === chainRecord.createdAt,
  );

  const checks = {
    exists: true,
    storedHashMatches,
    eventFound: Boolean(event),
    eventAuthorMatches,
    eventTimestampMatches,
    eventHashMatches,
    blockTimestampMatches,
    expectedMatches,
  };

  const passed =
    checks.exists &&
    checks.storedHashMatches &&
    checks.eventFound &&
    checks.eventAuthorMatches &&
    checks.eventTimestampMatches &&
    checks.eventHashMatches &&
    checks.blockTimestampMatches &&
    (checks.expectedMatches === null || checks.expectedMatches === true);

  return {
    type,
    id: idBig.toString(),
    network: {
      chainId: network.chainId.toString(),
      name:
        network.chainId === 31337n
          ? "localhost"
          : network.chainId === 11155111n
            ? "sepolia"
            : network.name,
    },
    contractAddress: await contract.getAddress(),
    chain: serializeRecord(chainRecord),
    expected: expectedRecord ? expected : null,
    computedHash,
    checks,
    differences,
    event,
    passed,
  };
}
