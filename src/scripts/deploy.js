const fs = require("node:fs");
const path = require("node:path");
const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  if (!deployer) {
    throw new Error("No deployer account available for this network.");
  }

  const Forum = await hre.ethers.getContractFactory("Forum");
  const forum = await Forum.deploy();
  await forum.waitForDeployment();

  const contractAddress = await forum.getAddress();
  const deploymentTx = forum.deploymentTransaction();
  const receipt = await deploymentTx.wait(1);
  const network = await hre.ethers.provider.getNetwork();
  const chainId = Number(network.chainId);

  // 前端只使用公开可访问的 RPC 地址；不要把带 API Key 的私有部署 RPC 写入仓库。
  const rpcUrl =
    chainId === 31337
      ? "http://127.0.0.1:8545"
      : process.env.FRONTEND_RPC_URL ||
        (chainId === 11155111 ? "https://rpc.sepolia.org" : "");

  const deployment = {
    network: hre.network.name,
    chainId,
    contractAddress,
    deploymentBlock: receipt.blockNumber,
    deploymentTxHash: receipt.hash,
    deployedAt: new Date().toISOString(),
    deployer: deployer.address,
    rpcUrl,
  };

  const sharedDir = path.join(__dirname, "..", "shared");
  fs.mkdirSync(sharedDir, { recursive: true });

  const artifact = await hre.artifacts.readArtifact("Forum");
  fs.writeFileSync(
    path.join(sharedDir, "deployment.json"),
    `${JSON.stringify(deployment, null, 2)}\n`,
    "utf8",
  );
  fs.writeFileSync(
    path.join(sharedDir, "Forum.abi.json"),
    `${JSON.stringify(artifact.abi, null, 2)}\n`,
    "utf8",
  );

  console.log("");
  console.log("Forum deployed successfully.");
  console.log(`  network:        ${deployment.network} (chainId ${deployment.chainId})`);
  console.log(`  contract:       ${deployment.contractAddress}`);
  console.log(`  deploy block:   ${deployment.deploymentBlock}`);
  console.log(`  deploy tx:      ${deployment.deploymentTxHash}`);
  console.log(`  shared config:  ${path.join(sharedDir, "deployment.json")}`);
  console.log("");
  console.log("Next steps:");
  console.log("  1. pnpm seed        # optional demo posts/comments");
  console.log("  2. pnpm dev         # start frontend at http://localhost:5173");
  console.log("  3. pnpm verify -- --type post --id 1");
  console.log("");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
