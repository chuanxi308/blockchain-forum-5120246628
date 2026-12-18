# 轻量级去中心化论坛系统（链上社区交流平台）

> 软件项目开发与实践课程作业  
> 彭晓军 · 5120246628 · 信安2404  
> 完整报告：[彭晓军_5120246628_软件开发实践报告.pdf](./彭晓军_5120246628_软件开发实践报告.pdf)

这是一个技术验证型最小产品（Demo / PoC）：**帖子与评论全文保存在智能合约中，前端不保存内容数据库，没有管理员、没有编辑/删除入口，也没有可升级代理。** 浏览与核验不需要连接钱包；发帖与评论由钱包签名，作者地址由合约通过 `msg.sender` 写入，时间由 `block.timestamp` 写入。

## 1. 功能一览

| 需求 | 实现 |
| --- | --- |
| F1 用户身份标识 | MetaMask 钱包地址即身份；没有账号密码、注册和登录态；合约以 `msg.sender` 作为作者；前端不设后端会话。 |
| F2 发布帖子 | `Forum.createPost(title, content)` 将标题、正文全文、作者、区块时间、记录摘要写入合约，并发出 `PostCreated` 事件。 |
| F3 浏览帖子列表 | 前端直接通过只读 RPC 调用 `getPosts(offset, limit)`，按帖子 ID 倒序分页展示；无业务后端。 |
| F4 查看帖子详情 | `getPost` 读取完整正文；`getComments` 分页读取评论，支持“加载更多评论”，全部评论均可访问。 |
| F5 发表评论 | `createComment(postId, content)` 检查帖子存在后写入评论；作者和时间由合约记录，分类为帖子下的扁平评论。 |
| F6 内容不可篡改 | 合约没有 owner/admin，没有 update/delete/set/pause/upgrade 接口，没有代理、没有内容数据库；已发布内容无修改路径。 |
| F7 内容可核验 | 共享核验模块按字段重算摘要、核对创建事件、交易哈希、区块号与区块时间；页面内提供逐字段比对，独立 CLI 绕过前端读取，支持导出的“待比对 JSON”自动比较。 |

实现要点：

- 正文全文上链；长度上限：标题 120 字节、正文 6000 字节、评论 1200 字节（UTF-8 字节，与合约常量一致）。
- 只创建、不修改；创建函数都做非空、纯空白和长度校验。
- 记录摘要由 `keccak256(abi.encode(...))` 计算，算法与合约中 `recordHash` 一致。
- 阅读与核验为只读，不需要钱包；写入需要 MetaMask 和正确链 ID（本地链为 31337）。
- 合约没有 `selfdestruct`、`delegatecall`、`receive`、`fallback` 或 `payable` 入口。
- 没有管理员、没有内容数据库，也没有传统后端 API。

## 2. 代码架构

```text
浏览器（React + TypeScript + Vite + ethers v6 + MetaMask）
        │
        │ 只读：JsonRpcProvider / 写入：BrowserProvider + signer
        ▼
JSON-RPC（Hardhat 本地链 31337 / 可选 Sepolia）
        │
        ▼
Forum 智能合约（唯一事实源）
  ├─ 帖子 / 评论 / 作者 / 区块时间 / 记录摘要
  ├─ PostCreated / CommentCreated 事件
  └─ 无管理员、无更新删除、无可升级代理

独立核验 CLI（Node + ethers + shared/verify-record.mjs）
        └─ 只依赖 RPC + 合约地址 + ABI，不经过前端业务代码
```

![系统总体架构](./src/docs/architecture.png)

- **智能合约**：`Forum.sol` 保存全部业务内容并负责输入校验、创建记录和发出事件；没有后端或内容数据库。
- **浏览器前端**：`frontend/src` 实现帖子列表、详情、发帖表单、评论表单和页面核验；只读使用 `JsonRpcProvider`，写入使用 `BrowserProvider` 和钱包签名。
- **共享核验模块**：`shared/record-hash.mjs` 与 `shared/verify-record.mjs` 同时被前端和 CLI 使用，确保摘要和核验语义一致。
- **独立核验 CLI**：`scripts/verify.mjs` 不导入前端代码，直接通过 RPC 和 ABI 读取链上记录，并可与页面导出的“待比对 JSON”比较。
- **自动化测试**：`test/Forum.test.js` 覆盖合约输入校验、分页、事件、摘要、作者时间、无效记录及无特权接口约束。

## 3. 目录结构

