const fs = require("node:fs");
const path = require("node:path");
const hre = require("hardhat");

const deploymentPath = path.join(__dirname, "..", "shared", "deployment.json");

function readDeployment() {
  if (!fs.existsSync(deploymentPath)) {
    throw new Error("shared/deployment.json not found. Run `pnpm deploy` first.");
  }
  const deployment = JSON.parse(fs.readFileSync(deploymentPath, "utf8"));
  if (!deployment.contractAddress) {
    throw new Error("Contract address is empty. Run `pnpm deploy` first.");
  }
  return deployment;
}

function findEvent(contract, receipt, eventName) {
  for (const log of receipt.logs) {
    try {
      const parsed = contract.interface.parseLog(log);
      if (parsed && parsed.name === eventName) return parsed;
    } catch {
      // Ignore logs that do not belong to this contract.
    }
  }
  throw new Error(`Event ${eventName} was not found in transaction receipt.`);
}

async function main() {
  const deployment = readDeployment();
  const network = await hre.ethers.provider.getNetwork();
  if (Number(network.chainId) !== deployment.chainId) {
    throw new Error(
      `Current network chainId ${network.chainId} does not match deployed chainId ${deployment.chainId}.`,
    );
  }

  const signers = await hre.ethers.getSigners();
  if (signers.length === 0) {
    throw new Error("No signer available.");
  }
  const authorA = signers[0];
  const authorB = signers[1] || signers[0];

  const forum = await hre.ethers.getContractAt("Forum", deployment.contractAddress);

  const posts = [
    {
      title: "欢迎来到链上社区",
      content:
        "这是一个技术验证型论坛，帖子与评论正文都保存在智能合约中。\n\n" +
        "这里没有管理员，也没有编辑或删除按钮：发布后的内容不会被任何系统角色修改。",
    },
    {
      title: "关于内容核验",
      content:
        "每条记录都带有作者、区块时间和记录摘要，并关联一笔创建交易。\n\n" +
        "点击帖子或评论旁的“核验”，会重新从链上读取原始记录并与当前页面显示值比对；也可以使用独立 CLI 绕过前端复核。",
    },
    {
      title: "PoC 演示清单",
      content:
        "1. 用账户 A 发帖，账户 B 评论；\n" +
        "2. 刷新页面，确认记录仍然来自链上；\n" +
        "3. 随机选一条内容做页面核验；\n" +
        "4. 运行独立核验 CLI；\n" +
        "5. 检查合约 ABI 中没有管理员、更新或删除接口。",
    },
  ];

  const postIds = [];
  console.log("");
  console.log("Creating demo posts...");
  for (const post of posts) {
    const tx = await forum.connect(authorA).createPost(post.title, post.content);
    const receipt = await tx.wait(1);
    const event = findEvent(forum, receipt, "PostCreated");
    const postId = event.args[0];
    postIds.push(postId);
    console.log(`  post #${postId} by ${authorA.address.slice(0, 6)}...${authorA.address.slice(-4)}`);
  }

  const comments = [
    {
      postId: postIds[0],
      content: "第一条演示评论：作者地址和区块时间都由链上记录。",
    },
    {
      postId: postIds[0],
      content: "第二条演示评论：评论同样不可修改或删除，并且可以单独核验。",
    },
    {
      postId: postIds[1],
      content: "独立核验工具只依赖 RPC 和合约 ABI，不经过前端业务代码。",
    },
  ];

  console.log("");
  console.log("Creating demo comments...");
  for (const comment of comments) {
    const tx = await forum.connect(authorB).createComment(comment.postId, comment.content);
    const receipt = await tx.wait(1);
    const event = findEvent(forum, receipt, "CommentCreated");
    console.log(`  comment #${event.args[1]} on post #${comment.postId}`);
  }

  console.log("");
  console.log("Seed data created on-chain.");
  console.log("Open the frontend, or run:");
  console.log(`  pnpm verify -- --type post --id ${postIds[0]}`);
  console.log("");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
