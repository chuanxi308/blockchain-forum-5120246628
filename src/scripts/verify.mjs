#!/usr/bin/env node
/**
 * 独立核验 CLI。
 * 只依赖 RPC、合约地址、ABI 和共享核验模块，不导入前端代码，也不访问任何业务后端。
 *
 * 示例：
 *   node scripts/verify.mjs --type post --id 1
 *   node scripts/verify.mjs --type comment --id 2 --expected ./displayed-record.json
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Contract, JsonRpcProvider } from "ethers";
import { verifyRecord } from "../shared/verify-record.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

function printHelp() {
  console.log(`
Usage:
  node scripts/verify.mjs --type <post|comment> --id <record-id> [options]

Options:
  --type <post|comment>     记录类型（必填）
  --id <number>             记录 ID（必填）
  --rpc <url>               RPC 地址；默认使用 shared/deployment.json 中的 rpcUrl
  --contract <address>      合约地址；默认使用 shared/deployment.json 中的 contractAddress
  --from-block <number>     事件查询起始区块；默认使用部署区块
  --expected <file.json>    前端导出的“待比对记录”，用于自动比较显示值与链上值
  --json                    输出纯 JSON
  --help                    显示帮助

Exit codes:
  0  核验通过
  1  核验未通过（链上记录不一致、事件缺失或待比对记录不一致）
  2  参数错误、RPC 不可用或记录不存在
`.trim());
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      args.help = true;
    } else if (arg === "--") {
      // 某些包管理器（pnpm / npm）会在脚本参数前保留一个分隔符。
      continue;
    } else if (arg === "--json") {
      args.json = true;
    } else if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) {
        throw new Error(`Missing value for ${arg}`);
      }
      args[key] = value;
      i++;
    } else {
      throw new Error(`Unexpected argument: ${arg}`);
    }
  }
  return args;
}

function loadJson(filePath, label) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`${label} not found: ${filePath}`);
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function formatBoolean(value) {
  if (value === null) return "n/a";
  return value ? "PASS" : "FAIL";
}

function printResult(result) {
  console.log("");
  console.log("============================================================");
  console.log(`  F7 独立核验：${result.type} #${result.id}`);
  console.log("============================================================");
  console.log(`Network         : ${result.network.name} (chainId ${result.network.chainId})`);
  console.log(`Contract        : ${result.contractAddress}`);
  console.log(`Author          : ${result.chain.author}`);
  console.log(`Created at      : ${result.chain.createdAt} (block.timestamp)`);
  if (result.type === "post") {
    console.log(`Title           : ${result.chain.title}`);
    console.log(`Content         : ${result.chain.content}`);
  } else {
    console.log(`Parent post     : #${result.chain.postId}`);
    console.log(`Content         : ${result.chain.content}`);
  }
  console.log(`Stored hash     : ${result.chain.recordHash}`);
  console.log(`Computed hash   : ${result.computedHash}`);
  console.log("------------------------------------------------------------");
  console.log("Checks:");
  console.log(`  record exists                 : ${formatBoolean(result.checks.exists)}`);
  console.log(`  stored hash matches fields    : ${formatBoolean(result.checks.storedHashMatches)}`);
  console.log(`  creation event found          : ${formatBoolean(result.checks.eventFound)}`);
  console.log(`  event author matches          : ${formatBoolean(result.checks.eventAuthorMatches)}`);
  console.log(`  event timestamp matches       : ${formatBoolean(result.checks.eventTimestampMatches)}`);
  console.log(`  event recordHash matches      : ${formatBoolean(result.checks.eventHashMatches)}`);
  console.log(`  block timestamp matches       : ${formatBoolean(result.checks.blockTimestampMatches)}`);
  console.log(`  expected record matches       : ${formatBoolean(result.checks.expectedMatches)}`);
  console.log("------------------------------------------------------------");
  if (result.event) {
    console.log(`Creation tx     : ${result.event.transactionHash}`);
    console.log(`Block           : #${result.event.blockNumber} (timestamp ${result.event.blockTimestamp ?? "n/a"})`);
  } else {
    console.log("Creation tx     : NOT FOUND");
  }
  if (result.differences.length > 0) {
    console.log("------------------------------------------------------------");
    console.log("Differences:");
    for (const diff of result.differences) {
      console.log(`  ${diff.field}: expected=${diff.expected} actual=${diff.actual}`);
    }
  }
  console.log("------------------------------------------------------------");
  console.log(`Result          : ${result.passed ? "PASS" : "FAIL"}`);
  console.log("");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  if (!args.type) throw new Error("--type is required (post or comment)");
  if (!args.id) throw new Error("--id is required");
  if (args.type !== "post" && args.type !== "comment") {
    throw new Error("--type must be post or comment");
  }

  let id;
  try {
    id = BigInt(args.id);
  } catch {
    throw new Error("--id must be an integer");
  }
  if (id < 1n) throw new Error("--id must be greater than 0");

  const deployment = loadJson(path.join(projectRoot, "shared", "deployment.json"), "Deployment config");
  const abi = loadJson(path.join(projectRoot, "shared", "Forum.abi.json"), "Contract ABI");

  const rpcUrl = args.rpc || deployment.rpcUrl;
  const contractAddress = args.contract || deployment.contractAddress;
  if (!rpcUrl) throw new Error("RPC URL is missing. Pass --rpc or deploy first.");
  if (!contractAddress) throw new Error("Contract address is missing. Pass --contract or deploy first.");

  const provider = new JsonRpcProvider(rpcUrl);
  const code = await provider.getCode(contractAddress);
  if (!code || code === "0x") {
    throw new Error(`No contract code found at ${contractAddress} on ${rpcUrl}.`);
  }

  let expectedRecord = null;
  if (args.expected) {
    expectedRecord = loadJson(path.resolve(process.cwd(), args.expected), "Expected record");
    if (expectedRecord.type && expectedRecord.type !== args.type) {
      throw new Error("Expected record type does not match --type.");
    }
  }

  const fromBlock = args["from-block"] !== undefined
    ? Number(args["from-block"])
    : deployment.deploymentBlock ?? 0;
  if (!Number.isFinite(fromBlock) || fromBlock < 0) {
    throw new Error("--from-block must be a non-negative number");
  }

  const forum = new Contract(contractAddress, abi, provider);
  const result = await verifyRecord({
    contract: forum,
    provider,
    type: args.type,
    id,
    expectedRecord,
    fromBlock,
  });

  if (args.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    printResult(result);
  }

  if (!result.passed) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(`Verification error: ${error.shortMessage || error.message || String(error)}`);
  process.exitCode = 2;
});