```text
.
├─ src/
│  ├─ contracts/Forum.sol          智能合约
│  ├─ scripts/                     部署、种子数据、独立核验 CLI
│  ├─ test/Forum.test.js           合约自动化测试
│  ├─ shared/                      记录摘要/核验算法、ABI、部署配置
│  ├─ frontend/                    React + TypeScript + Vite 前端
│  ├─ docs/                        架构图与运行截图
│  ├─ hardhat.config.js
│  ├─ vite.config.ts
│  ├─ package.json
│  ├─ pnpm-lock.yaml
│  └─ .env.example
├─ README.md
└─ 彭晓军_5120246628_软件开发实践报告.pdf
```

## 4. 环境要求

- Node.js **20+**（开发和测试使用 Node 24）
- `pnpm`（开发和测试使用 pnpm 11；也可使用兼容 pnpm 的命令）
- MetaMask（仅写入需要；没有钱包仍可浏览与核验）
- 桌面 Chromium 浏览器（Chrome / Edge）

> 如果 PowerShell 提示“`pnpm` 无法识别”或“`node` 无法识别”，说明 Node.js/pnpm 没有加入当前终端的 `PATH`。请先安装 Node.js 20+，并用 `corepack enable` 或 `npm install -g pnpm` 启用 pnpm，然后重新打开终端。这是本机环境问题，不是项目代码问题。

## 5. 快速开始

### 5.1 安装依赖

在仓库根目录进入 `src` 并安装依赖：

```powershell
cd src
pnpm install
```

> `node_modules`、`artifacts`、`cache`、`dist` 均为生成目录，已在 `.gitignore` 中排除，不随仓库提交。

### 5.2 启动本地链（终端 A）

```powershell
pnpm node
```

- 保持终端 A 运行，不要关闭；
- RPC：`http://127.0.0.1:8545`；
- chainId：`31337`。

### 5.3 部署合约并写入演示数据（终端 B）

新开终端，进入 `src`：

```powershell
pnpm deploy
pnpm seed
```

- `pnpm deploy` 部署 Forum 合约，写入 `shared/deployment.json` 与 `shared/Forum.abi.json`；
- `pnpm seed` 为可选项，用来写入 3 篇演示帖子和 3 条演示评论；
- 部署完成后该终端可以关闭；如果终端 A 重启，本地链数据清空，要重新执行 `pnpm deploy` 和 `pnpm seed`。

### 5.4 启动前端（终端 C）

```powershell
pnpm dev
```

浏览器打开：<http://localhost:5173/>

### 5.5 用 MetaMask 写入

1. 在浏览器中安装 MetaMask。
2. 添加本地网络：RPC URL `http://127.0.0.1:8545`，Chain ID `31337`，货币符号 `ETH`。
3. 从 `pnpm node` 输出中复制 Account #0 或 Account #1 的私钥并导入 MetaMask。它们是 Hardhat 公开测试账户，**只能用于本地链，绝不能用于主网或存放真实资产**。
4. 在页面上点击“连接钱包”，填写标题和正文后点击“发布到链上”，在钱包中确认交易。
5. 未安装 MetaMask 时，页面仍可浏览帖子、查看详情、执行页面核验，独立 CLI 也可以使用。

## 6. 运行截图

运行截图位于 [`src/docs/`](./src/docs/)，完整说明见报告 PDF。

![首页列表](./src/docs/screenshot-home.png)

![帖子详情与评论](./src/docs/screenshot-detail.png)

![页面核验](./src/docs/screenshot-verify.png)

报告还包含连接钱包后的发帖表单和发布成功后的帖子详情截图。

## 7. 测试与构建

在 `src/` 目录执行：

```powershell
pnpm test          # Hardhat 合约测试（当前 12 项）
pnpm typecheck     # TypeScript 类型检查（tsc --noEmit）
pnpm build         # 前端生产构建，输出到 dist/
pnpm preview       # 预览生产构建，默认自动使用 http://localhost:4173
```

合约测试覆盖：

- 初始状态、发帖、评论、事件、作者、区块时间、记录摘要；
- 空串、Unicode 空白、UTF-8 字节长度边界、超长输入；
- 不存在帖子/评论、分页边界、无效分页参数；
- 两个账户的作者区分与同一区块内的时间一致性；
- ABI 中只有 `createPost` / `createComment` 两个可变函数，无管理员、更新、删除、暂停、升级接口；
- 源码不含 `selfdestruct`、`delegatecall`、`suicide`、`upgradeTo`、`onlyOwner`；
- 无 `receive` / `fallback`。

开发过程中实际验证过的流程：

- 部署到本地链并运行种子脚本；
- 用无头 Edge 和模拟 EIP-1193 钱包完成浏览器内的发帖、评论和页面核验；
- 用独立 CLI 复核帖子与评论；
- 用篡改后的待比对 JSON 验证 CLI 能判定不一致并返回失败。

> 注意：自动化合约测试是 12 项；浏览器端到端和独立 CLI 验证属于开发阶段的实测，不包含在 `pnpm test` 的自动化用例中。真实 MetaMask 扩展的安装、添加本地网络和导入账户，请按上面的步骤进行人工预演。

## 8. 独立核验 CLI

先确保本地链运行且合约已部署：

```powershell
# 核验帖子
pnpm verify -- --type post --id 1

# 核验评论
pnpm verify -- --type comment --id 1

# 只输出 JSON
pnpm verify -- --type post --id 1 --json

# 与页面导出的待比对 JSON 做一致性比较
pnpm verify -- --type post --id 1 --expected ./verify-post-1.json
pnpm verify -- --type comment --id 1 --expected ./verify-comment-1.json
```

常用参数：

```text
--type <post|comment>     记录类型（必填）
--id <number>             记录 ID（必填）
--rpc <url>               RPC 地址，默认取 shared/deployment.json
--contract <address>      合约地址，默认取 shared/deployment.json
--from-block <number>     事件查询起始区块，默认取部署区块
--expected <file.json>    页面导出的待比对记录
--json                    输出纯 JSON
--help                    帮助
```

退出码：`0` 表示核验通过；`1` 表示记录存在但某项核验或比较未通过；`2` 表示参数错误、RPC 不可达或记录不存在。

独立 CLI 不导入前端代码，也不访问任何业务后端。若待比对 JSON 被修改（例如标题或正文改动一个字符），CLI 会输出差异并返回退出码 `1`；页面核验逻辑使用同一套比较函数。

## 9. 页面核验流程

1. 捕获当前页面用于展示的记录对象；
2. 重新从链上读取同一条记录；
3. 逐字段比较标题、正文、作者、时间、摘要；
4. 重算 `recordHash` 并与合约中存储的摘要比较；
5. 查询创建事件，核对交易哈希、区块号、区块时间、事件作者、时间、摘要；
6. 显示“校验通过”或“未通过/无法核验”。

核验结果同时提供“下载待比对 JSON”按钮，用于交给独立 CLI 自动比较。

## 10. 配置与可选测试网

`shared/deployment.json` 由部署脚本生成，包含网络、chainId、合约地址、部署区块、部署交易哈希、部署者和前端 RPC 地址。前端通过该配置确定要读取哪条链和哪个合约。`shared/Forum.abi.json` 从编译产物生成。

可选环境变量（复制 `.env.example` 为 `.env` 后填写，`.env` 已加入 `.gitignore`）：

- `VITE_RPC_URL`：覆盖前端读取 RPC；
- `SEPOLIA_RPC_URL`：Hardhat 部署 Sepolia 使用的 RPC；
- `DEPLOYER_PRIVATE_KEY`：测试网部署私钥；**不要提交**，不要使用主网账户；
- `FRONTEND_RPC_URL`：写入部署配置的公开 RPC（不填时 Sepolia 默认使用 `https://rpc.sepolia.org`）。

部署 Sepolia（可选，不作为本次验收基线）：

```powershell
# 先复制 .env.example 为 .env，并填写 SEPOLIA_RPC_URL、DEPLOYER_PRIVATE_KEY
pnpm exec hardhat run scripts/deploy.js --network sepolia
```

部署后检查 `shared/deployment.json` 中的 `chainId`、`contractAddress` 和 `rpcUrl`。私钥只在部署环境中使用；不要把带 API Key 的私有 RPC URL 写到仓库或演示 PPT。

## 11. 设计与边界说明

- **去中心化是应用层和逻辑上的**：内容、作者和时间由合约承载；本项目不自行实现 P2P 发现或共识网络，演示使用 Hardhat 本地链；不要求自建公链。
- **不可篡改的边界**：合约没有管理员、更新/删除、暂停或升级路径；不抵抗链重组、链运营者重置本地开发链或 51% 攻击。本地链重启会丢失数据，这是开发链的预期行为。
- **可核验的边界**：核验证明记录存在、内容完整且与显示一致；不证明内容真实或作者实名。RPC 节点和链本身仍是信任来源，页面不能替代独立节点复核。
- **内容公开**：链上内容公开且发布后不可正常删除；不要发布真实姓名、联系方式、密钥等敏感信息。
- **范围外能力**：未实现管理员、编辑/删除、富文本、图片附件、嵌套回复、通知、搜索、推荐或频率限制；未加入可选“主题分类”。
- **性能边界**：按 PoC 规模设计，不针对高并发和大数据量优化；内容长度有上限，列表和评论分页读取。
- **生产化差距**：没有生产级密钥托管、合约审计、权限体系、合规、灾备和 DDoS 防护；这些应在后续生产化评估中另立需求。

仓库中的部署配置指向本地开发链，不应直接用于真实资金或真实业务场景。内容一经写入不可修改；演示时请使用虚构数据。
